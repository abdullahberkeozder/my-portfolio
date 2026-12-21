import type { Cue } from './review';
import { uniqueTexts } from './subtitle-comparison';
import type { TimeSpan } from './subtitle-sync';

export type UnresolvedCueReason =
  | 'outside-matched-sections'
  | 'crosses-section-boundary'
  | 'insufficient-evidence'
  | 'no-reliable-anchor'
  | 'outside-destination-duration';

export interface UnresolvedCue extends Cue {
  reason: UnresolvedCueReason;
}

export interface CutSection {
  source: TimeSpan;
  destination: TimeSpan;
  offsetMs: number;
  anchors: number;
  previewMs: number | null;
}

export interface CutBoundary {
  source: TimeSpan;
  destination: TimeSpan;
  deltaMs: number;
}

export type CutAlignment =
  | { reason: 'few-anchors' | 'no-cut' | 'unstable' }
  | {
    sections: CutSection[];
    boundaries: CutBoundary[];
    cues: Cue[];
    unresolved: UnresolvedCue[];
    unmatchedReference: Cue[];
  };

interface Anchor {
  sourceIndex: number;
  referenceIndex: number;
  offsetMs: number;
}

const anchorToleranceMs = 200;
const cutThresholdMs = 700;
const byStart = (a: Cue, b: Cue) => a.startMs - b.startMs;

function orderedAnchors(reference: Cue[], source: Cue[]) {
  const referenceKeys = new Map<string, number>();
  uniqueTexts(reference).forEach((key, index) => {
    if (key !== null) referenceKeys.set(key, index);
  });
  const matches: Anchor[] = [];
  uniqueTexts(source).forEach((key, sourceIndex) => {
    const referenceIndex = key === null ? undefined : referenceKeys.get(key);
    if (referenceIndex === undefined) return;
    matches.push({ sourceIndex, referenceIndex, offsetMs: reference[referenceIndex].startMs - source[sourceIndex].startMs });
  });

  // Keep the longest increasing sequence of reference positions. The tails and
  // predecessor links avoid a quadratic scan even with long inserted scenes.
  const tails: number[] = [];
  const previous: number[] = [];
  for (const [index, match] of matches.entries()) {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (matches[tails[mid]].referenceIndex < match.referenceIndex) low = mid + 1;
      else high = mid;
    }
    previous[index] = tails[low - 1] ?? -1;
    tails[low] = index;
  }
  const anchors: Anchor[] = [];
  for (let index = tails.at(-1) ?? -1; index >= 0; index = previous[index]) {
    anchors.push(matches[index]);
  }
  return anchors.reverse();
}

function medianOffset(anchors: Anchor[]) {
  const offsets = anchors.map(({ offsetMs }) => offsetMs).sort((a, b) => a - b);
  const middle = offsets.length >> 1;
  return Math.round((offsets[middle] + offsets[Math.floor((offsets.length - 1) / 2)]) / 2);
}

function boundaryWindow(before: TimeSpan, after: TimeSpan): TimeSpan {
  return {
    startMs: before.endMs > after.startMs ? before.startMs : before.endMs,
    endMs: after.startMs,
  };
}

