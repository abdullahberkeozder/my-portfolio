import { BlobSource, Input, MATROSKA, MP4, QTFF, VideoSampleSink, WEBM } from 'mediabunny';
import { frameEvidence, frameHeight, frameWidth, type FrameEvidence } from './visual-cut-alignment';

export async function openDecodedVideoSampler(
  file: File, signal: AbortSignal, maxDurationMs: number, durationMessage: string,
) {
  signal.throwIfAborted();
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] });
  function close() {
    signal.removeEventListener('abort', close);
    input.dispose();
  }
  signal.addEventListener('abort', close, { once: true });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) throw new Error('The browser cannot decode this picture track directly.');
    const durationMs = Math.round((await input.getDurationFromMetadata() ?? await input.computeDuration()) * 1000);
    if (durationMs > maxDurationMs + 1) throw new RangeError(durationMessage);
    if (!durationMs) throw new Error('The video duration could not be read.');
    const canvas = document.createElement('canvas');
    canvas.width = frameWidth;
    canvas.height = frameHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas is unavailable in this browser.');
    context.imageSmoothingQuality = 'high';
    const sink = new VideoSampleSink(track);
    const frames = new Map<number, FrameEvidence | null>();

    const readEvidenceWindow = async (
      startMs: number, count: number, stepMs: number, onProgress?: (done: number, total: number) => void,
    ) => {
      const times = Array.from({ length: count }, (_, i) => startMs + i * stepMs);
      const missing = times.filter((time) => time >= 0 && time < durationMs && !frames.has(time));
      let done = count - missing.length;
      onProgress?.(done, count);
      if (!missing.length) return times.map((time) => frames.get(time) ?? null);
      let next = 0;
      for await (const sample of sink.samplesAtTimestamps(missing.map((time) => (time + 0.001) / 1000))) {
        try {
          signal.throwIfAborted();
          const time = missing[next++];
          let evidence = null;
          if (sample) {
            const { displayWidth: width, displayHeight: height } = sample;
            sample.drawWithFit(context, {
              fit: 'fill',
              crop: {
                left: Math.round(width * 0.08),
                top: Math.round(height * 0.06),
                width: Math.round(width * 0.84),
                height: Math.round(height * 0.74),
              },
            });
            evidence = frameEvidence(context.getImageData(0, 0, frameWidth, frameHeight).data);
          }
          frames.set(time, evidence);
          done += 1;
          if (done % 16 === 0 || done === count) onProgress?.(done, count);
        } finally {
          sample?.close();
        }
      }
      return times.map((time) => frames.get(time) ?? null);
    };

    const readWindow = async (startMs: number, count: number, stepMs: number,
      onProgress?: (done: number, total: number) => void) =>
      (await readEvidenceWindow(startMs, count, stepMs, onProgress)).map((frame) => frame?.signature ?? null);

    return {
      durationMs, readWindow, readEvidenceWindow, close,
      readAll: (stepMs: number, onProgress: (done: number, total: number) => void) =>
        readWindow(0, Math.ceil(durationMs / stepMs), stepMs, onProgress),
      readFrame: async (timeMs: number) => (await readWindow(timeMs, 1, 1))[0],
    };
  } catch (error) {
    close();
    throw error;
  }
}
