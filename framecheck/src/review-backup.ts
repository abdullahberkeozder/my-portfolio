import { downloadFile } from './download';
import {
  categories, type ComparisonEvidence, type ComparisonKind, type Cue, type Issue, type SubtitleSide, type SubtitleTrack,
} from './review';
import type { ReviewContent, RevisionSnapshot } from './review-storage';
import { defaultQualityLimits, type QualityLimits } from './subtitle-quality';
import { isTransferSummary } from './transfer-summary';

export interface ReviewBackup {
  schemaVersion: 1;
  kind: 'review-backup';
  media: {
    key: string;
    filename: string;
    durationMs: number;
  };
  content: ReviewContent;
}

const validCategories = new Set<string>(categories);
const validComparisonKinds = new Set<Exclude<ComparisonKind, 'unchanged'>>([
  'text', 'timing', 'text-timing', 'added', 'removed', 'regrouped',
]);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCue(value: unknown): value is Cue {
  if (typeof value !== 'object' || value === null) return false;
  const cue = value as Partial<Cue>;
  return typeof cue.id === 'string'
    && isFiniteNumber(cue.startMs) && cue.startMs >= 0
    && isFiniteNumber(cue.endMs) && cue.endMs >= cue.startMs
    && typeof cue.text === 'string'
    && (cue.rawText === undefined || typeof cue.rawText === 'string');
}

function isSubtitleTrack(value: unknown): value is SubtitleTrack {
  if (typeof value !== 'object' || value === null) return false;
  const track = value as Partial<SubtitleTrack>;
  return typeof track.name === 'string' && Array.isArray(track.cues) && track.cues.every(isCue);
}

function isSubtitleSide(value: unknown): value is SubtitleSide {
  return value === 'baseline' || value === 'revision';
}

export function isRevisionSnapshot(value: unknown): value is RevisionSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const snapshot = value as Partial<RevisionSnapshot>;
  return isSubtitleTrack(snapshot.revisionTrack)
    && (snapshot.reviewSide === undefined || isSubtitleSide(snapshot.reviewSide))
    && (snapshot.transferSummary === undefined || isTransferSummary(snapshot.transferSummary));
}

function isComparisonEvidence(value: unknown): value is ComparisonEvidence {
  if (typeof value !== 'object' || value === null) return false;
  const evidence = value as Partial<ComparisonEvidence>;
  return typeof evidence.kind === 'string'
    && validComparisonKinds.has(evidence.kind as Exclude<ComparisonKind, 'unchanged'>)
    && isSubtitleTrack(evidence.baseline)
    && isSubtitleTrack(evidence.revision);
}

export function isIssue(value: unknown): value is Issue {
  if (typeof value !== 'object' || value === null) return false;
  const issue = value as Partial<Issue>;
  return typeof issue.id === 'string'
    && isFiniteNumber(issue.timestampMs) && issue.timestampMs >= 0
    && typeof issue.category === 'string' && validCategories.has(issue.category)
    && typeof issue.note === 'string'
    && (issue.status === 'open' || issue.status === 'resolved')
    && (issue.cue === null || isCue(issue.cue))
    && (issue.track === undefined || (
      typeof issue.track === 'object' && issue.track !== null
      && isSubtitleSide(issue.track.side) && typeof issue.track.name === 'string'
    ))
    && (issue.comparison === undefined || isComparisonEvidence(issue.comparison));
}

function isQualityLimits(value: unknown): value is QualityLimits {
  if (typeof value !== 'object' || value === null) return false;
  const limits = value as Partial<QualityLimits>;
  return isFiniteNumber(limits.maxCps) && limits.maxCps > 0
    && isFiniteNumber(limits.maxCharacters) && limits.maxCharacters > 0
    && isFiniteNumber(limits.maxLines) && limits.maxLines > 0
    && isFiniteNumber(limits.minDurationMs) && limits.minDurationMs > 0
    && isFiniteNumber(limits.maxDurationMs) && limits.maxDurationMs >= limits.minDurationMs;
}

function isReviewContent(value: unknown): value is ReviewContent {
  if (typeof value !== 'object' || value === null) return false;
  const content = value as Partial<ReviewContent>;
  return Array.isArray(content.cues) && content.cues.every(isCue)
    && Array.isArray(content.issues) && content.issues.every(isIssue)
    && typeof content.subtitleName === 'string'
    && isQualityLimits(content.qualityLimits)
    && (content.revisionTrack === undefined || isSubtitleTrack(content.revisionTrack))
    && (content.reviewSide === undefined || isSubtitleSide(content.reviewSide))
    && (content.transferSummary === undefined || isTransferSummary(content.transferSummary))
    && (content.previousRevision === undefined || isRevisionSnapshot(content.previousRevision));
}

export function buildReviewBackup(
  media: { key: string; filename: string; durationMs: number },
  content: ReviewContent,
): ReviewBackup {
  return {
    schemaVersion: 1,
    kind: 'review-backup',
    media: {
      key: media.key,
      filename: media.filename,
      durationMs: Math.max(0, Math.floor(media.durationMs)),
    },
    content: {
      cues: content.cues,
      issues: content.issues,
      subtitleName: content.subtitleName,
      qualityLimits: content.qualityLimits,
      ...(content.revisionTrack ? { revisionTrack: content.revisionTrack } : {}),
      ...(content.reviewSide ? { reviewSide: content.reviewSide } : {}),
      ...(content.transferSummary ? { transferSummary: content.transferSummary } : {}),
      ...(content.previousRevision ? { previousRevision: content.previousRevision } : {}),
    },
  };
}

export function parseReviewBackup(text: string): ReviewBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The backup file is not valid JSON.');
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('This file is not a supported FrameCheck review backup.');
  }
  const candidate = raw as Record<string, unknown>;
  if (candidate.kind === 'transfer-summary') {
    throw new Error('This file is a transfer summary, not a full review backup.');
  }
  if (candidate.schemaVersion !== 1 || candidate.kind !== 'review-backup') {
    throw new Error('This file is not a supported FrameCheck review backup.');
  }
  const media = candidate.media as Partial<ReviewBackup['media']> | undefined;
  if (typeof media !== 'object' || media === null
    || typeof media.key !== 'string' || !media.key.trim()
    || typeof media.filename !== 'string'
    || !isFiniteNumber(media.durationMs) || media.durationMs < 0) {
    throw new Error('The review backup is missing valid media metadata.');
  }
  if (!isReviewContent(candidate.content)) {
    throw new Error('The review backup contains invalid or unsupported data.');
  }
  return buildReviewBackup({
    key: media.key,
    filename: media.filename,
    durationMs: media.durationMs,
  }, candidate.content);
}

export function hasReviewData(content: ReviewContent): boolean {
  return content.cues.length > 0
    || Boolean(content.revisionTrack?.cues.length)
    || content.issues.length > 0
    || content.qualityLimits.maxCps !== defaultQualityLimits.maxCps
    || content.qualityLimits.maxCharacters !== defaultQualityLimits.maxCharacters
    || content.qualityLimits.maxLines !== defaultQualityLimits.maxLines
    || content.qualityLimits.minDurationMs !== defaultQualityLimits.minDurationMs
    || content.qualityLimits.maxDurationMs !== defaultQualityLimits.maxDurationMs;
}

export function reviewBackupFilename(mediaName: string): string {
  return `${mediaName}-backup.json`;
}

export function downloadReviewBackup(mediaName: string, backup: ReviewBackup) {
  downloadFile(
    new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
    reviewBackupFilename(mediaName),
  );
}
