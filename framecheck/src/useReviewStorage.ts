import { useCallback, useEffect, useRef, useState } from 'react';
import { loadReview, ReviewConflictError, saveReview, type ReviewContent } from './review-storage';

interface ReviewSession {
  key: string;
  revision: number;
  writeConflict: boolean;
  readable: boolean;
}

export type SaveStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'unavailable' | 'quota' | 'conflict';

export function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException
    && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
}

export function useReviewStorage(review: ReviewContent, dirty: boolean) {
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [status, setStatus] = useState<SaveStatus>('loading');
  const [savedContent, setSavedContent] = useState<ReviewContent | null>(null);
  const pending = useRef(new Map<string, Promise<void>>());

  const read = useCallback(async (key: string) => {
    await pending.current.get(key);
    try {
      const saved = await loadReview(key);
      return {
        content: saved?.content,
        session: { key, revision: saved?.revision ?? 0, writeConflict: false, readable: true },
      };
    } catch {
      return { content: undefined, session: { key, revision: 0, writeConflict: false, readable: false } };
    }
  }, []);

  const activate = useCallback((next: ReviewSession) => {
    setSession(next);
    setSavedContent(null);
    setStatus(next.readable ? next.revision ? 'saved' : 'ready' : 'unavailable');
  }, []);

  useEffect(() => {
    if (!session?.readable || !dirty) return;
    let active = true;
    setStatus('saving');
    const queue = pending.current;
    const task = (queue.get(session.key) ?? Promise.resolve()).then(async () => {
      if (session.writeConflict) throw new ReviewConflictError();
      session.revision = await saveReview(session.key, session.revision, review);
      if (active) {
        setSavedContent(review);
        setStatus('saved');
      }
    }).catch((error: unknown) => {
      session.writeConflict = error instanceof ReviewConflictError;
      if (active) setStatus(session.writeConflict ? 'conflict' : isQuotaError(error) ? 'quota' : 'unavailable');
    });
    queue.set(session.key, task);
    void task.then(() => {
      if (queue.get(session.key) === task) queue.delete(session.key);
    });
    return () => { active = false; };
  }, [session, review, dirty]);

  // A new edit can render before its save effect runs.
  const currentStatus = status === 'saved' && dirty && savedContent !== review ? 'saving' : status;
  return { status: currentStatus, read, activate };
}
