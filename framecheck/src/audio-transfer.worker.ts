import { transferByAudio, transferByAudioPeaks } from './audio-cut-alignment';
import type { Cue } from './review';

type WorkerPayload =
  | { mode?: 'pcm'; source: Float32Array; destination: Float32Array; cues: Cue[]; durationMs: number }
  | { mode: 'peaks'; sourcePeaks: number[][]; destinationPeaks: number[][]; cues: Cue[]; durationMs: number };

self.onmessage = ({ data }: MessageEvent<WorkerPayload>) => {
  try {
    if (data.mode === 'peaks') {
      self.postMessage(transferByAudioPeaks(data.sourcePeaks, data.destinationPeaks, data.cues, data.durationMs));
    } else {
      self.postMessage(transferByAudio(data.source, data.destination, data.cues, data.durationMs));
    }
  } catch {
    self.postMessage({ error: 'The audio could not be matched.' });
  }
};
