import type { Cue } from './review';
import { textAnchors } from './subtitle-comparison';

export interface TimeSpan {
  startMs: number;
  endMs: number;
}

export interface SyncSuggestion {
  offsetMs: number;
  scale: number;
  evidence:
    | { kind: 'text'; matching: number; total: number; medianErrorMs: number }
    | { kind: 'activity'; overlap: number };
}

export type SyncAnalysis =
  | { suggestion: SyncSuggestion }
  | { reason: 'insufficient' | 'ambiguous' | 'nonlinear' };

const inlierMs = 150;
const searchLimitMs = 60_000;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function mergeSpans(spans: TimeSpan[]) {
  const merged: TimeSpan[] = [];
  for (const span of [...spans].sort((a, b) => a.startMs - b.startMs)) {
    if (span.endMs <= span.startMs) continue;
    const latest = merged.at(-1);
    if (latest && span.startMs <= latest.endMs) latest.endMs = Math.max(latest.endMs, span.endMs);
    else merged.push({ startMs: span.startMs, endMs: span.endMs });
  }
  return merged;
}

function dialogueCues(cues: Cue[]) {
  return cues.filter(({ text }) => text.split('\n').some((line) =>
    line.trim() && !/^(?:\[[^\]]*\]|\([^)]*\)|[♪♫].*[♪♫]?)$/u.test(line.trim())));
}

function overlapAtShift(reference: TimeSpan[], target: TimeSpan[], shift: number) {
  let before = 0;
  let after = 0;
  let overlap = 0;
  while (before < reference.length && after < target.length) {
    const ref = reference[before];
    const sub = target[after];
    const shiftedEnd = sub.endMs + shift;
    overlap += Math.max(0, Math.min(ref.endMs, shiftedEnd) - Math.max(ref.startMs, sub.startMs + shift));
    if (ref.endMs <= shiftedEnd) before += 1;
    else after += 1;
  }
  return overlap;
}

// Adapted from ffsubsync's bounded speech-activity correlation (MIT, source de310ac6944b8260431a48ee741e7063cec49b0f).
// Score sparse intervals directly: ranking by shared active time gives the same ordering here as
// rewarding matches and penalizing the remaining active subtitle time at each fixed translation.
export function estimateActivityOffset(speech: TimeSpan[], subtitles: Cue[]): SyncAnalysis {
  const reference = mergeSpans(speech);
  const target = mergeSpans(dialogueCues(subtitles));
  if (reference.length < 3 || target.length < 3) return { reason: 'insufficient' };
  const activeTime = (spans: TimeSpan[]) => spans.reduce((total, span) => total + span.endMs - span.startMs, 0);
  const referenceMs = activeTime(reference);
  const targetMs = activeTime(target);
  if (Math.min(referenceMs, targetMs) < 1200) return { reason: 'insufficient' };

  const measure = (offsetMs: number) => ({ offsetMs, shared: overlapAtShift(reference, target, offsetMs) });
  const byScore = (a: ReturnType<typeof measure>, b: ReturnType<typeof measure>) =>
    b.shared - a.shared || Math.abs(a.offsetMs) - Math.abs(b.offsetMs);
  const coarse: Array<ReturnType<typeof measure>> = [];
  for (let offset = -searchLimitMs; offset <= searchLimitMs; offset += 200) coarse.push(measure(offset));
  coarse.sort(byScore);

  const peaks: number[] = [];
  for (const sample of coarse) {
    if (peaks.every((offset) => Math.abs(offset - sample.offsetMs) >= 600)) peaks.push(sample.offsetMs);
    if (peaks.length === 6) break;
  }
  const refined: Array<ReturnType<typeof measure>> = [];
  for (const peak of peaks) {
    for (let delta = -200; delta <= 200; delta += 20) {
      const offset = peak + delta;
      if (Math.abs(offset) <= searchLimitMs) refined.push(measure(offset));
    }
  }
  refined.sort(byScore);
  const best = refined[0];
  const alternative = refined.find((sample) => Math.abs(sample.offsetMs - best.offsetMs) >= 900);
  const overlap = 2 * best.shared / (referenceMs + targetMs);
  if (overlap < 0.42 || Math.abs(best.offsetMs) === searchLimitMs
    || (alternative && (best.shared - alternative.shared) / targetMs < 0.045)) {
    return { reason: 'ambiguous' };
  }
  return { suggestion: { offsetMs: best.offsetMs, scale: 1, evidence: { kind: 'activity', overlap } } };
}

export function estimateSubtitleSync(reference: Cue[], subtitles: Cue[]): SyncAnalysis {
  const baseline = dialogueCues(reference).sort((a, b) => a.startMs - b.startMs);
  const target = dialogueCues(subtitles).sort((a, b) => a.startMs - b.startMs);
  const points = textAnchors(baseline, target).map(([before, after]) => ({
    from: target[after].startMs,
    to: baseline[before].startMs,
  }));
  if (points.length < 3) return estimateActivityOffset(baseline, target);

  function fit(scale: number) {
    const offsetMs = Math.round(median(points.map(({ from, to }) => to - from * scale)));
    const errors = points.map(({ from, to }) => Math.abs(to - (from * scale + offsetMs)));
    const matching = errors.filter((error) => error <= inlierMs).length;
    const edge = Math.max(1, Math.floor(points.length / 3));
    const hasCoverage = median(errors.slice(0, edge)) <= inlierMs && median(errors.slice(-edge)) <= inlierMs;
    return { offsetMs, scale, matching, medianErrorMs: Math.round(median(errors)), hasCoverage };
  }

  const constant = fit(1);
  let best = constant;
  const span = points[points.length - 1].from - points[0].from;
  if (points.length >= 4 && span >= 12_000) {
    const sample = points.filter((_, index) => index % Math.max(1, Math.ceil(points.length / 24)) === 0);
    if (sample.at(-1) !== points.at(-1)) sample.push(points[points.length - 1]);
    const slopes: number[] = [];
    for (const [index, first] of sample.entries()) {
      for (const second of sample.slice(index + 1)) {
        if (second.from - first.from >= span / 4) slopes.push((second.to - first.to) / (second.from - first.from));
      }
    }
    const scale = median(slopes);
    if (scale >= 0.9 && scale <= 1.1 && Math.abs(scale - 1) * span >= 140) {
      const drifting = fit(scale);
      if (drifting.hasCoverage && drifting.matching >= constant.matching
        && drifting.medianErrorMs + 30 < constant.medianErrorMs) best = drifting;
    }
  }

  if (!best.hasCoverage || best.matching / points.length < 0.75) return { reason: 'nonlinear' };
  return {
    suggestion: {
      offsetMs: best.offsetMs,
      scale: best.scale,
      evidence: { kind: 'text', matching: best.matching, total: points.length, medianErrorMs: best.medianErrorMs },
    },
  };
}

export function retimeCues(cues: Cue[], suggestion: SyncSuggestion, durationMs?: number) {
  const limit = durationMs && durationMs > 0 ? durationMs : Infinity;
  const synced: Cue[] = [];
  let omitted = 0;
  for (const cue of cues) {
    const startMs = Math.max(0, Math.round(cue.startMs * suggestion.scale + suggestion.offsetMs));
    const endMs = Math.min(limit, Math.round(cue.endMs * suggestion.scale + suggestion.offsetMs));
    if (endMs <= startMs) omitted += 1;
    else synced.push({ ...cue, startMs, endMs });
  }
  return { cues: synced, omitted };
}

