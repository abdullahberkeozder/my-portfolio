import { AudioSampleSink, BlobSource, Input, MATROSKA, MP4, QTFF, WEBM } from 'mediabunny';
import { extractAudioPeaks } from './audio-cut-alignment';

const outputRate = 16_000;
const blockSeconds = 8;
const paddingSeconds = 0.02;

function downmixToMono(
  sample: { numberOfChannels: number; numberOfFrames: number; copyTo: (dst: Float32Array, opts: { planeIndex: number; format: 'f32-planar' }) => void },
  channel: Float32Array,
  values: Float32Array,
) {
  values.fill(0);
  const channels = sample.numberOfChannels;
  if (channels === 6) {
    // 5.1 layout (L, R, C, LFE, Ls, Rs): weight dialogue-bearing front channels to avoid burying speech.
    const weights = [0.25, 0.25, 0.5, 0, 0, 0];
    for (let plane = 0; plane < 3; plane += 1) {
      const weight = weights[plane];
      sample.copyTo(channel, { planeIndex: plane, format: 'f32-planar' });
      for (let i = 0; i < values.length; i += 1) values[i] += channel[i] * weight;
    }
    return;
  }
  for (let plane = 0; plane < channels; plane += 1) {
    sample.copyTo(channel, { planeIndex: plane, format: 'f32-planar' });
    for (let i = 0; i < values.length; i += 1) values[i] += channel[i] / channels;
  }
}

// Keep a small amount of neighboring PCM on both sides for the resampling filter.
async function resample(block: Float32Array, rate: number, frames: number) {
  const length = Math.ceil(block.length * outputRate / rate);
  const offline = new OfflineAudioContext(1, length, outputRate);
  const buffer = offline.createBuffer(1, block.length, rate);
  buffer.getChannelData(0).set(block);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  const output = (await offline.startRendering()).getChannelData(0);
  const padding = paddingSeconds * outputRate;
  return output.subarray(padding, padding + Math.ceil(frames * outputRate / rate));
}

export async function decodeChunkedMono(
  file: File, signal: AbortSignal, maxMs: number, limitMessage: string, onDecode: () => void,
): Promise<Float32Array | null> {
  signal.throwIfAborted();
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !await track.canDecode()) return null;
    const rate = await track.getSampleRate();
    // A whole output sample must line up with a whole input sample at the overlap edge.
    const padding = rate * paddingSeconds;
    if (!Number.isInteger(padding) || padding <= 0) return null;
    onDecode();
    const blockFrames = rate * blockSeconds;
    const block = new Float32Array(blockFrames + 2 * padding);
    const output = new Float32Array(Math.ceil((maxMs + 100) / 1000 * outputRate));
    const maxFrames = Math.floor((maxMs + 100) / 1000 * rate);
    let blockStart = 0;
    let nextFrame: number | undefined;
    let writtenEnd = 0;
    let channel = new Float32Array(0);
    let mono = new Float32Array(0);

    const flush = async (frames: number) => {
      signal.throwIfAborted();
      const chunk = await resample(block.subarray(0, frames + 2 * padding), rate, frames);
      signal.throwIfAborted();
      output.set(chunk, blockStart / rate * outputRate);
      block.copyWithin(0, blockFrames);
      block.fill(0, 2 * padding);
      blockStart += blockFrames;
    };

    for await (const sample of new AudioSampleSink(track).samples()) {
      try {
        signal.throwIfAborted();
        if (sample.sampleRate !== rate) return null;
        const timestamp = Math.round(sample.timestamp * rate);
        // Container timestamps can be rounded to milliseconds. Preserve continuous PCM in that case.
        const start = nextFrame !== undefined && Math.abs(timestamp - nextFrame) <= rate / 1000
          ? nextFrame : timestamp;
        const end = start + sample.numberOfFrames;
        nextFrame = end;
        if (end <= 0) continue;
        if (end > maxFrames) throw new RangeError(limitMessage);

        if (mono.length < sample.numberOfFrames) {
          mono = new Float32Array(sample.numberOfFrames);
          channel = new Float32Array(sample.numberOfFrames);
        }
        const values = mono.subarray(0, sample.numberOfFrames);
        downmixToMono(sample, channel, values);

        let frame = Math.max(0, start, writtenEnd);
        while (frame < end) {
          const blockEnd = blockStart + blockFrames + padding;
          const copyEnd = Math.min(end, blockEnd);
          if (frame < copyEnd) {
            block.set(values.subarray(frame - start, copyEnd - start), frame - blockStart + padding);
            frame = copyEnd;
          }
          if (frame >= blockEnd) await flush(blockFrames);
        }
        writtenEnd = Math.max(writtenEnd, end);
      } finally {
        sample.close();
      }
    }
    if (!writtenEnd) return null;
    while (blockStart < writtenEnd) await flush(Math.min(blockFrames, writtenEnd - blockStart));
    return output.subarray(0, Math.ceil(writtenEnd * outputRate / rate));
  } finally {
    signal.removeEventListener('abort', dispose);
    input.dispose();
  }
}

