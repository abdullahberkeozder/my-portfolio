import type { UnresolvedCue } from './cut-alignment';
import type { TimeSpan } from './subtitle-sync';

export interface AudioSection {
  source: TimeSpan;
  offsetMs: number;
  anchors: number;
  evidence: TimeSpan[];
}

// Compare a sparse set of PCM samples, while testing each possible lag at
// the decoder's full 16 kHz resolution.
const samplesPerMs = 16;
const stride = 8;
const searchSamples = 24 * samplesPerMs;
const blockSamples = 100 * samplesPerMs;
const quietPower = 0.0015 ** 2;
const minCorrelation = 0.88;
const maxAnchorDistanceMs = 12_000;
const offsetToleranceMs = 16;

function compare(source: Float32Array, target: Float32Array, start: number, end: number, lag: number) {
  if (start + lag < 0 || end + lag > target.length) return null;
  let a = 0, b = 0, aa = 0, bb = 0, ab = 0;
  for (let i = start; i < end; i += stride) {
    const x = source[i], y = target[i + lag];
    a += x;
    b += y;
    aa += x * x;
    bb += y * y;
    ab += x * y;
  }
  const count = Math.ceil((end - start) / stride);
  const sourcePower = aa - a * a / count;
  const targetPower = bb - b * b / count;
  const bothQuiet = Math.max(sourcePower, targetPower) <= quietPower * count;
  const correlation = (ab - a * b / count) / Math.sqrt(sourcePower * targetPower);
  return { bothQuiet, correlation, sourcePower };
}

function confirmsCue(source: Float32Array, target: Float32Array, cue: UnresolvedCue, offsetMs: number) {
  const from = Math.round(cue.startMs * samplesPerMs);
  const to = Math.round(cue.endMs * samplesPerMs);
  if (from < 0 || to > source.length || to - from < 32 * samplesPerMs) return false;

  // Choose the strongest part of this cue to find one lag, then require that
  // same alignment throughout the cue so a cut through a line cannot be filled.
  let probe = from;
  let strength = 0;
  for (let start = from; start < to; start += blockSamples) {
    const end = Math.min(start + blockSamples, to);
    const power = compare(source, source, start, end, 0)!.sourcePower;
    if (power > strength) {
      probe = start;
      strength = power;
    }
  }
  const initialLag = offsetMs * samplesPerMs;
  let lag: number | undefined;
  let bestCorrelation = minCorrelation;
  for (let trial = initialLag - searchSamples; trial <= initialLag + searchSamples; trial += 1) {
    const score = compare(source, target, probe, Math.min(probe + blockSamples, to), trial);
    if (score && !score.bothQuiet && score.correlation > bestCorrelation) {
      bestCorrelation = score.correlation;
      lag = trial;
    }
  }
  if (lag === undefined) return false;

  let audible = 0;
  for (let start = from; start < to; start += blockSamples) {
    const end = Math.min(start + blockSamples, to);
    const score = compare(source, target, start, end, lag);
    if (!score) return false;
    if (score.bothQuiet) continue;
    if (!(score.correlation >= minCorrelation)) return false;
    audible += end - start;
  }
  return audible >= Math.min(120 * samplesPerMs, to - from);
}

function mergeEvidence(spans: TimeSpan[]) {
  const merged: TimeSpan[] = [];
  for (const span of spans.sort((a, b) => a.startMs - b.startMs)) {
    const previous = merged.at(-1);
    if (previous && span.startMs <= previous.endMs) {
      previous.endMs = Math.max(previous.endMs, span.endMs);
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

export function recoverAudioSections(
  source: Float32Array, target: Float32Array, durationMs: number,
  anchors: AudioSection[], unresolved: UnresolvedCue[],
): AudioSection[] {
  if (!unresolved.length) return anchors;
  let sections = anchors;
  for (const cue of unresolved) {
    const { startMs, endMs } = cue;
    const nearby = anchors.map(({ source, offsetMs }) => ({
      offsetMs, distance: Math.max(0, startMs - source.endMs, source.startMs - endMs),
    })).filter(({ offsetMs, distance }) =>
      distance <= maxAnchorDistanceMs && startMs + offsetMs >= 0 && endMs + offsetMs <= durationMs)
      .sort((a, b) => a.distance - b.distance);
    const offsets = [...new Set(nearby.map(({ offsetMs }) => offsetMs))];
    const supported = offsets.filter((offsetMs) => confirmsCue(source, target, cue, offsetMs));
    if (!supported.length || supported.some((offsetMs) => Math.abs(offsetMs - supported[0]) > offsetToleranceMs)) continue;

    const offsetMs = supported[0];
    const sourceSpan = { startMs, endMs };
    const adjacent = sections.filter((section) =>
      Math.abs(section.offsetMs - offsetMs) <= offsetToleranceMs
      && section.source.startMs <= endMs && section.source.endMs >= startMs);
    const merged = {
      source: {
        startMs: Math.min(startMs, ...adjacent.map((section) => section.source.startMs)),
        endMs: Math.max(endMs, ...adjacent.map((section) => section.source.endMs)),
      },
      offsetMs,
      anchors: adjacent.reduce((total, section) => total + section.anchors, 1),
      evidence: mergeEvidence([sourceSpan, ...adjacent.flatMap((section) => section.evidence)]),
    };
    const others = sections.filter((section) => !adjacent.includes(section));
    const overlaps = (start: number, end: number, otherStart: number, otherEnd: number) =>
      start < otherEnd && otherStart < end;
    if (merged.source.startMs + offsetMs < 0 || merged.source.endMs + offsetMs > durationMs
      || others.some((section) => overlaps(merged.source.startMs, merged.source.endMs, section.source.startMs, section.source.endMs)
      || overlaps(merged.source.startMs + offsetMs, merged.source.endMs + offsetMs,
        section.source.startMs + section.offsetMs, section.source.endMs + section.offsetMs))) continue;
    sections = [...others, merged];
  }
  return sections;
}
