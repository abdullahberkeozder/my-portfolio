import init, { FluidVad, VadOptions } from '@fluidinference/fluidvad/dist/fluidvad.js';

self.onmessage = async ({ data: samples }: MessageEvent<Float32Array>) => {
  try {
    await init();
    const options = new VadOptions();
    options.minSilenceDuration = 0.28;
    options.speechPadding = 0.12;
    const detector = new FluidVad(options);
    try {
      const spans = detector.segment(samples).map((segment) => {
        const span = { startMs: Math.round(segment.startTime * 1000), endMs: Math.round(segment.endTime * 1000) };
        segment.free();
        return span;
      });
      self.postMessage({ spans });
    } finally {
      detector.free();
    }
  } catch {
    self.postMessage({ error: 'Speech detection could not run in this browser.' });
  }
};
