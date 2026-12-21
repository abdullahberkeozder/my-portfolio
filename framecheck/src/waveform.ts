export const PEAKS_PER_SECOND = 25;
const MAX_FALLBACK_BYTES = 32 * 1024 * 1024;
const PROGRESS_INTERVAL_SECONDS = 3;

export function computeWaveformPeaks(
  samples: Float32Array,
  sampleRate: number,
  peaksPerSecond = PEAKS_PER_SECOND,
): Int8Array {
  if (!samples.length || sampleRate <= 0 || peaksPerSecond <= 0) return new Int8Array(0);
  const samplesPerPeak = sampleRate / peaksPerSecond;
  const bucketCount = Math.ceil(samples.length / samplesPerPeak);
  const peaks = new Int8Array(bucketCount * 2);
  for (let i = 0; i < bucketCount; i += 1) {
    const start = Math.floor(i * samplesPerPeak);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * samplesPerPeak)));
    let min = 1;
    let max = -1;
    for (let s = start; s < end; s += 1) {
      const value = samples[s];
      if (value < min) min = value;
      if (value > max) max = value;
    }
    peaks[i * 2] = Math.max(-127, Math.min(127, Math.round(min * 127)));
    peaks[i * 2 + 1] = Math.max(-127, Math.min(127, Math.round(max * 127)));
  }
  return peaks;
}

async function computePeaksInWorker(samples: Float32Array, sampleRate: number): Promise<Int8Array> {
  if (typeof Worker === 'undefined') {
    return computeWaveformPeaks(samples, sampleRate, PEAKS_PER_SECOND);
  }
  return new Promise<Int8Array>((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./waveform.worker.ts', import.meta.url));
    } catch {
      resolve(computeWaveformPeaks(samples, sampleRate, PEAKS_PER_SECOND));
      return;
    }
    const copy = new Float32Array(samples);
    worker.onmessage = (event: MessageEvent<{ peaks: Int8Array }>) => {
      worker.terminate();
      resolve(event.data.peaks);
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(computeWaveformPeaks(samples, sampleRate, PEAKS_PER_SECOND));
    };
    worker.postMessage(
      { samples: copy, sampleRate, peaksPerSecond: PEAKS_PER_SECOND },
      [copy.buffer],
    );
  });
}

async function streamWithMediabunny(
  blob: Blob,
  signal: AbortSignal,
  onProgress: (peaks: Int8Array, durationMs: number, done: boolean) => void,
): Promise<boolean> {
  if (typeof AudioDecoder === 'undefined') return false;
  const { AudioSampleSink, BlobSource, Input, MATROSKA, MP4, QTFF, WEBM } = await import(
    /* webpackChunkName: "waveform-demux" */ 'mediabunny'
  );
  signal.throwIfAborted();
  const input = new Input({ source: new BlobSource(blob), formats: [MP4, QTFF, WEBM, MATROSKA] });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return false;
    const rate = await track.getSampleRate();
    if (!rate || !Number.isFinite(rate)) return false;

    const buckets: number[] = [];
    let currentBucket = 0;
    let bucketMin = 1;
    let bucketMax = -1;
    let bucketHasSample = false;
    let lastEmitBucket = 0;
    let totalDurationMs = 0;
    let channelBuf = new Float32Array(0);
    const emitIntervalBuckets = Math.round(PROGRESS_INTERVAL_SECONDS * PEAKS_PER_SECOND);

    const flushBucket = (bucketIdx: number) => {
      while (buckets.length < bucketIdx * 2) {
        buckets.push(0, 0);
      }
      if (bucketHasSample) {
        buckets.push(
          Math.max(-127, Math.min(127, Math.round(bucketMin * 127))),
          Math.max(-127, Math.min(127, Math.round(bucketMax * 127))),
        );
      } else {
        buckets.push(0, 0);
      }
      bucketMin = 1;
      bucketMax = -1;
      bucketHasSample = false;
    };

    for await (const sample of new AudioSampleSink(track).samples()) {
      try {
        signal.throwIfAborted();
        const frames = sample.numberOfFrames;
        const channels = sample.numberOfChannels;
        if (channelBuf.length < frames) channelBuf = new Float32Array(frames);
        const mono = new Float32Array(frames);
        for (let p = 0; p < channels; p += 1) {
          sample.copyTo(channelBuf, { planeIndex: p, format: 'f32-planar' });
          for (let i = 0; i < frames; i += 1) mono[i] += channelBuf[i] / channels;
        }
        const startSec = Math.max(0, sample.timestamp);
        for (let i = 0; i < frames; i += 1) {
          const timeSec = startSec + i / sample.sampleRate;
          const bucket = Math.floor(timeSec * PEAKS_PER_SECOND);
          if (bucket > currentBucket) {
            flushBucket(currentBucket);
            currentBucket = bucket;
          }
          const v = mono[i];
          if (v < bucketMin) bucketMin = v;
          if (v > bucketMax) bucketMax = v;
          bucketHasSample = true;
        }
        totalDurationMs = Math.max(totalDurationMs, (startSec + frames / sample.sampleRate) * 1000);
        if (currentBucket - lastEmitBucket >= emitIntervalBuckets) {
          lastEmitBucket = currentBucket;
          onProgress(Int8Array.from(buckets), totalDurationMs, false);
        }
      } finally {
        sample.close();
      }
    }
    if (bucketHasSample) flushBucket(currentBucket);
    if (!buckets.length) return false;
    onProgress(Int8Array.from(buckets), totalDurationMs, true);
    return true;
  } finally {
    signal.removeEventListener('abort', dispose);
    input.dispose();
  }
}

async function fallbackWebAudio(
  blob: Blob,
  signal: AbortSignal,
  onProgress: (peaks: Int8Array, durationMs: number, done: boolean) => void,
): Promise<void> {
  if (blob.size > MAX_FALLBACK_BYTES || typeof AudioContext === 'undefined') return;
  const ctx = new AudioContext();
  try {
    const buffer = await blob.arrayBuffer();
    signal.throwIfAborted();
    const decoded = await ctx.decodeAudioData(buffer);
    signal.throwIfAborted();
    const mono = new Float32Array(decoded.length);
    for (let ch = 0; ch < decoded.numberOfChannels; ch += 1) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < mono.length; i += 1) mono[i] += data[i] / decoded.numberOfChannels;
    }
    const peaks = await computePeaksInWorker(mono, decoded.sampleRate);
    signal.throwIfAborted();
    onProgress(peaks, decoded.duration * 1000, true);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function extractWaveformPeaks(
  source: File | string,
  signal: AbortSignal,
  onProgress: (peaks: Int8Array, durationMs: number, done: boolean) => void,
): Promise<void> {
  try {
    let blob: Blob;
    if (typeof source === 'string') {
      const response = await fetch(source, { signal });
      if (!response.ok) return;
      blob = await response.blob();
    } else {
      blob = source;
    }
    signal.throwIfAborted();
    const streamed = await streamWithMediabunny(blob, signal, onProgress).catch((err) => {
      if (signal.aborted) throw err;
      return false;
    });
    if (!streamed) {
      signal.throwIfAborted();
      await fallbackWebAudio(blob, signal, onProgress);
    }
  } catch {
    // Waveform is strictly progressive enhancement; silently ignore aborts or silent/unsupported codecs.
  }
}
