import type { CutAlignment, UnresolvedCue } from './cut-alignment';
import type { Cue } from './review';
import type { TimeSpan } from './subtitle-sync';

interface MediaSection {
  source: TimeSpan;
  offsetMs: number;
  anchors: number;
  evidence: TimeSpan[];
}

export function transferMediaSections(candidates: MediaSection[], original: Cue[]): CutAlignment {
  const ordered = candidates.map((section) => ({
    ...section,
    destination: { startMs: section.source.startMs + section.offsetMs, endMs: section.source.endMs + section.offsetMs },
    previewMs: null as number | null,
  })).sort((a, b) => a.destination.startMs - b.destination.startMs);
  // Two source ranges claiming the same destination are ambiguous.
  let priorEnd = 0;
  const sections = ordered.filter((section, i) => {
    const overlaps = priorEnd > section.destination.startMs
      || section.destination.endMs > (ordered[i + 1]?.destination.startMs ?? Infinity);
    priorEnd = Math.max(priorEnd, section.destination.endMs);
    return !overlaps;
  });
  if (!sections.length) return { reason: 'few-anchors' };

  const cues: Cue[] = [];
  const unresolved: UnresolvedCue[] = [];
  const bySource = [...sections].sort((a, b) => a.source.startMs - b.source.startMs);
  let next = 0;
  for (const cue of [...original].sort((a, b) => a.startMs - b.startMs)) {
    while (bySource[next]?.source.endMs <= cue.startMs) next += 1;
    const section = bySource[next];
    if (!section || cue.endMs <= section.source.startMs) {
      unresolved.push({ ...cue, reason: 'outside-matched-sections' });
      continue;
    }
    if (cue.startMs < section.source.startMs || cue.endMs > section.source.endMs) {
      unresolved.push({ ...cue, reason: 'crosses-section-boundary' });
      continue;
    }
    const supportedMs = section.evidence.reduce((total, { startMs, endMs }) =>
      total + Math.max(0, Math.min(cue.endMs, endMs) - Math.max(cue.startMs, startMs)), 0);
    if (supportedMs < (cue.endMs - cue.startMs) / 2) {
      unresolved.push({ ...cue, reason: 'insufficient-evidence' });
      continue;
    }
    const startMs = cue.startMs + section.offsetMs;
    section.previewMs ??= startMs;
    cues.push({ ...cue, startMs, endMs: cue.endMs + section.offsetMs });
  }
  return {
    sections: sections.map(({ evidence: _, ...section }) => section),
    boundaries: [], cues: cues.sort((a, b) => a.startMs - b.startMs), unresolved, unmatchedReference: [],
  };
}
