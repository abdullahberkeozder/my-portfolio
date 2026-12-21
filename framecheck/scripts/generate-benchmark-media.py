"""Create deterministic MP4 edits, a source SRT, and independent cue truth."""

import argparse
import json
import subprocess
import wave
from pathlib import Path
from tempfile import TemporaryDirectory

import imageio_ffmpeg
import numpy as np


FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
RATE = 16_000
FPS = 8
WIDTH, HEIGHT = 128, 80


def audio_segment(seconds, seed):
    count = round(seconds * RATE)
    times = np.arange(1721)
    envelope = 0.12 * np.sin(np.pi * times / 1721)
    waveforms = np.sin(2 * np.pi * np.arange(144)[:, None] * times / 512)
    samples = np.empty(count, dtype=np.float32)
    for start in range(0, count, len(times)):
        bins = []
        for _ in range(4):
            seed = (1664525 * seed + 1013904223) & 0xFFFFFFFF
            bins.append(6 + seed % 137)
        size = min(len(times), count - start)
        samples[start:start + size] = (waveforms[bins].sum(axis=0) * envelope)[:size]
    return samples


def encode_audio(path, parts, target):
    samples = np.concatenate([audio_segment(seconds, seed) for seconds, seed in parts])
    if target:
        noise = np.random.default_rng(8).uniform(-0.008, 0.008, len(samples))
        samples = samples * 0.82 + noise
    with TemporaryDirectory() as temporary:
        audio = Path(temporary) / 'track.wav'
        with wave.open(str(audio), 'wb') as wav:
            wav.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            wav.writeframes((samples * 32767).astype('<i2').tobytes())
        subprocess.run([
            FFMPEG, '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=128x80:r=8',
            '-i', str(audio), '-t', str(len(samples) / RATE), '-c:v', 'libx264',
            '-preset', 'ultrafast', '-g', '8', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
            '-ar', '48000', '-ac', '2', '-b:a', '112k', '-movflags', '+faststart', str(path),
        ], check=True)


def encode_picture(path, parts, target, hold_frames=FPS):
    with subprocess.Popen([
        FFMPEG, '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'gray',
        '-video_size', f'{WIDTH}x{HEIGHT}', '-framerate', str(FPS), '-i', '-', '-an',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '25' if target else '19',
        '-g', '8', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(path),
    ], stdin=subprocess.PIPE) as encoder:
        for seconds, seed in parts:
            rng = np.random.default_rng(seed)
            frames = round(seconds * FPS)
            for start in range(0, frames, hold_frames):
                grid = rng.integers(32, 216, (10, 16), dtype=np.int16)
                for index in range(min(hold_frames, frames - start)):
                    motion = np.rint(8 * np.sin(np.arange(16) * 0.6 + index * 0.45)).astype(np.int16)
                    frame = (grid + motion + (7 if target else 0)).astype(np.uint8)
                    encoder.stdin.write(frame.repeat(8, axis=0).repeat(8, axis=1).tobytes())
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError(f'Encoding failed for {path}')


def stamp(ms):
    seconds, fraction = divmod(ms, 1000)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f'{hours:02}:{minutes:02}:{seconds:02},{fraction:03}'


