import type { Cue } from './review';
import type { CutAlignment } from './cut-alignment';
import { transferMediaSections } from './media-section-transfer';
import {
  coarseFrameStepMs, frameHeight, framesMatch, frameSignature, frameStepMs, frameWidth, refineVisualOffset,
  type FrameSignature, type findVisualSections,
} from './visual-cut-alignment';
import { runTransferWorker } from './transfer-worker';

const legacyMaxDurationMs = 10 * 60_000;
const webCodecsMaxDurationMs = 60 * 60_000;
const coarseThresholdMs = 2 * 60_000;
const legacyDurationMessage = 'Picture matching supports videos up to 10 minutes each.';
const webCodecsDurationMessage = 'Picture matching supports videos up to 60 minutes each.';

interface VideoSampler {
  durationMs: number;
  readFrame: (timeMs: number) => Promise<FrameSignature>;
  readAll: (stepMs: number, onProgress: (done: number, total: number) => void) => Promise<FrameSignature[]>;
  readWindow: (startMs: number, count: number, stepMs: number) => Promise<FrameSignature[]>;
  close: () => void;
}

async function openWebCodecsSampler(file: File, maxMs: number, limitMessage: string, signal: AbortSignal): Promise<VideoSampler | null> {
  if (typeof VideoDecoder === 'undefined') return null;
  const { BlobSource, Input, MATROSKA, MP4, QTFF, VideoSampleSink, WEBM } = await import(
    /* webpackChunkName: "visual-demux" */ 'mediabunny'
  );
  signal.throwIfAborted();
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) {
      input.dispose();
      signal.removeEventListener('abort', dispose);
      return null;
    }
    const durationSec = await track.computeDuration();
    const durationMs = durationSec * 1000;
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      input.dispose();
      signal.removeEventListener('abort', dispose);
      return null;
    }
    if (durationMs > maxMs + 1) throw new RangeError(limitMessage);

    const canvas = document.createElement('canvas');
    canvas.width = frameWidth;
    canvas.height = frameHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      input.dispose();
      signal.removeEventListener('abort', dispose);
      return null;
    }
    context.imageSmoothingQuality = 'high';
    const sink = new VideoSampleSink(track);

    const captureSample = (sample: {
      displayWidth: number; displayHeight: number;
      draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => void;
    }): FrameSignature => {
      const w = sample.displayWidth;
      const h = sample.displayHeight;
      if (!w || !h) return null;
      sample.draw(context, w * 0.08, h * 0.06, w * 0.84, h * 0.74, 0, 0, frameWidth, frameHeight);
      return frameSignature(context.getImageData(0, 0, frameWidth, frameHeight).data);
    };

    const readFrame = async (timeMs: number): Promise<FrameSignature> => {
      signal.throwIfAborted();
      if (timeMs < 0 || timeMs >= durationMs) return null;
      const sample = await sink.getSample(timeMs / 1000);
      if (!sample) return null;
      try {
        return captureSample(sample);
      } finally {
        sample.close();
      }
    };

    const readAll = async (stepMs: number, onProgress: (done: number, total: number) => void) => {
      const total = Math.ceil(durationMs / stepMs);
      const timestamps = Array.from({ length: total }, (_, i) => (i * stepMs) / 1000);
      const frames: FrameSignature[] = [];
      onProgress(0, total);
      let i = 0;
      for await (const sample of sink.samplesAtTimestamps(timestamps)) {
        signal.throwIfAborted();
        if (sample) {
          try {
            frames.push(captureSample(sample));
          } finally {
            sample.close();
          }
        } else {
          frames.push(null);
        }
        i += 1;
        if (i % 16 === 0 || i === total) onProgress(i, total);
      }
      return frames;
    };

    const readWindow = async (startMs: number, count: number, stepMs: number) => {
      const frames: FrameSignature[] = Array.from({ length: count }, () => null);
      const validSlots: number[] = [];
      const validTimestamps: number[] = [];
      for (let i = 0; i < count; i += 1) {
        const tMs = startMs + i * stepMs;
        if (tMs >= 0 && tMs < durationMs) {
          validSlots.push(i);
          validTimestamps.push(tMs / 1000);
        }
      }
      if (!validTimestamps.length) return frames;
      let cursor = 0;
      for await (const sample of sink.samplesAtTimestamps(validTimestamps)) {
        signal.throwIfAborted();
        const slot = validSlots[cursor];
        cursor += 1;
        if (sample) {
          try {
            frames[slot] = captureSample(sample);
          } finally {
            sample.close();
          }
        }
      }
      return frames;
    };

    const close = () => {
      signal.removeEventListener('abort', dispose);
      input.dispose();
    };
    return { durationMs, readFrame, readAll, readWindow, close };
  } catch (cause) {
    signal.removeEventListener('abort', dispose);
    input.dispose();
    if (signal.aborted || cause instanceof RangeError) throw cause;
    return null;
  }
}

