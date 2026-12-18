import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, Download } from 'lucide-react';
import { timecode, type SubtitleTrack } from './review';
import { signedMs } from './subtitle-comparison';
import { estimateActivityOffset, estimateSubtitleSync, retimeCues, type SyncAnalysis } from './subtitle-sync';
import { downloadSrt } from './subtitle-export';
import { alignSubtitleCuts, type CutAlignment } from './cut-alignment';
import CutAlignmentResult from './CutAlignmentResult';
import ManualAlignmentPanel from './ManualAlignmentPanel';
import MediaTransferPanel from './MediaTransferPanel';
import type { TransferSummary } from './transfer-summary';

export interface SyncMedia {
  filename: string;
  src: string;
  file?: File;
  durationMs: number;
  positionMs: number;
}

interface Props {
  baseline: SubtitleTrack;
  revision?: SubtitleTrack;
  delayedSample?: SubtitleTrack;
  cutSample?: SubtitleTrack;
  media: SyncMedia;
  canEdit: boolean;
  transfer?: 'audio' | 'image' | 'manual';
  onSeek: (timestampMs: number) => void;
  onPreview: (track: SubtitleTrack | null) => void;
  onUse: (track: SubtitleTrack, onAccepted: () => void, summary?: TransferSummary) => void;
  onBack: () => void;
}

const failureText = {
  insufficient: 'There are too few distinct cue times or speech segments to estimate a shift.',
  ambiguous: 'Several shifts fit the activity, or the overlap is low. Try a well-timed reference subtitle.',
  nonlinear: 'The matching cues disagree across the clip. A single shift or drift correction would leave part of it out of sync.',
};

const cutFailureText = {
  'few-anchors': 'Too few distinct lines match in order. Each section needs at least two matching lines.',
  'no-cut': 'No sustained shift change found. Try Baseline subtitles for a single shift or gradual drift.',
  unstable: 'The timing around the proposed sections is inconsistent. Check that both subtitles match the intended cuts.',
};