export function alignSubtitleCuts(baseline: Cue[], original: Cue[], durationMs: number): CutAlignment {
  const reference = [...baseline].sort(byStart);
  const source = [...original].sort(byStart);
  const anchors = orderedAnchors(reference, source);
  if (anchors.length < 4) return { reason: 'few-anchors' };

  // Adapted from Sushi's detect_groups (MIT, Victor Efimov, 2014–2017).
  // Require two agreeing text anchors on each side before accepting a jump.
  const breaks: number[] = [];
  for (let index = 2; index <= anchors.length - 2; index += 1) {
    const [a, b, c, d] = anchors.slice(index - 2, index + 2).map(({ offsetMs }) => offsetMs);
    if (Math.abs(a - b) <= anchorToleranceMs && Math.abs(c - d) <= anchorToleranceMs
      && Math.abs((c + d - a - b) / 2) >= cutThresholdMs) breaks.push(index);
  }
  if (!breaks.length) return { reason: 'no-cut' };

  // When one ordinary rate change explains every anchor, a large gap in dialogue
  // can look like a step. Leave this case to the existing drift analysis.
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  const origin = source[first.sourceIndex].startMs;
  const elapsed = source[last.sourceIndex].startMs - origin;
  const rateChange = (last.offsetMs - first.offsetMs) / elapsed;
  if (Math.abs(rateChange) <= 0.1 && anchors.every(({ sourceIndex, offsetMs }) =>
    Math.abs(offsetMs - first.offsetMs - rateChange * (source[sourceIndex].startMs - origin)) <= anchorToleranceMs)) {
    return { reason: 'no-cut' };
  }

  const sections: CutSection[] = [];
  const boundaries: CutBoundary[] = [];
  const cues: Cue[] = [];
  const usedSource = new Set<number>();
  const usedReference = new Set<number>();
  const unresolvedReasons = new Map<number, UnresolvedCueReason>();
  const starts = [0, ...breaks];
  let previousEndMs = 0;
  for (const [index, start] of starts.entries()) {
    const end = starts[index + 1] ?? anchors.length;
    const group = anchors.slice(start, end);
    const offsetMs = medianOffset(group);
    const reliable = group.filter((point) => Math.abs(point.offsetMs - offsetMs) <= anchorToleranceMs);
    if (reliable.length < Math.max(2, Math.ceil(group.length * 0.8))
      || reliable[0] !== anchors[start] || reliable.at(-1) !== anchors[end - 1]) return { reason: 'unstable' };

    const left = group[0];
    const right = group[group.length - 1];
    const next = anchors[end];
    const section: CutSection = {
      source: { startMs: source[left.sourceIndex].startMs, endMs: source[right.sourceIndex].endMs },
      destination: { startMs: reference[left.referenceIndex].startMs, endMs: reference[right.referenceIndex].endMs },
      offsetMs,
      anchors: reliable.length,
      previewMs: null,
    };
    const previous = sections.at(-1);
    if (previous) {
      const before = anchors[start - 1];
      const deltaMs = section.offsetMs - previous.offsetMs;
      if (Math.abs(deltaMs) < cutThresholdMs) return { reason: 'unstable' };
      boundaries.push({
        source: boundaryWindow(source[before.sourceIndex], source[left.sourceIndex]),
        destination: boundaryWindow(reference[before.referenceIndex], reference[left.referenceIndex]),
        deltaMs,
      });
    }
    sections.push(section);
    let sectionEndMs = previousEndMs;
    for (const { sourceIndex, referenceIndex } of reliable) {
      usedReference.add(referenceIndex);
      const cue = source[sourceIndex];
      const startMs = cue.startMs + offsetMs;
      const endMs = cue.endMs + offsetMs;
      if (startMs < 0 || endMs > durationMs || endMs <= startMs) {
        unresolvedReasons.set(sourceIndex, 'outside-destination-duration');
        continue;
      }
      if (startMs < previousEndMs
        || (next && (cue.endMs > source[next.sourceIndex].startMs
          || endMs > reference[next.referenceIndex].startMs))) {
        unresolvedReasons.set(sourceIndex, 'crosses-section-boundary');
        continue;
      }
      section.previewMs ??= startMs;
      sectionEndMs = Math.max(sectionEndMs, endMs);
      usedSource.add(sourceIndex);
      cues.push({ ...cue, startMs, endMs });
    }
    previousEndMs = sectionEndMs;
  }
  if (sections.some(({ previewMs }) => previewMs === null)) return { reason: 'unstable' };
  return {
    sections,
    boundaries,
    cues: cues.sort(byStart),
    unresolved: source
      .map((cue, index) => (usedSource.has(index)
        ? null
        : { ...cue, reason: unresolvedReasons.get(index) ?? 'no-reliable-anchor' }))
      .filter((cue): cue is UnresolvedCue => cue !== null),
    unmatchedReference: reference.filter((_, index) => !usedReference.has(index)),
  };
}
