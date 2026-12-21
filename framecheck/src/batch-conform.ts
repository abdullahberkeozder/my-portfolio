import type { UnresolvedCue } from './cut-alignment';
import { transferMediaSections } from './media-section-transfer';
import type { Cue } from './review';
import { buildSyncedSrt } from './subtitle-export';
import type { TransferSectionSummary, TransferSummary } from './transfer-summary';
import type { ZipEntry } from './zip-export';

export interface BatchConformFileResult {
  sourceName: string;
  outputName: string;
  transferredCount: number;
  skippedCount: number;
  skippedCues: UnresolvedCue[];
  srt: string;
  error?: string;
}

export function applySectionsToSubtitles(
  sections: TransferSectionSummary[],
  cues: Cue[],
): { cues: Cue[]; unresolved: UnresolvedCue[] } {
  if (!sections.length) {
    return {
      cues: [],
      unresolved: cues.map((cue) => ({ ...cue, reason: 'outside-matched-sections' as const })),
    };
  }
  const candidates = sections.map((section) => ({
    source: section.source,
    offsetMs: section.offsetMs,
    anchors: section.anchors,
    evidence: [section.source],
  }));
  const aligned = transferMediaSections(candidates, cues);
  if (!('sections' in aligned)) {
    return {
      cues: [],
      unresolved: cues.map((cue) => ({ ...cue, reason: 'outside-matched-sections' as const })),
    };
  }
  return { cues: aligned.cues, unresolved: aligned.unresolved };
}

export function batchOutputFilename(sourceName: string, usedNames?: Set<string>): string {
  const stem = sourceName.replace(/\.[^.]+$/, '') || 'subtitles';
  let candidate = `${stem}-aligned.srt`;
  if (usedNames) {
    let suffix = 2;
    while (usedNames.has(candidate)) {
      candidate = `${stem}-aligned-${suffix}.srt`;
      suffix += 1;
    }
    usedNames.add(candidate);
  }
  return candidate;
}

export async function conformSubtitleFiles(
  sections: TransferSectionSummary[],
  files: File[],
): Promise<BatchConformFileResult[]> {
  const { parseSubtitles } = await import(/* webpackChunkName: "subtitle-import" */ './subtitle-import');
  const usedNames = new Set<string>();
  const results: BatchConformFileResult[] = [];
  for (const file of files) {
    const outputName = batchOutputFilename(file.name, usedNames);
    const format = /\.vtt$/i.test(file.name) ? 'vtt' : 'srt';
    try {
      const text = await file.text();
      const { cues } = await parseSubtitles(text, format);
      const aligned = applySectionsToSubtitles(sections, cues);
      results.push({
        sourceName: file.name,
        outputName,
        transferredCount: aligned.cues.length,
        skippedCount: aligned.unresolved.length,
        skippedCues: aligned.unresolved,
        srt: aligned.cues.length > 0 ? buildSyncedSrt(aligned.cues) : '',
      });
    } catch (cause) {
      results.push({
        sourceName: file.name,
        outputName,
        transferredCount: 0,
        skippedCount: 0,
        skippedCues: [],
        srt: '',
        error: cause instanceof Error ? cause.message : 'Could not parse subtitle file.',
      });
    }
  }
  return results;
}

export function buildBatchZipEntries(
  results: BatchConformFileResult[],
  summary: TransferSummary,
): ZipEntry[] {
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [];
  for (const result of results) {
    if (result.srt) {
      entries.push({ name: result.outputName, data: encoder.encode(result.srt) });
    }
  }
  const batchSummary = {
    schemaVersion: 1,
    kind: 'batch-conform-summary',
    method: summary.method,
    files: summary.files,
    sections: summary.sections,
    results: results.map(({ sourceName, outputName, transferredCount, skippedCount, skippedCues, error }) => ({
      sourceName,
      outputName,
      transferredCount,
      skippedCount,
      skippedCues,
      ...(error ? { error } : {}),
    })),
  };
  entries.push({
    name: 'batch-conform-summary.json',
    data: encoder.encode(JSON.stringify(batchSummary, null, 2)),
  });
  return entries;
}

export function batchZipFilename(summary: TransferSummary): string {
  const stem = (summary.files.destinationVideo || 'framecheck').replace(/\.[^.]+$/, '') || 'framecheck';
  return `${stem}-batch-conformed.zip`;
}
