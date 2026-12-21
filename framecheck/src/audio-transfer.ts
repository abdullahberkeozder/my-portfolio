import type { Cue } from './review';
import { decodeMono } from './sync-audio';
import { runTransferWorker } from './transfer-worker';

const legacyLimits = {
  bytes: 96 * 1024 * 1024,
  ms: 600_000,
  message: 'Audio transfer supports up to 10 minutes and 96 MiB per video.',
};
const streamingLimits = {
  bytes: 2 * 1024 * 1024 * 1024,
  ms: 3_600_000,
  message: 'Audio transfer supports up to 60 minutes and 2 GiB per video.',
};

function probeMediaDurationMs(url: string, signal: AbortSignal): Promise<number | null> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const video = document.createElement('video');
    video.preload = 'metadata';
    const done = (value: number | null) => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      video.removeAttribute('src');
      video.load();
      resolve(value);
    };
    const onAbort = () => {
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      reject(signal.reason);
    };
    const timer = window.setTimeout(() => done(null), 5000);
    video.addEventListener('loadedmetadata', () => done(Number.isFinite(video.duration) ? video.duration * 1000 : null), { once: true });
    video.addEventListener('error', () => done(null), { once: true });
    signal.addEventListener('abort', onAbort, { once: true });
    video.src = url;
  });
}

async function decodeTransferAudio(
  file: File | undefined, url: string, label: string, signal: AbortSignal, onStage: (message: string) => void,
) {
  if (file && typeof AudioDecoder !== 'undefined') {
    try {
      const { decodeChunkedMono } = await import(/* webpackChunkName: "chunked-audio" */ './chunked-audio');
      const samples = await decodeChunkedMono(file, signal, legacyLimits.ms, legacyLimits.message,
        () => onStage(`Decoding ${label} audio in chunks…`));
      if (samples) return samples;
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof RangeError && error.message === legacyLimits.message) throw error;
      // Keep support for formats or WebCodecs configurations that only Web Audio can decode.
    }
  }
  onStage(`Reading ${label} video audio…`);
  return decodeMono(url, signal, legacyLimits);
}

export async function analyzeAudioTransfer(
  destinationFile: File | undefined,
  sourceFile: File, destinationUrl: string, durationMs: number, cues: Cue[],
  signal: AbortSignal, onStage: (message: string) => void,
) {
  if (!durationMs) throw new Error('Wait for this video to finish loading.');
  const canStream = Boolean(destinationFile && typeof AudioDecoder !== 'undefined');
  const activeLimits = canStream ? streamingLimits : legacyLimits;
  if (sourceFile.size > activeLimits.bytes || (destinationFile?.size ?? 0) > activeLimits.bytes || durationMs > activeLimits.ms) {
    throw new Error(activeLimits.message);
  }
  const sourceUrl = URL.createObjectURL(sourceFile);
  let useStreamingPeaks = false;
  try {
    const sourceDurationMs = await probeMediaDurationMs(sourceUrl, signal);
    if (sourceDurationMs !== null && sourceDurationMs > activeLimits.ms + 100) {
      throw new Error(activeLimits.message);
    }
    useStreamingPeaks = canStream && (
      sourceFile.size > legacyLimits.bytes
      || (destinationFile?.size ?? 0) > legacyLimits.bytes
      || durationMs > legacyLimits.ms
      || (sourceDurationMs !== null && sourceDurationMs > legacyLimits.ms + 100)
    );

    if (useStreamingPeaks && destinationFile) {
      const { streamAudioPeaks } = await import(/* webpackChunkName: "chunked-audio" */ './chunked-audio');
      const destinationPeaks = await streamAudioPeaks(
        destinationFile, signal, streamingLimits.ms, streamingLimits.message,
        (sec) => onStage(`Fingerprinting destination audio (${Math.floor(sec / 60)}m ${sec % 60}s)…`),
      );
      signal.throwIfAborted();
      const sourcePeaks = destinationPeaks ? await streamAudioPeaks(
        sourceFile, signal, streamingLimits.ms, streamingLimits.message,
        (sec) => onStage(`Fingerprinting source audio (${Math.floor(sec / 60)}m ${sec % 60}s)…`),
      ) : null;
      if (destinationPeaks && sourcePeaks) {
        signal.throwIfAborted();
        onStage('Matching audio fingerprints across cuts…');
        const worker = new Worker(new URL(/* webpackChunkName: "audio-transfer-worker" */ './audio-transfer.worker.ts', import.meta.url));
        return runTransferWorker(worker, { mode: 'peaks', sourcePeaks, destinationPeaks, cues, durationMs }, [], signal);
      }
      if (sourceFile.size > legacyLimits.bytes || destinationFile.size > legacyLimits.bytes
        || durationMs > legacyLimits.ms || (sourceDurationMs !== null && sourceDurationMs > legacyLimits.ms + 100)) {
        throw new Error(legacyLimits.message);
      }
    }

    const destination = await decodeTransferAudio(destinationFile, destinationUrl, 'destination', signal, onStage);
    signal.throwIfAborted();
    const source = await decodeTransferAudio(sourceFile, sourceUrl, 'source', signal, onStage);
    signal.throwIfAborted();
    onStage('Matching audio across cuts…');
    const worker = new Worker(new URL(/* webpackChunkName: "audio-transfer-worker" */ './audio-transfer.worker.ts', import.meta.url));
    return runTransferWorker(worker, { source, destination, cues, durationMs }, [source.buffer, destination.buffer], signal);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}
