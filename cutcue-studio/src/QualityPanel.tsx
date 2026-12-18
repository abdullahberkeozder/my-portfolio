import { useState, type FormEvent } from 'react';
import { Check, Plus, SlidersHorizontal } from 'lucide-react';
import { timecode } from './review';
import { checkLabels, defaultQualityLimits, type QualityFinding, type QualityLimits } from './subtitle-quality';

interface Props {
  hasCues: boolean;
  findings: QualityFinding[];
  limits: QualityLimits;
  onLimits: (limits: QualityLimits) => void;
  onSeek: (timestampMs: number) => void;
  onIssue: (finding: QualityFinding) => void;
}

const limitFields = [
  ['maxCps', 'Characters per second', 1, 200],
  ['maxCharacters', 'Characters per line', 1, 300],
  ['maxLines', 'Lines per subtitle', 1, 20],
  ['minDurationMs', 'Minimum duration (ms)', 1, 60_000],
  ['maxDurationMs', 'Maximum duration (ms)', 1, 60_000],
] as const;

export function QualityPanel({ hasCues, findings, limits, onLimits, onSeek, onIssue }: Props) {
  const [filter, setFilter] = useState<QualityFinding['check'] | 'all'>('all');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const visible = filter === 'all' ? findings : findings.filter((finding) => finding.check === filter);

  function applyLimits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const next = Object.fromEntries(limitFields.map(([name]) => [name, Number(fields.get(name))])) as unknown as QualityLimits;
    if (next.minDurationMs > next.maxDurationMs) {
      setError('Minimum duration must be at or below maximum duration.');
      return;
    }
    onLimits(next);
    setError('');
    setEditing(false);
  }

  return (
    <>
      <div className="checks-toolbar">
        <label className="sr-only" htmlFor="check-filter">Filter checks</label>
        <select className="check-select" id="check-filter" value={filter}
          onChange={(event) => setFilter(event.target.value as typeof filter)}>
          <option value="all">All checks</option>
          {Object.entries(checkLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button type="button" className="button check-limits-button" aria-expanded={editing}
          onClick={() => { setError(''); setEditing(!editing); }}><SlidersHorizontal size={14} /> Limits</button>
      </div>
      {editing && (
        <form className="check-limits-form" onSubmit={applyLimits}>
          {limitFields.map(([name, label, min, max]) => (
            <label key={name}>{label}
              <input name={name} type="number" required min={min} max={max} step={1} defaultValue={limits[name]} />
            </label>
          ))}
          {error && <p role="alert">{error}</p>}
          <div className="check-limit-actions">
            <button className="button" type="button" onClick={() => {
              onLimits(defaultQualityLimits);
              setError('');
              setEditing(false);
            }}>Reset limits</button>
            <button className="button primary" type="submit">Apply limits</button>
          </div>
        </form>
      )}
      {visible.length ? (
        <ol className="check-list" aria-label="Subtitle quality findings">
          {visible.map((finding) => (
            <li key={finding.id}>
              <div className="check-row-heading">
                <button type="button" className="issue-time" onClick={() => onSeek(finding.cue.startMs)}
                  aria-label={`Seek to ${checkLabels[finding.check]} at ${timecode(finding.cue.startMs, true)}`}>
                  {timecode(finding.cue.startMs, true)}
                </button>
                <span>{checkLabels[finding.check]}</span>
              </div>
              <div className="check-measure">{finding.detail}</div>
              <p>{finding.cue.text}</p>
              <button className="issue-status" type="button" onClick={() => onIssue(finding)}><Plus size={13} /> Report issue</button>
            </li>
          ))}
        </ol>
      ) : (
        <div className="panel-empty check-empty">
          {hasCues && !findings.length && <Check size={17} aria-hidden="true" />}
          <p>{hasCues ? findings.length ? 'No findings for this check.' : 'No findings at these limits.' : 'Import subtitles to run checks.'}</p>
        </div>
      )}
      <div className="panel-footer">{visible.length === findings.length ? findings.length : `${visible.length} of ${findings.length}`} findings</div>
    </>
  );
}
