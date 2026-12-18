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

export function parseIssueReport(text: string): IssueReport {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The issue report is not valid JSON.');
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('This file is not a supported CutCue Studio issue report.');
  }
  const candidate = raw as Record<string, unknown>;
  if (candidate.kind === 'transfer-summary') {
    throw new Error('This file is a transfer summary, not an issue report.');
  }
  if (candidate.kind === 'review-backup') {
    throw new Error('This file is a full review backup. Use Backup to restore it.');
  }
  if (candidate.schemaVersion !== 1) {
    throw new Error('This file is not a supported CutCue Studio issue report.');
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
