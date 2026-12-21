import type { CutAlignment, CutBoundary, UnresolvedCueReason } from './cut-alignment';
import { downloadFile } from './download';
import type { TimeSpan } from './subtitle-sync';

export type TransferMethod = 'audio' | 'image' | 'subtitle-cuts' | 'manual';

export interface TransferSectionSummary {
  source: TimeSpan;
  destination: TimeSpan;
  offsetMs: number;
  anchors: number;
}

export interface TransferSkippedCue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  reason: UnresolvedCueReason;
}

export interface TransferSummary {
  schemaVersion: 1;
  kind: 'transfer-summary';
  method: TransferMethod;
  files: {
    sourceVideo?: string;
    sourceSubtitles: string;
    destinationVideo: string;
    referenceSubtitles?: string;
    outputSubtitles: string;
  };
  transferredCueCount: number;
  unreadableSourceBlocks?: number;
  sections: TransferSectionSummary[];
  boundaries?: CutBoundary[];
  skippedCues: TransferSkippedCue[];
}

export const transferMethodLabels: Record<TransferMethod, string> = {
  audio: 'Audio transfer',
  image: 'Picture transfer',
  'subtitle-cuts': 'Cut alignment',
  manual: 'Manual alignment',
};

export const unresolvedReasonLabels: Record<UnresolvedCueReason, string> = {
  'outside-matched-sections': 'Outside matched sections',
  'crosses-section-boundary': 'Crosses a section boundary',
  'insufficient-evidence': 'Insufficient matching evidence',
  'no-reliable-anchor': 'No reliable matching anchor',
  'outside-destination-duration': 'Outside destination video duration',
};

const validMethods = new Set<string>(Object.keys(transferMethodLabels));
const validReasons = new Set<string>(Object.keys(unresolvedReasonLabels));

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isTimeSpan(value: unknown): value is TimeSpan {
  if (typeof value !== 'object' || value === null) return false;
  const span = value as Partial<TimeSpan>;
  return isFiniteNumber(span.startMs) && isFiniteNumber(span.endMs);
}

export function isTransferSummary(value: unknown): value is TransferSummary {
  if (typeof value !== 'object' || value === null) return false;
  const summary = value as Partial<TransferSummary>;
  if (summary.schemaVersion !== 1 || summary.kind !== 'transfer-summary'
    || typeof summary.method !== 'string' || !validMethods.has(summary.method)
    || !isNonNegativeInt(summary.transferredCueCount)
    || (summary.unreadableSourceBlocks !== undefined && !isNonNegativeInt(summary.unreadableSourceBlocks))) {
    return false;
  }
  const files = summary.files;
  if (typeof files !== 'object' || files === null
    || typeof files.sourceSubtitles !== 'string'
    || typeof files.destinationVideo !== 'string'
    || typeof files.outputSubtitles !== 'string'
    || (files.sourceVideo !== undefined && typeof files.sourceVideo !== 'string')
    || (files.referenceSubtitles !== undefined && typeof files.referenceSubtitles !== 'string')) {
    return false;
  }
  if (!Array.isArray(summary.sections) || !summary.sections.every((section) =>
    typeof section === 'object' && section !== null
    && isTimeSpan(section.source) && isTimeSpan(section.destination)
    && isFiniteNumber(section.offsetMs) && isNonNegativeInt(section.anchors))) {
    return false;
  }
  if (summary.boundaries !== undefined && (!Array.isArray(summary.boundaries) || !summary.boundaries.every((boundary) =>
    typeof boundary === 'object' && boundary !== null
    && isTimeSpan(boundary.source) && isTimeSpan(boundary.destination)
    && isFiniteNumber(boundary.deltaMs)))) {
    return false;
  }
  if (!Array.isArray(summary.skippedCues) || !summary.skippedCues.every((cue) =>
    typeof cue === 'object' && cue !== null
    && typeof cue.id === 'string' && isFiniteNumber(cue.startMs) && isFiniteNumber(cue.endMs)
    && typeof cue.text === 'string' && typeof cue.reason === 'string' && validReasons.has(cue.reason))) {
    return false;
  }
  return true;
}

export function buildTransferSummary({
  method,
  result,
  files,
  unreadableSourceBlocks = 0,
}: {
  method: TransferMethod;
  result: Extract<CutAlignment, { sections: unknown }>;
  files: TransferSummary['files'];
  unreadableSourceBlocks?: number;
}): TransferSummary {
  return {
    schemaVersion: 1,
    kind: 'transfer-summary',
    method,
    files: {
      ...(files.sourceVideo ? { sourceVideo: files.sourceVideo } : {}),
      sourceSubtitles: files.sourceSubtitles,
      destinationVideo: files.destinationVideo,
      ...(files.referenceSubtitles ? { referenceSubtitles: files.referenceSubtitles } : {}),
      outputSubtitles: files.outputSubtitles,
    },
    transferredCueCount: result.cues.length,
    ...(unreadableSourceBlocks > 0 ? { unreadableSourceBlocks } : {}),
    sections: result.sections.map(({ source, destination, offsetMs, anchors }) => ({
      source: { startMs: source.startMs, endMs: source.endMs },
      destination: { startMs: destination.startMs, endMs: destination.endMs },
      offsetMs,
      anchors,
    })),
    ...(result.boundaries.length ? {
      boundaries: result.boundaries.map(({ source, destination, deltaMs }) => ({
        source: { startMs: source.startMs, endMs: source.endMs },
        destination: { startMs: destination.startMs, endMs: destination.endMs },
        deltaMs,
      })),
    } : {}),
    skippedCues: result.unresolved.map(({ id, startMs, endMs, text, reason }) => ({
      id, startMs, endMs, text, reason,
    })),
  };
}

export function transferSummaryFilename(outputSubtitles: string): string {
  return `${outputSubtitles.replace(/\.[^.]+$/, '')}-summary.json`;
}

export function downloadTransferSummary(summary: TransferSummary) {
  downloadFile(
    new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json' }),
    transferSummaryFilename(summary.files.outputSubtitles),
  );
}
