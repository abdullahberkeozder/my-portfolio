import { useCallback, useState } from 'react';
import type { IssueReport } from './issue-report';
import type { Issue, SubtitleTrack } from './review';
import type { ReviewBackup } from './review-backup';

export type Draft = Pick<Issue, 'timestampMs' | 'cue' | 'comparison' | 'track'> & {
  id?: string;
  category?: Issue['category'];
  note?: string;
};

export type RevisionReplacement = {
  previous: SubtitleTrack;
  next: SubtitleTrack;
  accept: () => void;
};

export type AppModal =
  | { kind: 'draft'; draft: Draft }
  | { kind: 'help' }
  | { kind: 'export' }
  | { kind: 'backup' }
  | { kind: 'pending-backup'; filename: string; backup: ReviewBackup }
  | { kind: 'pending-issue-import'; filename: string; report: IssueReport }
  | { kind: 'replacement'; next: File | 'demo' }
  | { kind: 'revision-replacement'; replacement: RevisionReplacement }
  | null;

export function useAppModals() {
  const [modal, setModal] = useState<AppModal>(null);

  const closeModal = useCallback(() => setModal(null), []);
  const openModal = useCallback((next: NonNullable<AppModal>) => setModal(next), []);

  return { modal, isModalOpen: modal !== null, openModal, closeModal, setModal };
}
