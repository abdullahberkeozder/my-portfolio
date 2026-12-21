import type { Cue } from './review';

export const MIN_CUE_DURATION_MS = 200;

function sortByStart(cues: Cue[]): Cue[] {
  return [...cues].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}

export function addCueAt(
  cues: Cue[],
  timestampMs: number,
  durationMs: number,
  id: string,
): { cues: Cue[]; created: Cue } {
  const safeDuration = Math.max(MIN_CUE_DURATION_MS, Math.round(durationMs));
  const startMs = Math.max(0, Math.min(safeDuration - MIN_CUE_DURATION_MS, Math.round(timestampMs)));
  const endMs = Math.min(safeDuration, Math.max(startMs + MIN_CUE_DURATION_MS, startMs + 2000));
  const created: Cue = { id, startMs, endMs, text: 'New subtitle' };
  return { cues: sortByStart([...cues, created]), created };
}

function splitText(text: string): [string, string] {
  const trimmed = text.trim();
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const mid = Math.ceil(lines.length / 2);
    return [lines.slice(0, mid).join('\n'), lines.slice(mid).join('\n')];
  }
  const midChar = Math.floor(trimmed.length / 2);
  let bestSpace = -1;
  let bestDist = Infinity;
  for (let i = 1; i < trimmed.length - 1; i += 1) {
    if (/\s/.test(trimmed[i])) {
      const dist = Math.abs(i - midChar);
      if (dist < bestDist) {
        bestDist = dist;
        bestSpace = i;
      }
    }
  }
  if (bestSpace > 0) {
    return [trimmed.slice(0, bestSpace).trim(), trimmed.slice(bestSpace + 1).trim()];
  }
  return [trimmed, trimmed];
}

export function splitCue(cues: Cue[], cueId: string, splitMs: number | null, newId: string): Cue[] {
  const target = cues.find((cue) => cue.id === cueId);
  if (!target || target.endMs - target.startMs < MIN_CUE_DURATION_MS * 2) return cues;
  const pivot = splitMs !== null
    && splitMs >= target.startMs + MIN_CUE_DURATION_MS
    && splitMs <= target.endMs - MIN_CUE_DURATION_MS
    ? Math.round(splitMs)
    : Math.round((target.startMs + target.endMs) / 2);
  const [firstText, secondText] = splitText(target.text);
  const first: Cue = { id: target.id, startMs: target.startMs, endMs: pivot, text: firstText };
  const second: Cue = { id: newId, startMs: pivot, endMs: target.endMs, text: secondText };
  return sortByStart(cues.flatMap((cue) => (cue.id === cueId ? [first, second] : [cue])));
}

export function mergeWithNextCue(cues: Cue[], cueId: string): Cue[] {
  const sorted = sortByStart(cues);
  const index = sorted.findIndex((cue) => cue.id === cueId);
  if (index < 0 || index >= sorted.length - 1) return cues;
  const first = sorted[index];
  const second = sorted[index + 1];
  const hasRaw = first.rawText !== undefined || second.rawText !== undefined;
  const merged: Cue = {
    id: first.id,
    startMs: first.startMs,
    endMs: Math.max(first.endMs, second.endMs),
    text: `${first.text}\n${second.text}`,
    ...(hasRaw ? { rawText: `${first.rawText ?? first.text}\n${second.rawText ?? second.text}` } : {}),
  };
  return [...sorted.slice(0, index), merged, ...sorted.slice(index + 2)];
}

export function deleteCue(cues: Cue[], cueId: string): Cue[] {
  return cues.filter((cue) => cue.id !== cueId);
}

export function trimCue(
  cues: Cue[],
  cueId: string,
  edge: 'start' | 'end',
  nextMs: number,
  durationMs: number,
): Cue[] {
  const safeDuration = Math.max(MIN_CUE_DURATION_MS, Math.round(durationMs));
  return sortByStart(cues.map((cue) => {
    if (cue.id !== cueId) return cue;
    const rounded = Math.round(nextMs);
    if (edge === 'start') {
      const startMs = Math.max(0, Math.min(cue.endMs - MIN_CUE_DURATION_MS, rounded));
      return { ...cue, startMs };
    }
    const endMs = Math.min(safeDuration, Math.max(cue.startMs + MIN_CUE_DURATION_MS, rounded));
    return { ...cue, endMs };
  }));
}
