import { downloadFile } from './download';
import { timecode, type Cue, type SubtitleTrack } from './review';

export function buildSyncedSrt(cues: Cue[]): string {
  const format = (ms: number) => timecode(ms, true).replace('.', ',');
  return cues.map(({ startMs, endMs, text, rawText }, index) =>
    `${index + 1}\r\n${format(startMs)} --> ${format(endMs)}\r\n${(rawText ?? text).replace(/\r?\n/g, '\r\n')}`,
  ).join('\r\n\r\n') + '\r\n';
}

export function downloadSrt(track: SubtitleTrack, filename = track.name) {
  downloadFile(new Blob([buildSyncedSrt(track.cues)], { type: 'application/x-subrip;charset=utf-8' }), filename);
}
