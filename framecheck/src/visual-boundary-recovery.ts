import type { CutAlignment, UnresolvedCue } from './cut-alignment';
import { framesMatch, frameStepMs, type FrameEvidence } from './visual-cut-alignment';

const maxExtensionMs = 3000;
const overlapWindowMs = 750;

type ReadEvidence = (startMs: number, count: number, stepMs: number) => Promise<(FrameEvidence | null)[]>;

function overlaps(start: number, end: number, otherStart: number, otherEnd: number) {
  return start < otherEnd && otherStart < end;
}

function isSameDarkFrame(source: FrameEvidence, target: FrameEvidence) {
  return !source.signature && !target.signature
    && Math.max(source.mean, target.mean) <= 32
    && Math.abs(source.mean - target.mean) <= 3
    && Math.abs(source.deviation - target.deviation) <= 2;
}

export async function recoverVisualBoundaryCues(
  initial: CutAlignment, readSource: ReadEvidence, readTarget: ReadEvidence,
  sourceDurationMs: number, destinationDurationMs: number,
): Promise<CutAlignment> {
  if ('reason' in initial) return initial;

  const sections = initial.sections.slice();
  const cues = initial.cues.slice();
  const unresolved: UnresolvedCue[] = [];
  for (const item of initial.unresolved) {
    const { startMs, endMs, reason, ...cue } = item;
    if (reason !== 'crosses-section-boundary') {
      unresolved.push(item);
      continue;
    }
    // Use only the original verified sections as anchors. A recovered fade
    // cannot create independent evidence for a later cue.
    const candidates = initial.sections.filter(({ source }) => overlaps(startMs, endMs, source.startMs, source.endMs));
    const [section] = candidates;
    if (!section || candidates.length !== 1) {
      unresolved.push(item);
      continue;
    }
    const { source, offsetMs } = section;
    const leading = startMs < source.startMs;
    const trailing = endMs > source.endMs;
    const sharedStart = Math.max(startMs, source.startMs);
    const sharedEnd = Math.min(endMs, source.endMs);
    const extension = leading ? source.startMs - startMs : endMs - source.endMs;
    if (leading === trailing || extension > maxExtensionMs || sharedEnd - sharedStart < 2 * frameStepMs) {
      unresolved.push(item);
      continue;
    }
    const from = leading ? startMs : Math.max(sharedStart, source.endMs - overlapWindowMs);
    const to = leading ? Math.min(sharedEnd, source.startMs + overlapWindowMs) : endMs;
    const count = Math.ceil((to - from) / frameStepMs) + 1;
    const step = (to - from - 1) / (count - 1);
    const destinationStart = startMs + offsetMs;
    const destinationEnd = endMs + offsetMs;
    const index = initial.sections.indexOf(section);
    const conflicts = sections.some((other, i) => i !== index && (
      overlaps(startMs, endMs, other.source.startMs, other.source.endMs)
      || overlaps(destinationStart, destinationEnd, other.destination.startMs, other.destination.endMs)
    ));
    if (conflicts || startMs < 0 || endMs > sourceDurationMs
      || destinationStart < 0 || destinationEnd > destinationDurationMs) {
      unresolved.push(item);
      continue;
    }

    const sourceFrames = await readSource(from, count, step);
    const targetFrames = await readTarget(from + offsetMs, count, step);
    let informative = 0;
    const confirmed = sourceFrames.every((frame, i) => {
      const target = targetFrames[i];
      if (!frame || !target) return false;
      if (!framesMatch(frame.signature, target.signature)) return isSameDarkFrame(frame, target);
      const time = from + i * step;
      if (time >= sharedStart && time < sharedEnd) informative += 1;
      return true;
    });
    if (!confirmed || informative < 2) {
      unresolved.push(item);
      continue;
    }

    const previous = sections[index];
    const span = {
      startMs: Math.min(previous.source.startMs, startMs),
      endMs: Math.max(previous.source.endMs, endMs),
    };
    sections[index] = {
      ...previous, source: span,
      destination: { startMs: span.startMs + offsetMs, endMs: span.endMs + offsetMs },
      previewMs: Math.min(previous.previewMs ?? destinationStart, destinationStart),
    };
    cues.push({ ...cue, startMs: destinationStart, endMs: destinationEnd });
  }
  return { ...initial, sections, cues: cues.sort((a, b) => a.startMs - b.startMs), unresolved };
}
