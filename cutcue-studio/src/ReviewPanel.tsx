import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AlignLeft, Check, ClipboardCheck, Columns2, Flag, LocateFixed, Pencil, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import { categories, timecode, type Category, type Cue, type Issue } from './review';
import { QualityPanel } from './QualityPanel';
import type { QualityFinding, QualityLimits } from './subtitle-quality';

type CompareComponent = typeof import('./ComparePanel').default;

interface Props {
  cues: Cue[];
  activeCues: Cue[];
  issues: Issue[];
  selectedIssueId: string | null;
  findings: QualityFinding[];
  limits: QualityLimits;
  canEdit: boolean;
  canUndoDelete: boolean;
  view: 'subtitles' | 'issues' | 'checks' | 'compare';
  comparison: ComponentProps<CompareComponent>;
  onView: (view: Props['view']) => void;
  onSeek: (time: number, cue?: Cue) => void;
  onSelectIssue: (issue: Issue) => void;
  onResolve: (issue: Issue) => void;
  onEditIssue: (issue: Issue) => void;
  onDeleteIssue: (issue: Issue) => void;
  onUndoDelete: () => void;
  onImportIssues: () => void;
  onImport: () => void;
  onLimits: (limits: QualityLimits) => void;
  onQualityIssue: (finding: QualityFinding) => void;
}

