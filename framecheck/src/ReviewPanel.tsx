import { useEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent, type KeyboardEvent } from 'react';
import { AlignLeft, Check, ClipboardCheck, Columns2, Download, Flag, LocateFixed, Merge, Pencil, Plus, Redo2, RotateCcw, Scissors, Search, Trash2, Undo2, Upload } from 'lucide-react';
import { categories, plainCueText, timecode, type Category, type Cue, type Issue } from './review';
import { parseTimecodeMs } from './manual-alignment';
import { QualityPanel } from './QualityPanel';
import { checkLabels, type QualityFinding, type QualityLimits } from './subtitle-quality';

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
  onExportSubtitles: () => void;
  onEditCue: (cueId: string, patch: { startMs: number; endMs: number; text: string; rawText?: string }) => void;
  canUndoCue: boolean;
  canRedoCue: boolean;
  onUndoCue: () => void;
  onRedoCue: () => void;
  onAddCue: () => { id: string; startMs: number; endMs: number } | null;
  onSplitCue: (cueId: string) => void;
  onMergeCue: (cueId: string) => void;
  onDeleteCue: (cueId: string) => void;
  onLimits: (limits: QualityLimits) => void;
  onQualityIssue: (finding: QualityFinding) => void;
}

const shortCheckLabels: Record<QualityFinding['check'], string> = {
  speed: 'CPS',
  length: 'Length',
  lines: 'Lines',
  duration: 'Duration',
  overlap: 'Overlap',
};

