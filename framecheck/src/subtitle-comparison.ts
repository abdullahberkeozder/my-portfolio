import { diffArrays, diffWordsWithSpace } from 'diff';
import type { ComparisonKind, Cue } from './review';

export interface ComparisonRow {
  baseline: Cue[];
  revision: Cue[];
  kind: ComparisonKind;
  startDeltaMs: number | null;
  endDeltaMs: number | null;
}

export const comparisonLabels: Record<ComparisonKind, string> = {
  unchanged: 'Unchanged',
  text: 'Text changed',
  timing: 'Timing changed',
  'text-timing': 'Text and timing changed',
  added: 'Added',
  removed: 'Removed',
  regrouped: 'Segmentation changed',
};

const normalized = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim();

export function uniqueTexts(cues: Cue[]) {
  const keys = cues.map((cue) => normalized(cue.text));
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return keys.map((key) => key && counts.get(key) === 1 ? key : null);
}

export function textAnchors(baseline: Cue[], revision: Cue[]) {
  const aligned = diffArrays(uniqueTexts(baseline), uniqueTexts(revision), {
    comparator: (left, right) => left !== null && left === right,
    maxEditLength: 600,
  });
  const anchors: Array<[number, number]> = [];
  let before = 0;
  let after = 0;
  for (const change of aligned ?? []) {
    if (change.added) after += change.count;
    else if (change.removed) before += change.count;
    else for (let index = 0; index < change.count; index += 1) anchors.push([before++, after++]);
  }
  return anchors;
}

function endOf(cues: Cue[]) {
  return cues.reduce((end, cue) => Math.max(end, cue.endMs), 0);
}

function compareGroup(baseline: Cue[], revision: Cue[], toleranceMs: number): ComparisonRow {
  if (!baseline.length) return { baseline, revision, kind: 'added', startDeltaMs: null, endDeltaMs: null };
  if (!revision.length) return { baseline, revision, kind: 'removed', startDeltaMs: null, endDeltaMs: null };
  const startDeltaMs = revision[0].startMs - baseline[0].startMs;
  const endDeltaMs = endOf(revision) - endOf(baseline);
  const textChanged = baseline[0].text.normalize('NFC') !== revision[0].text.normalize('NFC');
  const timesChanged = Math.abs(startDeltaMs) > toleranceMs || Math.abs(endDeltaMs) > toleranceMs;
  let kind: ComparisonKind = 'unchanged';
  if (baseline.length > 1 || revision.length > 1) kind = 'regrouped';
  else if (textChanged && timesChanged) kind = 'text-timing';
  else if (textChanged) kind = 'text';
  else if (timesChanged) kind = 'timing';
  return { baseline, revision, kind, startDeltaMs, endDeltaMs };
}

// Adapted from srt-merger's compareSubtitles timecode grouping (MIT, copyright 2023 machinewrapped).
// Source revision e6f8f581c40abfa5b50d5078660996c50c148bc5.
function compareTimeWindows(baseline: Cue[], revision: Cue[], toleranceMs: number, rows: ComparisonRow[]) {
  let before = 0;
  let after = 0;
  while (before < baseline.length || after < revision.length) {
    const first = baseline[before];
    const second = revision[after];
    if (!second || (first && first.endMs <= second.startMs)) {
      rows.push(compareGroup([baseline[before++]], [], toleranceMs));
    } else if (!first || second.endMs <= first.startMs) {
      rows.push(compareGroup([], [revision[after++]], toleranceMs));
    } else {
      const beforeGroup = [baseline[before++]];
      const afterGroup = [revision[after++]];
      let beforeEnd = first.endMs;
      let afterEnd = second.endMs;
      while (baseline[before]?.startMs < afterEnd || revision[after]?.startMs < beforeEnd) {
        if (baseline[before]?.startMs < afterEnd) {
          const cue = baseline[before++];
          beforeGroup.push(cue);
          beforeEnd = Math.max(beforeEnd, cue.endMs);
        }
        if (revision[after]?.startMs < beforeEnd) {
          const cue = revision[after++];
          afterGroup.push(cue);
          afterEnd = Math.max(afterEnd, cue.endMs);
        }
      }
      rows.push(compareGroup(beforeGroup, afterGroup, toleranceMs));
    }
  }
}

export function compareSubtitles(original: Cue[], updated: Cue[], toleranceMs = 100): ComparisonRow[] {
  const baseline = [...original].sort((a, b) => a.startMs - b.startMs);
  const revision = [...updated].sort((a, b) => a.startMs - b.startMs);
  const rows: ComparisonRow[] = [];
  const anchors = textAnchors(baseline, revision);
  let fromBefore = 0;
  let fromAfter = 0;
  for (const [before, after] of anchors) {
    compareTimeWindows(baseline.slice(fromBefore, before), revision.slice(fromAfter, after), toleranceMs, rows);
    rows.push(compareGroup([baseline[before]], [revision[after]], toleranceMs));
    fromBefore = before + 1;
    fromAfter = after + 1;
  }
  compareTimeWindows(baseline.slice(fromBefore), revision.slice(fromAfter), toleranceMs, rows);
  return rows;
}

export function compareCueText(baseline: string, revision: string) {
  return diffWordsWithSpace(baseline.normalize('NFC'), revision.normalize('NFC'), { maxEditLength: 160 })
    ?? [{ value: baseline, removed: true, added: false }, { value: revision, added: true, removed: false }];
}

export const signedMs = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms)} ms`;
