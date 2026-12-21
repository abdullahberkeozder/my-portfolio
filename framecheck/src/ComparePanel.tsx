import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, AudioLines, Download, Plus, RotateCcw } from 'lucide-react';
import { timecode, type ComparisonEvidence, type Cue, type SubtitleTrack } from './review';
import { compareCueText, compareSubtitles, comparisonLabels, signedMs, type ComparisonRow } from './subtitle-comparison';
import { downloadSrt } from './subtitle-export';
import type { SyncMedia } from './SyncPanel';
import {
  downloadTransferSummary, transferMethodLabels, unresolvedReasonLabels, type TransferSummary,
} from './transfer-summary';
import BatchConformBox from './BatchConformBox';

type Side = 'baseline' | 'revision';
type Filter = 'changes' | 'all' | 'text' | 'timing' | 'added' | 'removed' | 'regrouped';

interface Props {
  baseline: SubtitleTrack;
  revision?: SubtitleTrack;
  transferSummary?: TransferSummary;
  previousRevisionName?: string;
  preview: Side;
  canEdit: boolean;
  media: SyncMedia;
  delayedSample?: SubtitleTrack;
  cutSample?: SubtitleTrack;
  onImport: (side: Side) => void;
  onPreview: (side: Side) => void;
  onSeek: (timestampMs: number) => void;
  onReport: (evidence: ComparisonEvidence, note: string) => void;
  onSyncPreview: (track: SubtitleTrack | null) => void;
  onUseSyncedRevision: (track: SubtitleTrack, onAccepted: () => void, summary?: TransferSummary) => void;
  onUndoRevision?: () => void;
  workspaceMode?: 'review' | 'conform' | 'diff';
}

const PAGE_SIZE = 30;
const filters: Array<[Filter, string]> = [
  ['changes', 'Changes only'], ['all', 'All rows'], ['text', 'Text changes'], ['timing', 'Timing changes'],
  ['added', 'Added'], ['removed', 'Removed'], ['regrouped', 'Segmentation changes'],
];

function matchesFilter(row: ComparisonRow, filter: Filter) {
  if (filter === 'all') return true;
  if (filter === 'changes') return row.kind !== 'unchanged';
  if (row.kind === 'text-timing') return filter === 'text' || filter === 'timing';
  return row.kind === filter;
}

function ComparisonSide({ side, cues, parts, onJump }: {
  side: Side;
  cues: Cue[];
  parts: ReturnType<typeof compareCueText>;
  onJump: (side: Side, timestampMs: number) => void;
}) {
  const label = side === 'baseline' ? 'Baseline' : 'Revision';
  const sideParts = parts.filter((part) => side === 'baseline' ? !part.added : !part.removed);
  return (
    <div className="comparison-side">
      <div className="comparison-side-label">{label}</div>
      {cues.length ? (
        <>
          <div className="comparison-timecodes">
            {cues.map((cue) => {
              const offset = cue.endMs < 3_600_000 ? 3 : 0;
              const start = timecode(cue.startMs, true);
              const end = timecode(cue.endMs, true);
              return (
                <div className="comparison-interval" key={cue.id}>
                  <button className="issue-time" type="button" onClick={() => onJump(side, cue.startMs)}
                    aria-label={`Seek to ${label.toLowerCase()} at ${start}`}>{start.slice(offset)}</button>
                  <span title={`Ends at ${end}`}>→ {end.slice(offset)}</span>
                </div>
              );
            })}
          </div>
          <p>{sideParts.map((part, index) => part.added
            ? <ins key={index}>{part.value}</ins>
            : part.removed ? <del key={index}>{part.value}</del> : <span key={index}>{part.value}</span>)}</p>
        </>
      ) : <p className="comparison-missing">No cue</p>}
    </div>
  );
}

type SyncComponent = typeof import('./SyncPanel').default;

