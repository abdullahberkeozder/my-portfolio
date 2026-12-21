import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  Archive, Captions, Check, Clapperboard, Download, Film, FolderOpen, Keyboard,
  Maximize, MoreHorizontal, Pause, Play, Plus, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX,
} from 'lucide-react';
import AudioMeter from './AudioMeter';
import { demo, demoCues, demoCutTrack, demoDelayedTrack, demoIssues, demoRevision } from './demo';
import { ReviewDialog } from './ReviewDialog';
import { ReviewPanel } from './ReviewPanel';
import { ReviewTimeline } from './ReviewTimeline';
import {
  buildIssueCsv, buildPremiereMarkerCsv, buildResolveMarkerEdl, mergeImportedIssues, parseIssueReport, type IssueReport,
} from './issue-report';
import { categories, cuesAt, newReviewId, timecode, type ComparisonEvidence, type Cue, type Issue, type SubtitleSide, type SubtitleTrack } from './review';
import { downloadFile } from './download';
import { downloadSrt } from './subtitle-export';
import { checkLabels, checkSubtitles, defaultQualityLimits, type QualityFinding } from './subtitle-quality';
import type { ReviewContent } from './review-storage';
import {
  buildReviewBackup, downloadReviewBackup, hasReviewData, parseReviewBackup, type ReviewBackup,
} from './review-backup';
import type { TransferSummary } from './transfer-summary';
import { addCueAt, deleteCue as removeCueOp, mergeWithNextCue, splitCue as splitCueOp, trimCue as trimCueOp } from './cue-ops';
import { useAppModals } from './useAppModals';
import { useCueHistory } from './useCueHistory';
import { useReviewStorage } from './useReviewStorage';
import { useToast } from './useToast';

type PlayerComponent = typeof import('./VideoPlayer').default;
type Media = Pick<typeof demo, 'id' | 'name' | 'filename' | 'src'> & { key: string; poster?: string; file?: File };
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
const fpsOptions = [23.976, 24, 25, 29.97, 30] as const;
const fpsStorageKey = 'framecheck:fps';

function readSavedFps(): number {
  try {
    const raw = Number(window.localStorage.getItem(fpsStorageKey));
    if (fpsOptions.includes(raw as (typeof fpsOptions)[number])) return raw;
  } catch { /* ignore storage errors */ }
  return 24;
}
const sampleKey = `sample:${demo.id}`;
const demoMedia: Media = { ...demo, key: sampleKey };
const emptyReview: ReviewContent = { cues: [], issues: [], subtitleName: '', qualityLimits: defaultQualityLimits };
const sampleReview: ReviewContent = {
  ...emptyReview, cues: demoCues, issues: demoIssues, subtitleName: 'sintel-v1.vtt', revisionTrack: demoRevision,
};

