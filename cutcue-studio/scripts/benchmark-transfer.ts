import { performance } from 'node:perf_hooks';
import { transferByAudio } from '../src/audio-cut-alignment';
import {
  coarseFrameStepMs, findVisualSections, framesMatch, frameSignature, frameStepMs, refineVisualOffset,
  transferByImage, type FrameSignature,
} from '../src/visual-cut-alignment';
import { transferMediaSections } from '../src/media-section-transfer';
import type { Cue } from '../src/review';

interface BenchmarkRow {
  method: 'audio' | 'image';
  scenario: string;
  durationSec: number;
  outcome: string;
  sections: number;
  transferredRate: string;
  skippedReasons: string;
  medianErrMs: string;
  maxErrMs: string;
  elapsedMs: number;
  peakRssMiB: number;
}

const SAMPLE_RATE = 16_000;

function makeAudioClip(seconds: number, seed: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  for (let start = 0; start < samples.length; start += 1721) {
    const bins = Array.from({ length: 4 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return 6 + (seed % 137);
    });
    const end = Math.min(1721, samples.length - start);
    for (let i = 0; i < end; i += 1) {
      let amp = 0;
      for (let b = 0; b < 4; b += 1) amp += Math.sin((2 * Math.PI * i * bins[b]) / 512);
      samples[start + i] = 0.12 * Math.sin((Math.PI * i) / 1721) * amp;
    }
  }
  return samples;
}

function concatAudio(parts: Float32Array[]): Float32Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function addGainAndNoise(samples: Float32Array, gain: number, noiseAmp: number, seed: number): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = (((seed >>> 16) / 65536) * 2 - 1) * noiseAmp;
    out[i] = samples[i] * gain + noise;
  }
  return out;
}

function resampleSpeed(samples: Float32Array, speedFactor: number): Float32Array {
  const outLen = Math.floor(samples.length / speedFactor);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const pos = i * speedFactor;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    out[i] = (samples[idx] ?? 0) * (1 - frac) + (samples[idx + 1] ?? 0) * frac;
  }
  return out;
}