export async function streamAudioPeaks(
  file: File,
  signal: AbortSignal,
  maxMs: number,
  limitMessage: string,
  onProgress: (secondsDone: number) => void,
): Promise<number[][] | null> {
  signal.throwIfAborted();
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const rate = await track.getSampleRate();
    const padding = rate * paddingSeconds;
    if (!Number.isInteger(padding) || padding <= 0) return null;

    const blockFrames = rate * blockSeconds;
    const block = new Float32Array(blockFrames + 2 * padding);
    const maxFrames = Math.floor((maxMs + 100) / 1000 * rate);
    const allPeaks: number[][] = [];
    // Retain 256 samples (one FFT hop) across blocks so spectral frames never break at 8 s boundaries.
    const hop = 256;
    let tail = new Float32Array(0);
    let blockStart = 0;
    let nextFrame: number | undefined;
    let writtenEnd = 0;
    let channel = new Float32Array(0);
    let mono = new Float32Array(0);

    const flush = async (frames: number) => {
      signal.throwIfAborted();
      const chunk = await resample(block.subarray(0, frames + 2 * padding), rate, frames);
      signal.throwIfAborted();
      const combined = new Float32Array(tail.length + chunk.length);
      combined.set(tail, 0);
      combined.set(chunk, tail.length);
      const blockPeaks = extractAudioPeaks(combined);
      for (let i = 0; i < blockPeaks.length; i += 1) allPeaks.push(blockPeaks[i]);
      const consumed = blockPeaks.length * hop;
      tail = combined.subarray(Math.min(combined.length, consumed)).slice();
      block.copyWithin(0, blockFrames);
      block.fill(0, 2 * padding);
      blockStart += blockFrames;
      onProgress(Math.round(blockStart / rate));
    };

    for await (const sample of new AudioSampleSink(track).samples()) {
      try {
        signal.throwIfAborted();
        if (sample.sampleRate !== rate) return null;
        const timestamp = Math.round(sample.timestamp * rate);
        const start = nextFrame !== undefined && Math.abs(timestamp - nextFrame) <= rate / 1000
          ? nextFrame : timestamp;
        const end = start + sample.numberOfFrames;
        nextFrame = end;
        if (end <= 0) continue;
        if (end > maxFrames) throw new RangeError(limitMessage);

        if (mono.length < sample.numberOfFrames) {
          mono = new Float32Array(sample.numberOfFrames);
          channel = new Float32Array(sample.numberOfFrames);
        }
        const values = mono.subarray(0, sample.numberOfFrames);
        downmixToMono(sample, channel, values);

        let frame = Math.max(0, start, writtenEnd);
        while (frame < end) {
          const blockEnd = blockStart + blockFrames + padding;
          const copyEnd = Math.min(end, blockEnd);
          if (frame < copyEnd) {
            block.set(values.subarray(frame - start, copyEnd - start), frame - blockStart + padding);
            frame = copyEnd;
          }
          if (frame >= blockEnd) await flush(blockFrames);
        }
        writtenEnd = Math.max(writtenEnd, end);
      } finally {
        sample.close();
      }
    }
    if (!writtenEnd) return null;
    while (blockStart < writtenEnd) await flush(Math.min(blockFrames, writtenEnd - blockStart));
    return allPeaks;
  } finally {
    signal.removeEventListener('abort', dispose);
    input.dispose();
  }
}