export function ReviewPanel({ cues, activeCues, issues, selectedIssueId, findings, limits, canEdit, canUndoDelete, comparison,
  view, onView, onSeek, onSelectIssue, onResolve, onEditIssue, onDeleteIssue, onUndoDelete, onImportIssues, onImport,
  onExportSubtitles, onEditCue, canUndoCue, canRedoCue, onUndoCue, onRedoCue, onAddCue, onSplitCue, onMergeCue, onDeleteCue,
  onLimits, onQualityIssue }: Props) {
  const [search, setSearch] = useState('');
  const [follow, setFollow] = useState(true);
  const [editingCueId, setEditingCueId] = useState<string | null>(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editText, setEditText] = useState('');
  const [editError, setEditError] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [ComparePanel, setComparePanel] = useState<CompareComponent | null>(null);
  const [comparisonState, setComparisonState] = useState<'idle' | 'loading' | 'error'>('idle');
  const list = useRef<HTMLOListElement>(null);
  const issueList = useRef<HTMLOListElement>(null);
  const activeId = activeCues[0]?.id;
  const visibleCues = cues.filter((cue) => cue.text.toLowerCase().includes(search.trim().toLowerCase()));
  const findingsByCue = useMemo(() => {
    const map = new Map<string, QualityFinding[]>();
    for (const finding of findings) {
      const existing = map.get(finding.cue.id);
      if (existing) existing.push(finding);
      else map.set(finding.cue.id, [finding]);
    }
    return map;
  }, [findings]);
  const sortedIssues = [...issues].sort((a, b) => a.timestampMs - b.timestampMs);
  const visibleIssues = sortedIssues.filter((issue) =>
    (statusFilter === 'all' || issue.status === statusFilter)
    && (categoryFilter === 'all' || issue.category === categoryFilter));
  const isFiltered = statusFilter !== 'all' || categoryFilter !== 'all';
  const openCount = issues.filter((issue) => issue.status === 'open').length;

  function beginCueEdit(cue: Cue) {
    if (!canEdit) return;
    setEditingCueId(cue.id);
    setEditStart(timecode(cue.startMs, true));
    setEditEnd(timecode(cue.endMs, true));
    setEditText(cue.rawText ?? cue.text);
    setEditError('');
  }

  function cancelCueEdit() {
    setEditingCueId(null);
    setEditError('');
  }

  function saveCueEdit(event: FormEvent<HTMLFormElement>, cueId: string) {
    event.preventDefault();
    const startMs = parseTimecodeMs(editStart);
    const endMs = parseTimecodeMs(editEnd);
    const raw = editText.trim();
    const plain = plainCueText(raw);
    if (startMs === null || endMs === null) {
      setEditError('Enter valid timecodes (HH:MM:SS.mmm).');
      return;
    }
    if (endMs <= startMs) {
      setEditError('End time must be after start time.');
      return;
    }
    if (!plain) {
      setEditError('Subtitle text cannot be empty.');
      return;
    }
    onEditCue(cueId, {
      startMs,
      endMs,
      text: plain,
      ...(raw !== plain ? { rawText: raw } : {}),
    });
    setEditingCueId(null);
    setEditError('');
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelCueEdit();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  }

  function openCompare() {
    onView('compare');
    if (ComparePanel || comparisonState === 'loading') return;
    setComparisonState('loading');
    void import(/* webpackChunkName: "subtitle-comparison" */ './ComparePanel')
      .then((module) => { setComparePanel(() => module.default); setComparisonState('idle'); })
      .catch(() => setComparisonState('error'));
  }

  useEffect(() => {
    if (view === 'compare' && !ComparePanel && comparisonState === 'idle') {
      setComparisonState('loading');
      void import(/* webpackChunkName: "subtitle-comparison" */ './ComparePanel')
        .then((module) => { setComparePanel(() => module.default); setComparisonState('idle'); })
        .catch(() => setComparisonState('error'));
    }
  }, [view, ComparePanel, comparisonState]);

  useEffect(() => {
    if (editingCueId && !cues.some((cue) => cue.id === editingCueId)) {
      setEditingCueId(null);
      setEditError('');
    }
  }, [cues, editingCueId]);

  useEffect(() => {
    const container = list.current;
    if (!follow || !container || !activeId || editingCueId) return;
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
              <Search size={15} aria-hidden="true" />
              <input type="search" aria-label="Search subtitles" placeholder="Search subtitles…" value={search}
                onChange={(event) => setSearch(event.target.value)} />
            </label>
            <div className="cue-action-capsule" role="group" aria-label="Subtitle actions">
              <button className="capsule-btn capsule-add" type="button" disabled={!canEdit}
                aria-label="Add subtitle cue" title="Add subtitle cue"
                onClick={() => {
                  const created = onAddCue();
                  if (created) {
                    setEditingCueId(created.id);
                    setEditStart(timecode(created.startMs, true));
                    setEditEnd(timecode(created.endMs, true));
                    setEditText('New subtitle');
                    setEditError('');
                  }
                }}>
                <Plus size={13} aria-hidden="true" /> Cue
              </button>
              <span className="capsule-sep" aria-hidden="true" />
              <button className="icon-button capsule-icon" type="button" disabled={!canEdit || !canUndoCue}
                aria-label="Undo subtitle edit" title="Undo subtitle edit (Ctrl+Z)" onClick={onUndoCue}>
                <Undo2 size={14} />
              </button>
              <button className="icon-button capsule-icon" type="button" disabled={!canEdit || !canRedoCue}
                aria-label="Redo subtitle edit" title="Redo subtitle edit (Ctrl+Y)" onClick={onRedoCue}>
                <Redo2 size={14} />
              </button>
              <span className="capsule-sep" aria-hidden="true" />
              <button className="icon-button capsule-icon" type="button" aria-pressed={follow}
                title="Follow playback" aria-label="Follow playback" onClick={() => setFollow(!follow)}>
                <LocateFixed size={14} />
              </button>
            </div>
          </div>
          {visibleCues.length ? (
            <ol className="cue-list" ref={list} aria-label="Subtitle cues">
              {visibleCues.map((cue) => {
                const active = activeCues.includes(cue);
                const sec = ((cue.endMs - cue.startMs) / 1000).toFixed(1);
                const cueFindings = findingsByCue.get(cue.id);
                const isEditing = editingCueId === cue.id;
                return (
                  <li key={cue.id} data-cue={cue.id} className={active ? 'active-cue' : undefined}>
                    {isEditing ? (
                      <form className="cue-editor" onSubmit={(event) => saveCueEdit(event, cue.id)} onKeyDown={handleEditorKeyDown}>
                        <div className="cue-editor-times">
                          <label>
                            <span>Start</span>
                            <input type="text" aria-label="Subtitle start time" value={editStart}
                              onChange={(event) => { setEditStart(event.target.value); setEditError(''); }} />
                          </label>
                          <label>
                            <span>End</span>
                            <input type="text" aria-label="Subtitle end time" value={editEnd}
                              onChange={(event) => { setEditEnd(event.target.value); setEditError(''); }} />
                          </label>
                        </div>
                        <textarea aria-label="Subtitle text" rows={2} value={editText} autoFocus
                          onChange={(event) => { setEditText(event.target.value); setEditError(''); }} />
                        {editError && <p className="cue-editor-error" role="alert">{editError}</p>}
                        <div className="cue-editor-footer">
                          <div className="cue-editor-tools">
                            <button className="icon-button" type="button" aria-label="Split subtitle" title="Split subtitle"
                              disabled={cue.endMs - cue.startMs < 400}
                              onClick={() => { onSplitCue(cue.id); cancelCueEdit(); }}>
                              <Scissors size={13} />
                            </button>
                            <button className="icon-button" type="button" aria-label="Merge with next subtitle" title="Merge with next subtitle"
                              disabled={cues.findIndex((item) => item.id === cue.id) >= cues.length - 1}
                              onClick={() => { onMergeCue(cue.id); cancelCueEdit(); }}>
                              <Merge size={13} />
                            </button>
                            <button className="icon-button" type="button" aria-label="Delete subtitle" title="Delete subtitle"
                              onClick={() => { onDeleteCue(cue.id); cancelCueEdit(); }}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div className="cue-editor-actions">
                            <button className="button" type="button" onClick={cancelCueEdit}>Cancel</button>
                            <button className="button primary" type="submit">Save</button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <div className="cue-row">
                        <button className="cue-button" type="button" aria-current={active ? 'time' : undefined}
                          onClick={() => onSeek(cue.startMs, cue)}
                          onDoubleClick={() => beginCueEdit(cue)}>
                          <span className="cue-meta">
                            <span className="cue-time">{timecode(cue.startMs)}</span>
                            <span className="cue-dur">{sec}s</span>
                          </span>
                          <span className="cue-body">
                            <span className="cue-text">{cue.text}</span>
                            {cueFindings && (
                              <span className="cue-qc-badges">
                                {cueFindings.map((finding) => (
                                  <span key={finding.id} className="cue-qc-pill" data-check={finding.check}
                                    title={`${checkLabels[finding.check]}: ${finding.detail}`}>
                                    {shortCheckLabels[finding.check]}
                                  </span>
                                ))}
                              </span>
                            )}
                          </span>
                        </button>
                        <button className="cue-edit-button icon-button" type="button" disabled={!canEdit}
                          title="Edit subtitle" aria-label={`Edit subtitle at ${timecode(cue.startMs, true)}`}
                          onClick={() => beginCueEdit(cue)}>
                          <Pencil size={13} />
                        </button>
                      </div>
                    )}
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
          <div className="panel-footer panel-footer-split">
            <span>{search.trim() ? `${visibleCues.length} of ${cues.length}` : cues.length} cues</span>
            <button className="button footer-action" type="button" disabled={!cues.length} onClick={onExportSubtitles}>
              <Download size={12} /> Export SRT
            </button>
          </div>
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
                    <button className="issue-status issue-status-primary" type="button" disabled={!canEdit} onClick={() => onResolve(issue)}>
                      {issue.status === 'resolved' && <Check size={13} />}
                      {issue.status === 'open' ? 'Mark resolved' : 'Resolved · reopen'}
                    </button>
                    <button className="issue-status issue-action-subtle" type="button" disabled={!canEdit}
                      aria-label={`Edit issue at ${timecode(issue.timestampMs, true)}`}
                      onClick={() => onEditIssue(issue)}>
                      <Pencil size={12} /> Edit
                    </button>
                    <button className="issue-status issue-action-subtle" type="button" disabled={!canEdit}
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
          <div className="panel-footer panel-footer-split">
            <span>{isFiltered ? `${visibleIssues.length} of ${issues.length} shown · ${openCount} open` : `${openCount} open`}</span>
            <button className="button footer-action" type="button" disabled={!canEdit} onClick={onImportIssues}>
              <Upload size={12} /> Import JSON
            </button>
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
