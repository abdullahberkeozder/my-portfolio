export function newReviewId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Local HTTP previews can use secure random bytes even without randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface Cue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  rawText?: string;
}

export function plainCueText(text: string): string {
  return text
    .replace(/<\/?(?:b|i|u|font|ruby|rt|v|lang|c)(?:[.\s][^>]*)?>|<\d{2}:[\d:.]+>|\{\\[^}]*\}/gi, '')
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (entity) => ({
      '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': '\u00a0', '&lrm;': '\u200e', '&rlm;': '\u200f',
    })[entity] ?? entity)
    .trim();
}

export interface SubtitleTrack {
  name: string;
  cues: Cue[];
}

export type SubtitleSide = 'baseline' | 'revision';

export type ComparisonKind = 'unchanged' | 'text' | 'timing' | 'text-timing' | 'added' | 'removed' | 'regrouped';

export interface ComparisonEvidence {
  kind: Exclude<ComparisonKind, 'unchanged'>;
  baseline: SubtitleTrack;
  revision: SubtitleTrack;
}

export const categories = ['Timing', 'Text', 'Audio', 'Video', 'Other'] as const;
export type Category = (typeof categories)[number];

export interface Issue {
  id: string;
  timestampMs: number;
  category: Category;
  note: string;
  status: 'open' | 'resolved';
  cue: Cue | null;
  track?: { side: SubtitleSide; name: string };
  comparison?: ComparisonEvidence;
}

export function timecode(ms: number, includeMilliseconds = false): string {
  const time = Math.max(0, Math.floor(ms));
  const hours = Math.floor(time / 3_600_000);
  const minutes = Math.floor(time / 60_000) % 60;
  const seconds = Math.floor(time / 1000) % 60;
  const clock = [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
  return includeMilliseconds ? `${clock}.${String(time % 1000).padStart(3, '0')}` : clock;
}

export function cuesAt(cues: Cue[], timestampMs: number): Cue[] {
  return cues.filter(({ startMs, endMs }) => startMs <= timestampMs && timestampMs < endMs);
}
