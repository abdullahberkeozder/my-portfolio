import type { Cue } from './review';
import { decodeMono } from './sync-audio';
import { runTransferWorker } from './transfer-worker';

const limits = { bytes: 96 * 1024 * 1024, ms: 600_000, message: 'Audio transfer supports up to 10 minutes and 96 MiB per video.' };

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
      const samples = await decodeChunkedMono(file, signal, limits.ms, limits.message,
        () => onStage(`Decoding ${label} audio in chunks…`));
      if (samples) return samples;
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof RangeError && error.message === limits.message) throw error;
      // Keep support for formats or WebCodecs configurations that only Web Audio can decode.
    }
  }
  onStage(`Reading ${label} video audio…`);
  return decodeMono(url, signal, limits);
}

export async function analyzeAudioTransfer(
  destinationFile: File | undefined,
  sourceFile: File, destinationUrl: string, durationMs: number, cues: Cue[],
  signal: AbortSignal, onStage: (message: string) => void,
) {
  if (!durationMs) throw new Error('Wait for this video to finish loading.');
  if (sourceFile.size > limits.bytes || (destinationFile?.size ?? 0) > limits.bytes || durationMs > limits.ms) {
    throw new Error(limits.message);
  }
  const sourceUrl = URL.createObjectURL(sourceFile);
  let source: Float32Array;
  let destination: Float32Array;
  try {
    const sourceDurationMs = await probeMediaDurationMs(sourceUrl, signal);
    if (sourceDurationMs !== null && sourceDurationMs > limits.ms + 100) throw new Error(limits.message);
    destination = await decodeTransferAudio(destinationFile, destinationUrl, 'destination', signal, onStage);
    signal.throwIfAborted();
    source = await decodeTransferAudio(sourceFile, sourceUrl, 'source', signal, onStage);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
  signal.throwIfAborted();
  onStage('Matching audio across cuts…');
  const worker = new Worker(new URL(/* webpackChunkName: "audio-transfer-worker" */ './audio-transfer.worker.ts', import.meta.url));
  return runTransferWorker(worker, { source, destination, cues, durationMs }, [source.buffer, destination.buffer], signal);
}