function videoEvent(video: HTMLVideoElement, type: 'loadedmetadata' | 'loadeddata' | 'seeked', signal: AbortSignal, start?: () => void) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const abort = () => { cleanup(); reject(signal.reason); };
    const error = () => { cleanup(); reject(new Error('The browser could not read the video frames.')); };
    const ready = () => { cleanup(); resolve(); };
    const timer = window.setTimeout(error, 12_000);
    function cleanup() {
      window.clearTimeout(timer);
      video.removeEventListener(type, ready);
      video.removeEventListener('error', error);
      signal.removeEventListener('abort', abort);
    }
    video.addEventListener(type, ready, { once: true });
    video.addEventListener('error', error, { once: true });
    signal.addEventListener('abort', abort, { once: true });
    try {
      start?.();
    } catch (cause) {
      cleanup();
      reject(cause);
    }
  });
}

async function openVideoSampler(url: string, signal: AbortSignal) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const close = () => {
    video.removeAttribute('src');
    video.load();
  };
  try {
    await videoEvent(video, 'loadedmetadata', signal, () => { video.src = url; });
    const durationMs = video.duration * 1000;
    if (!Number.isFinite(durationMs) || !video.videoWidth || !video.videoHeight) {
      throw new Error('Choose a seekable video with a picture track.');
    }
    if (durationMs > legacyMaxDurationMs + 1) throw new Error(legacyDurationMessage);
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await videoEvent(video, 'loadeddata', signal);
    const canvas = document.createElement('canvas');
    canvas.width = frameWidth;
    canvas.height = frameHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas is unavailable in this browser.');
    context.imageSmoothingQuality = 'high';

    const capture = () => {
      // Ignore picture edges and most of the usual subtitle area.
      context.drawImage(video, video.videoWidth * 0.08, video.videoHeight * 0.06,
        video.videoWidth * 0.84, video.videoHeight * 0.74, 0, 0, frameWidth, frameHeight);
      return frameSignature(context.getImageData(0, 0, frameWidth, frameHeight).data);
    };

    const readFrame = async (timeMs: number): Promise<FrameSignature> => {
      signal.throwIfAborted();
      if (timeMs < 0 || timeMs >= durationMs) return null;
      if (Math.abs(video.currentTime - timeMs / 1000) > 0.001) {
        await videoEvent(video, 'seeked', signal, () => { video.currentTime = timeMs / 1000; });
      }
      return capture();
    };

    const readAll = async (stepMs: number, onProgress: (done: number, total: number) => void) => {
      const frames: FrameSignature[] = [];
      const total = Math.ceil(durationMs / stepMs);
      onProgress(0, total);
      for (let i = 0; i < total; i += 1) {
        frames.push(await readFrame(i * stepMs));
        if ((i + 1) % 16 === 0 || i + 1 === total) onProgress(i + 1, total);
      }
      return frames;
    };

    const readWindow = async (startMs: number, count: number, stepMs: number) => {
      const frames: FrameSignature[] = [];
      for (let i = 0; i < count; i += 1) frames.push(await readFrame(startMs + i * stepMs));
      return frames;
    };

    return { durationMs, readFrame, readAll, readWindow, close };
  } catch (cause) {
    close();
    throw cause;
  }
}

const boundaryBatchFrames = 8;

function sliceFrames(frames: FrameSignature[], startMs: number, count: number, stepMs: number): FrameSignature[] {
  const startIndex = Math.round(startMs / stepMs);
  return Array.from({ length: count }, (_, i) => {
    const idx = startIndex + i;
    return idx >= 0 && idx < frames.length ? frames[idx] : null;
  });
}

async function walkBoundaryWindowed(
  startMs: number,
  direction: -1 | 1,
  limitMs: number,
  offsetMs: number,
  sourceSampler: VideoSampler,
  destination: FrameSignature[],
): Promise<number> {
  let best = startMs;
  while (true) {
    const distance = direction === 1 ? limitMs - best : best - limitMs;
    const count = Math.min(boundaryBatchFrames, Math.floor(distance / frameStepMs));
    if (count <= 0) break;
    const winStartMs = direction === 1
      ? best + frameStepMs
      : best - count * frameStepMs;
    const srcFrames = await sourceSampler.readWindow(winStartMs, count, frameStepMs);
    const dstFrames = sliceFrames(destination, winStartMs + offsetMs, count, frameStepMs);
    let allMatched = true;
    if (direction === 1) {
      for (let i = 0; i < count; i += 1) {
        if (!framesMatch(srcFrames[i], dstFrames[i])) {
          allMatched = false;
          break;
        }
        best = winStartMs + i * frameStepMs;
      }
    } else {
      for (let i = count - 1; i >= 0; i -= 1) {
        if (!framesMatch(srcFrames[i], dstFrames[i])) {
          allMatched = false;
          break;
        }
        best = winStartMs + i * frameStepMs;
      }
    }
    if (!allMatched) break;
  }
  return best;
}

