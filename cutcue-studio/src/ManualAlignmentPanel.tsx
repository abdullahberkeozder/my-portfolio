import { useEffect, useState, type FormEvent } from 'react';
import { Clock, Plus, Trash2 } from 'lucide-react';
import CutAlignmentResult from './CutAlignmentResult';
import { alignByManualAnchors, parseTimecodeMs, type ManualAlignmentResult } from './manual-alignment';
import { timecode, type SubtitleTrack } from './review';
import type { SyncMedia } from './SyncPanel';
import type { TransferSummary } from './transfer-summary';

interface Props {
  baseline: SubtitleTrack;
  revision?: SubtitleTrack;
  media: SyncMedia;
  canEdit: boolean;
  onSeek: (ms: number) => void;
  onPreview: (track: SubtitleTrack | null) => void;
  onUse: (track: SubtitleTrack, summary: TransferSummary) => void;
}

interface AnchorRow {
  id: number;
  sourceTime: string;
  destinationTime: string;
}

function defaultRows(track: SubtitleTrack | undefined): AnchorRow[] {
  const first = track?.cues[0];
  const last = track && track.cues.length > 1 ? track.cues.at(-1) : undefined;
  return [
    { id: 1, sourceTime: first ? timecode(first.startMs, true) : '', destinationTime: '' },
    { id: 2, sourceTime: last ? timecode(last.startMs, true) : '', destinationTime: '' },
  ];
}

