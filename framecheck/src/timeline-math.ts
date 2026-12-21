import type { TransferSectionSummary } from './transfer-summary';

export interface TimelineWindow {
  startMs: number;
  endMs: number;
  spanMs: number;
}

export interface RulerTickSet {
  majorStepMs: number;
  minorStepMs: number;
  majorTicks: number[];
  minorTicks: number[];
}

const MAJOR_STEPS_MS = [100, 250, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000];

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(1, Math.min(16, zoom));
}

export function visibleWindow(durationMs: number, zoom: number, scrollMs: number): TimelineWindow {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return { startMs: 0, endMs: 0, spanMs: 0 };
  }
  const safeZoom = clampZoom(zoom);
  const spanMs = durationMs / safeZoom;
  const maxStart = Math.max(0, durationMs - spanMs);
  const startMs = Math.max(0, Math.min(maxStart, Number.isFinite(scrollMs) ? scrollMs : 0));
  return { startMs, endMs: startMs + spanMs, spanMs };
}

export function timeToX(timeMs: number, startMs: number, spanMs: number, width: number): number {
  if (spanMs <= 0 || width <= 0) return 0;
  return ((timeMs - startMs) / spanMs) * width;
}

export function xToTime(x: number, startMs: number, spanMs: number, width: number): number {
  if (spanMs <= 0 || width <= 0) return startMs;
  const fraction = Math.max(0, Math.min(1, x / width));
  return startMs + fraction * spanMs;
}

export function rulerTicks(startMs: number, endMs: number, widthPx: number): RulerTickSet {
  const spanMs = endMs - startMs;
  if (spanMs <= 0 || widthPx <= 0) {
    return { majorStepMs: 1000, minorStepMs: 250, majorTicks: [0], minorTicks: [] };
  }
  const targetSpacingPx = 92;
  const idealStep = (spanMs * targetSpacingPx) / widthPx;
  const majorStepMs = MAJOR_STEPS_MS.find((step) => step >= idealStep) ?? MAJOR_STEPS_MS[MAJOR_STEPS_MS.length - 1];
  const minorDivisions = majorStepMs >= 1000 && (majorStepMs === 5000 || majorStepMs === 10_000 || majorStepMs === 15_000 || majorStepMs === 30_000 || majorStepMs === 60_000) ? 5 : 4;
  const minorStepMs = majorStepMs / minorDivisions;

  const firstMinor = Math.ceil(startMs / minorStepMs) * minorStepMs;
  const majorTicks: number[] = [];
  const minorTicks: number[] = [];

  for (let t = Math.ceil(startMs / majorStepMs) * majorStepMs; t <= endMs + 0.001; t += majorStepMs) {
    majorTicks.push(Math.round(t));
  }
  for (let t = firstMinor; t <= endMs + 0.001; t += minorStepMs) {
    const rounded = Math.round(t);
    if (rounded % majorStepMs !== 0) minorTicks.push(rounded);
  }
  return { majorStepMs, minorStepMs, majorTicks, minorTicks };
}

export function projectSkippedCueMs(
  cue: { startMs: number; endMs: number },
  sections: TransferSectionSummary[],
  durationMs: number,
): { startMs: number; endMs: number } {
  const safeDuration = Math.max(0, durationMs);
  if (!sections.length) {
    const startMs = Math.max(0, Math.min(safeDuration, cue.startMs));
    return { startMs, endMs: Math.max(startMs, Math.min(safeDuration, cue.endMs)) };
  }
  let best = sections[0];
  let bestDist = Infinity;
  for (const section of sections) {
    const dist = cue.endMs < section.source.startMs
      ? section.source.startMs - cue.endMs
      : cue.startMs > section.source.endMs
        ? cue.startMs - section.source.endMs
        : 0;
    if (dist < bestDist) {
      bestDist = dist;
      best = section;
    }
  }
  const offset = best.offsetMs;
  const startMs = Math.max(0, Math.min(safeDuration, cue.startMs + offset));
  const endMs = Math.max(startMs, Math.min(safeDuration, cue.endMs + offset));
  return { startMs, endMs };
}
