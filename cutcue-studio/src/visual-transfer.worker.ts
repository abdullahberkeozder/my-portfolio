import { findVisualSections, transferByImage, type FrameSignature } from './visual-cut-alignment';
import type { Cue } from './review';

self.onmessage = ({ data }: MessageEvent<{
  source: FrameSignature[]; destination: FrameSignature[]; cues: Cue[]; durationMs: number;
  stepMs?: number; destinationStepMs?: number; coarseOnly?: boolean;
}>) => {
  try {
    if (data.coarseOnly) {
      self.postMessage(findVisualSections(
        data.source, data.destination, data.durationMs, data.stepMs, data.destinationStepMs,
      ));
      return;
    }
    self.postMessage(transferByImage(data.source, data.destination, data.cues, data.durationMs, data.stepMs));
  } catch {
    self.postMessage({ error: 'The video frames could not be matched.' });
  }
};