export default function ComparePanel({ baseline, revision, transferSummary, previousRevisionName, preview, canEdit, media, delayedSample, cutSample,
  onImport, onPreview, onSeek, onReport, onSyncPreview, onUseSyncedRevision, onUndoRevision, workspaceMode }: Props) {
  const [filter, setFilter] = useState<Filter>('changes');
  const [tolerance, setTolerance] = useState(100);
  const [page, setPage] = useState(0);
  const [showSync, setShowSync] = useState<false | 'timing' | 'audio' | 'image' | 'manual'>(false);
  const [SyncPanel, setSyncPanel] = useState<SyncComponent | null>(null);
  const [syncLoad, setSyncLoad] = useState<'idle' | 'loading' | 'error'>('idle');
  const list = useRef<HTMLOListElement>(null);
  const ready = Boolean(baseline.cues.length && revision?.cues.length);
  const rows = useMemo(() => baseline.cues.length && revision?.cues.length
    ? compareSubtitles(baseline.cues, revision.cues, tolerance)
    : [], [baseline.cues, revision, tolerance]);
  const filtered = useMemo(() => rows.filter((row) => matchesFilter(row, filter)), [rows, filter]);
  const changes = useMemo(() => rows.filter((row) => row.kind !== 'unchanged').length, [rows]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1));
  const visible = useMemo(() => filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map((row) => ({
    row,
    parts: compareCueText(row.baseline.map((cue) => cue.text).join('\n'), row.revision.map((cue) => cue.text).join('\n')),
  })), [currentPage, filtered]);

  function movePage(next: number) {
    setPage(next);
    if (list.current) list.current.scrollTop = 0;
  }

  function jump(side: Side, time: number) {
    onPreview(side);
    onSeek(time);
  }

  function openSync(mode: 'timing' | 'audio' | 'image' | 'manual') {
    setShowSync(mode);
    if (SyncPanel || syncLoad === 'loading') return;
    setSyncLoad('loading');
    void import(/* webpackChunkName: "subtitle-sync" */ './SyncPanel').then((module) => {
      setSyncPanel(() => module.default);
      setSyncLoad('idle');
    }).catch(() => setSyncLoad('error'));
  }

  useEffect(() => {
    if (workspaceMode === 'diff') setShowSync(false);
  }, [workspaceMode]);

  if (showSync) {
    return SyncPanel
      ? <SyncPanel baseline={baseline} revision={revision} delayedSample={delayedSample} cutSample={cutSample} media={media}
          canEdit={canEdit} onSeek={onSeek} onPreview={onSyncPreview} onUse={onUseSyncedRevision}
          transfer={showSync === 'timing' ? undefined : showSync} onBack={() => setShowSync(false)} />
      : <div className="panel-empty" role="status">
          {syncLoad === 'error' ? <button className="button" type="button" onClick={() => openSync(showSync)}>Retry sync timing</button> : 'Loading sync timing…'}
          <button className="text-button" type="button" onClick={() => setShowSync(false)}>Back to comparison</button>
        </div>;
  }

  return (
    <>
      <div className="comparison-tracks">
        {([['baseline', baseline], ['revision', revision]] as const).map(([side, track]) => {
          const label = side === 'baseline' ? 'Baseline' : 'Revision';
          return (
            <div key={side} className="comparison-track">
              <div><strong>{label}</strong><span title={track?.name}>{track?.name || 'No file loaded'}</span></div>
              <div className="comparison-track-actions">
                {side === 'revision' && previousRevisionName && onUndoRevision && (
                  <button className="button" type="button" onClick={onUndoRevision} disabled={!canEdit}
                    aria-label={`Undo revision change and restore ${previousRevisionName}`}
                    title={`Restore ${previousRevisionName}`}>
                    <RotateCcw size={14} /> Undo
                  </button>
                )}
                <button className="button" type="button" aria-label={`${track?.name ? 'Replace' : 'Load'} ${label.toLowerCase()}`}
                  onClick={() => { movePage(0); onImport(side); }} disabled={!canEdit}><ArrowDownToLine size={14} />{track?.name ? 'Replace' : 'Load'}</button>
              </div>
            </div>
          );
        })}
      </div>
      <div className={workspaceMode === 'conform' ? 'comparison-sync-entry conform-highlighted' : 'comparison-sync-entry'}>
        <button className="button" type="button" disabled={!canEdit || (!baseline.cues.length && !revision?.cues.length)}
          onClick={() => openSync('timing')}><AudioLines size={15} /> Sync timing</button>
        <button className="button" type="button" disabled={!canEdit} onClick={() => openSync('audio')}>Transfer by audio</button>
        <button className="button" type="button" disabled={!canEdit} onClick={() => openSync('image')}>Transfer by picture</button>
        <button className="button" type="button" disabled={!canEdit} onClick={() => openSync('manual')}>Manual align</button>
      </div>
      {revision && transferSummary && (
        <section className="saved-transfer-summary" aria-label="Saved transfer summary">
          <div className="saved-transfer-heading">
            <strong>{transferMethodLabels[transferSummary.method]}</strong>
            <span>
              {transferSummary.sections.length} {transferSummary.sections.length === 1 ? 'section' : 'sections'}
              {' · '}
              {transferSummary.skippedCues.length} skipped
            </span>
          </div>
          <dl className="transfer-files saved-transfer-files">
            {transferSummary.files.sourceVideo && (
              <>
                <dt>Source video</dt><dd>{transferSummary.files.sourceVideo}</dd>
              </>
            )}
            <dt>Source subtitles</dt><dd>{transferSummary.files.sourceSubtitles}</dd>
            <dt>Destination video</dt><dd>{transferSummary.files.destinationVideo}</dd>
            <dt>Section shifts</dt>
            <dd>{transferSummary.sections.map(({ offsetMs }) => signedMs(offsetMs)).join(', ')}</dd>
          </dl>
          {transferSummary.skippedCues.length > 0 && (
            <details className="cut-review-list">
              <summary>Skipped cues <span>{transferSummary.skippedCues.length}</span></summary>
              <ul>
                {transferSummary.skippedCues.map((cue) => (
                  <li key={cue.id}>
                    <time>{timecode(cue.startMs, true)}</time>
                    <span>
                      {cue.text}
                      <span className="cut-review-reason">{unresolvedReasonLabels[cue.reason]}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="sync-actions">
            <button type="button" className="button" onClick={() => downloadSrt(revision)}>
              <Download size={15} /> Download SRT
            </button>
            <button type="button" className="button" onClick={() => downloadTransferSummary(transferSummary)}>
              <Download size={15} /> Download summary JSON
            </button>
          </div>
          {transferSummary.sections.length > 0 && <BatchConformBox summary={transferSummary} />}
        </section>
      )}
      {ready && revision ? (
        <>
          <div className="comparison-tools">
            <div>
              <label htmlFor="comparison-filter">Show</label>
              <select id="comparison-filter" value={filter} onChange={(event) => { setFilter(event.target.value as Filter); movePage(0); }}>
                {filters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="comparison-tolerance">Timing tolerance</label>
              <select id="comparison-tolerance" value={tolerance} onChange={(event) => { setTolerance(Number(event.target.value)); movePage(0); }}>
                {[0, 50, 100, 250, 500, 1000].map((ms) => <option key={ms} value={ms}>{ms} ms</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="comparison-preview">Video captions</label>
              <select id="comparison-preview" value={preview} onChange={(event) => onPreview(event.target.value as Side)}>
                <option value="baseline">Baseline</option>
                <option value="revision">Revision</option>
              </select>
            </div>
          </div>
          {visible.length ? (
            <ol className="comparison-list" aria-label="Subtitle comparison rows" ref={list}>
              {visible.map(({ row, parts }, index) => {
                const { baseline: before, revision: after, kind, startDeltaMs, endDeltaMs } = row;
                const deltas = startDeltaMs !== null && endDeltaMs !== null && (startDeltaMs !== 0 || endDeltaMs !== 0)
                  ? `Start ${signedMs(startDeltaMs)} · End ${signedMs(endDeltaMs)}` : '';
                const segmentCount = kind === 'regrouped' ? `${before.length} → ${after.length} cues` : '';
                return (
                  <li key={currentPage * PAGE_SIZE + index} className="comparison-row" data-kind={kind}>
                    <div className="comparison-row-heading"><strong>{comparisonLabels[kind]}</strong>
                      {segmentCount && <span>{segmentCount}</span>}
                    </div>
                    {deltas && <p className="comparison-deltas">{deltas}</p>}
                    <div className="comparison-pair">
                      <ComparisonSide side="baseline" cues={before} parts={parts} onJump={jump} />
                      <ComparisonSide side="revision" cues={after} parts={parts} onJump={jump} />
                    </div>
                    {kind !== 'unchanged' && (
                      <button className="issue-status" type="button" disabled={!canEdit} onClick={() => {
                        onReport({ kind, baseline: { name: baseline.name, cues: before }, revision: { name: revision.name, cues: after } },
                          [comparisonLabels[kind], segmentCount, deltas].filter(Boolean).join('. '));
                      }}>
                        <Plus size={13} /> Report difference
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : <div className="panel-empty"><p>{changes ? 'No rows for this filter.' : 'No changes at this tolerance.'}</p></div>}
          {filtered.length > PAGE_SIZE && <div className="comparison-pagination">
            <button className="button" type="button" disabled={currentPage === 0} onClick={() => movePage(currentPage - 1)}>Previous</button>
            <span>{currentPage + 1} / {Math.ceil(filtered.length / PAGE_SIZE)}</span>
            <button className="button" type="button" disabled={(currentPage + 1) * PAGE_SIZE >= filtered.length}
              onClick={() => movePage(currentPage + 1)}>Next</button>
          </div>}
          <div className="panel-footer">{changes} {changes === 1 ? 'change' : 'changes'} · {rows.length} rows</div>
        </>
      ) : <div className="panel-empty"><p>Load both subtitle versions to compare text and timing.</p></div>}
    </>
  );
}