export async function analyzeVisualTransfer(
  destinationFile: File | undefined,
  sourceFile: File, destinationUrl: string, durationMs: number, cues: Cue[],
  signal: AbortSignal, onStage: (message: string) => void,
): Promise<CutAlignment> {
  if (!durationMs) throw new Error('Wait for this video to finish loading.');
  const canWebCodecs = Boolean(destinationFile && typeof VideoDecoder !== 'undefined');
  const maxMs = canWebCodecs ? webCodecsMaxDurationMs : legacyMaxDurationMs;
  const limitMessage = canWebCodecs ? webCodecsDurationMessage : legacyDurationMessage;
  if (durationMs > maxMs + 1) throw new Error(limitMessage);
  const sourceUrl = URL.createObjectURL(sourceFile);
  let sourceSampler: VideoSampler | null = null;
  let destSampler: VideoSampler | null = null;
  try {
    if (canWebCodecs && destinationFile) {
      sourceSampler = await openWebCodecsSampler(sourceFile, webCodecsMaxDurationMs, webCodecsDurationMessage, signal);
      destSampler = sourceSampler
        ? await openWebCodecsSampler(destinationFile, webCodecsMaxDurationMs, webCodecsDurationMessage, signal)
        : null;
      if (!destSampler && sourceSampler) {
        sourceSampler.close();
        sourceSampler = null;
      }
    }
    if (!sourceSampler || !destSampler) {
      if (durationMs > legacyMaxDurationMs + 1) throw new Error(legacyDurationMessage);
      sourceSampler = await openVideoSampler(sourceUrl, signal);
      destSampler = await openVideoSampler(destinationUrl, signal);
    }
    const stepMs = Math.max(sourceSampler.durationMs, destSampler.durationMs) > coarseThresholdMs
      ? coarseFrameStepMs : frameStepMs;
    const source = await sourceSampler.readAll(stepMs,
      (done, total) => onStage(`Reading source frames (${done}/${total})…`));
    // Sample all four target phases so a fractional shift can seed a coarse section.
    const destination = await destSampler.readAll(frameStepMs,
      (done, total) => onStage(`Reading destination frames (${done}/${total})…`));
    destSampler.close();
    destSampler = null;
    signal.throwIfAborted();
    onStage('Matching picture sequences across cuts…');
    const worker = new Worker(new URL(/* webpackChunkName: "visual-transfer-worker" */ './visual-transfer.worker.ts', import.meta.url));
    if (stepMs === frameStepMs) {
      return await runTransferWorker(worker, { source, destination, cues, durationMs, stepMs }, [], signal);
    }
    const coarseSections = await runTransferWorker(
      worker,
      { source, destination, cues, durationMs, stepMs, destinationStepMs: frameStepMs, coarseOnly: true },
      [],
      signal,
    ) as unknown as ReturnType<typeof findVisualSections>;
    if (!coarseSections.length) return { reason: 'few-anchors' };

    onStage('Refining section timing…');
    const padFrames = Math.ceil(stepMs / frameStepMs);
    const fineCount = 24;
    const refined: typeof coarseSections = [];
    for (let index = 0; index < coarseSections.length; index += 1) {
      const section = coarseSections[index];
      const span = section.source.endMs - section.source.startMs;
      const center = section.source.startMs + Math.floor(span / 2);
      const winStartMs = Math.max(section.source.startMs, center - Math.floor((fineCount * frameStepMs) / 2));
      const winCount = Math.min(fineCount, Math.max(8, Math.floor((section.source.endMs - winStartMs) / frameStepMs)));
      const srcWin = await sourceSampler.readWindow(winStartMs, winCount, frameStepMs);
      const dstWin = sliceFrames(
        destination,
        winStartMs + section.offsetMs - padFrames * frameStepMs,
        winCount + 2 * padFrames,
        frameStepMs,
      );
      const offsetMs = refineVisualOffset(srcWin, dstWin, padFrames, section.offsetMs, frameStepMs);

      const previous = refined.at(-1);
      const minStartMs = Math.max(0, -offsetMs, previous?.source.endMs ?? 0);
      const nextCoarseStart = coarseSections[index + 1]?.source.startMs ?? sourceSampler.durationMs;
      const maxEndMs = Math.min(sourceSampler.durationMs, durationMs - offsetMs, nextCoarseStart);
      const expandedStart = await walkBoundaryWindowed(section.source.startMs, -1, minStartMs, offsetMs, sourceSampler, destination);
      const expandedEnd = await walkBoundaryWindowed(section.source.endMs, 1, maxEndMs, offsetMs, sourceSampler, destination);
      const finalSpan = { startMs: Math.max(minStartMs, expandedStart), endMs: Math.min(maxEndMs, Math.max(expandedStart, expandedEnd)) };
      if (finalSpan.endMs <= finalSpan.startMs) continue;
      if (previous?.offsetMs === offsetMs && previous.source.endMs === finalSpan.startMs) {
        previous.source = { startMs: previous.source.startMs, endMs: finalSpan.endMs };
        previous.evidence = [previous.source];
        previous.anchors += section.anchors;
        continue;
      }
      refined.push({ ...section, source: finalSpan, offsetMs, evidence: [finalSpan] });
    }
    return transferMediaSections(refined, cues);
  } finally {
    sourceSampler?.close();
    destSampler?.close();
    URL.revokeObjectURL(sourceUrl);
  }
}