export function App() {
  const [media, setMedia] = useState<Media>(demoMedia);
  const [review, setReview] = useState(sampleReview);
  const { cues, issues, subtitleName, qualityLimits } = review;
  const [view, setView] = useState<'subtitles' | 'issues' | 'checks' | 'compare'>('subtitles');
  const [workspaceMode, setWorkspaceMode] = useState<'review' | 'conform' | 'diff'>('review');
  const [previewSide, setPreviewSide] = useState<SubtitleSide | null>(null);
  const [syncPreview, setSyncPreview] = useState<SubtitleTrack | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [Player, setPlayer] = useState<PlayerComponent | null>(null);
  const [activated, setActivated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(demo.durationMs);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [fps, setFps] = useState<number>(readSavedFps);
  const [audioPeaks, setAudioPeaks] = useState<Int8Array | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [captions, setCaptions] = useState(true);
  const { modal, isModalOpen, openModal, closeModal } = useAppModals();
  const { message, setMessage } = useToast();
  const cueHistory = useCueHistory();
  const [deletedIssue, setDeletedIssue] = useState<Issue | null>(null);
  const [dirty, setDirty] = useState(false);
  const [opening, setOpening] = useState(false);
  const previousRevision = review.previousRevision;
  const [mediaError, setMediaError] = useState('');
  const { status: saveStatus, read: readSavedReview, activate: activateReview } = useReviewStorage(review, dirty);
  const video = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const subtitleInput = useRef<HTMLInputElement>(null);
  const revisionInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const issueImportInput = useRef<HTMLInputElement>(null);
  const addIssueButton = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);
  const importVersion = useRef({ baseline: 0, revision: 0 });
  const backupImportVersion = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const pendingPlay = useRef(false);
  const mediaSelection = useRef<AbortController | null>(null);
  const sample = media.id === demo.id;
  const baselineTrack = { name: subtitleName === 'English' && sample ? sampleReview.subtitleName : subtitleName, cues };
  const revisionTrack = review.revisionTrack ?? (sample && subtitleName === 'English' ? demoRevision : undefined);
  const tracks = { baseline: baselineTrack, revision: revisionTrack };
  const reviewSide = revisionTrack?.cues.length && (review.reviewSide === 'revision' || !cues.length)
    ? 'revision' : 'baseline';
  const reviewTrack = tracks[reviewSide] ?? baselineTrack;
  const playingSide = previewSide ?? reviewSide;
  const previewTrack = view === 'compare'
    ? syncPreview ?? (playingSide !== reviewSide ? tracks[playingSide] : undefined)
    : undefined;
  const playbackCues = previewTrack?.cues ?? reviewTrack.cues;
  const activeCues = cuesAt(reviewTrack.cues, position);
  const playbackActiveCues = previewTrack ? cuesAt(playbackCues, position) : activeCues;
  const findings = useMemo(() => checkSubtitles(reviewTrack.cues, qualityLimits), [reviewTrack.cues, qualityLimits]);
  const issueTrack: Issue['track'] = reviewTrack.name ? { side: reviewSide, name: reviewTrack.name } : undefined;
  const currentClock = timecode(position);
  const durationClock = timecode(duration);
  const compactClock = duration < 3_600_000 && position < 3_600_000;
  const canEdit = !opening && saveStatus !== 'loading';
  const backupContext = useRef({ review, revisionTrack, saveStatus });
  useLayoutEffect(() => {
    backupContext.current = { review, revisionTrack, saveStatus };
  }, [review, revisionTrack, saveStatus]);
  const saveMessage = opening ? 'Opening review…' : {
    loading: 'Loading saved review…',
    ready: '',
    saving: 'Saving on this device…',
    saved: 'Saved on this device',
    unavailable: 'Local saving unavailable. Export your issues to keep a copy.',
    quota: 'Browser storage is full. Download a backup and clear site data to keep saving.',
    conflict: 'Another tab changed this review. Export your issues before reopening it.',
  }[saveStatus];

  useEffect(() => {
    let active = true;
    void readSavedReview(sampleKey).then(({ content, session }) => {
      if (!active) return;
      if (content) setReview(content);
      activateReview(session);
    });
    return () => {
      active = false;
      mediaSelection.current?.abort();
    };
  }, [readSavedReview, activateReview]);

  useEffect(() => {
    try { window.localStorage.setItem(fpsStorageKey, String(fps)); } catch { /* ignore */ }
  }, [fps]);

  useEffect(() => {
    if (video.current) {
      video.current.volume = volume;
      if (volume === 0 && !video.current.muted) video.current.muted = true;
    }
  }, [volume]);

  useEffect(() => {
    if (media.src.startsWith('blob:')) {
      return () => URL.revokeObjectURL(media.src);
    }
  }, [media.src]);

  function openPlayer() {
    setActivated(true);
    if (Player || loading) return;
    setLoading(true);
    void import(/* webpackChunkName: "video-player" */ './VideoPlayer')
      .then((module) => setPlayer(() => module.default))
      .catch(() => {
        pendingPlay.current = false;
        setActivated(false);
        setMediaError('The player could not load. Select Play to retry.');
      })
      .finally(() => setLoading(false));
  }

  function updatePlayer(element: HTMLVideoElement) {
    setPosition(Math.round(element.currentTime * 1000));
    setDuration(Number.isFinite(element.duration) ? Math.floor(element.duration * 1000) : 0);
    setPlaying(!element.paused && !element.ended);
    setMuted(element.muted);
    setSpeed(element.playbackRate);
  }

  function play(element: HTMLVideoElement) {
    void element.play().catch((error: unknown) => {
      if (element === video.current && !(error instanceof DOMException && error.name === 'AbortError')) {
        setMessage('Playback could not start. Select Play to try again.');
      }
    });
  }

  function playerReady(element: HTMLVideoElement) {
    if (pendingSeek.current !== null && Number.isFinite(element.duration) && element.duration > 0) {
      const target = Math.min(pendingSeek.current / 1000, element.duration);
      if (!element.seeking && Math.abs(element.currentTime - target) > 0.05) {
        element.currentTime = target;
      } else if (!element.seeking) {
        pendingSeek.current = null;
      }
    }
    updatePlayer(element);
    if (pendingPlay.current) {
      pendingPlay.current = false;
      play(element);
    }
  }

  function togglePlayback() {
    setMessage('');
    const element = video.current;
    if (element && !mediaError) {
      if (element.paused) play(element);
      else element.pause();
      return;
    }
    if (mediaError && Player) {
      videoInput.current?.click();
      return;
    }
    setMediaError('');
    pendingPlay.current = true;
    openPlayer();
  }

  function seekTo(timestampMs: number, cue?: Cue) {
    if (mediaError && Player) return;
    const target = Math.max(0, Math.min(timestampMs, duration || timestampMs));
    setPosition(target);
    const element = video.current;
    if (element && element.readyState >= 1 && Number.isFinite(element.duration)) {
      pendingSeek.current = null;
      element.currentTime = target / 1000;
    } else {
      pendingSeek.current = target;
      setMediaError('');
      openPlayer();
    }
    if (cue) setMessage(`Jumped to ${timecode(target, true)}. ${cue.text}`);
  }

  function adjacentCue(direction: -1 | 1) {
    const next = direction === 1
      ? playbackCues.find((cue) => cue.startMs > position)
      : playbackCues.findLast((cue) => cue.startMs < position);
    if (next) seekTo(next.startMs, next);
  }

  function switchMedia(next: Media, content: ReviewContent) {
    importVersion.current.baseline += 1;
    importVersion.current.revision += 1;
    pendingSeek.current = null;
    pendingPlay.current = false;
    const isDemo = next.id === demo.id;
    setMedia(next);
    setReview(content);
    setPosition(0);
    setDuration(isDemo ? demo.durationMs : 0);
    setPlaying(false);
    setSpeed(1);
    setMuted(false);
    setView('subtitles');
    setWorkspaceMode('review');
    setPreviewSide(null);
    setSyncPreview(null);
    setSelectedIssueId(null);
    closeModal();
    cueHistory.reset();
    setDeletedIssue(null);
    setDirty(false);
    setMediaError('');
    setMessage('');
    if (isDemo) setActivated(false);
    else openPlayer();
  }

  function openVideo(file: File) {
    if (!file.type.startsWith('video/') && !/\.(?:mp4|webm|mov|m4v|ogv)$/i.test(file.name)) {
      setMessage('Select a video file, such as an MP4 or WebM.');
      return;
    }
    requestReplacement(file);
  }

  async function replaceMedia(next: File | 'demo') {
    closeModal();
    backupImportVersion.current += 1;
    mediaSelection.current?.abort();
    const controller = new AbortController();
    mediaSelection.current = controller;
    setOpening(true);
    try {
      let key = sampleKey;
      if (next !== 'demo') {
        const { fingerprintMedia } = await import(/* webpackChunkName: "media-fingerprint" */ './media-fingerprint');
        key = `video:sha256:${await fingerprintMedia(next, controller.signal)}`;
      }
      const { content, session } = await readSavedReview(key);
      if (controller.signal.aborted) return;
      switchMedia(next === 'demo' ? demoMedia : {
        id: newReviewId(),
        key,
        name: next.name.replace(/\.[^.]+$/, ''),
        filename: next.name,
        file: next,
        src: URL.createObjectURL(next),
      }, content ?? (next === 'demo' ? sampleReview : emptyReview));
      activateReview(session);
    } catch {
      if (!controller.signal.aborted) setMessage('The video file could not be read.');
    } finally {
      if (!controller.signal.aborted) setOpening(false);
    }
  }

  function requestReplacement(next: File | 'demo') {
    if (saveStatus === 'loading') return;
    if (dirty && saveStatus !== 'saved') openModal({ kind: 'replacement', next });
    else void replaceMedia(next);
  }

  function openSubtitlePicker(side: SubtitleSide = 'baseline') {
    if (canEdit) (side === 'baseline' ? subtitleInput : revisionInput).current?.click();
  }

  function showView(next: typeof view) {
    setView(next);
    if (next !== 'compare') {
      setWorkspaceMode('review');
      setPreviewSide(null);
      setSyncPreview(null);
    } else if (workspaceMode === 'review') {
      setWorkspaceMode('diff');
    }
  }

  function selectWorkspaceMode(mode: 'review' | 'conform' | 'diff') {
    setWorkspaceMode(mode);
    if (mode === 'review') {
      if (view === 'compare') showView('subtitles');
    } else {
      setView('compare');
    }
  }

  function stepFrame(direction: -1 | 1) {
    if (!duration || mediaError) return;
    if (video.current && !video.current.paused) video.current.pause();
    const frameMs = 1000 / fps;
    seekTo(Math.round(position + direction * frameMs));
  }

  function currentCueSnapshot() {
    return {
      cues: review.cues,
      ...(review.revisionTrack ? { revisionCues: review.revisionTrack.cues } : {}),
    };
  }

  function commitCueMutation(updater: (list: Cue[]) => Cue[], feedback: string) {
    if (!canEdit) return;
    cueHistory.record(currentCueSnapshot());
    setReview((current) => {
      if (reviewSide === 'revision' && current.revisionTrack) {
        return { ...current, revisionTrack: { ...current.revisionTrack, cues: updater(current.revisionTrack.cues) } };
      }
      return { ...current, cues: updater(current.cues) };
    });
    setDirty(true);
    setMessage(feedback);
  }

  function applyCueSnapshot(snapshot: { cues: Cue[]; revisionCues?: Cue[] }, feedback: string) {
    setReview((current) => ({
      ...current,
      cues: snapshot.cues,
      ...(current.revisionTrack && snapshot.revisionCues
        ? { revisionTrack: { ...current.revisionTrack, cues: snapshot.revisionCues } }
        : {}),
    }));
    setDirty(true);
    setMessage(feedback);
  }

  function undoCueEdit() {
    if (!canEdit) return;
    const restored = cueHistory.undo(currentCueSnapshot());
    if (restored) applyCueSnapshot(restored, 'Subtitle edit undone.');
  }

  function redoCueEdit() {
    if (!canEdit) return;
    const restored = cueHistory.redo(currentCueSnapshot());
    if (restored) applyCueSnapshot(restored, 'Subtitle edit redone.');
  }

  function addCue(): { id: string; startMs: number; endMs: number } | null {
    if (!canEdit) return null;
    const id = `cue-${newReviewId().slice(0, 8)}`;
    const targetDuration = duration || Math.max(position + 2000, 10_000);
    const created = addCueAt(reviewTrack.cues, position, targetDuration, id).created;
    commitCueMutation((list) => addCueAt(list, created.startMs, targetDuration, id).cues, 'Subtitle cue added.');
    return { id: created.id, startMs: created.startMs, endMs: created.endMs };
  }

  function splitCueAt(cueId: string) {
    commitCueMutation((list) => {
      const target = list.find((cue) => cue.id === cueId);
      const splitMs = target && position > target.startMs + 200 && position < target.endMs - 200 ? position : null;
      return splitCueOp(list, cueId, splitMs, `cue-${newReviewId().slice(0, 8)}`);
    }, 'Subtitle split.');
  }

  function mergeCue(cueId: string) {
    commitCueMutation((list) => mergeWithNextCue(list, cueId), 'Subtitles merged.');
  }

  function removeCue(cueId: string) {
    commitCueMutation((list) => removeCueOp(list, cueId), 'Subtitle deleted.');
  }

  function trimCueEdge(cueId: string, edge: 'start' | 'end', nextMs: number) {
    if (!duration) return;
    commitCueMutation((list) => trimCueOp(list, cueId, edge, nextMs, duration), 'Subtitle timing adjusted.');
  }

  function editCue(cueId: string, patch: { startMs: number; endMs: number; text: string; rawText?: string }) {
    commitCueMutation((list) => list.map((cue) => {
      if (cue.id !== cueId) return cue;
      const { rawText: _oldRaw, ...rest } = cue;
      return {
        ...rest,
        startMs: patch.startMs,
        endMs: patch.endMs,
        text: patch.text,
        ...(patch.rawText ? { rawText: patch.rawText } : {}),
      };
    }).sort((a, b) => a.startMs - b.startMs), 'Subtitle updated.');
  }

  function exportSubtitles() {
    if (!reviewTrack.cues.length) return;
    const baseName = reviewTrack.name
      ? reviewTrack.name.replace(/\.(?:vtt|srt)$/i, '')
      : `${media.name}-${reviewSide}`;
    downloadSrt(reviewTrack, `${baseName}.srt`);
    setMessage('Subtitles exported as SRT.');
  }

  function selectReviewSide(side: SubtitleSide) {
    if (!canEdit || !tracks[side]?.cues.length || side === reviewSide) return;
    setReview((current) => ({ ...current, reviewSide: side }));
    setPreviewSide(null);
    setSyncPreview(null);
    setDirty(true);
  }

  async function importSubtitles(file: File, side: SubtitleSide) {
    if (!canEdit || modal?.kind === 'revision-replacement') return;
    const version = ++importVersion.current[side];
    const extension = file.name.split('.').at(-1)?.toLowerCase();
    if (extension !== 'vtt' && extension !== 'srt') {
      setMessage('Select an SRT or WebVTT subtitle file.');
      return;
    }
    setMessage(side === 'revision' ? 'Loading revision…' : 'Loading subtitles…');
    try {
      const { parseSubtitles } = await import(/* webpackChunkName: "subtitle-import" */ './subtitle-import');
      const parsed = await parseSubtitles(await file.text(), extension);
      if (version !== importVersion.current[side]) return;
      const loadedMessage = parsed.skipped
        ? `Loaded ${parsed.cues.length} cues. Skipped ${parsed.skipped} invalid blocks.`
        : `Loaded ${parsed.cues.length} subtitle cues.`;
      if (side === 'revision') {
        requestRevision({ name: file.name, cues: parsed.cues }, loadedMessage);
      } else {
        setReview((current) => ({ ...current, cues: parsed.cues, subtitleName: file.name }));
        setView((current) => current === 'compare' ? current : 'subtitles');
        setDirty(true);
        setMessage(loadedMessage);
      }
    } catch (error) {
      if (version === importVersion.current[side]) {
        setMessage(error instanceof Error ? error.message : 'The subtitle file could not be read.');
      }
    }
  }

  function addIssue() {
    if (!duration || mediaError || !canEdit) return;
    const timestampMs = video.current?.readyState
      ? Math.round(video.current.currentTime * 1000)
      : position;
    openModal({
      kind: 'draft',
      draft: { timestampMs, cue: cuesAt(reviewTrack.cues, timestampMs)[0] ?? null, track: issueTrack },
    });
  }

  function reportFinding(finding: QualityFinding) {
    if (!canEdit) return;
    openModal({
      kind: 'draft',
      draft: {
        timestampMs: finding.cue.startMs,
        cue: finding.cue,
        track: issueTrack,
        category: finding.timing ? 'Timing' : 'Text',
        note: `${checkLabels[finding.check]}. ${finding.detail}`,
      },
    });
  }

  function reportComparison(comparison: ComparisonEvidence, note: string) {
    if (!canEdit) return;
    const cue = comparison.revision.cues[0] ?? comparison.baseline.cues[0];
    openModal({
      kind: 'draft',
      draft: { timestampMs: cue.startMs, cue, category: comparison.kind === 'timing' ? 'Timing' : 'Text', note, comparison },
    });
  }

  function requestRevision(
    track: SubtitleTrack,
    loadedMessage: string,
    onAccepted?: () => void,
    transferSummary?: TransferSummary,
  ) {
    const accept = () => {
      setReview((current) => {
        const { transferSummary: previousSummary, previousRevision: _olderRevision, ...rest } = current;
        const previousTrack = current.revisionTrack ?? revisionTrack;
        return {
          ...rest,
          revisionTrack: track,
          ...(previousTrack?.cues.length ? { previousRevision: {
            revisionTrack: previousTrack,
            ...(previousSummary ? { transferSummary: previousSummary } : {}),
            ...(current.reviewSide ? { reviewSide: current.reviewSide } : {}),
          } } : {}),
          ...(transferSummary ? { transferSummary } : {}),
          ...(onAccepted ? { reviewSide: 'revision' } : {}),
        };
      });
      if (onAccepted) {
        setPreviewSide(null);
        setSyncPreview(null);
        onAccepted();
      }
      setDirty(true);
      setMessage(loadedMessage);
    };
    if (revisionTrack?.cues.length) {
      setMessage('');
      openModal({ kind: 'revision-replacement', replacement: { previous: revisionTrack, next: track, accept } });
    } else accept();
  }

  function undoRevision() {
    if (!canEdit || !previousRevision || saveStatus === 'conflict') return;
    importVersion.current.revision += 1;
    setReview((current) => {
      const { previousRevision: restored, transferSummary: _currentSummary, reviewSide: _currentSide, ...rest } = current;
      if (!restored) return current;
      return {
        ...rest,
        revisionTrack: restored.revisionTrack,
        ...(restored.transferSummary ? { transferSummary: restored.transferSummary } : {}),
        ...(restored.reviewSide ? { reviewSide: restored.reviewSide } : {}),
      };
    });
    setPreviewSide(null);
    setSyncPreview(null);
    setDirty(true);
    setMessage(`Restored previous revision (${previousRevision.revisionTrack.name}).`);
  }

  function exportBackup() {
    const effectiveContent: ReviewContent = {
      cues,
      issues,
      subtitleName: baselineTrack.name,
      qualityLimits,
      ...(revisionTrack ? { revisionTrack } : {}),
      ...(review.reviewSide ? { reviewSide: review.reviewSide } : {}),
      ...(review.transferSummary ? { transferSummary: review.transferSummary } : {}),
      ...(previousRevision ? { previousRevision } : {}),
    };
    downloadReviewBackup(media.name, buildReviewBackup({
      key: media.key,
      filename: media.filename,
      durationMs: duration,
    }, effectiveContent));
    closeModal();
    setMessage('Review backup exported.');
  }

  function applyBackup(backup: ReviewBackup) {
    if (backup.media.key !== media.key || !canEdit || saveStatus === 'conflict') return;
    importVersion.current.baseline += 1;
    importVersion.current.revision += 1;
    setReview(backup.content);
    setPreviewSide(null);
    setSyncPreview(null);
    setSelectedIssueId(null);
    setDeletedIssue(null);
    cueHistory.reset();
    closeModal();
    setDirty(true);
    setMessage('Review backup restored.');
  }

  async function importBackup(file: File) {
    if (!canEdit) return;
    const version = ++backupImportVersion.current;
    closeModal();
    if (saveStatus === 'conflict') {
      setMessage('Another tab changed this review. Reopen the video before restoring a backup.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMessage('The review backup file is too large (maximum 10 MiB).');
      return;
    }
    try {
      const text = await file.text();
      if (version !== backupImportVersion.current) return;
      const current = backupContext.current;
      if (current.saveStatus === 'conflict') {
        setMessage('Another tab changed this review. Reopen the video before restoring a backup.');
        return;
      }
      const backup = parseReviewBackup(text);
      if (backup.media.key !== media.key) {
        setMessage(`This backup belongs to ${backup.media.filename}, not the open video.`);
        return;
      }
      if (hasReviewData({ ...current.review, revisionTrack: current.revisionTrack })) {
        setMessage('');
        openModal({ kind: 'pending-backup', filename: file.name, backup });
      } else {
        applyBackup(backup);
      }
    } catch (error) {
      if (version !== backupImportVersion.current) return;
      setMessage(error instanceof Error ? error.message : 'The review backup could not be read.');
    }
  }

  function useSyncedRevision(track: SubtitleTrack, onAccepted: () => void, transferSummary?: TransferSummary) {
    if (!canEdit || modal?.kind === 'revision-replacement') return;
    importVersion.current.revision += 1;
    requestRevision(track, 'Synchronized subtitles loaded as the revision.', onAccepted, transferSummary);
  }

  function editIssue(issue: Issue) {
    if (!canEdit) return;
    openModal({
      kind: 'draft',
      draft: {
        id: issue.id,
        timestampMs: issue.timestampMs,
        cue: issue.cue,
        track: issue.track,
        comparison: issue.comparison,
        category: issue.category,
        note: issue.note,
      },
    });
  }

  function deleteIssue(issue: Issue) {
    if (!canEdit) return;
    setDeletedIssue(issue);
    setReview((current) => ({ ...current, issues: current.issues.filter((item) => item.id !== issue.id) }));
    setSelectedIssueId((current) => (current === issue.id ? null : current));
    setDirty(true);
    setMessage('Issue deleted.');
  }

  function undoDeleteIssue() {
    if (!canEdit || !deletedIssue) return;
    const restored = deletedIssue;
    setReview((current) => ({
      ...current,
      issues: current.issues.some((item) => item.id === restored.id)
        ? current.issues
        : [...current.issues, restored],
    }));
    setSelectedIssueId(restored.id);
    setDeletedIssue(null);
    setDirty(true);
    setMessage('Issue restored.');
  }

  function applyIssueImport(report: IssueReport) {
    closeModal();
    showView('issues');
    if (report.issues.length === 0) {
      setMessage('This report contains no issues to import.');
      return;
    }
    const merged = mergeImportedIssues(issues, report.issues);
    if (merged.added === 0) {
      setMessage('All issues in this report are already loaded.');
      return;
    }
    setReview((current) => ({ ...current, issues: merged.issues }));
    setDirty(true);
    setMessage(merged.skipped
      ? `Imported ${merged.added} ${merged.added === 1 ? 'issue' : 'issues'} (${merged.skipped} already present).`
      : `Imported ${merged.added} ${merged.added === 1 ? 'issue' : 'issues'}.`);
  }

  async function importIssues(file: File) {
    if (!canEdit) return;
    if (saveStatus === 'conflict') {
      setMessage('Another tab changed this review. Reopen the video before importing issues.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMessage('The issue report file is too large (maximum 10 MiB).');
      return;
    }
    try {
      const report = parseIssueReport(await file.text());
      const durationMismatch = duration > 0 && report.media.durationMs > 0
        && Math.abs(report.media.durationMs - duration) > 2000;
      if (report.media.filename !== media.filename || durationMismatch) {
        setMessage('');
        openModal({ kind: 'pending-issue-import', filename: file.name, report });
      } else {
        applyIssueImport(report);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The issue report could not be read.');
    }
  }

  function saveIssue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (modal?.kind !== 'draft') return;
    const draft = modal.draft;
    const form = new FormData(event.currentTarget);
    const note = String(form.get('note')).trim();
    const category = categories.find((value) => value === form.get('category'));
    if (!note || !category) return;
    if (draft.id) {
      const editId = draft.id;
      setReview((current) => ({
        ...current,
        issues: current.issues.map((item) => (item.id === editId ? { ...item, category, note } : item)),
      }));
      setDirty(true);
      closeModal();
      showView('issues');
      setSelectedIssueId(editId);
      setMessage('Issue updated.');
      return;
    }
    const issue: Issue = {
      timestampMs: draft.timestampMs, cue: draft.cue, id: newReviewId(), category, note, status: 'open',
      ...(draft.comparison ? { comparison: draft.comparison } : {}),
      ...(draft.track ? { track: draft.track } : {}),
    };
    setReview((current) => ({ ...current, issues: [...current.issues, issue] }));
    setDirty(true);
    closeModal();
    showView('issues');
    setSelectedIssueId(issue.id);
    setMessage(`Issue added at ${timecode(issue.timestampMs, true)}.`);
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) addIssueButton.current?.focus();
    });
  }

  function selectIssue(issue: Issue) {
    if (issue.track && tracks[issue.track.side]?.name === issue.track.name) selectReviewSide(issue.track.side);
    seekTo(issue.timestampMs);
    showView('issues');
    setSelectedIssueId(issue.id);
  }

  function exportIssues(format: 'json' | 'csv' | 'premiere' | 'resolve') {
    const report = { schemaVersion: 1, media: { filename: media.filename, durationMs: duration }, issues };
    if (format === 'json') {
      downloadFile(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), `${media.name}-issues.json`);
      setMessage('JSON report exported.');
    } else if (format === 'csv') {
      downloadFile(new Blob(['\uFEFF', buildIssueCsv(media.filename, issues)], { type: 'text/csv;charset=utf-8' }), `${media.name}-issues.csv`);
      setMessage('CSV report exported.');
    } else if (format === 'premiere') {
      downloadFile(new Blob(['\uFEFF', buildPremiereMarkerCsv(media.filename, issues, fps)], { type: 'text/csv;charset=utf-8' }), `${media.name}-premiere-markers.csv`);
      setMessage(`Premiere Pro marker CSV (${fps} fps) exported.`);
    } else {
      downloadFile(new Blob([buildResolveMarkerEdl(media.filename, issues, fps)], { type: 'text/plain;charset=utf-8' }), `${media.name}-resolve-markers.edl`);
      setMessage(`DaVinci Resolve marker EDL (${fps} fps) exported.`);
    }
    closeModal();
  }

  function shortcuts(event: KeyboardEvent<HTMLElement>) {
    if (isModalOpen
      || event.defaultPrevented || event.nativeEvent.isComposing || event.repeat
      || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undoCueEdit();
        return;
      }
      if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault();
        redoCueEdit();
        return;
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === ' ') {
      if ((event.target as HTMLElement).closest('button, a, summary')) return;
      event.preventDefault();
      togglePlayback();
      return;
    }
    const operations: Record<string, () => void> = {
      k: togglePlayback, j: () => seekTo(position - 5000), l: () => seekTo(position + 5000),
      ',': () => stepFrame(-1), '.': () => stepFrame(1),
      '[': () => adjacentCue(-1), ']': () => adjacentCue(1), i: addIssue,
    };
    const run = operations[event.key.toLowerCase()];
    if (run) {
      event.preventDefault();
      run();
    }
  }

  return (
    <>
      <div className="app-shell" tabIndex={-1} onKeyDown={shortcuts}>
        <header className="top-bar">
          <div className="top-bar-left">
            <div className="brand"><span className="brand-icon"><Clapperboard size={16} strokeWidth={2.2} /></span>FrameCheck</div>
            <span className="top-bar-divider" aria-hidden="true" />
            <div className="project-pill" title={`${media.filename}${duration > 0 ? ` · ${timecode(duration)}` : ''}`}>
              <Film size={12} aria-hidden="true" />
              <h1>{media.name}</h1>
              <span className="project-meta">{sample ? 'Sample' : 'Local'}{duration > 0 ? ` · ${timecode(duration)}` : ''}</span>
            </div>
            <span className="storage-status" data-status={saveStatus} role="status">
              {saveMessage && <>{saveStatus === 'saved' && !opening && <Check size={12} aria-hidden="true" />}{saveMessage}</>}
            </span>
          </div>
          <div className="mode-switcher" role="group" aria-label="Workspace mode">
            {(['review', 'conform', 'diff'] as const).map((mode) => (
              <button key={mode} type="button" aria-pressed={workspaceMode === mode}
                onClick={() => selectWorkspaceMode(mode)}>
                {mode === 'review' ? 'Review' : mode === 'conform' ? 'Conform' : 'Diff'}
              </button>
            ))}
          </div>
          <div className="header-actions">
            <button className="button ghost" type="button" disabled={!canEdit} onClick={() => videoInput.current?.click()}><FolderOpen size={13} /> Open video</button>
            <button className="button ghost" type="button" onClick={(event) => {
              event.currentTarget.focus();
              openModal({ kind: 'export' });
            }} disabled={!issues.length}><Download size={13} /> Export issues</button>
            <div className="glass-menu" ref={menuRef}>
              <button className="icon-button glass-menu-trigger" type="button" aria-label="Project menu"
                title="More actions" aria-haspopup="menu" aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}>
                <MoreHorizontal size={17} />
              </button>
              {menuOpen && (
                <div className="glass-menu-popover" role="menu" aria-label="Project actions">
                  <button className="glass-menu-item" type="button" role="menuitem" disabled={!canEdit}
                    onClick={() => { setMenuOpen(false); openModal({ kind: 'backup' }); }}>
                    <Archive size={14} aria-hidden="true" /> Backup
                  </button>
                  {!sample && (
                    <button className="glass-menu-item" type="button" role="menuitem" disabled={!canEdit}
                      onClick={() => { setMenuOpen(false); requestReplacement('demo'); }}>
                      <RotateCcw size={14} aria-hidden="true" /> Sample
                    </button>
                  )}
                  <div className="glass-menu-sep" aria-hidden="true" />
                  <button className="glass-menu-item" type="button" role="menuitem"
                    onClick={() => { setMenuOpen(false); openModal({ kind: 'help' }); }}>
                    <Keyboard size={14} aria-hidden="true" /> Keyboard shortcuts
                  </button>
                </div>
              )}
            </div>
            <button className="button primary" type="button" ref={addIssueButton} onClick={(event) => {
              event.currentTarget.focus();
              addIssue();
            }} disabled={!canEdit || !duration || Boolean(mediaError)}><Plus size={14} /> Add issue</button>
          </div>
        </header>
        <main>
        <input ref={videoInput} type="file" accept="video/*,.mp4,.webm,.mov,.m4v,.ogv" hidden
          onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) openVideo(file); }} />
        <input ref={subtitleInput} type="file" accept=".vtt,.srt" aria-label="Baseline subtitle file" hidden
          onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void importSubtitles(file, 'baseline'); }} />
        <input ref={revisionInput} type="file" accept=".vtt,.srt" aria-label="Revision subtitle file" hidden
          onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void importSubtitles(file, 'revision'); }} />
        <input ref={backupInput} type="file" accept=".json,application/json" aria-label="Review backup file" hidden
          onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void importBackup(file); }} />
        <input ref={issueImportInput} type="file" accept=".json,application/json" aria-label="Issue report file" hidden
          onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void importIssues(file); }} />
        <div className="review-layout" data-mode={workspaceMode}>
          <section className="media-column" aria-label="Video and timeline">
            <div className="player">
              <div className="video-stage" ref={stage} data-activated={activated || undefined}>
                {activated && Player ? (
                  <Player key={media.id} videoRef={video} src={media.src} poster={media.poster}
                    onReady={playerReady} onUpdate={updatePlayer} onToggle={togglePlayback}
                    onError={() => { setPlaying(false); setMediaError('This video could not be played. Try an MP4 or WebM with a supported codec.'); }} />
                ) : media.poster && <img className="poster" src={media.poster} alt="" />}
                {mediaError && <p className="video-error" role="alert">{mediaError}</p>}
                <button className={`stage-play${playing ? ' is-playing' : ''}`} type="button"
                  aria-label={playing ? 'Pause video' : 'Play video'} tabIndex={playing ? -1 : 0}
                  onClick={togglePlayback} disabled={loading} hidden={Boolean(mediaError && Player)}>
                  {playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
                </button>
                {loading && <span className="video-loading" role="status">Loading player…</span>}
                {captions && !mediaError && playbackActiveCues.length > 0 && (
                  <div className="caption-overlay" aria-hidden="true">{playbackActiveCues.map((cue) => <span key={cue.id}>{cue.text}</span>)}</div>
                )}
              </div>
              <div className="transport">
                <div className="transport-left">
                  <div className={compactClock ? 'time-readout compact-clock' : 'time-readout'} aria-label="Current time and duration">
                    <strong><span className="clock-hours">{currentClock.slice(0, -5)}</span>{currentClock.slice(-5)}</strong>
                    <span className="time-divider">/</span>
                    <span className="time-total"><span className="clock-hours">{durationClock.slice(0, -5)}</span>{durationClock.slice(-5)}</span>
                  </div>
                  <label className="speed-select fps-select">
                    <span className="sr-only">Frame rate</span>
                    <select aria-label="Frame rate" value={fps} onChange={(event) => setFps(Number(event.target.value))}>
                      {fpsOptions.map((rate) => <option key={rate} value={rate}>{rate} fps</option>)}
                    </select>
                  </label>
                </div>
                <div className="transport-center">
                  <button className="icon-button cue-skip" type="button" aria-label="Previous subtitle cue" disabled={!playbackCues.some((cue) => cue.startMs < position)} onClick={() => adjacentCue(-1)}><SkipBack size={16} /></button>
                  <button className="icon-button frame-step-button" type="button" aria-label="Previous frame" title="Previous frame (,)"
                    disabled={!duration || Boolean(mediaError) || position <= 0} onClick={() => stepFrame(-1)}>-1f</button>
                  <button className="icon-button transport-play" type="button" aria-label={playing ? 'Pause playback' : 'Play playback'}
                    onClick={togglePlayback} disabled={loading || Boolean(mediaError && Player)}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
                  <button className="icon-button frame-step-button" type="button" aria-label="Next frame" title="Next frame (.)"
                    disabled={!duration || Boolean(mediaError) || position >= duration} onClick={() => stepFrame(1)}>+1f</button>
                  <button className="icon-button cue-skip" type="button" aria-label="Next subtitle cue" disabled={!playbackCues.some((cue) => cue.startMs > position)} onClick={() => adjacentCue(1)}><SkipForward size={16} /></button>
                </div>
                <div className="transport-end">
                  <label className="speed-select">
                    <span className="sr-only">Playback speed</span>
                    <select value={speed} disabled={!activated || !duration || Boolean(mediaError)} onChange={(event) => {
                      if (video.current) video.current.playbackRate = Number(event.target.value);
                    }}>
                      {speeds.map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
                    </select>
                  </label>
                  <button className="icon-button" type="button" title={muted ? 'Unmute' : 'Mute'}
                    aria-label={muted ? 'Unmute' : 'Mute'} disabled={!activated || Boolean(mediaError)}
                    onClick={() => { if (video.current) video.current.muted = !video.current.muted; }}>
                    {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                  </button>
                  <input className="volume-slider" type="range" min={0} max={1} step={0.05}
                    aria-label="Volume" value={muted ? 0 : volume} disabled={!activated || Boolean(mediaError)}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setVolume(next);
                      if (video.current) {
                        video.current.volume = next;
                        video.current.muted = next === 0;
                      }
                    }} />
                  <AudioMeter peaks={audioPeaks} positionMs={position} volume={volume} muted={muted}
                    active={activated && !mediaError} />
                  <button className="icon-button" type="button" title="Show captions" aria-label="Show captions"
                    aria-pressed={captions} disabled={!playbackCues.length} onClick={() => setCaptions(!captions)}><Captions size={18} /></button>
                  <button className="icon-button fullscreen-button" type="button" aria-label="Fullscreen video" title="Fullscreen"
                    onClick={() => { void stage.current?.requestFullscreen().catch(() => setMessage('Fullscreen is unavailable in this browser.')); }}
                    disabled={typeof document.documentElement.requestFullscreen !== 'function'}><Maximize size={16} /></button>
                </div>
              </div>
            </div>
            <div className="timeline-deck">
              <ReviewTimeline duration={duration} position={position} cues={playbackCues} issues={issues}
                activeCues={playbackActiveCues} disabled={!duration || Boolean(mediaError)}
                canEdit={canEdit && !previewTrack}
                mediaKey={media.key}
                waveformSource={media.file ?? (activated ? media.src : null)}
                transferSummary={reviewSide === 'revision' ? review.transferSummary : undefined}
                onSeek={seekTo} onIssue={selectIssue} onTrimCue={trimCueEdge} onPeaksChange={setAudioPeaks} />
              <div className="track-bar">
                {baselineTrack.cues.length > 0 && Boolean(revisionTrack?.cues.length) ? (
                  <label className="review-track-select">
                    <span>Review track</span>
                    <select value={reviewSide} disabled={!canEdit}
                      onChange={(event) => selectReviewSide(event.target.value as SubtitleSide)}>
                      <option value="baseline">Baseline · {baselineTrack.name}</option>
                      <option value="revision">Revision · {revisionTrack?.name}</option>
                    </select>
                  </label>
                ) : <span><Captions size={15} /> {reviewTrack.name || 'No subtitle track'}</span>}
                <button className="text-button" type="button" disabled={!canEdit} onClick={() => openSubtitlePicker()}>Import subtitles</button>
                {previewTrack && <span className="track-preview-label">Previewing {previewTrack.name}</span>}
              </div>
            </div>
          </section>
          <ReviewPanel key={media.id} cues={reviewTrack.cues} activeCues={activeCues} issues={issues} view={view}
            selectedIssueId={selectedIssueId} onSelectIssue={selectIssue} findings={findings} limits={qualityLimits}
            canEdit={canEdit} canUndoDelete={Boolean(deletedIssue)} onView={showView} onSeek={seekTo}
            onImport={() => openSubtitlePicker()} onExportSubtitles={exportSubtitles} onEditCue={editCue}
            canUndoCue={cueHistory.canUndo} canRedoCue={cueHistory.canRedo}
            onUndoCue={undoCueEdit} onRedoCue={redoCueEdit}
            onAddCue={addCue} onSplitCue={splitCueAt} onMergeCue={mergeCue} onDeleteCue={removeCue}
            onQualityIssue={reportFinding} onEditIssue={editIssue}
            onDeleteIssue={deleteIssue} onUndoDelete={undoDeleteIssue}
            onImportIssues={() => issueImportInput.current?.click()}
            comparison={{
              baseline: baselineTrack, revision: revisionTrack, transferSummary: review.transferSummary,
              previousRevisionName: previousRevision?.revisionTrack.name,
              preview: playingSide, canEdit, workspaceMode,
              media: { filename: media.filename, src: media.src, file: media.file, durationMs: duration, positionMs: position },
              delayedSample: sample && ['English', sampleReview.subtitleName].includes(subtitleName) ? demoDelayedTrack : undefined,
              cutSample: sample && ['English', sampleReview.subtitleName].includes(subtitleName) ? demoCutTrack : undefined,
              onImport: openSubtitlePicker, onPreview: (side) => { setSyncPreview(null); setPreviewSide(side); },
              onSeek: seekTo, onReport: reportComparison,
              onSyncPreview: setSyncPreview, onUseSyncedRevision: useSyncedRevision,
              onUndoRevision: previousRevision && saveStatus !== 'conflict' ? undoRevision : undefined,
            }}
            onLimits={(limits) => {
              if (!canEdit) return;
              setReview((current) => ({ ...current, qualityLimits: limits }));
              setDirty(true);
            }}
            onResolve={(issue) => {
              if (!canEdit) return;
              setDirty(true);
              setReview((current) => ({ ...current, issues: current.issues.map((item) => item.id === issue.id
                ? { ...item, status: item.status === 'open' ? 'resolved' : 'open' } : item) }));
            }} />
        </div>
        <p className="notice" role="status">{message}</p>
        </main>
      </div>
      {modal?.kind === 'draft' && (
        <ReviewDialog title={modal.draft.id ? 'Edit issue' : 'Add issue'} onClose={closeModal}>
          <div className="dialog-context">
            <span className="dialog-time">{timecode(modal.draft.timestampMs, true)}</span>
            {modal.draft.track && <span className="issue-comparison-source">{modal.draft.track.name}</span>}
            {modal.draft.cue && <blockquote>{modal.draft.cue.text}</blockquote>}
          </div>
          <form onSubmit={saveIssue}>
            <label>Category <select name="category" defaultValue={modal.draft.category}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
            <label>What should be fixed?
              <textarea name="note" rows={4} required maxLength={2000} placeholder="Describe the issue" defaultValue={modal.draft.note}
                onChange={(event) => event.target.setCustomValidity(event.target.value.trim() ? '' : 'Enter a note.')} />
            </label>
            <div className="dialog-actions">
              <button className="button" type="button" onClick={closeModal}>Cancel</button>
              <button className="button primary" type="submit">{modal.draft.id ? 'Save changes' : 'Save issue'}</button>
            </div>
          </form>
        </ReviewDialog>
      )}
      {modal?.kind === 'export' && (
        <ReviewDialog title="Export issues" onClose={closeModal}>
          <div className="export-options">
            <button type="button" onClick={() => exportIssues('json')}><strong>Download JSON</strong><span>Full review and subtitle context</span></button>
            <button type="button" onClick={() => exportIssues('csv')}><strong>Download CSV</strong><span>One row per issue for a spreadsheet</span></button>
            <button type="button" onClick={() => exportIssues('premiere')}><strong>Download Premiere CSV</strong><span>Premiere Pro timeline markers ({fps} fps)</span></button>
            <button type="button" onClick={() => exportIssues('resolve')}><strong>Download Resolve EDL</strong><span>DaVinci Resolve CMX 3600 markers ({fps} fps)</span></button>
          </div>
        </ReviewDialog>
      )}
      {modal?.kind === 'backup' && (
        <ReviewDialog title="Review backup" onClose={closeModal}>
          <div className="export-options">
            <button type="button" onClick={exportBackup}>
              <strong>Download review backup</strong>
              <span>Full versioned JSON backup for this video</span>
            </button>
            <button type="button" disabled={saveStatus === 'conflict'} onClick={() => backupInput.current?.click()}>
              <strong>Restore review backup</strong>
              <span>{saveStatus === 'conflict'
                ? 'Reopen this video before restoring a backup'
                : 'Load a saved review backup for this video'}</span>
            </button>
          </div>
        </ReviewDialog>
      )}
      {modal?.kind === 'pending-backup' && !opening && (
        <ReviewDialog title="Restore review backup?" onClose={closeModal}>
          <p className="revision-replacement-note">
            Replace the current review with <strong>{modal.filename}</strong>? This replaces loaded subtitles, revision, issues, limits and transfer summary.
          </p>
          <div className="dialog-actions revision-replacement-actions">
            <button className="button" type="button" onClick={closeModal}>Keep current review</button>
            <button className="button primary" type="button" onClick={() => applyBackup(modal.backup)}>Restore backup</button>
          </div>
        </ReviewDialog>
      )}
      {modal?.kind === 'help' && (
        <ReviewDialog title="Keyboard shortcuts" onClose={closeModal}>
          <p>Use these shortcuts while focused in the review workspace.</p>
          <dl className="shortcut-list">
            {[['K / Space', 'Play or pause'], ['J / L', 'Seek five seconds'], [', / .', 'Step one frame'], ['[ / ]', 'Previous or next subtitle'], ['Ctrl+Z / Ctrl+Y', 'Undo or redo subtitle edit'], ['I', 'Add an issue']].map(([key, action]) => (
              <div key={key}><dt><kbd>{key}</kbd></dt><dd>{action}</dd></div>
            ))}
          </dl>
        </ReviewDialog>
      )}
      {modal?.kind === 'replacement' && (
        <ReviewDialog title="Replace current review?" onClose={closeModal}>
          <p>Some changes haven’t been saved on this device. Export your issues before opening another review to keep a copy.</p>
          <div className="dialog-actions">
            <button className="button" type="button" onClick={closeModal}>Keep reviewing</button>
            <button className="button primary" type="button" onClick={() => void replaceMedia(modal.next)}>Replace review</button>
          </div>
        </ReviewDialog>
      )}
      {modal?.kind === 'pending-issue-import' && !opening && (
        <ReviewDialog title="Import issues from another video?" onClose={closeModal}>
          <p className="revision-replacement-note">
            <strong>{modal.filename}</strong> was exported for <strong>{modal.report.media.filename}</strong>, not <strong>{media.filename}</strong>. Import its {modal.report.issues.length} {modal.report.issues.length === 1 ? 'issue' : 'issues'} anyway?
          </p>
          <div className="dialog-actions revision-replacement-actions">
            <button className="button" type="button" onClick={closeModal}>Cancel</button>
            <button className="button primary" type="button" onClick={() => applyIssueImport(modal.report)}>Import issues</button>
          </div>
        </ReviewDialog>
      )}
      {modal?.kind === 'revision-replacement' && !opening && (
        <ReviewDialog title="Replace current revision?" onClose={closeModal}>
          <p className="revision-replacement-note">
            Replace <strong>{modal.replacement.previous.name}</strong> with <strong>{modal.replacement.next.name}</strong>?
          </p>
          <div className="export-options">
            <button type="button" onClick={() => {
              const previous = modal.replacement.previous;
              downloadSrt(previous, `${previous.name.replace(/\.[^.]+$/, '')}-previous.srt`);
            }}>
              <strong>Download previous SRT</strong>
              <span>Keep a copy of the current revision before replacing it.</span>
            </button>
          </div>
          <div className="dialog-actions revision-replacement-actions">
            <button className="button" type="button" onClick={closeModal}>Keep current revision</button>
            <button className="button primary" type="button" onClick={() => {
              modal.replacement.accept();
              closeModal();
            }}>Replace revision</button>
          </div>
        </ReviewDialog>
      )}
    </>
  );
}
