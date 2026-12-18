import { createStore, get, update } from 'idb-keyval';
import type { Cue, Issue, SubtitleSide, SubtitleTrack } from './review';
import type { QualityLimits } from './subtitle-quality';
import { isTransferSummary, type TransferSummary } from './transfer-summary';
import { isRevisionSnapshot } from './review-backup';

export interface RevisionSnapshot {
  revisionTrack: SubtitleTrack;
  transferSummary?: TransferSummary;
  reviewSide?: SubtitleSide;
}

export interface ReviewContent {
  cues: Cue[];
  issues: Issue[];
  subtitleName: string;
  qualityLimits: QualityLimits;
  revisionTrack?: SubtitleTrack;
  reviewSide?: SubtitleSide;
  transferSummary?: TransferSummary;
  previousRevision?: RevisionSnapshot;
}

interface StoredReview {
  schemaVersion: 1;
  revision: number;
  content: ReviewContent;
}

// Existing review records use this database name. Keep it across branding changes.
const store = createStore('framecheck', 'reviews');

export class ReviewConflictError extends Error {}

function verifyStoredReview(value: StoredReview | undefined): void {
  if (value === undefined) return;
  if (value?.schemaVersion !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 1
    || !Array.isArray(value.content?.cues) || !Array.isArray(value.content.issues)
    || typeof value.content.subtitleName !== 'string'
    || typeof value.content.qualityLimits !== 'object' || value.content.qualityLimits === null
    || (value.content.reviewSide !== undefined && value.content.reviewSide !== 'baseline' && value.content.reviewSide !== 'revision')
    || (value.content.revisionTrack !== undefined && (
      typeof value.content.revisionTrack?.name !== 'string' || !Array.isArray(value.content.revisionTrack.cues)
    ))
    || (value.content.transferSummary !== undefined && !isTransferSummary(value.content.transferSummary))
    || (value.content.previousRevision !== undefined && !isRevisionSnapshot(value.content.previousRevision))) {
    throw new Error('Unsupported saved review.');
  }
}

export async function loadReview(key: string): Promise<StoredReview | undefined> {
  const value = await get<StoredReview>(key, store);
  verifyStoredReview(value);
  return value;
}

export async function saveReview(key: string, expectedRevision: number, content: ReviewContent): Promise<number> {
  const revision = expectedRevision + 1;
  await update<StoredReview>(key, (current) => {
    verifyStoredReview(current);
    if ((current?.revision ?? 0) !== expectedRevision) throw new ReviewConflictError();
    return { schemaVersion: 1, revision, content };
  }, store);
  return revision;
}
