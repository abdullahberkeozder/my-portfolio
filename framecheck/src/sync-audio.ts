import type { TimeSpan } from './subtitle-sync';

const byteLimit = 96 * 1024 * 1024;
const durationLimitMs = 20 * 60_000;
export const audioLimitMessage = 'Video speech analysis supports clips up to 20 minutes and 96 MiB.';

// Adapted from Subomatic's browser decode/mix flow (Apache-2.0, revision 59a7ca5f31649bc0e0a108ba54f2c79ef3fdfd23).
export async function decodeMono(src: string, signal: AbortSignal, limits = {
  bytes: byteLimit, ms: durationLimitMs, message: audioLimitMessage,
}) {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error('The video could not be read.');
  if (Number(response.headers.get('Content-Length')) > limits.bytes) {
    void response.body?.cancel();
    throw new Error(limits.message);
  }
  const file = await response.blob();
  if (file.size > limits.bytes) throw new Error(limits.message);
  const audio = new OfflineAudioContext(1, 1, 16_000);
  const decoded = await audio.decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw new Error('The browser could not decode an audio track in this video.');
  });
  signal.throwIfAborted();
  if (decoded.duration * 1000 > limits.ms + 100) throw new Error(limits.message);
  if (decoded.numberOfChannels === 1) return decoded.getChannelData(0);

  const samples = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
    const values = decoded.getChannelData(channel);
    for (let index = 0; index < values.length; index += 1) {
      samples[index] += values[index] / decoded.numberOfChannels;
    }
  }
  return samples;
}

export async function readSpeechSpans(
  src: string,
  durationMs: number,
  signal: AbortSignal,
  onStage: (message: string) => void,
): Promise<TimeSpan[]> {
  if (!durationMs) throw new Error('Open or play the video before analyzing its audio.');
  if (durationMs > durationLimitMs) throw new Error(audioLimitMessage);
  onStage('Reading video audio…');
  const samples = await decodeMono(src, signal);
  signal.throwIfAborted();
  onStage('Detecting speech…');

  const worker = new Worker(new URL(/* webpackChunkName: "sync-speech" */ './sync-audio.worker.ts', import.meta.url));
  let onAbort: (() => void) | undefined;
  try {
    return await new Promise<TimeSpan[]>((resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<{ spans: TimeSpan[] } | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error));
        else resolve(data.spans);
      };
      worker.onerror = () => reject(new Error('The speech analysis worker could not load.'));
      worker.postMessage(samples, [samples.buffer]);
    });
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
    worker.terminate();
  }
}
