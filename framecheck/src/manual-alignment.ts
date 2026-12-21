import type { CutAlignment, CutSection, UnresolvedCue } from './cut-alignment';
import type { Cue } from './review';

export interface ManualAnchor {
  sourceMs: number;
  destinationMs: number;
}

export interface ManualSegment {
  source: { startMs: number; endMs: number };
  destination: { startMs: number; endMs: number };
  offsetMs: number;
  scale: number;
}

export type ManualAlignmentResult =
  | { error: string }
  | (Extract<CutAlignment, { sections: unknown }> & {
    segments: ManualSegment[];
  });

const minScale = 0.5;
const maxScale = 2.0;

export function parseTimecodeMs(raw: string): number | null {
  const value = raw.trim().replace(',', '.');
  if (!value) return null;
  const parts = value.split(':');
  if (parts.length > 3) return null;
  if (parts.length === 1) {
    if (!/^\d+(?:\.\d{1,3})?$/.test(parts[0])) return null;
    return Math.round(Number(parts[0]) * 1000);
  }
  const secText = parts.at(-1)!;
  if (!/^\d{1,2}(?:\.\d{1,3})?$/.test(secText)) return null;
  const seconds = Number(secText);
  if (seconds >= 60) return null;
  if (parts.length === 2) {
    if (!/^\d+$/.test(parts[0])) return null;
    const minutes = Number(parts[0]);
    return Math.round((minutes * 60 + seconds) * 1000);
  }
  if (!/^\d+$/.test(parts[0]) || !/^\d{1,2}$/.test(parts[1])) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (minutes >= 60) return null;
  return Math.round(((hours * 60 + minutes) * 60 + seconds) * 1000);
}

export function alignByManualAnchors(
  original: Cue[],
  anchors: ManualAnchor[],
  durationMs: number,
): ManualAlignmentResult {
  if (!original.length) return { error: 'Load source subtitles before aligning.' };
  if (!anchors.length) return { error: 'Add at least one anchor point.' };
  for (const point of anchors) {
    if (!Number.isFinite(point.sourceMs) || point.sourceMs < 0
      || !Number.isFinite(point.destinationMs) || point.destinationMs < 0) {
      return { error: 'Anchor times must be valid non-negative timecodes.' };
    }
  }
  const ordered = [...anchors].sort((a, b) => a.sourceMs - b.sourceMs);
  for (let i = 1; i < ordered.length; i += 1) {
    const prev = ordered[i - 1];
    const curr = ordered[i];
    if (curr.sourceMs <= prev.sourceMs) {
      return { error: 'Each anchor point must have a distinct source time.' };
    }
    if (curr.destinationMs <= prev.destinationMs) {
      return { error: 'Destination times must increase in the same order as source times.' };
    }
    const scale = (curr.destinationMs - prev.destinationMs) / (curr.sourceMs - prev.sourceMs);
    if (scale < minScale || scale > maxScale) {
      return { error: 'Anchor spacing implies an extreme speed change (outside 0.5×–2.0×). Check the timecodes.' };
    }
  }

  const mapTime = (sourceMs: number): number => {
    if (ordered.length === 1) {
      return Math.round(sourceMs + (ordered[0].destinationMs - ordered[0].sourceMs));
    }
    let idx = 0;
    while (idx < ordered.length - 2 && sourceMs > ordered[idx + 1].sourceMs) idx += 1;
    const left = ordered[idx];
    const right = ordered[idx + 1];
    const scale = (right.destinationMs - left.destinationMs) / (right.sourceMs - left.sourceMs);
    return Math.round(left.destinationMs + (sourceMs - left.sourceMs) * scale);
  };

  const cues: Cue[] = [];
  const unresolved: UnresolvedCue[] = [];
  const sortedCues = [...original].sort((a, b) => a.startMs - b.startMs);

  for (const cue of sortedCues) {
    const startMs = mapTime(cue.startMs);
    const endMs = mapTime(cue.endMs);
    if (startMs < 0 || endMs <= startMs || (durationMs > 0 && endMs > durationMs)) {
      unresolved.push({ ...cue, reason: 'outside-destination-duration' });
      continue;
    }
    cues.push({ ...cue, startMs, endMs });
  }

  const segments: ManualSegment[] = ordered.length === 1
    ? [{
      source: { startMs: sortedCues[0].startMs, endMs: sortedCues.at(-1)!.endMs },
      destination: {
        startMs: Math.max(0, mapTime(sortedCues[0].startMs)),
        endMs: Math.max(0, mapTime(sortedCues.at(-1)!.endMs)),
      },
      offsetMs: Math.round(ordered[0].destinationMs - ordered[0].sourceMs),
      scale: 1,
    }]
    : ordered.slice(0, -1).map((left, index) => {
      const right = ordered[index + 1];
      const scale = (right.destinationMs - left.destinationMs) / (right.sourceMs - left.sourceMs);
      return {
        source: { startMs: left.sourceMs, endMs: right.sourceMs },
        destination: { startMs: left.destinationMs, endMs: right.destinationMs },
        offsetMs: Math.round(left.destinationMs - left.sourceMs),
        scale,
      };
    });

  const sections: CutSection[] = segments.map((segment, index) => {
    const previewCue = cues.find((cue) => cue.startMs >= segment.destination.startMs && cue.startMs <= segment.destination.endMs)
      ?? (index === 0 ? cues[0] : undefined);
    return {
      source: segment.source,
      destination: segment.destination,
      offsetMs: segment.offsetMs,
      anchors: ordered.length === 1 ? 1 : 2,
      previewMs: previewCue?.startMs ?? segment.destination.startMs,
    };
  });

  return {
    sections,
    boundaries: [],
    cues,
    unresolved,
    unmatchedReference: [],
    segments,
  };
}
