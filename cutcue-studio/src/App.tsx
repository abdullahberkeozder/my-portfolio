import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  Archive, Captions, Check, ChevronRight, Download, Film, FolderOpen, Keyboard,
  Maximize, Pause, Play, Plus, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX,
} from 'lucide-react';
import { demo, demoCues, demoCutTrack, demoDelayedTrack, demoIssues, demoRevision } from './demo';
import { ReviewDialog } from './ReviewDialog';
import { ReviewPanel } from './ReviewPanel';
import { ReviewTimeline } from './ReviewTimeline';
import { buildIssueCsv, mergeImportedIssues, parseIssueReport, type IssueReport } from './issue-report';
import { categories, cuesAt, newReviewId, timecode, type ComparisonEvidence, type Cue, type Issue, type SubtitleSide, type SubtitleTrack } from './review';
import { downloadFile } from './download';
import { downloadSrt } from './subtitle-export';
import { checkLabels, checkSubtitles, defaultQualityLimits, type QualityFinding } from './subtitle-quality';
import type { ReviewContent } from './review-storage';
import {
  buildReviewBackup, downloadReviewBackup, hasReviewData, parseReviewBackup, type ReviewBackup,
} from './review-backup';
import type { TransferSummary } from './transfer-summary';
import { useReviewStorage } from './useReviewStorage';

type PlayerComponent = typeof import('./VideoPlayer').default;
type Media = Pick<typeof demo, 'id' | 'name' | 'filename' | 'src'> & { key: string; poster?: string; file?: File };
type Draft = Pick<Issue, 'timestampMs' | 'cue' | 'comparison' | 'track'> & {
  id?: string;
  category?: Issue['category'];
  note?: string;
};
type RevisionReplacement = { previous: SubtitleTrack; next: SubtitleTrack; accept: () => void };
type UiPreset = 'premiere' | 'resolve' | 'aegisub' | 'studio';
const uiPresets: { id: UiPreset; label: string; title: string }[] = [
  { id: 'premiere', label: 'Edit', title: 'Editing workspace with a dense timeline' },
  { id: 'resolve', label: 'Color', title: 'Wide playback with a high-contrast timeline' },
  { id: 'aegisub', label: 'Captions', title: 'Subtitle editing workspace with a dense cue list' },
  { id: 'studio', label: 'Studio', title: 'Balanced video, subtitles, and issues' },
];
// Retain the existing preference key for browsers that opened an earlier build.
const uiPresetKey = 'framecheck:ui-preset';
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];

function readUiPreset(): UiPreset {
  try {
    const saved = window.localStorage.getItem(uiPresetKey);
    if (saved && uiPresets.some((item) => item.id === saved)) return saved as UiPreset;
  } catch { /* ignore storage access errors */ }
  return 'premiere';
}
const sampleKey = `sample:${demo.id}`;
const demoMedia: Media = { ...demo, key: sampleKey };
const emptyReview: ReviewContent = { cues: [], issues: [], subtitleName: '', qualityLimits: defaultQualityLimits };
const sampleReview: ReviewContent = {
  ...emptyReview, cues: demoCues, issues: demoIssues, subtitleName: 'stillwater-v1.vtt', revisionTrack: demoRevision,
};

