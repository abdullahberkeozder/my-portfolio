import type { Cue } from './review';
import type { CutAlignment } from './cut-alignment';
import { transferMediaSections } from './media-section-transfer';
import { recoverAudioSections } from './audio-cue-recovery';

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

const bandEdges = [3, 6, 9, 13, 18, 25, 34, 46, 62, 84, 112, 138, 161];
const bandCount = bandEdges.length - 1;
const activeRmsFloor = 0.008;
const expandStepMs = 128;
const maxExpandMs = 1600;

function bandSpectrum(
  samples: Float32Array,
  sampleStart: number,
  real: Float32Array,
  imaginary: Float32Array,
  bands: Float32Array,
) {
  let energy = 0;
  for (let i = 0; i < fftSize; i += 1) {
    const sample = samples[sampleStart + i];
    energy += sample * sample;
    real[reversed[i]] = sample * taper[i];
  }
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
  for (let band = 0; band < bandCount; band += 1) {
    let power = 0;
    const from = bandEdges[band];
    const to = bandEdges[band + 1];
    for (let i = from; i < to; i += 1) power += real[i] ** 2 + imaginary[i] ** 2;
    bands[band] = Math.log1p((power / (to - from)) * 1000);
  }
  return Math.sqrt(energy / fftSize);
}

function spanSimilarity(
  source: Float32Array,
  destination: Float32Array,
  startFrame: number,
  endFrame: number,
  offsetFrames: number,
  real: Float32Array,
  imaginary: Float32Array,
  srcBands: Float32Array,
  dstBands: Float32Array,
) {
  let total = 0;
  let active = 0;
  let simSum = 0;
  for (let frame = startFrame; frame < endFrame; frame += 1) {
    const srcStart = frame * hop;
    const dstStart = (frame + offsetFrames) * hop;
    if (srcStart < 0 || dstStart < 0 || srcStart + fftSize > source.length || dstStart + fftSize > destination.length) {
      continue;
    }
    total += 1;
    const srcRms = bandSpectrum(source, srcStart, real, imaginary, srcBands);
    const dstRms = bandSpectrum(destination, dstStart, real, imaginary, dstBands);
    if (srcRms <= activeRmsFloor || dstRms <= activeRmsFloor) continue;
    let srcMean = 0;
    let dstMean = 0;
    for (let b = 0; b < bandCount; b += 1) {
      srcMean += srcBands[b];
      dstMean += dstBands[b];
    }
    srcMean /= bandCount;
    dstMean /= bandCount;
    let dot = 0;
    let srcNorm = 0;
    let dstNorm = 0;
    for (let b = 0; b < bandCount; b += 1) {
      const ds = srcBands[b] - srcMean;
      const dd = dstBands[b] - dstMean;
      dot += ds * dd;
      srcNorm += ds * ds;
      dstNorm += dd * dd;
    }
    if (srcNorm > 1e-6 && dstNorm > 1e-6) {
      simSum += dot / Math.sqrt(srcNorm * dstNorm);
      active += 1;
    }
  }
  return { total, active, similarity: active ? simSum / active : -1 };
}

function verifyAudioSpan(
  source: Float32Array,
  destination: Float32Array,
  startMs: number,
  endMs: number,
  offsetMs: number,
  minActive: number,
) {
  const startFrame = Math.floor(startMs / hopMs);
  const endFrame = Math.ceil(endMs / hopMs);
  const offsetFrames = Math.round(offsetMs / hopMs);
  if (endFrame <= startFrame || startFrame < 0) return false;
  const maxSrcFrame = Math.floor((source.length - fftSize) / hop);
  const maxDstFrame = Math.floor((destination.length - fftSize) / hop);
  if (endFrame - 1 > maxSrcFrame) return false;
  const real = new Float32Array(fftSize);
  const imaginary = new Float32Array(fftSize);
  const srcBands = new Float32Array(bandCount);
  const dstBands = new Float32Array(bandCount);
  let best = { total: 0, active: 0, similarity: -1 };
  let bestOffset = offsetFrames;
  for (const delta of [0, -1, 1]) {
    const candidateOffset = offsetFrames + delta;
    if (startFrame + candidateOffset < 0 || endFrame - 1 + candidateOffset > maxDstFrame) continue;
    const score = spanSimilarity(source, destination, startFrame, endFrame, candidateOffset, real, imaginary, srcBands, dstBands);
    if (score.similarity > best.similarity) {
      best = score;
      bestOffset = candidateOffset;
    }
  }
  if (best.total === 0 || best.active < minActive || best.active < Math.ceil(best.total * 0.4)) return false;
  if (best.similarity < 0.72) return false;
  const controlCandidates = [bestOffset + 48, bestOffset - 48, bestOffset + 24, bestOffset - 24];
  const controlOffset = controlCandidates.find(
    (candidate) => startFrame + candidate >= 0 && endFrame - 1 + candidate <= maxDstFrame,
  );
  if (controlOffset !== undefined) {
    const control = spanSimilarity(source, destination, startFrame, endFrame, controlOffset, real, imaginary, srcBands, dstBands);
    if (control.active >= minActive && best.similarity < 0.88 && best.similarity - control.similarity < 0.12) {
      return false;
    }
  }
  return true;
}