export default function SyncPanel({ baseline, revision, delayedSample, cutSample, media, canEdit, transfer, onSeek, onPreview, onUse, onBack }: Props) {
  const [source, setSource] = useState<'reference' | 'audio' | 'cuts'>(baseline.cues.length && (revision || delayedSample) ? 'reference' : 'audio');
  const [targetSide, setTargetSide] = useState<'baseline' | 'revision' | 'sample' | 'cut-sample'>(delayedSample ? 'sample' : revision ? 'revision' : 'baseline');
  const [analysis, setAnalysis] = useState<{ sync: SyncAnalysis } | { cuts: CutAlignment } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const target = { baseline, revision, sample: delayedSample, 'cut-sample': cutSample }[targetSide];
  const sync = analysis && 'sync' in analysis ? analysis.sync : null;
  const cuts = analysis && 'cuts' in analysis ? analysis.cuts : null;
  const suggestion = sync && 'suggestion' in sync ? sync.suggestion : null;
  const targetCues = target?.cues;
  const synced = useMemo(() => suggestion && targetCues ? retimeCues(targetCues, suggestion, media.durationMs) : null,
    [suggestion, targetCues, media.durationMs]);
  const corrected = synced?.cues.length && target
    ? { name: `${target.name.replace(/\.[^.]+$/, '')}-synced.srt`, cues: synced.cues }
    : null;
  const needsReference = source !== 'audio' && (!baseline.cues.length || targetSide === 'baseline');

  useEffect(() => {
    setAnalysis(null);
    setError('');
    setBusy('');
    return () => {
      controller.current?.abort();
      onPreview(null);
    };
  }, [baseline.cues, targetCues, media.src, media.durationMs, onPreview]);

  function reset() {
    controller.current?.abort();
    setAnalysis(null);
    setError('');
    setBusy('');
    onPreview(null);
  }

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target?.cues.length || needsReference || !canEdit) return;
    reset();
    if (source === 'cuts') {
      setAnalysis({ cuts: alignSubtitleCuts(baseline.cues, target.cues, media.durationMs) });
      return;
    }
    if (source === 'reference') {
      setAnalysis({ sync: estimateSubtitleSync(baseline.cues, target.cues) });
      return;
    }
    const run = new AbortController();
    controller.current = run;
    setBusy('Preparing audio analysis…');
    try {
      const { readSpeechSpans } = await import(/* webpackChunkName: "sync-audio" */ './sync-audio');
      run.signal.throwIfAborted();
      const spans = await readSpeechSpans(media.src, media.durationMs, run.signal, setBusy);
      if (!run.signal.aborted) setAnalysis({ sync: estimateActivityOffset(spans, target.cues) });
    } catch (cause) {
      if (!run.signal.aborted) setError(cause instanceof Error ? cause.message : 'Audio analysis failed.');
    } finally {
      if (!run.signal.aborted) setBusy('');
    }
  }

  function jump(track: SubtitleTrack, timestampMs: number) {
    onPreview(track);
    onSeek(timestampMs);
  }

  if (transfer === 'manual') return (
    <section className="sync-panel" aria-label="Manual subtitle alignment">
      <div className="sync-heading">
        <button className="icon-button" type="button" onClick={onBack} aria-label="Back to comparison"><ChevronLeft size={18} /></button>
        <h2>Manual align</h2>
      </div>
      <ManualAlignmentPanel key={media.src} baseline={baseline} revision={revision} media={media} canEdit={canEdit}
        onSeek={onSeek} onPreview={onPreview} onUse={(track, summary) => onUse(track, onBack, summary)} />
    </section>
  );

  if (transfer) return (
    <section className="sync-panel" aria-label={transfer === 'audio' ? 'Audio subtitle transfer' : 'Picture subtitle transfer'}>
      <div className="sync-heading">
        <button className="icon-button" type="button" onClick={onBack} aria-label="Back to comparison"><ChevronLeft size={18} /></button>
        <h2>{transfer === 'audio' ? 'Transfer by audio' : 'Transfer by picture'}</h2>
      </div>
      <MediaTransferPanel key={media.src} method={transfer} media={media} canEdit={canEdit} onSeek={onSeek} onPreview={onPreview}
        onUse={(track, summary) => onUse(track, onBack, summary)} />
    </section>
  );

  return (
    <section className="sync-panel" aria-label="Subtitle synchronization">
      <div className="sync-heading">
        <button className="icon-button" type="button" onClick={onBack} aria-label="Back to comparison"><ChevronLeft size={18} /></button>
        <h2>Sync timing</h2>
      </div>
      <form className="sync-controls" onSubmit={(event) => void analyze(event)}>
        <div>
          <label htmlFor="sync-source">Timing reference</label>
          <select id="sync-source" value={source} onChange={(event) => { reset(); setSource(event.target.value as typeof source); }}>
            <option value="reference">Baseline subtitles</option>
            <option value="audio">Video speech</option>
            <option value="cuts">Baseline · different cut</option>
          </select>
        </div>
        <div>
          <label htmlFor="sync-target">Subtitles to retime</label>
          <select id="sync-target" value={targetSide}
            onChange={(event) => {
              reset();
              const next = event.target.value as typeof targetSide;
              setTargetSide(next);
              if (next === 'cut-sample') setSource('cuts');
            }}>
            {revision && <option value="revision">Revision · {revision.name}</option>}
            <option value="baseline" disabled={!baseline.cues.length}>Baseline · {baseline.name || 'No file loaded'}</option>
            {delayedSample && <option value="sample">Delayed sample</option>}
            {cutSample && <option value="cut-sample">Different cut sample</option>}
          </select>
        </div>
        {source === 'cuts' && <p>Use a same-language baseline synced to this video and a subtitle track timed for the other cut.</p>}
        {needsReference && <p>Load a baseline and choose a different subtitle track, or use video speech.</p>}
        <div className="sync-actions">
          <button className="button primary" type="submit" disabled={!target?.cues.length || needsReference || Boolean(busy) || !canEdit}>
            Analyze timing
          </button>
          {busy && <button className="button" type="button" onClick={reset}>Cancel</button>}
        </div>
      </form>
      {busy && <p className="sync-message" role="status">{busy}</p>}
      {error && <p className="sync-message" role="alert">{error}</p>}
      {sync && 'reason' in sync && <p className="sync-message" role="status">{failureText[sync.reason]}</p>}
      {cuts && 'reason' in cuts && <p className="sync-message" role="status">{cutFailureText[cuts.reason]}</p>}
      {cuts && 'sections' in cuts && target && (
        <CutAlignmentResult result={cuts} sourceName={target.name} destinationVideoName={media.filename}
          referenceName={baseline.name} canEdit={canEdit}
          onPreview={jump} onUse={(track, summary) => onUse(track, onBack, summary)} />
      )}
      {suggestion && target && (
        <div className="sync-result">
          <dl className="sync-metrics">
            <div><dt>Shift at start</dt><dd>{signedMs(suggestion.offsetMs)}</dd></div>
            <div><dt>Time scale</dt><dd>{suggestion.scale === 1 ? '1.00000×' : `${suggestion.scale.toFixed(5)}×`}</dd></div>
          </dl>
          <p className="sync-evidence">
            {suggestion.evidence.kind === 'text'
              ? `${suggestion.evidence.matching}/${suggestion.evidence.total} matching cues within 150 ms · median error ${suggestion.evidence.medianErrorMs} ms`
              : `${Math.round(suggestion.evidence.overlap * 100)}% activity overlap`}
          </p>
          {Boolean(synced?.omitted) && <p className="sync-evidence">{synced?.omitted} cues fall outside the video after retiming.</p>}
          {corrected && (
            <>
              <ol className="sync-examples" aria-label="Retimed cue examples">
                {[...new Set([0, Math.floor(corrected.cues.length / 2), corrected.cues.length - 1])].map((index) => {
                  const after = corrected.cues[index];
                  const before = target.cues.find((cue) => cue.id === after.id);
                  if (!before) return null;
                  return (
                    <li key={after.id}>
                      <div>
                        <button className="issue-time" type="button" aria-label={`Preview original at ${timecode(before.startMs, true)}`}
                          onClick={() => jump(target, before.startMs)}>{timecode(before.startMs, true)}</button>
                        <span aria-hidden="true">→</span>
                        <button className="issue-time sync-corrected-time" type="button" aria-label={`Preview corrected at ${timecode(after.startMs, true)}`}
                          onClick={() => jump(corrected, after.startMs)}>{timecode(after.startMs, true)}</button>
                      </div>
                      <p>{after.text}</p>
                    </li>
                  );
                })}
              </ol>
              <div className="sync-actions">
                <button className="button" type="button" onClick={() => downloadSrt(corrected)}>
                  <Download size={15} /> Download SRT
                </button>
                <button className="button primary" type="button" disabled={!canEdit} onClick={() => onUse(corrected, onBack)}>
                  Use as revision
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