export default function ManualAlignmentPanel({ baseline, revision, media, canEdit, onSeek, onPreview, onUse }: Props) {
  const initialMode = revision?.cues.length ? 'revision' : baseline.cues.length ? 'baseline' : 'file';
  const [sourceMode, setSourceMode] = useState<'baseline' | 'revision' | 'file'>(initialMode);
  const [uploaded, setUploaded] = useState<(SubtitleTrack & { skipped: number }) | null>(null);
  const activeTrack: (SubtitleTrack & { skipped?: number }) | undefined =
    sourceMode === 'revision' ? revision : sourceMode === 'baseline' ? baseline : uploaded ?? undefined;
  const [rows, setRows] = useState<AnchorRow[]>(() => defaultRows(activeTrack));
  const [nextId, setNextId] = useState(3);
  const [result, setResult] = useState<Extract<ManualAlignmentResult, { sections: unknown }> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => () => onPreview(null), [onPreview]);

  function clearResult() {
    setResult(null);
    setError('');
    onPreview(null);
  }

  function switchSource(mode: 'baseline' | 'revision' | 'file') {
    clearResult();
    setSourceMode(mode);
    const nextTrack = mode === 'revision' ? revision : mode === 'baseline' ? baseline : uploaded ?? undefined;
    setRows(defaultRows(nextTrack));
  }

  async function loadFile(file: File) {
    clearResult();
    const extension = file.name.split('.').at(-1)?.toLowerCase();
    if (extension !== 'srt' && extension !== 'vtt') {
      setError('Choose an SRT or WebVTT subtitle file.');
      return;
    }
    try {
      const { parseSubtitles } = await import(/* webpackChunkName: "subtitle-import" */ './subtitle-import');
      const parsed = await parseSubtitles(await file.text(), extension);
      const track = { name: file.name, cues: parsed.cues, skipped: parsed.skipped };
      setUploaded(track);
      setRows(defaultRows(track));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The subtitle file could not be read.');
    }
  }

  function updateRow(id: number, patch: Partial<AnchorRow>) {
    clearResult();
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function addRow() {
    clearResult();
    setRows((current) => [...current, { id: nextId, sourceTime: '', destinationTime: '' }]);
    setNextId((value) => value + 1);
  }

  function removeRow(id: number) {
    if (rows.length <= 1) return;
    clearResult();
    setRows((current) => current.filter((row) => row.id !== id));
  }

  function align(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit) return;
    clearResult();
    if (!activeTrack?.cues.length) {
      setError('Load source subtitles before aligning.');
      return;
    }
    const anchors = [];
    for (const [index, row] of rows.entries()) {
      const sourceMs = parseTimecodeMs(row.sourceTime);
      const destinationMs = parseTimecodeMs(row.destinationTime);
      if (sourceMs === null || destinationMs === null) {
        setError(`Enter valid timecodes for anchor ${index + 1} (for example 00:00:09.700).`);
        return;
      }
      anchors.push({ sourceMs, destinationMs });
    }
    const output = alignByManualAnchors(activeTrack.cues, anchors, media.durationMs);
    if ('error' in output) {
      setError(output.error);
      return;
    }
    setResult(output);
  }

  return (
    <>
      <form className="sync-controls transfer-controls" onSubmit={align}>
        <p>Match 1 point for a fixed shift, or 2+ points for speed drift and cut sections.</p>
        <div>
          <label htmlFor="manual-source-track">Subtitles to align</label>
          <select id="manual-source-track" value={sourceMode}
            onChange={(event) => switchSource(event.target.value as typeof sourceMode)}>
            {revision?.cues.length ? <option value="revision">Revision · {revision.name}</option> : null}
            {baseline.cues.length ? <option value="baseline">Baseline · {baseline.name}</option> : null}
            <option value="file">Subtitle file (.srt / .vtt)</option>
          </select>
        </div>
        {sourceMode === 'file' && (
          <div>
            <label htmlFor="manual-subtitle-file">Source subtitles</label>
            <input id="manual-subtitle-file" type="file" accept=".srt,.vtt" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void loadFile(file);
            }} />
          </div>
        )}
        <ol className="manual-anchor-list" aria-label="Manual anchor points">
          {rows.map((row, index) => (
            <li key={row.id} className="manual-anchor-row">
              <div className="manual-anchor-heading">
                <strong>Anchor {index + 1}</strong>
                {rows.length > 1 && (
                  <button className="icon-button" type="button" aria-label={`Remove anchor ${index + 1}`}
                    onClick={() => removeRow(row.id)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              {activeTrack && activeTrack.cues.length > 0 && (
                <select aria-label={`Pick source cue for anchor ${index + 1}`} value=""
                  onChange={(event) => {
                    const ms = Number(event.target.value);
                    if (Number.isFinite(ms)) updateRow(row.id, { sourceTime: timecode(ms, true) });
                  }}>
                  <option value="">Pick a source cue…</option>
                  {activeTrack.cues.map((cue) => (
                    <option key={cue.id} value={cue.startMs}>
                      {timecode(cue.startMs, true)} · {cue.text.replace(/\s+/g, ' ').slice(0, 42)}
                    </option>
                  ))}
                </select>
              )}
              <div className="manual-anchor-inputs">
                <label>
                  <span>Source time</span>
                  <input type="text" aria-label={`Anchor ${index + 1} source time`}
                    placeholder="00:00:01.000" value={row.sourceTime}
                    onChange={(event) => updateRow(row.id, { sourceTime: event.target.value })} />
                </label>
                <label>
                  <span>Video time</span>
                  <div className="manual-time-field">
                    <input type="text" aria-label={`Anchor ${index + 1} video time`}
                      placeholder="00:00:01.000" value={row.destinationTime}
                      onChange={(event) => updateRow(row.id, { destinationTime: event.target.value })} />
                    <button className="icon-button" type="button"
                      title={`Use current video time (${timecode(media.positionMs, true)})`}
                      aria-label={`Use current video time for anchor ${index + 1}`}
                      onClick={() => updateRow(row.id, { destinationTime: timecode(media.positionMs, true) })}>
                      <Clock size={14} />
                    </button>
                  </div>
                </label>
              </div>
            </li>
          ))}
        </ol>
        <div className="sync-actions">
          <button className="button" type="button" onClick={addRow} disabled={!canEdit}>
            <Plus size={14} /> Add anchor
          </button>
          <button className="button primary" type="submit" disabled={!activeTrack?.cues.length || !canEdit}>
            Align subtitles
          </button>
        </div>
      </form>
      {error && <p className="sync-message" role="alert">{error}</p>}
      {result && activeTrack && (
        <>
          <p className="sync-message">
            {result.segments.length === 1 && result.segments[0].scale === 1
              ? 'Fixed shift from 1 anchor.'
              : `Time scale: ${result.segments.map((segment) => `${segment.scale.toFixed(5)}×`).join(', ')}`}
          </p>
          <CutAlignmentResult result={result} sourceName={activeTrack.name}
            destinationVideoName={media.filename} unreadableSourceBlocks={activeTrack.skipped ?? 0}
            canEdit={canEdit} method="manual"
            onPreview={(track, ms) => { onPreview(track); onSeek(ms); }} onUse={onUse} />
        </>
      )}
    </>
  );
}