interface AudioCandidate {
  source: { startMs: number; endMs: number };
  offsetMs: number;
  anchors: number;
  evidence: { startMs: number; endMs: number }[];
}

function expandAudioSectionBounds(
  source: Float32Array,
  destination: Float32Array,
  candidates: AudioCandidate[],
  durationMs: number,
) {
  const sourceDurationMs = Math.floor(source.length / 16);
  const bySource = [...candidates].sort((a, b) => a.source.startMs - b.source.startMs);
  const byDestination = [...candidates].sort((a, b) =>
    (a.source.startMs + a.offsetMs) - (b.source.startMs + b.offsetMs));
  for (let i = 0; i < bySource.length; i += 1) {
    const section = bySource[i];
    const destIdx = byDestination.indexOf(section);
    const prevDestEnd = destIdx > 0
      ? byDestination[destIdx - 1].source.endMs + byDestination[destIdx - 1].offsetMs : 0;
    const nextDestStart = destIdx >= 0 && destIdx < byDestination.length - 1
      ? byDestination[destIdx + 1].source.startMs + byDestination[destIdx + 1].offsetMs : durationMs;
    const minStart = Math.max(
      0,
      -section.offsetMs,
      prevDestEnd - section.offsetMs,
      i > 0 ? bySource[i - 1].source.endMs : 0,
    );
    const maxEnd = Math.min(
      sourceDurationMs,
      durationMs - section.offsetMs,
      nextDestStart - section.offsetMs,
      i < bySource.length - 1 ? bySource[i + 1].source.startMs : sourceDurationMs,
    );
    const startLimit = Math.max(minStart, section.source.startMs - maxExpandMs);
    while (section.source.startMs - expandStepMs >= startLimit) {
      const nextStart = section.source.startMs - expandStepMs;
      if (!verifyAudioSpan(source, destination, nextStart, section.source.startMs, section.offsetMs, 3)) break;
      section.evidence.push({ startMs: nextStart, endMs: section.source.startMs });
      section.source.startMs = nextStart;
    }
    const endLimit = Math.min(maxEnd, section.source.endMs + maxExpandMs);
    while (section.source.endMs + expandStepMs <= endLimit) {
      const nextEnd = section.source.endMs + expandStepMs;
      if (!verifyAudioSpan(source, destination, section.source.endMs, nextEnd, section.offsetMs, 3)) break;
      section.evidence.push({ startMs: section.source.endMs, endMs: nextEnd });
      section.source.endMs = nextEnd;
    }
  }
}

function verifyGapCues(
  source: Float32Array,
  destination: Float32Array,
  candidates: AudioCandidate[],
  original: Cue[],
) {
  for (const section of candidates) {
    for (const cue of original) {
      if (cue.startMs < section.source.startMs || cue.endMs > section.source.endMs) continue;
      const cueDuration = cue.endMs - cue.startMs;
      if (cueDuration <= 0) continue;
      const supportedMs = section.evidence.reduce((total, { startMs, endMs }) =>
        total + Math.max(0, Math.min(cue.endMs, endMs) - Math.max(cue.startMs, startMs)), 0);
      if (supportedMs >= cueDuration / 2) continue;
      const chunkCount = cueDuration <= 600 ? 2 : Math.ceil(cueDuration / 300);
      const chunkMs = cueDuration / chunkCount;
      let allVerified = true;
      for (let i = 0; i < chunkCount; i += 1) {
        const chunkStart = cue.startMs + i * chunkMs;
        const chunkEnd = i === chunkCount - 1 ? cue.endMs : cue.startMs + (i + 1) * chunkMs;
        const minActive = Math.min(3, Math.max(2, Math.floor((chunkEnd - chunkStart) / (hopMs * 3))));
        if (!verifyAudioSpan(source, destination, chunkStart, chunkEnd, section.offsetMs, minActive)) {
          allVerified = false;
          break;
        }
      }
      if (allVerified) section.evidence.push({ startMs: cue.startMs, endMs: cue.endMs });
    }
  }
}

export function extractAudioPeaks(samples: Float32Array): number[][] {
  return peaks(samples);
}

export function transferByAudioPeaks(
  sourcePeaks: number[][],
  destinationPeaks: number[][],
  original: Cue[],
  durationMs: number,
): CutAlignment {
  const matches = matchWindows(sourcePeaks, destinationPeaks);
  const groups: MatchWindow[][] = [];
  for (const match of matches) {
    const group = groups.at(-1);
    const previous = group?.at(-1);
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
  if (candidates.length) {
    expandAudioSectionBounds(source, destination, candidates, durationMs);
    verifyGapCues(source, destination, candidates, original);
  }
  const initial = transferMediaSections(candidates, original);
  if ('reason' in initial || !initial.unresolved.length) return initial;
  const accepted = new Set(initial.sections.map((section) => section.source));
  const refined = recoverAudioSections(source, destination, durationMs,
    candidates.filter((section) => accepted.has(section.source)), initial.unresolved);
  return transferMediaSections(refined, original);
}