def create_pair(directory, name, method, shared, removed, inserted, hold_frames=FPS):
    source_parts, target_parts, cues = [], [], []
    source_ms = target_ms = 0

    def cue(start, end, offset):
        expected = [start + offset, end + offset] if offset is not None else None
        cues.append(dict(text=f'Cue {len(cues) + 1:02}', source=[start, end], expected=expected))

    for i, seconds in enumerate(shared):
        source_parts.append((seconds, 101 + i * 137))
        target_parts.append(source_parts[-1])
        length = round(seconds * 1000)
        for position in [250, 2000, length // 4, length // 2, 3 * length // 4, length - 3000, length - 1250]:
            cue(source_ms + position, source_ms + position + 750, target_ms - source_ms)
        source_ms += length
        target_ms += length
        if i < len(removed):
            source_parts.append((removed[i], 2357 + i * 139))
            target_parts.append((inserted[i], 4111 + i * 139))
            cut_ms = round(removed[i] * 1000)
            cue(source_ms + 250, source_ms + 1000, None)
            cue(source_ms + cut_ms // 2, source_ms + cut_ms // 2 + 750, None)
            source_ms += cut_ms
            target_ms += round(inserted[i] * 1000)

    source, target, subtitles = (f'{name}-source.mp4', f'{name}-target.mp4', f'{name}.srt')
    for filename, parts, is_target in [(source, source_parts, False), (target, target_parts, True)]:
        if method == 'audio':
            encode_audio(directory / filename, parts, is_target)
        else:
            encode_picture(directory / filename, parts, is_target, hold_frames)
    blocks = [f"{i}\n{stamp(item['source'][0])} --> {stamp(item['source'][1])}\n{item['text']}"
              for i, item in enumerate(cues, 1)]
    (directory / subtitles).write_text('\n\n'.join(blocks) + '\n', encoding='utf-8')
    return dict(name=name, method=method, source=source, target=target, subtitles=subtitles,
                sourceMs=source_ms, targetMs=target_ms, cues=cues)


def convert_pair_to_webm(directory, case):
    converted = {**case, 'name': case['name'] + '-webm'}
    for side in ('source', 'target'):
        path = Path(case[side]).with_suffix('.webm')
        subprocess.run([
            FFMPEG, '-loglevel', 'error', '-y', '-i', str(directory / case[side]),
            '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-g', '8', '-b:v', '400k',
            '-c:a', 'libopus', '-b:a', '112k', str(directory / path),
        ], check=True)
        converted[side] = str(path)
    return converted


def create_picture_controls(directory, case):
    unrelated = [(599, 8137)]
    repeated = [(0.25, 765), (140, 101), (10.5, 7651), (140, 101), (308.25, 8711)]
    controls = []
    for name, parts in [('picture-10min-unrelated', unrelated), ('picture-10min-repeated', repeated)]:
        target = f'{name}-target.mp4'
        encode_picture(directory / target, parts, True, hold_frames=2)
        cues = [{**cue, 'expected': None} for cue in case['cues']]
        controls.append({**case, 'name': name, 'target': target, 'cues': cues, 'expectNoMatch': True})
    return controls


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    directory = parser.parse_args().output
    directory.mkdir(parents=True, exist_ok=True)
    cases = []
    shared_near_limit = [140, 142, 144, 146]
    removed_near_limit = [8, 9, 10]
    inserted_near_limit = [10, 6.75, 10.25]
    for method in ('audio', 'picture'):
        cases.append(create_pair(directory, f'{method}-5min', method,
                                 [65, 70, 72, 74], [7, 6, 6], [9, 3, 8]))
        cases.append(create_pair(directory, f'{method}-10min', method,
                                 shared_near_limit, removed_near_limit, inserted_near_limit))
        print(f'Encoded {method} pairs', flush=True)
    cases.extend([convert_pair_to_webm(directory, cases[1]), convert_pair_to_webm(directory, cases[3])])
    fast = create_pair(directory, 'picture-10min-fast', 'picture',
                       shared_near_limit, removed_near_limit, inserted_near_limit, hold_frames=2)
    cases.extend([fast, *create_picture_controls(directory, fast)])
    print('Encoded WebM and fast-cut picture pairs, including unrelated and ambiguous controls', flush=True)
    subprocess.run([FFMPEG, '-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
                    'color=c=gray:s=128x80:r=8:d=660', '-c:v', 'libx264', '-preset', 'ultrafast',
                    '-g', '8', '-pix_fmt', 'yuv420p', str(directory / 'over-limit.mp4')], check=True)
    for case in (cases[0], cases[2]):
        for side in ('source', 'target'):
            cases.append({**case, 'name': f"{case['method']}-11min-{side}", side: 'over-limit.mp4',
                          f'{side}Ms': 660_000, 'guard': True})
    (directory / 'manifest.json').write_text(json.dumps(cases, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
