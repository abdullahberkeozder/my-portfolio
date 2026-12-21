import { useEffect, useRef, useState, type FormEvent } from 'react';
import CutAlignmentResult from './CutAlignmentResult';
import type { CutAlignment } from './cut-alignment';
import type { SubtitleTrack } from './review';
import type { SyncMedia } from './SyncPanel';
import type { TransferSummary } from './transfer-summary';

interface Props {
  method: 'audio' | 'image';
  media: SyncMedia;
  canEdit: boolean;
  onSeek: (ms: number) => void;
  onPreview: (track: SubtitleTrack | null) => void;
  onUse: (track: SubtitleTrack, summary: TransferSummary) => void;
}

export default function MediaTransferPanel({ method, media, canEdit, onSeek, onPreview, onUse }: Props) {
  const [source, setSource] = useState<File | null>(null);
  const [subtitles, setSubtitles] = useState<File | null>(null);
  const [result, setResult] = useState<{
    output: CutAlignment; sourceName: string; destinationName: string;
  } | null>(null);
  const [busy, setBusy] = useState('');
  const [canceled, setCanceled] = useState(false);
  const [error, setError] = useState('');
  const [skipped, setSkipped] = useState(0);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => {
    active.current?.abort();
    onPreview(null);
  }, [onPreview]);

  function reset() {
    active.current?.abort();
    setResult(null);
    setBusy('');
    setCanceled(false);
    setError('');
    setSkipped(0);
    onPreview(null);
  }

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!source || !subtitles || !canEdit || busy) return;
    const extension = subtitles.name.split('.').at(-1)?.toLowerCase();
    if (extension !== 'srt' && extension !== 'vtt') {
      setError('Choose an SRT or WebVTT subtitle file.');
      return;
    }
    reset();
    const run = new AbortController();
    active.current = run;
    setBusy('Reading source subtitles…');
    try {
      const [{ parseSubtitles }, analyzeTransfer] = await Promise.all([
        import(/* webpackChunkName: "subtitle-import" */ './subtitle-import'),
        method === 'audio'
          ? import(/* webpackChunkName: "audio-transfer" */ './audio-transfer').then(({ analyzeAudioTransfer }) =>
            analyzeAudioTransfer.bind(null, media.file))
          : import(/* webpackChunkName: "visual-transfer" */ './visual-transfer').then(({ analyzeVisualTransfer }) =>
            analyzeVisualTransfer.bind(null, media.file)),
      ]);
      const parsed = await parseSubtitles(await subtitles.text(), extension);
      run.signal.throwIfAborted();
      setSkipped(parsed.skipped);
      const output = await analyzeTransfer(source, media.src, media.durationMs, parsed.cues, run.signal, (stage) => {
        if (!run.signal.aborted) setBusy(stage);
      });
      if (!run.signal.aborted) {
        setResult({ output, sourceName: source.name, destinationName: media.filename });
      }
    } catch (cause) {
      if (!run.signal.aborted) setError(cause instanceof Error ? cause.message : 'Subtitle transfer failed.');
    } finally {
      if (!run.signal.aborted) setBusy('');
    }
  }

  return (
    <>
      <form className="sync-controls transfer-controls" onSubmit={(event) => void analyze(event)}>
        <p>The open video is the destination. Choose the other cut and the subtitles timed to it.</p>
        <div>
          <label htmlFor="transfer-source">Source video</label>
          <input id="transfer-source" type="file" accept="video/*,.mp4,.m4v,.webm,.mov,.mkv" onChange={(event) => {
            reset(); setSource(event.target.files?.[0] ?? null);
          }} />
        </div>
        <div>
          <label htmlFor="transfer-subtitles">Source subtitles</label>
          <input id="transfer-subtitles" type="file" accept=".srt,.vtt" onChange={(event) => {
            reset(); setSubtitles(event.target.files?.[0] ?? null);
          }} />
        </div>
        <div className="sync-actions">
          <button className="button primary" disabled={!source || !subtitles || !media.durationMs || !canEdit || Boolean(busy)}>
            {method === 'audio' ? 'Match audio' : 'Match pictures'}
          </button>
          {busy && <button className="button" type="button" onClick={() => {
            reset();
            setCanceled(true);
          }}>Cancel</button>}
        </div>
      </form>
      {busy && <p className="sync-message" role="status">{busy}</p>}
      {canceled && <p className="sync-message" role="status">Analysis canceled.</p>}
      {error && <p className="sync-message" role="alert">{error}</p>}
      {skipped > 0 && <p className="sync-message">{skipped} unreadable subtitle blocks skipped.</p>}
      {result && (
        <dl className="transfer-files" aria-label="Transfer video files">
          <dt>Source video</dt><dd>{result.sourceName}</dd>
          <dt>Destination video</dt><dd>{result.destinationName}</dd>
        </dl>
      )}
      {result && 'reason' in result.output && <p className="sync-message" role="status">
        {method === 'audio' ? 'No reliable shared audio sections found.' : 'No reliable shared picture sequences found.'}
      </p>}
      {result && 'sections' in result.output && subtitles && (
        <CutAlignmentResult result={result.output} sourceName={subtitles.name} sourceVideoName={result.sourceName}
          destinationVideoName={result.destinationName} unreadableSourceBlocks={skipped}
          canEdit={canEdit} method={method}
          onPreview={(track, ms) => { onPreview(track); onSeek(ms); }} onUse={onUse} />
      )}
    </>
  );
}
