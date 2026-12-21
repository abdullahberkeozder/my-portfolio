import { useCallback, useRef, useState } from 'react';
import type { Cue } from './review';

export interface CueSnapshot {
  cues: Cue[];
  revisionCues?: Cue[];
}

const MAX_HISTORY = 50;

export function useCueHistory() {
  const historyRef = useRef<{ past: CueSnapshot[]; future: CueSnapshot[] }>({ past: [], future: [] });
  const [, setVersion] = useState(0);

  const bump = () => setVersion((v) => v + 1);

  const record = useCallback((snapshot: CueSnapshot) => {
    const current = historyRef.current;
    historyRef.current = {
      past: [...current.past.slice(-(MAX_HISTORY - 1)), snapshot],
      future: [],
    };
    bump();
  }, []);

  const undo = useCallback((currentSnapshot: CueSnapshot): CueSnapshot | null => {
    const state = historyRef.current;
    if (!state.past.length) return null;
    const previous = state.past[state.past.length - 1];
    historyRef.current = {
      past: state.past.slice(0, -1),
      future: [currentSnapshot, ...state.future.slice(0, MAX_HISTORY - 1)],
    };
    bump();
    return previous;
  }, []);

  const redo = useCallback((currentSnapshot: CueSnapshot): CueSnapshot | null => {
    const state = historyRef.current;
    if (!state.future.length) return null;
    const next = state.future[0];
    historyRef.current = {
      past: [...state.past.slice(-(MAX_HISTORY - 1)), currentSnapshot],
      future: state.future.slice(1),
    };
    bump();
    return next;
  }, []);

  const reset = useCallback(() => {
    historyRef.current = { past: [], future: [] };
    bump();
  }, []);

  return {
    canUndo: historyRef.current.past.length > 0,
    canRedo: historyRef.current.future.length > 0,
    record,
    undo,
    redo,
    reset,
  };
}
