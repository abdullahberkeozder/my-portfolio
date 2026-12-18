import { transferByAudio } from './audio-cut-alignment';
import type { Cue } from './review';

self.onmessage = ({ data }: MessageEvent<{
  source: Float32Array; destination: Float32Array; cues: Cue[]; durationMs: number;
}>) => {
  try {
    self.postMessage(transferByAudio(data.source, data.destination, data.cues, data.durationMs));
  } catch {
    self.postMessage({ error: 'The audio could not be matched.' });
  }
};
