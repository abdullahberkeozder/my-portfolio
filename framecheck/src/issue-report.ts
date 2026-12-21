import { timecode, type Issue } from './review';
import { isIssue } from './review-backup';

export interface IssueReport {
  schemaVersion: 1;
  media: {
    filename: string;
    durationMs: number;
  };
  issues: Issue[];
}

// Adapted from subtitle-editor's lib/format.ts (MIT, copyright 2025 laubonghaudoi).
// Source revision 65b0f194fc861f91e023c6860ba5f6288b071a66.
function toCsvCell(value: string | number): string {
  const text = String(value);
  const cell = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@]/.test(text) ? `'${text}` : text;
  if (cell === '') return '""';
  if (/[",\r\n]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

function issueTrackLabel(issue: Issue): string {
  if (issue.track) {
    return `${issue.track.side === 'revision' ? 'Revision' : 'Baseline'} · ${issue.track.name}`;
  }
  if (issue.comparison) {
    return `${issue.comparison.baseline.name} → ${issue.comparison.revision.name}`;
  }
  return '';
}

export function buildIssueCsv(filename: string, issues: Issue[]): string {
  const header = ['media', 'timestamp_ms', 'timecode', 'status', 'category', 'note', 'subtitle', 'track'];
  const rows = issues.map((issue) => [
    filename,
    issue.timestampMs,
    timecode(issue.timestampMs, true),
    issue.status,
    issue.category,
    issue.note,
    issue.cue?.text ?? '',
    issueTrackLabel(issue),
  ]);
  return [header, ...rows].map((row) => row.map(toCsvCell).join(',')).join('\r\n');
}

function smpteTimecode(ms: number, fps = 24): string {
  const safe = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  const frames = Math.floor(((safe % 1000) / 1000) * fps);
  return [hours, minutes, seconds, frames].map((part) => String(part).padStart(2, '0')).join(':');
}

const resolveMarkerColors: Record<Issue['category'], string> = {
  Timing: 'ResolveColorRed',
  Text: 'ResolveColorBlue',
  Audio: 'ResolveColorCyan',
  Video: 'ResolveColorPurple',
  Other: 'ResolveColorCream',
};

export function buildPremiereMarkerCsv(filename: string, issues: Issue[], fps = 24): string {
  const header = ['Marker Name', 'Description', 'In', 'Out', 'Duration', 'Marker Type'];
  const sorted = [...issues].sort((a, b) => a.timestampMs - b.timestampMs);
  const rows = sorted.map((issue) => {
    const outMs = Math.max(issue.timestampMs + 1000, issue.cue?.endMs ?? issue.timestampMs + 1000);
    const cueText = issue.cue ? ` | "${issue.cue.text.replace(/\r?\n/g, ' ')}"` : '';
    return [
      `[${issue.category}] ${issue.status === 'resolved' ? 'Resolved' : 'Open'}`,
      `${issue.note}${cueText}${filename ? ` (${filename})` : ''}`,
      smpteTimecode(issue.timestampMs, fps),
      smpteTimecode(outMs, fps),
      smpteTimecode(outMs - issue.timestampMs, fps),
      'Comment',
    ];
  });
  return [header, ...rows].map((row) => row.map(toCsvCell).join(',')).join('\r\n');
}

export function buildResolveMarkerEdl(title: string, issues: Issue[], fps = 24): string {
  const cleanTitle = title.replace(/[\r\n|]+/g, ' ').trim() || 'FrameCheck';
  const sorted = [...issues].sort((a, b) => a.timestampMs - b.timestampMs);
  const lines = [`TITLE: ${cleanTitle}`, 'FCM: NON-DROP FRAME', ''];
  sorted.forEach((issue, index) => {
    const event = String(index + 1).padStart(3, '0');
    const inTc = smpteTimecode(issue.timestampMs, fps);
    const outTc = smpteTimecode(issue.timestampMs + Math.round(1000 / fps), fps);
    const color = issue.status === 'resolved' ? 'ResolveColorGreen' : resolveMarkerColors[issue.category];
    const message = `[${issue.category}] ${issue.note}`.replace(/[\r\n|]+/g, ' ').trim();
    lines.push(`${event}  001      V     C        ${inTc} ${outTc} ${inTc} ${outTc}`);
    lines.push(`* FROM CLIP NAME: ${cleanTitle}`);
    lines.push(` |C:${color} |M:${message} |D:1`);
    lines.push('');
  });
  return lines.join('\r\n');
}

export function parseIssueReport(text: string): IssueReport {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The issue report is not valid JSON.');
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('This file is not a supported FrameCheck issue report.');
  }
  const candidate = raw as Record<string, unknown>;
  if (candidate.kind === 'transfer-summary') {
    throw new Error('This file is a transfer summary, not an issue report.');
  }
  if (candidate.kind === 'review-backup') {
    throw new Error('This file is a full review backup. Use Backup to restore it.');
  }
  if (candidate.schemaVersion !== 1) {
    throw new Error('This file is not a supported FrameCheck issue report.');
  }
  const media = candidate.media as Partial<IssueReport['media']> | undefined;
  if (typeof media !== 'object' || media === null
    || typeof media.filename !== 'string'
    || typeof media.durationMs !== 'number' || !Number.isFinite(media.durationMs) || media.durationMs < 0) {
    throw new Error('The issue report is missing valid media metadata.');
  }
  if (!Array.isArray(candidate.issues) || !candidate.issues.every(isIssue)) {
    throw new Error('The issue report contains invalid issue entries.');
  }
  return {
    schemaVersion: 1,
    media: { filename: media.filename, durationMs: Math.floor(media.durationMs) },
    issues: candidate.issues,
  };
}

export function mergeImportedIssues(existing: Issue[], incoming: Issue[]): {
  issues: Issue[];
  added: number;
  skipped: number;
} {
  const seen = new Set(existing.map((issue) => issue.id));
  const next = [...existing];
  let added = 0;
  let skipped = 0;
  for (const issue of incoming) {
    if (seen.has(issue.id)) {
      skipped += 1;
      continue;
    }
    seen.add(issue.id);
    next.push(issue);
    added += 1;
  }
  return { issues: next, added, skipped };
}
