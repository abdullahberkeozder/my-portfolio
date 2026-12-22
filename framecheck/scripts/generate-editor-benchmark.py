"""Build an independently timed P2 comparison from a published film and its SRT."""

import argparse
import json
import re
import subprocess
from pathlib import Path

import imageio_ffmpeg

FPS = 24
RATE = 48_000
DURATION_MS = 599_000
LIMIT_BYTES = 96 * 1024 * 1024
# Production edit decision list, in original-media milliseconds.
# True indicates a shared interval. The other intervals are inserted material.
TARGET_EDITS = [
    (0, 140_000, True),
    (604_000, 614_000, False),
    (148_000, 290_000, True),
    (616_000, 622_750, False),
    (299_000, 443_000, True),
    (624_000, 634_250, False),
    (453_000, DURATION_MS, True),
]
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def parse_time(value):
    hours, minutes, seconds, ms = map(int, re.split(r'[:,]', value))
    return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms


def srt_time(ms):
    seconds, fraction = divmod(ms, 1000)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f'{hours:02}:{minutes:02}:{seconds:02},{fraction:03}'


def make_truth(subtitles):
    data = subtitles.read_text(encoding='utf-8-sig')
    mapped = []
    target_cursor = 0
    for start, end, shared in TARGET_EDITS:
        if shared:
            mapped.append((start, end, target_cursor - start))
        target_cursor += end - start
    assert target_cursor == DURATION_MS

    cues = []
    for index, block in enumerate(re.split(r'\n\s*\n', data.strip()), 1):
        match = re.search(r'(\d{2}:\d{2}:\d{2},\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2},\d{3})', block)
        if not match:
            raise ValueError(f'Invalid SRT cue {index}')
        start, end = map(parse_time, match.groups())
        if end > DURATION_MS or start >= end:
            continue
        offset = next((shift for lo, hi, shift in mapped if lo <= start and end <= hi), None)
        overlaps = any(start < hi and end > lo for lo, hi, _ in mapped)
        cues.append({
            'text': f'Cue {index:03}', 'source': [start, end],
            'expected': [start + offset, end + offset] if offset is not None else None,
            'editClass': 'kept' if offset is not None else 'crosses-edit' if overlaps else 'removed',
        })
    return cues


def encode(input_file, output, edits, title):
    graph = [
        f'[0:v:0]setpts=PTS-STARTPTS,fps={FPS},scale=w=min(1280\\,iw):h=-2,setsar=1,split={len(edits)}'
        + ''.join(f'[v{i}]' for i in range(len(edits))),
        f'[0:a:0]asetpts=PTS-STARTPTS,aresample={RATE},asplit={len(edits)}'
        + ''.join(f'[a{i}]' for i in range(len(edits))),
    ]
    for i, (start, end) in enumerate(edits):
        graph += [
            f'[v{i}]trim=start_frame={start * FPS // 1000}:end_frame={end * FPS // 1000},setpts=PTS-STARTPTS[vc{i}]',
            f'[a{i}]atrim=start_sample={start * RATE // 1000}:end_sample={end * RATE // 1000},asetpts=PTS-STARTPTS[ac{i}]',
        ]
    graph.append(''.join(f'[vc{i}][ac{i}]' for i in range(len(edits)))
                 + f'concat=n={len(edits)}:v=1:a=1[v][a]')
    subprocess.run([
        FFMPEG, '-loglevel', 'error', '-y', '-threads', '4', '-i', str(input_file),
        '-filter_complex_threads', '2', '-filter_complex', ';'.join(graph),
        '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-threads:v', '4',
        '-preset', 'veryfast', '-b:v', '950k', '-maxrate', '1100k', '-bufsize', '1800k',
        '-pix_fmt', 'yuv420p', '-g', '48', '-c:a', 'aac', '-ac', '2', '-b:a', '128k',
        '-metadata', f'title={title} (CutCue benchmark edit)',
        '-metadata', 'copyright=Blender Foundation, CC BY 3.0',
        '-movflags', '+faststart', str(output),
    ], check=True)
    if output.stat().st_size > LIMIT_BYTES:
        raise ValueError(f'{output.name} exceeds the audio-transfer limit')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name', choices=['tos', 'sintel'])
    parser.add_argument('master', type=Path)
    parser.add_argument('subtitles', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    directory = args.output
    directory.mkdir(parents=True, exist_ok=True)
    name, title = args.name, {'tos': 'Tears of Steel', 'sintel': 'Sintel'}[args.name]
    source, target, silent_target, srt = (f'{name}-{suffix}' for suffix in
                                          ('source.mp4', 'target.mp4', 'target-silent.mp4', 'source.srt'))
    cues = make_truth(args.subtitles)
    blocks = [f"{i}\n{srt_time(c['source'][0])} --> {srt_time(c['source'][1])}\n{c['text']}"
              for i, c in enumerate(cues, 1)]
    (directory / srt).write_text('\n\n'.join(blocks) + '\n', encoding='utf-8')
    encode(args.master, directory / source, [(0, DURATION_MS)], title)
    encode(args.master, directory / target, [(lo, hi) for lo, hi, _ in TARGET_EDITS], title)
    subprocess.run([
        FFMPEG, '-loglevel', 'error', '-y', '-i', str(directory / target), '-map', '0:v:0',
        '-c:v', 'copy', '-movflags', '+faststart', str(directory / silent_target),
    ], check=True)

    cases = [{'name': f'{name}-{method}', 'method': method, 'source': source, 'target': output,
              'sourceMs': DURATION_MS, 'targetMs': DURATION_MS, 'subtitles': srt, 'cues': cues}
             for method, output in [('audio', target), ('picture', silent_target)]]
    (directory / f'{name}-manifest.json').write_text(json.dumps(cases, indent=2) + '\n', encoding='utf-8')
    print(f'{title}: {len(cues)} timed cues in source, {sum(c["expected"] is not None for c in cues)} in common sections')


if __name__ == '__main__':
    main()
