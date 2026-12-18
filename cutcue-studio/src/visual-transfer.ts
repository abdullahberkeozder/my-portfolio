import type { Cue } from './review';
import type { CutAlignment } from './cut-alignment';
import { transferMediaSections } from './media-section-transfer';
import {
  coarseFrameStepMs, frameHeight, framesMatch, frameSignature, frameStepMs, frameWidth, refineVisualOffset,
  type FrameSignature, type findVisualSections,
} from './visual-cut-alignment';
import { runTransferWorker } from './transfer-worker';

const maxDurationMs = 10 * 60_000;
const coarseThresholdMs = 2 * 60_000;
const durationMessage = 'Picture matching supports videos up to 10 minutes each.';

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
    if (durationMs > maxDurationMs + 1) throw new Error(durationMessage);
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

async function walkBoundary(
  startMs: number,
  direction: -1 | 1,
  limitMs: number,
  matchAt: (timeMs: number) => Promise<boolean>,
): Promise<number> {
  let best = startMs;
  for (const step of [coarseFrameStepMs, frameStepMs]) {
    while (true) {
      const next = best + direction * step;
      if (direction === -1 ? next < limitMs : next > limitMs) break;
      if (!(await matchAt(next))) break;
      best = next;
    }
  }
  return best;
}

export async function analyzeVisualTransfer(
  sourceFile: File, destinationUrl: string, durationMs: number, cues: Cue[],
  signal: AbortSignal, onStage: (message: string) => void,
): Promise<CutAlignment> {
  if (!durationMs) throw new Error('Wait for this video to finish loading.');
  if (durationMs > maxDurationMs + 1) throw new Error(durationMessage);
  const sourceUrl = URL.createObjectURL(sourceFile);
  let sourceSampler: Awaited<ReturnType<typeof openVideoSampler>> | null = null;
  let destSampler: Awaited<ReturnType<typeof openVideoSampler>> | null = null;
  try {
    sourceSampler = await openVideoSampler(sourceUrl, signal);
    destSampler = await openVideoSampler(destinationUrl, signal);
    const stepMs = Math.max(sourceSampler.durationMs, destSampler.durationMs) > coarseThresholdMs
      ? coarseFrameStepMs : frameStepMs;
    const source = await sourceSampler.readAll(stepMs,
      (done, total) => onStage(`Reading source frames (${done}/${total})…`));
    // Sample all four target phases so a fractional shift can seed a coarse section.
    const destination = await destSampler.readAll(frameStepMs,
      (done, total) => onStage(`Reading destination frames (${done}/${total})…`));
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
      const dstWin = await destSampler.readWindow(
        winStartMs + section.offsetMs - padFrames * frameStepMs,
        winCount + 2 * padFrames,
        frameStepMs,
      );
      const offsetMs = refineVisualOffset(srcWin, dstWin, padFrames, section.offsetMs, frameStepMs);

      const previous = refined.at(-1);
      const minStartMs = Math.max(0, -offsetMs, previous?.source.endMs ?? 0);
      const nextCoarseStart = coarseSections[index + 1]?.source.startMs ?? sourceSampler.durationMs;
      const maxEndMs = Math.min(sourceSampler.durationMs, durationMs - offsetMs, nextCoarseStart);
      const matchAt = async (timeMs: number) =>
        framesMatch(await sourceSampler!.readFrame(timeMs), await destSampler!.readFrame(timeMs + offsetMs));

      const expandedStart = await walkBoundary(section.source.startMs, -1, minStartMs, matchAt);
      const expandedEnd = await walkBoundary(section.source.endMs, 1, maxEndMs, matchAt);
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