function makeSmoothFrames(count: number, seed: number, brightness = 0, noiseAmp = 0): FrameSignature[] {
  const base = Array.from({ length: 16 * 10 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return 40 + ((seed >>> 24) % 140) + brightness;
  });
  return Array.from({ length: count }, (_, f) => {
    const rgba = new Uint8ClampedArray(16 * 10 * 4);
    const phase = f * 0.22;
    for (let p = 0; p < 16 * 10; p += 1) {
      const x = p % 16;
      const y = Math.floor(p / 16);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const jitter = noiseAmp ? ((((seed >>> 16) & 0xff) / 255) * 2 - 1) * noiseAmp : 0;
      const val = Math.max(0, Math.min(255, Math.round(
        base[p] + 35 * Math.sin(x * 0.45 + phase) + 20 * Math.cos(y * 0.5 - phase * 0.7) + jitter,
      )));
      rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = val;
      rgba[p * 4 + 3] = 255;
    }
    return frameSignature(rgba);
  });
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function buildMultiCutAudioScenario(totalSec: number, sectionCount: number, reencode: boolean) {
  const sharedSec = Math.max(6, Math.floor((totalSec * 0.72) / sectionCount));
  const removedSec = Math.max(3, Math.floor((totalSec * 0.28) / Math.max(1, sectionCount - 1)));
  const insertedSec = Math.max(2, Math.floor(removedSec * 0.6));

  const srcParts: Float32Array[] = [];
  const dstParts: Float32Array[] = [];
  const cues: Cue[] = [];
  const expected = new Map<string, number>();

  let srcMs = 0;
  let dstMs = 0;
  let cueId = 0;

  for (let s = 0; s < sectionCount; s += 1) {
    const clip = makeAudioClip(sharedSec, 100 + s * 97);
    srcParts.push(clip);
    dstParts.push(reencode ? addGainAndNoise(clip, 0.72, 0.015, 500 + s) : clip);
    const offsetMs = dstMs - srcMs;
    const cueStart = srcMs + 1500;
    const cueEnd = srcMs + Math.min(sharedSec * 1000 - 1500, 3200);
    if (cueEnd > cueStart + 400) {
      const id = `c-${cueId++}`;
      cues.push({ id, startMs: cueStart, endMs: cueEnd, text: `Section ${s + 1} cue` });
      expected.set(id, cueStart + offsetMs);
    }
    srcMs += sharedSec * 1000;
    dstMs += sharedSec * 1000;

    if (s < sectionCount - 1) {
      const removed = makeAudioClip(removedSec, 900 + s * 53);
      srcParts.push(removed);
      const removedCueStart = srcMs + Math.floor((removedSec * 1000) / 3);
      cues.push({
        id: `rm-${cueId++}`,
        startMs: removedCueStart,
        endMs: removedCueStart + 800,
        text: `Removed between ${s + 1} and ${s + 2}`,
      });
      srcMs += removedSec * 1000;

      const inserted = makeAudioClip(insertedSec, 1500 + s * 41);
      dstParts.push(inserted);
      dstMs += insertedSec * 1000;
    }
  }

  return {
    source: concatAudio(srcParts),
    destination: concatAudio(dstParts),
    cues,
    expected,
    durationMs: dstMs,
  };
}

function buildMultiCutImageScenario(totalSec: number, sectionCount: number, reencode: boolean, cueInsetMs = 1500) {
  const framesPerSec = 1000 / frameStepMs;
  const sharedFrames = Math.max(24, Math.floor((totalSec * 0.72 * framesPerSec) / sectionCount));
  const removedFrames = Math.max(12, Math.floor((totalSec * 0.28 * framesPerSec) / Math.max(1, sectionCount - 1)));
  const insertedFrames = Math.max(8, Math.floor(removedFrames * 0.6));

  const srcFrames: FrameSignature[] = [];
  const dstFrames: FrameSignature[] = [];
  const cues: Cue[] = [];
  const expected = new Map<string, number>();

  let srcMs = 0;
  let dstMs = 0;
  let cueId = 0;

  for (let s = 0; s < sectionCount; s += 1) {
    const seed = 200 + s * 131;
    srcFrames.push(...makeSmoothFrames(sharedFrames, seed));
    dstFrames.push(...makeSmoothFrames(sharedFrames, seed, reencode ? (s % 2 === 0 ? 14 : -12) : 0, reencode ? 6 : 0));
    const offsetMs = dstMs - srcMs;
    const cueStart = srcMs + cueInsetMs;
    const cueEnd = srcMs + Math.min(sharedFrames * frameStepMs - cueInsetMs, cueInsetMs + 2000);
    if (cueEnd > cueStart + 400) {
      const id = `ic-${cueId++}`;
      cues.push({ id, startMs: cueStart, endMs: cueEnd, text: `Picture section ${s + 1}` });
      expected.set(id, cueStart + offsetMs);
    }
    srcMs += sharedFrames * frameStepMs;
    dstMs += sharedFrames * frameStepMs;

    if (s < sectionCount - 1) {
      srcFrames.push(...makeSmoothFrames(removedFrames, 900 + s * 61));
      const removedStart = srcMs + Math.floor((removedFrames * frameStepMs) / 3);
      cues.push({
        id: `irm-${cueId++}`,
        startMs: removedStart,
        endMs: removedStart + 800,
        text: `Removed scene ${s + 1}`,
      });
      srcMs += removedFrames * frameStepMs;

      dstFrames.push(...makeSmoothFrames(insertedFrames, 1700 + s * 37));
      dstMs += insertedFrames * frameStepMs;
    }
  }

  return { source: srcFrames, destination: dstFrames, cues, expected, durationMs: dstMs };
}

function runScenario(
  method: 'audio' | 'image',
  scenario: string,
  durationSec: number,
  expected: Map<string, number>,
  expectReject: boolean,
  exec: () => ReturnType<typeof transferByAudio>,
): BenchmarkRow {
  const start = performance.now();
  const result = exec();
  const elapsedMs = Math.round(performance.now() - start);
  const peakRssMiB = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;

  if ('reason' in result) {
    return {
      method,
      scenario,
      durationSec,
      outcome: expectReject ? `rejected (${result.reason}) ✓` : `rejected (${result.reason}) ✗`,
      sections: 0,
      transferredRate: `0/${expected.size}`,
      skippedReasons: '—',
      medianErrMs: '—',
      maxErrMs: '—',
      elapsedMs,
      peakRssMiB,
    };
  }

  const errors: number[] = [];
  let matchedExpected = 0;
  for (const cue of result.cues) {
    const exp = expected.get(cue.id);
    if (exp !== undefined) {
      matchedExpected += 1;
      errors.push(Math.abs(cue.startMs - exp));
    }
  }
  const reasonCounts = new Map<string, number>();
  for (const cue of result.unresolved) {
    reasonCounts.set(cue.reason, (reasonCounts.get(cue.reason) ?? 0) + 1);
  }
  const skippedReasons = reasonCounts.size
    ? [...reasonCounts.entries()].map(([reason, count]) => `${reason}:${count}`).join(', ')
    : 'none';

  return {
    method,
    scenario,
    durationSec,
    outcome: expectReject ? 'unexpected match ✗' : 'matched ✓',
    sections: result.sections.length,
    transferredRate: `${matchedExpected}/${expected.size}`,
    skippedReasons,
    medianErrMs: errors.length ? `${median(errors)} ms` : '—',
    maxErrMs: errors.length ? `${Math.max(...errors)} ms` : '—',
    elapsedMs,
    peakRssMiB,
  };
}

const rows: BenchmarkRow[] = [];

// Audio benchmarks
for (const [label, sec, sections, reencode] of [
  ['30s · 2 cuts', 30, 2, false],
  ['2m · 4 cuts + gain/noise', 120, 4, true],
  ['5m · 6 cuts', 300, 6, false],
  ['10m · 8 cuts (limit)', 600, 8, false],
] as const) {
  const s = buildMultiCutAudioScenario(sec, sections, reencode);
  rows.push(runScenario('audio', label, Math.round(s.durationMs / 1000), s.expected, false,
    () => transferByAudio(s.source, s.destination, s.cues, s.durationMs)));
}

// Audio silence + cut
{
  const a = makeAudioClip(10, 41);
  const silence = new Float32Array(6 * SAMPLE_RATE);
  const b = makeAudioClip(10, 83);
  const src = concatAudio([a, silence, b]);
  const dst = concatAudio([a, makeAudioClip(4, 19), b]);
  const cues: Cue[] = [
    { id: 's1', startMs: 2000, endMs: 4000, text: 'Before silence' },
    { id: 'sil', startMs: 12_000, endMs: 14_000, text: 'During silence' },
    { id: 's2', startMs: 20_000, endMs: 22_000, text: 'After silence' },
  ];
  const expected = new Map([['s1', 2000], ['s2', 18_000]]);
  rows.push(runScenario('audio', '30s · silence + cut', 24, expected, false,
    () => transferByAudio(src, dst, cues, 24_000)));
}

// Audio speed change (+0.5% PAL/clock drift)
{
  const src = makeAudioClip(30, 311);
  const dst = resampleSpeed(src, 1.005);
  const cues: Cue[] = [
    { id: 'sp1', startMs: 3000, endMs: 5000, text: 'Early cue' },
    { id: 'sp2', startMs: 22_000, endMs: 24_000, text: 'Late cue' },
  ];
  const expected = new Map([['sp1', Math.round(3000 / 1.005)], ['sp2', Math.round(22_000 / 1.005)]]);
  rows.push(runScenario('audio', '30s · +0.5% speed change', 30, expected, false,
    () => transferByAudio(src, dst, cues, Math.round((dst.length / SAMPLE_RATE) * 1000))));
}

// Audio repeated segment (ambiguous rejection)
{
  const seg = makeAudioClip(10, 505);
  const cues: Cue[] = [{ id: 'r1', startMs: 2000, endMs: 4000, text: 'Repeated' }];
  rows.push(runScenario('audio', '20s · repeated segment (reject)', 20, new Map(), true,
    () => transferByAudio(seg, concatAudio([seg, seg]), cues, 20_000)));
}

// Picture benchmarks (direct 250ms)
for (const [label, sec, sections, reencode] of [
  ['30s · 2 cuts + brightness', 30, 2, true],
  ['2m · 4 cuts + noise', 120, 4, true],
  ['5m · 6 cuts (direct 250ms, 1200f)', 300, 6, false],
] as const) {
  const s = buildMultiCutImageScenario(sec, sections, reencode);
  rows.push(runScenario('image', label, Math.round(s.durationMs / 1000), s.expected, false,
    () => transferByImage(s.source, s.destination, s.cues, s.durationMs)));
}

// Picture benchmarks (coarse 1000ms -> fine 250ms refinement + adaptive outward boundary walk)
for (const [label, sec, sections] of [
  ['5m · 6 cuts (coarse→fine + edge)', 300, 6],
  ['10m · 8 cuts (coarse→fine + edge)', 600, 8],
] as const) {
  const s = buildMultiCutImageScenario(sec, sections, true, 1500);
  const ratio = coarseFrameStepMs / frameStepMs;
  const coarseSrc = s.source.filter((_, i) => i % ratio === 0);
  const coarseDst = s.destination.filter((_, i) => i % ratio === 0);
  const srcDurationMs = s.source.length * frameStepMs;
  rows.push(runScenario('image', label, Math.round(s.durationMs / 1000), s.expected, false, () => {
    const coarse = findVisualSections(coarseSrc, coarseDst, s.durationMs, coarseFrameStepMs);
    if (!coarse.length) return { reason: 'few-anchors' };
    const pad = ratio;
    const refined: Array<{ source: { startMs: number; endMs: number }; offsetMs: number; anchors: number; evidence: Array<{ startMs: number; endMs: number }> }> = [];
    for (let index = 0; index < coarse.length; index += 1) {
      const section = coarse[index];
      const span = section.source.endMs - section.source.startMs;
      const center = section.source.startMs + Math.floor(span / 2);
      const startMs = Math.max(section.source.startMs, center - 3000);
      const startIdx = Math.round(startMs / frameStepMs);
      const dstStartIdx = startIdx + Math.round(section.offsetMs / frameStepMs) - pad;
      const srcWin = s.source.slice(startIdx, startIdx + 24);
      const dstWin = Array.from({ length: srcWin.length + 2 * pad }, (_, i) => s.destination[dstStartIdx + i] ?? null);
      const offsetMs = refineVisualOffset(srcWin, dstWin, pad, section.offsetMs, frameStepMs);

      const minStartMs = Math.max(0, -offsetMs, refined.at(-1)?.source.endMs ?? 0);
      const nextCoarseStart = coarse[index + 1]?.source.startMs ?? srcDurationMs;
      const maxEndMs = Math.min(srcDurationMs, s.durationMs - offsetMs, nextCoarseStart);
      const matchAt = (timeMs: number) => {
        const si = Math.round(timeMs / frameStepMs);
        const di = Math.round((timeMs + offsetMs) / frameStepMs);
        return framesMatch(s.source[si] ?? null, s.destination[di] ?? null);
      };
      const walk = (from: number, dir: -1 | 1, limit: number) => {
        let best = from;
        for (const step of [coarseFrameStepMs, frameStepMs]) {
          while (true) {
            const next = best + dir * step;
            if (dir === -1 ? next < limit : next > limit) break;
            if (!matchAt(next)) break;
            best = next;
          }
        }
        return best;
      };
      const expandedStart = walk(section.source.startMs, -1, minStartMs);
      const expandedEnd = walk(section.source.endMs, 1, maxEndMs);
      const spanOut = { startMs: Math.max(minStartMs, expandedStart), endMs: Math.min(maxEndMs, Math.max(expandedStart, expandedEnd)) };
      refined.push({ ...section, source: spanOut, offsetMs, evidence: [spanOut] });
    }
    return transferMediaSections(refined, s.cues);
  }));
}

// Picture static/frozen frames + cut
{
  const a = makeSmoothFrames(32, 71);
  const still = Array.from({ length: 24 }, () => a[0]);
  const b = makeSmoothFrames(32, 193);
  const src = [...a, ...still, ...b];
  const dst = [...a, ...makeSmoothFrames(12, 88), ...b];
  const cues: Cue[] = [
    { id: 'p1', startMs: 2000, endMs: 4000, text: 'Before freeze' },
    { id: 'pf', startMs: 10_000, endMs: 12_000, text: 'During freeze' },
    { id: 'p2', startMs: 16_000, endMs: 18_000, text: 'After freeze' },
  ];
  const expected = new Map([['p1', 2000], ['p2', 13_000]]);
  rows.push(runScenario('image', '22s · static scene + cut', 19, expected, false,
    () => transferByImage(src, dst, cues, dst.length * frameStepMs)));
}

// Picture repeated title card (reject)
{
  const seg = makeSmoothFrames(24, 99);
  const cues: Cue[] = [{ id: 'pr1', startMs: 1500, endMs: 3500, text: 'Repeated' }];
  rows.push(runScenario('image', '12s · repeated frames (reject)', 12, new Map(), true,
    () => transferByImage(seg, [...seg, ...seg], cues, 12_000)));
}

// Print Markdown summary table
console.log('| Method | Scenario | Duration | Outcome | Sections | Transferred | Skipped reasons | Median err | Max err | Time | RSS |');
console.log('| --- | --- | ---: | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |');
for (const r of rows) {
  console.log(`| ${r.method} | ${r.scenario} | ${r.durationSec}s | ${r.outcome} | ${r.sections} | ${r.transferredRate} | ${r.skippedReasons} | ${r.medianErrMs} | ${r.maxErrMs} | ${r.elapsedMs} ms | ${r.peakRssMiB} MiB |`);
}
