import type { Cue } from './review';
import type { CutAlignment } from './cut-alignment';
import { transferMediaSections } from './media-section-transfer';

const fftSize = 512;
const hop = 256;
const hopMs = 16; // The shared media decoder returns 16 kHz mono.
const windowFrames = 64;
const taper = Float32Array.from({ length: fftSize }, (_, i) => (1 - Math.cos(2 * Math.PI * i / fftSize)) / 2);
const cosine = Float32Array.from({ length: fftSize / 2 }, (_, i) => Math.cos(-2 * Math.PI * i / fftSize));
const sine = Float32Array.from(cosine, (_, i) => Math.sin(-2 * Math.PI * i / fftSize));
const reversed = Array.from(taper, (_, i) => {
  let result = 0;
  for (let bit = 1; bit < fftSize; bit *= 2) result = (result << 1) | Number(Boolean(i & bit));
  return result;
});

function peaks(samples: Float32Array) {
  const frames: number[][] = [];
  const real = new Float32Array(fftSize);
  const imaginary = new Float32Array(fftSize);
  for (let start = 0; start + fftSize <= samples.length; start += hop) {
    for (let i = 0; i < fftSize; i += 1) real[reversed[i]] = samples[start + i] * taper[i];
    imaginary.fill(0);
    for (let width = 2; width <= fftSize; width *= 2) {
      for (let base = 0; base < fftSize; base += width) {
        for (let i = 0; i < width / 2; i += 1) {
          const left = base + i;
          const right = left + width / 2;
          const twiddle = i * fftSize / width;
          const r = cosine[twiddle] * real[right] - sine[twiddle] * imaginary[right];
          const im = sine[twiddle] * real[right] + cosine[twiddle] * imaginary[right];
          real[right] = real[left] - r;
          imaginary[right] = imaginary[left] - im;
          real[left] += r;
          imaginary[left] += im;
        }
      }
    }
    // Use narrow-band peaks below 5 kHz. Ignore quiet and low-frequency bins.
    for (let i = 3; i <= 160; i += 1) real[i] = real[i] ** 2 + imaginary[i] ** 2;
    const candidates: number[] = [];
    for (let i = 4; i < 160; i += 1) {
      if (real[i] > 0.04 && real[i] > real[i - 1] && real[i] >= real[i + 1]) candidates.push(i);
    }
    candidates.sort((a, b) => real[b] - real[a]);
    frames.push(candidates.slice(0, 4).filter((bin) => real[bin] >= real[candidates[0]] * 0.02));
  }
  return frames;
}

// A spectral fingerprint pairs two frequency peaks with their time distance.
// The index keeps occurrence times so the same recording can have several shifts.
function visitHashes(frames: number[][], frame: number, visit: (key: number) => void) {
  for (const distance of [4, 9, 15]) {
    for (const first of frames[frame]) {
      for (const second of frames[frame + distance] ?? []) visit(distance * 65_536 + first * 256 + second);
    }
  }
}

interface MatchWindow {
  offset: number;
  first: number;
  last: number;
}

function matchWindows(source: number[][], destination: number[][]) {
  const index = new Map<number, number[]>();
  for (let frame = 0; frame < destination.length - 4; frame += 1) {
    visitHashes(destination, frame, (key) => {
      const times = index.get(key);
      if (!times) index.set(key, [frame]);
      else if (times.length < 25 && times.at(-1) !== frame) times.push(frame);
    });
  }
  const matches: MatchWindow[] = [];
  for (let base = 0; base < source.length - 4; base += windowFrames) {
    const votes = new Map<number, { score: number; count: number; lastBlock: number; first: number; last: number }>();
    for (let frame = base; frame < Math.min(source.length - 4, base + windowFrames); frame += 1) {
      const block = Math.floor(frame / 4);
      visitHashes(source, frame, (key) => {
        const times = index.get(key);
        if (!times || times.length >= 25) return;
        const weight = 1 / times.length;
        for (const time of times) {
          const offset = time - frame;
          const entry = votes.get(offset);
          if (!entry) votes.set(offset, { score: weight, count: 1, lastBlock: block, first: frame, last: frame });
          else {
            entry.score += weight;
            if (entry.lastBlock !== block) entry.count += 1;
            entry.lastBlock = block;
            entry.last = frame;
          }
        }
      });
    }
    const ranked = [...votes].map(([offset, vote]) => ({
      offset,
      vote,
      // A fractional-frame shift can split support between neighboring offsets.
      score: vote.score + (votes.get(offset - 1)?.score ?? 0) + (votes.get(offset + 1)?.score ?? 0),
    })).sort((a, b) => b.score - a.score || b.vote.score - a.vote.score);
    const best = ranked[0];
    if (!best) continue;
    const { offset, vote } = best;
    const competitor = ranked.find((candidate) => Math.abs(candidate.offset - offset) > 6);
    if (vote.count < 7 || vote.score < 5 || (competitor && competitor.score >= best.score * 0.72)) continue;
    if (vote.last - vote.first < 32) continue;
    matches.push({ offset, first: vote.first, last: vote.last });
  }
  return matches;
}

export function transferByAudio(source: Float32Array, destination: Float32Array, original: Cue[], durationMs: number): CutAlignment {
  const matches = matchWindows(peaks(source), peaks(destination));
  const groups: MatchWindow[][] = [];
  for (const match of matches) {
    const group = groups.at(-1);
    const previous = group?.at(-1);
    // Consecutive accepted windows may bracket a short pause in dialogue.
    if (previous && group && match.first - previous.last <= 280
      && Math.abs(group[0].offset - match.offset) <= 4) group.push(match);
    else groups.push([match]);
  }
  const candidates = groups.flatMap((group) => {
    const offsets = group.map(({ offset }) => offset).sort((a, b) => a - b);
    const offsetMs = offsets[Math.floor(offsets.length / 2)] * hopMs;
    const startMs = Math.max(0, -offsetMs, group[0].first * hopMs);
    const endMs = Math.min(durationMs - offsetMs, group[group.length - 1].last * hopMs);
    if (group.length < 2 || endMs - startMs < 1450) return [];
    return [{
      source: { startMs, endMs }, offsetMs, anchors: group.length,
      evidence: group.map(({ first, last }) => ({ startMs: first * hopMs, endMs: last * hopMs })),
    }];
  });
  return transferMediaSections(candidates, original);
}
