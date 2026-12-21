import type { Cue } from './review';

export interface QualityLimits {
  maxCps: number;
  maxCharacters: number;
  maxLines: number;
  minDurationMs: number;
  maxDurationMs: number;
}

export const defaultQualityLimits: QualityLimits = {
  maxCps: 21,
  maxCharacters: 42,
  maxLines: 2,
  minDurationMs: 700,
  maxDurationMs: 7000,
};

export const checkLabels = {
  speed: 'Reading speed',
  length: 'Line length',
  lines: 'Line count',
  duration: 'Display duration',
  overlap: 'Overlap',
};

type Check = keyof typeof checkLabels;

export interface QualityFinding {
  id: string;
  check: Check;
  cue: Cue;
  detail: string;
  timing: boolean;
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

// Adapted from Aegisub's ICU grapheme counting (ISC, copyright 2014 Thomas Goyne).
// Source revision c88144644c3d9f3aaa2a396f7fe5d5f832c6bf44.
function countCharacters(text: string): number {
  let count = 0;
  for (const _ of segmenter ? segmenter.segment(text) : text) count += 1;
  return count;
}

// Adapted from Subtitle Edit's SubtitleTextInfoHelper.cs (MIT, copyright 2026 Nikolaj Olsson).
// Source revision 3e4335d4a0eb0813b6d85fc95c558152473d650b.
function charactersPerSecond(characters: number, durationMs: number): number {
  return durationMs > 0 ? characters / (durationMs / 1000) : 0;
}

export function checkSubtitles(cues: Cue[], limits: QualityLimits): QualityFinding[] {
  const findings: QualityFinding[] = [];
  let earlier: Cue | undefined;
  for (const cue of [...cues].sort((a, b) => a.startMs - b.startMs)) {
    const addFinding = (check: Check, detail: string) => {
      findings.push({ id: `${cue.id}-${check}`, check, cue, detail, timing: check === 'overlap' || check === 'duration' });
    };
    const lines = cue.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const lineLengths = lines.map(countCharacters);
    const duration = cue.endMs - cue.startMs;
    const cps = charactersPerSecond(lineLengths.reduce((sum, length) => sum + length, 0), duration);
    const longest = lineLengths.reduce((maximum, length) => Math.max(maximum, length), 0);

    if (cps > limits.maxCps) {
      const measured = Number(cps.toFixed(1)) > limits.maxCps ? cps.toFixed(1) : cps.toFixed(3);
      addFinding('speed', `${measured} chars/s · limit ${limits.maxCps}`);
    }
    if (longest > limits.maxCharacters) addFinding('length', `${longest} characters · limit ${limits.maxCharacters} per line`);
    if (lines.length > limits.maxLines) addFinding('lines', `${lines.length} lines · limit ${limits.maxLines}`);
    if (duration < limits.minDurationMs || duration > limits.maxDurationMs) {
      addFinding('duration', `${duration} ms · range ${limits.minDurationMs}–${limits.maxDurationMs} ms`);
    }
    if (earlier && cue.startMs < earlier.endMs) {
      addFinding('overlap', `${Math.min(cue.endMs, earlier.endMs) - cue.startMs} ms with an earlier subtitle`);
    }
    if (!earlier || cue.endMs > earlier.endMs) earlier = cue;
  }
  return findings;
}