export function App() {
  const [media, setMedia] = useState<Media>(demoMedia);
  const [review, setReview] = useState(sampleReview);
  const { cues, issues, subtitleName, qualityLimits } = review;
  const [view, setView] = useState<'subtitles' | 'issues' | 'checks' | 'compare'>('subtitles');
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
  const [speed, setSpeed] = useState(1);
  const [captions, setCaptions] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [help, setHelp] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<{ filename: string; backup: ReviewBackup } | null>(null);
  const [pendingIssueImport, setPendingIssueImport] = useState<{ filename: string; report: IssueReport } | null>(null);
  const [deletedIssue, setDeletedIssue] = useState<Issue | null>(null);
  const [dirty, setDirty] = useState(false);
  const [opening, setOpening] = useState(false);
  const [replacement, setReplacement] = useState<File | 'demo' | null>(null);
  const [revisionReplacement, setRevisionReplacement] = useState<RevisionReplacement | null>(null);
  const previousRevision = review.previousRevision;
  const [message, setMessage] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [uiPreset, setUiPreset] = useState<UiPreset>(readUiPreset);
  const { status: saveStatus, read: readSavedReview, activate: activateReview } = useReviewStorage(review, dirty);
  const video = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const subtitleInput = useRef<HTMLInputElement>(null);
  const revisionInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const issueImportInput = useRef<HTMLInputElement>(null);
  const addIssueButton = useRef<HTMLButtonElement>(null);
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
    document.documentElement.dataset.ui = uiPreset;
    try { window.localStorage.setItem(uiPresetKey, uiPreset); } catch { /* ignore */ }
  }, [uiPreset]);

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
    setPreviewSide(null);
    setSyncPreview(null);
    setSelectedIssueId(null);
    setRevisionReplacement(null);
    setBackupOpen(false);
    setPendingBackup(null);
    setPendingIssueImport(null);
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
    setReplacement(null);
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
    if (dirty && saveStatus !== 'saved') setReplacement(next);
    else void replaceMedia(next);
  }

  function openSubtitlePicker(side: SubtitleSide = 'baseline') {
    if (canEdit) (side === 'baseline' ? subtitleInput : revisionInput).current?.click();
  }

  function showView(next: typeof view) {
    setView(next);
    if (next !== 'compare') {
      setPreviewSide(null);
      setSyncPreview(null);
    }
  }

  function selectReviewSide(side: SubtitleSide) {
    if (!canEdit || !tracks[side]?.cues.length || side === reviewSide) return;
    setReview((current) => ({ ...current, reviewSide: side }));
    setPreviewSide(null);
    setSyncPreview(null);
    setDirty(true);
  }

  async function importSubtitles(file: File, side: SubtitleSide) {
    if (!canEdit || revisionReplacement) return;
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
    setDraft({ timestampMs, cue: cuesAt(reviewTrack.cues, timestampMs)[0] ?? null, track: issueTrack });
  }

  function reportFinding(finding: QualityFinding) {
    if (!canEdit) return;
    setDraft({
      timestampMs: finding.cue.startMs,
      cue: finding.cue,
      track: issueTrack,
      category: finding.timing ? 'Timing' : 'Text',
      note: `${checkLabels[finding.check]}. ${finding.detail}`,
    });
  }

  function reportComparison(comparison: ComparisonEvidence, note: string) {
    if (!canEdit) return;
    const cue = comparison.revision.cues[0] ?? comparison.baseline.cues[0];
    setDraft({ timestampMs: cue.startMs, cue, category: comparison.kind === 'timing' ? 'Timing' : 'Text', note, comparison });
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
      setRevisionReplacement({ previous: revisionTrack, next: track, accept });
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
    setBackupOpen(false);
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
    setPendingBackup(null);
    setBackupOpen(false);
    setDirty(true);
    setMessage('Review backup restored.');
  }

  async function importBackup(file: File) {
    if (!canEdit) return;
    const version = ++backupImportVersion.current;
    setBackupOpen(false);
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
        setPendingBackup({ filename: file.name, backup });
      } else {
        applyBackup(backup);
      }
    } catch (error) {
      if (version !== backupImportVersion.current) return;
      setMessage(error instanceof Error ? error.message : 'The review backup could not be read.');
    }
  }

  function useSyncedRevision(track: SubtitleTrack, onAccepted: () => void, transferSummary?: TransferSummary) {
    if (!canEdit || revisionReplacement) return;
    importVersion.current.revision += 1;
    requestRevision(track, 'Synchronized subtitles loaded as the revision.', onAccepted, transferSummary);
  }

  function editIssue(issue: Issue) {
    if (!canEdit) return;
    setDraft({
      id: issue.id,
      timestampMs: issue.timestampMs,
      cue: issue.cue,
      track: issue.track,
      comparison: issue.comparison,
      category: issue.category,
      note: issue.note,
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
    setPendingIssueImport(null);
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
        setPendingIssueImport({ filename: file.name, report });
      } else {
        applyIssueImport(report);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The issue report could not be read.');
    }
  }

  function saveIssue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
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
      setDraft(null);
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
    setDraft(null);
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

  function exportIssues(format: 'json' | 'csv') {
    const report = { schemaVersion: 1, media: { filename: media.filename, durationMs: duration }, issues };
    const blob = format === 'json'
      ? new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
      : new Blob(['\uFEFF', buildIssueCsv(media.filename, issues)], { type: 'text/csv;charset=utf-8' });
    downloadFile(blob, `${media.name}-issues.${format}`);
    setExportOpen(false);
    setMessage(`${format.toUpperCase()} report exported.`);
  }

  function shortcuts(event: KeyboardEvent<HTMLElement>) {
    if (draft || help || exportOpen || backupOpen || pendingBackup || pendingIssueImport || replacement || revisionReplacement
      || event.defaultPrevented || event.nativeEvent.isComposing || event.repeat
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
    if (event.key === ' ') {
      if ((event.target as HTMLElement).closest('button, a, summary')) return;
      event.preventDefault();
      togglePlayback();
      return;
    }
    const operations: Record<string, () => void> = {
      k: togglePlayback, j: () => seekTo(position - 5000), l: () => seekTo(position + 5000),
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
      <header className="top-bar">
        <div className="brand"><img className="brand-icon" src="./cutcue.png" width={28} height={28} alt="" />CutCue Studio</div>
        <div className="breadcrumb"><ChevronRight size={14} /> Review workspace</div>
        <div className="ui-switcher" role="group" aria-label="Interface style">
          {uiPresets.map((preset) => (
            <button key={preset.id} type="button" title={preset.title} aria-pressed={uiPreset === preset.id}
              onClick={() => setUiPreset(preset.id)}>{preset.label}</button>
          ))}
        </div>
        <div className="header-actions">
          <button className="icon-button" type="button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setHelp(true)}><Keyboard size={20} /></button>
          <button className="button" type="button" disabled={!canEdit} onClick={() => videoInput.current?.click()}><FolderOpen size={16} /> Open video</button>
        </div>
      </header>
      <main tabIndex={-1} onKeyDown={shortcuts}>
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
        <div className="workspace-bar">
          <div className="workspace-title-group">
            <span className="media-type"><Film size={13} /> {sample ? 'Sample' : 'Local'}</span>
            <h1>{media.name}</h1>
            <span className="media-meta">
              <span>{media.filename}</span>
              {duration > 0 && <span className="duration-label">{timecode(duration)}</span>}
            </span>
            <span className="storage-status" data-status={saveStatus} role="status">
              {saveMessage && <>{saveStatus === 'saved' && !opening && <Check size={12} aria-hidden="true" />}{saveMessage}</>}
            </span>
          </div>
          <div className="workspace-actions">
            {!sample && <button className="button" type="button" disabled={!canEdit} onClick={() => requestReplacement('demo')}><RotateCcw size={14} /> Sample</button>}
            <button className="button" type="button" onClick={() => setBackupOpen(true)} disabled={!canEdit}><Archive size={14} /> Backup</button>
            <button className="button" type="button" onClick={(event) => {
              event.currentTarget.focus();
              setExportOpen(true);
            }} disabled={!issues.length}><Download size={14} /> Export issues</button>
            <button className="button primary" type="button" ref={addIssueButton} onClick={(event) => {
              event.currentTarget.focus();
              addIssue();
            }} disabled={!canEdit || !duration || Boolean(mediaError)}><Plus size={15} /> Add issue</button>
          </div>
        </div>
        <div className="review-layout">
          <section className="media-column" aria-label="Video and timeline">
            <div className="player">
              <div className="video-stage" ref={stage}>
                {activated && Player ? (
                  <Player key={media.id} videoRef={video} src={media.src} poster={media.poster}
                    onReady={playerReady} onUpdate={updatePlayer} onToggle={togglePlayback}
                    onError={() => { setPlaying(false); setMediaError('This video could not be played. Try an MP4 or WebM with a supported codec.'); }} />
                ) : media.poster && <img className="poster" src={media.poster} alt="" />}
                {mediaError && <p className="video-error" role="alert">{mediaError}</p>}
                <button className={`stage-play${playing ? ' is-playing' : ''}`} type="button"
                  aria-label={playing ? 'Pause video' : 'Play video'} tabIndex={playing ? -1 : 0}
                  onClick={togglePlayback} disabled={loading} hidden={Boolean(mediaError && Player)}>
                  {playing ? <Pause size={27} fill="currentColor" /> : <Play size={27} fill="currentColor" />}
                </button>
                {loading && <span className="video-loading" role="status">Loading player…</span>}
                {captions && !mediaError && playbackActiveCues.length > 0 && (
                  <div className="caption-overlay" aria-hidden="true">{playbackActiveCues.map((cue) => <span key={cue.id}>{cue.text}</span>)}</div>
                )}
              </div>
              <div className="transport">
                <button className="icon-button transport-play" type="button" aria-label={playing ? 'Pause playback' : 'Play playback'}
                  onClick={togglePlayback} disabled={loading || Boolean(mediaError && Player)}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
                <button className="icon-button cue-skip" type="button" aria-label="Previous subtitle cue" disabled={!playbackCues.some((cue) => cue.startMs < position)} onClick={() => adjacentCue(-1)}><SkipBack size={17} /></button>
                <button className="icon-button cue-skip" type="button" aria-label="Next subtitle cue" disabled={!playbackCues.some((cue) => cue.startMs > position)} onClick={() => adjacentCue(1)}><SkipForward size={17} /></button>
                <div className={compactClock ? 'time-readout compact-clock' : 'time-readout'} aria-label="Current time and duration">
                  <strong><span className="clock-hours">{currentClock.slice(0, -5)}</span>{currentClock.slice(-5)}</strong>
                  <span>/</span>
                  <span><span className="clock-hours">{durationClock.slice(0, -5)}</span>{durationClock.slice(-5)}</span>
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
                    {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                  </button>
                  <button className="icon-button" type="button" title="Show captions" aria-label="Show captions"
                    aria-pressed={captions} disabled={!playbackCues.length} onClick={() => setCaptions(!captions)}><Captions size={19} /></button>
                  <button className="icon-button fullscreen-button" type="button" aria-label="Fullscreen video" title="Fullscreen"
                    onClick={() => { void stage.current?.requestFullscreen().catch(() => setMessage('Fullscreen is unavailable in this browser.')); }}
                    disabled={typeof document.documentElement.requestFullscreen !== 'function'}><Maximize size={17} /></button>
                </div>
              </div>
            </div>
            <div className="timeline-deck">
              <ReviewTimeline duration={duration} position={position} cues={playbackCues} issues={issues}
                activeCues={playbackActiveCues} disabled={!duration || Boolean(mediaError)} onSeek={seekTo} onIssue={selectIssue} />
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
            onImport={() => openSubtitlePicker()} onQualityIssue={reportFinding} onEditIssue={editIssue}
            onDeleteIssue={deleteIssue} onUndoDelete={undoDeleteIssue}
            onImportIssues={() => issueImportInput.current?.click()}
            comparison={{
              baseline: baselineTrack, revision: revisionTrack, transferSummary: review.transferSummary,
              previousRevisionName: previousRevision?.revisionTrack.name,
              preview: playingSide, canEdit,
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
      {draft && (
        <ReviewDialog title={draft.id ? 'Edit issue' : 'Add issue'} onClose={() => setDraft(null)}>
          <div className="dialog-context">
            <span className="dialog-time">{timecode(draft.timestampMs, true)}</span>
            {draft.track && <span className="issue-comparison-source">{draft.track.name}</span>}
            {draft.cue && <blockquote>{draft.cue.text}</blockquote>}
          </div>
          <form onSubmit={saveIssue}>
            <label>Category <select name="category" defaultValue={draft.category}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
            <label>What should be fixed?
              <textarea name="note" rows={4} required maxLength={2000} placeholder="Describe the issue" defaultValue={draft.note}
                onChange={(event) => event.target.setCustomValidity(event.target.value.trim() ? '' : 'Enter a note.')} />
            </label>
            <div className="dialog-actions">
              <button className="button" type="button" onClick={() => setDraft(null)}>Cancel</button>
              <button className="button primary" type="submit">{draft.id ? 'Save changes' : 'Save issue'}</button>
            </div>
          </form>
        </ReviewDialog>
      )}
      {exportOpen && (
        <ReviewDialog title="Export issues" onClose={() => setExportOpen(false)}>
          <div className="export-options">
            <button type="button" onClick={() => exportIssues('json')}><strong>Download JSON</strong><span>Full review and subtitle context</span></button>
            <button type="button" onClick={() => exportIssues('csv')}><strong>Download CSV</strong><span>One row per issue for a spreadsheet</span></button>
          </div>
        </ReviewDialog>
      )}
      {backupOpen && (
        <ReviewDialog title="Review backup" onClose={() => setBackupOpen(false)}>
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
      {pendingBackup && !draft && !help && !exportOpen && !backupOpen && !pendingIssueImport && !replacement && !revisionReplacement && !opening && (
        <ReviewDialog title="Restore review backup?" onClose={() => setPendingBackup(null)}>
          <p className="revision-replacement-note">
            Replace the current review with <strong>{pendingBackup.filename}</strong>? This replaces loaded subtitles, revision, issues, limits and transfer summary.
          </p>
          <div className="dialog-actions revision-replacement-actions">
            <button className="button" type="button" onClick={() => setPendingBackup(null)}>Keep current review</button>
            <button className="button primary" type="button" onClick={() => applyBackup(pendingBackup.backup)}>Restore backup</button>
          </div>
        </ReviewDialog>
      )}
      {help && (
        <ReviewDialog title="Keyboard shortcuts" onClose={() => setHelp(false)}>
          <p>Use these shortcuts while focused in the review workspace.</p>
          <dl className="shortcut-list">
            {[['K / Space', 'Play or pause'], ['J / L', 'Seek five seconds'], ['[ / ]', 'Previous or next subtitle'], ['I', 'Add an issue']].map(([key, action]) => (
              <div key={key}><dt><kbd>{key}</kbd></dt><dd>{action}</dd></div>
            ))}
          </dl>
        </ReviewDialog>
      )}
      {replacement && (
        <ReviewDialog title="Replace current review?" onClose={() => setReplacement(null)}>
          <p>Some changes haven’t been saved on this device. Export your issues before opening another review to keep a copy.</p>
          <div className="dialog-actions">
            <button className="button" type="button" onClick={() => setReplacement(null)}>Keep reviewing</button>
            <button className="button primary" type="button" onClick={() => void replaceMedia(replacement)}>Replace review</button>
          </div>
        </ReviewDialog>
      )}
      {pendingIssueImport && !draft && !help && !exportOpen && !backupOpen && !pendingBackup && !replacement && !revisionReplacement && !opening && (
        <ReviewDialog title="Import issues from another video?" onClose={() => setPendingIssueImport(null)}>
          <p className="revision-replacement-note">
            <strong>{pendingIssueImport.filename}</strong> was exported for <strong>{pendingIssueImport.report.media.filename}</strong>, not <strong>{media.filename}</strong>. Import its {pendingIssueImport.report.issues.length} {pendingIssueImport.report.issues.length === 1 ? 'issue' : 'issues'} anyway?
          </p>
          <div className="dialog-actions revision-replacement-actions">
            <button className="button" type="button" onClick={() => setPendingIssueImport(null)}>Cancel</button>
            <button className="button primary" type="button" onClick={() => applyIssueImport(pendingIssueImport.report)}>Import issues</button>
          </div>
        </ReviewDialog>
      )}
      {revisionReplacement && !draft && !help && !exportOpen && !backupOpen && !pendingBackup && !pendingIssueImport && !replacement && !opening && (
        <ReviewDialog title="Replace current revision?" onClose={() => setRevisionReplacement(null)}>
          <p className="revision-replacement-note">
            Replace <strong>{revisionReplacement.previous.name}</strong> with <strong>{revisionReplacement.next.name}</strong>?
          </p>
          <div className="export-options">
            <button type="button" onClick={() => {
              const previous = revisionReplacement.previous;
              downloadSrt(previous, `${previous.name.replace(/\.[^.]+$/, '')}-previous.srt`);
            }}>
              <strong>Download previous SRT</strong>
              <span>Keep a copy of the current revision before replacing it.</span>
            </button>
          </div>
          <div className="dialog-actions revision-replacement-actions">
            <button className="button" type="button" onClick={() => setRevisionReplacement(null)}>Keep current revision</button>
            <button className="button primary" type="button" onClick={() => {
              revisionReplacement.accept();
              setRevisionReplacement(null);
            }}>Replace revision</button>
          </div>
        </ReviewDialog>
      )}
    </>
  );
}