export function ReviewPanel({ cues, activeCues, issues, selectedIssueId, findings, limits, canEdit, canUndoDelete, comparison,
  view, onView, onSeek, onSelectIssue, onResolve, onEditIssue, onDeleteIssue, onUndoDelete, onImportIssues, onImport, onLimits, onQualityIssue }: Props) {
  const [search, setSearch] = useState('');
  const [follow, setFollow] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [ComparePanel, setComparePanel] = useState<CompareComponent | null>(null);
  const [comparisonState, setComparisonState] = useState<'idle' | 'loading' | 'error'>('idle');
  const list = useRef<HTMLOListElement>(null);
  const issueList = useRef<HTMLOListElement>(null);
  const activeId = activeCues[0]?.id;
  const visibleCues = cues.filter((cue) => cue.text.toLowerCase().includes(search.trim().toLowerCase()));
  const sortedIssues = [...issues].sort((a, b) => a.timestampMs - b.timestampMs);
  const visibleIssues = sortedIssues.filter((issue) =>
    (statusFilter === 'all' || issue.status === statusFilter)
    && (categoryFilter === 'all' || issue.category === categoryFilter));
  const isFiltered = statusFilter !== 'all' || categoryFilter !== 'all';
  const openCount = issues.filter((issue) => issue.status === 'open').length;

  function openCompare() {
    onView('compare');
    if (ComparePanel || comparisonState === 'loading') return;
    setComparisonState('loading');
    void import(/* webpackChunkName: "subtitle-comparison" */ './ComparePanel')
      .then((module) => { setComparePanel(() => module.default); setComparisonState('idle'); })
      .catch(() => setComparisonState('error'));
  }

  useEffect(() => {
    const container = list.current;
    if (!follow || !container || !activeId) return;
    const active = Array.from(container.children).find((row) => (row as HTMLElement).dataset.cue === activeId);
    if (!active) return;
    const item = active.getBoundingClientRect();
    const viewport = container.getBoundingClientRect();
    if (item.bottom > viewport.bottom || item.top < viewport.top) {
      container.scrollTop += item.top - viewport.top;
    }
  }, [activeId, cues, follow, search, view]);

  useEffect(() => {
    if (!selectedIssueId) return;
    const selected = issues.find((issue) => issue.id === selectedIssueId);
    if (!selected) return;
    if (statusFilter !== 'all' && selected.status !== statusFilter) setStatusFilter('all');
    if (categoryFilter !== 'all' && selected.category !== categoryFilter) setCategoryFilter('all');
  }, [selectedIssueId]);

  useEffect(() => {
    const container = issueList.current;
    const selected = container?.querySelector('[data-selected="true"]');
    if (!container || !selected) return;
    const item = selected.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) container.scrollTop += item.top - bounds.top;
  }, [selectedIssueId, view]);

  return (
    <aside className="review-panel" aria-label="Review notes">
      <div className="panel-tabs" role="group" aria-label="Review panel">
        <button type="button" aria-pressed={view === 'subtitles'} onClick={() => onView('subtitles')}>
          <AlignLeft size={16} /> Subtitles <span className="counter">{cues.length}</span>
        </button>
        <button type="button" aria-pressed={view === 'issues'} onClick={() => onView('issues')}>
          <Flag size={15} /> Issues <span className="counter">{issues.length}</span>
        </button>
        <button type="button" aria-pressed={view === 'checks'} onClick={() => onView('checks')}>
          <ClipboardCheck size={15} /> Checks <span className="counter">{findings.length}</span>
        </button>
        <button type="button" aria-pressed={view === 'compare'} onClick={openCompare}>
          <Columns2 size={15} /> Compare
        </button>
      </div>
      {view === 'subtitles' ? (
        <>
          <div className="panel-tools">
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <input type="search" aria-label="Search subtitles" placeholder="Search subtitles…" value={search}
                onChange={(event) => setSearch(event.target.value)} />
            </label>
            <button className="icon-button follow-button" type="button" aria-pressed={follow}
              title="Follow playback" aria-label="Follow playback" onClick={() => setFollow(!follow)}>
              <LocateFixed size={17} />
            </button>
          </div>
          {visibleCues.length ? (
            <ol className="cue-list" ref={list} aria-label="Subtitle cues">
              {visibleCues.map((cue) => {
                const active = activeCues.includes(cue);
                const sec = ((cue.endMs - cue.startMs) / 1000).toFixed(1);
                return (
                  <li key={cue.id} data-cue={cue.id} className={active ? 'active-cue' : undefined}>
                    <button className="cue-button" type="button" aria-current={active ? 'time' : undefined}
                      onClick={() => onSeek(cue.startMs, cue)}>
                      <span className="cue-meta">
                        <span className="cue-time">{timecode(cue.startMs)}</span>
                        <span className="cue-dur">{sec}s</span>
                      </span>
                      <span className="cue-text">{cue.text}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="panel-empty">
              <p>{cues.length ? 'No matching subtitles.' : 'No subtitles loaded.'}</p>
              {!cues.length && <button className="button" type="button" onClick={onImport}>Import subtitles</button>}
            </div>
          )}
          <div className="panel-footer">{search.trim() ? `${visibleCues.length} of ${cues.length}` : cues.length} cues</div>
        </>
      ) : view === 'issues' ? (
        <>
          <div className="issues-toolbar">
            <select className="check-select" aria-label="Filter issues by status" value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
              <option value="all">All statuses</option>
              <option value="open">Open</option>
              <option value="resolved">Resolved</option>
            </select>
            <select className="check-select" aria-label="Filter issues by category" value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value as typeof categoryFilter)}>
              <option value="all">All categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
            <button className="button check-limits-button" type="button" disabled={!canEdit} onClick={onImportIssues}>
              <Upload size={14} /> Import JSON
            </button>
          </div>
          {canUndoDelete && (
            <div className="issue-undo-bar">
              <span>Issue deleted.</span>
              <button className="button" type="button" disabled={!canEdit} onClick={onUndoDelete}>
                <RotateCcw size={13} /> Undo delete
              </button>
            </div>
          )}
          {visibleIssues.length ? (
            <ol className="issue-list" aria-label="Timestamped issues" ref={issueList}>
              {visibleIssues.map((issue) => (
                <li key={issue.id} data-selected={issue.id === selectedIssueId}>
                  <div className="issue-heading">
                    <button className="issue-time" type="button" onClick={() => onSelectIssue(issue)}
                      aria-current={issue.id === selectedIssueId ? 'true' : undefined}
                      aria-label={`Seek to issue at ${timecode(issue.timestampMs, true)}`}>
                      {timecode(issue.timestampMs, true)}
                    </button>
                    <span className="issue-badges">
                      <span className="issue-dot" data-status={issue.status} aria-hidden="true" />
                      <span className="issue-category" data-category={issue.category}>{issue.category}</span>
                    </span>
                  </div>
                  <p>{issue.note}</p>
                  {issue.comparison && <div className="issue-comparison-source">
                    {issue.comparison.baseline.name} → {issue.comparison.revision.name}
                  </div>}
                  {issue.track && <div className="issue-comparison-source">{issue.track.name}</div>}
                  {issue.cue && <blockquote>{issue.cue.text}</blockquote>}
                  <div className="issue-actions">
                    <button className="issue-status" type="button" disabled={!canEdit} onClick={() => onResolve(issue)}>
                      {issue.status === 'resolved' && <Check size={13} />}
                      {issue.status === 'open' ? 'Mark resolved' : 'Resolved · reopen'}
                    </button>
                    <button className="issue-status" type="button" disabled={!canEdit}
                      aria-label={`Edit issue at ${timecode(issue.timestampMs, true)}`}
                      onClick={() => onEditIssue(issue)}>
                      <Pencil size={12} /> Edit
                    </button>
                    <button className="issue-status" type="button" disabled={!canEdit}
                      aria-label={`Delete issue at ${timecode(issue.timestampMs, true)}`}
                      onClick={() => onDeleteIssue(issue)}>
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="panel-empty">
              <p>{issues.length ? 'No issues match the current filter.' : 'No issues recorded yet.'}</p>
              {isFiltered && (
                <button className="button" type="button" onClick={() => { setStatusFilter('all'); setCategoryFilter('all'); }}>
                  Clear filters
                </button>
              )}
            </div>
          )}
          <div className="panel-footer">
            {isFiltered ? `${visibleIssues.length} of ${issues.length} shown · ${openCount} open` : `${openCount} open`}
          </div>
        </>
      ) : view === 'checks' ? (
        <QualityPanel hasCues={cues.length > 0} findings={findings} limits={limits} onLimits={onLimits}
          onSeek={onSeek} onIssue={onQualityIssue} />
      ) : ComparePanel ? <ComparePanel {...comparison} /> : (
        <div className="panel-empty" role="status">
          {comparisonState === 'error' ? (
            <>
              <p>The comparison could not load.</p>
              <button type="button" className="button" onClick={openCompare}>Retry comparison</button>
            </>
          ) : <p>Loading comparison…</p>}
        </div>
      )}
    </aside>
  );
}
