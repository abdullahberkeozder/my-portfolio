import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { AudioWaveform, Captions, Flag, Minus, Plus, RotateCcw } from 'lucide-react';
import { arrangeCuesInLanes } from './cue-lanes';
import { timecode, type Cue, type Issue } from './review';
import { clampZoom, projectSkippedCueMs, rulerTicks, timeToX, visibleWindow, xToTime } from './timeline-math';
import { unresolvedReasonLabels, type TransferSummary } from './transfer-summary';

interface Props {
  duration: number;
  position: number;
  cues: Cue[];
  issues: Issue[];
  activeCues: Cue[];
  disabled: boolean;
  canEdit?: boolean;
  mediaKey?: string;
  waveformSource?: File | string | null;
  transferSummary?: TransferSummary;
  onSeek: (timestampMs: number, cue?: Cue) => void;
  onIssue: (issue: Issue) => void;
  onTrimCue?: (cueId: string, edge: 'start' | 'end', nextMs: number) => void;
  onPeaksChange?: (peaks: Int8Array | null) => void;
}

const PEAKS_PER_SECOND = 25;
const RULER_HEIGHT = 24;
const WAVEFORM_HEIGHT = 68;

function groupMarkers(issues: Issue[], startMs: number, spanMs: number, trackWidth: number): Issue[][] {
  const groups: Issue[][] = [];
  const minimumSpacingMs = (28 * spanMs) / Math.max(28, trackWidth);
  const endMs = startMs + spanMs;
  const sorted = issues
    .filter((issue) => issue.timestampMs >= startMs && issue.timestampMs <= endMs)
    .sort((a, b) => a.timestampMs - b.timestampMs);

  for (const issue of sorted) {
    const group = groups.at(-1);
    if (group && issue.timestampMs - group[0].timestampMs < minimumSpacingMs) group.push(issue);
    else groups.push([issue]);
  }
  return groups;
}

function formatRulerTime(ms: number, durationMs: number, majorStepMs: number): string {
  const full = timecode(ms, majorStepMs < 1000);
  if (durationMs >= 3_600_000) return full;
  return full.slice(3);
}

function formatShift(offsetMs: number): string {
  const seconds = offsetMs / 1000;
  const sign = offsetMs > 0 ? '+' : '';
  return `${sign}${seconds.toFixed(Math.abs(offsetMs) % 1000 === 0 ? 0 : 1)}s`;
}

export function ReviewTimeline({
  duration, position, cues, issues, activeCues, disabled, canEdit = false, mediaKey, waveformSource, transferSummary,
  onSeek, onIssue, onTrimCue, onPeaksChange,
}: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const rulerCanvasRef = useRef<HTMLCanvasElement>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const [trackWidth, setTrackWidth] = useState(640);
  const [zoom, setZoom] = useState(1);
  const [scrollMs, setScrollMs] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [trimState, setTrimState] = useState<{ cueId: string; edge: 'start' | 'end'; ms: number } | null>(null);
  const [peaks, setPeaks] = useState<Int8Array | null>(null);
  const [waveformState, setWaveformState] = useState<'idle' | 'loading' | 'ready'>('idle');
  const played = Math.min(position, duration);
  const view = useMemo(() => visibleWindow(duration, zoom, scrollMs), [duration, zoom, scrollMs]);
  const { startMs: viewStart, endMs: viewEnd, spanMs: viewSpan } = view;

  const lanes = useMemo(() => {
    const all = arrangeCuesInLanes(cues.filter((cue) => cue.startMs < duration));
    return all
      .map((lane) => lane.filter((cue) => cue.endMs > viewStart && cue.startMs < viewEnd))
      .filter((lane) => lane.length > 0);
  }, [cues, duration, viewStart, viewEnd]);

  const markers = useMemo(
    () => (viewSpan > 0 ? groupMarkers(issues, viewStart, viewSpan, trackWidth) : []),
    [issues, viewStart, viewSpan, trackWidth],
  );

  const skippedMarkers = useMemo(() => {
    if (!transferSummary?.skippedCues.length || duration <= 0) return [];
    return transferSummary.skippedCues.map((cue) => ({
      cue,
      projected: projectSkippedCueMs(cue, transferSummary.sections, duration),
    })).filter(({ projected }) => projected.endMs >= viewStart && projected.startMs <= viewEnd);
  }, [transferSummary, duration, viewStart, viewEnd]);

  const percent = (time: number) => (viewSpan > 0 ? `${((time - viewStart) * 100) / viewSpan}%` : '0%');
  const playheadVisible = viewSpan > 0 && played >= viewStart && played <= viewEnd;

  // Reset zoom/pan and waveform when switching videos.
  useEffect(() => {
    setZoom(1);
    setScrollMs(0);
    setPeaks(null);
    onPeaksChange?.(null);
    setWaveformState('idle');
  }, [mediaKey, onPeaksChange]);

  // Progressively extract waveform peaks only once playback/local file is active.
  useEffect(() => {
    if (!waveformSource) {
      setPeaks(null);
      onPeaksChange?.(null);
      setWaveformState('idle');
      return;
    }
    const controller = new AbortController();
    setWaveformState('loading');
    void import(/* webpackChunkName: "waveform" */ './waveform')
      .then(({ extractWaveformPeaks }) => extractWaveformPeaks(
        waveformSource,
        controller.signal,
        (nextPeaks, _dur, done) => {
          if (controller.signal.aborted) return;
          setPeaks(nextPeaks);
          onPeaksChange?.(nextPeaks);
          setWaveformState(done ? 'ready' : 'loading');
        },
      ))
      .then(() => {
        if (!controller.signal.aborted) setWaveformState((current) => current === 'loading' ? 'idle' : current);
      })
      .catch(() => {
        if (!controller.signal.aborted) setWaveformState('idle');
      });
    return () => controller.abort();
  }, [mediaKey, waveformSource, onPeaksChange]);

  // Track container width for crisp HiDPI canvases.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setTrackWidth(Math.max(120, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Auto-pan zoomed viewport when playhead leaves visible range.
  useEffect(() => {
    if (zoom <= 1 || viewSpan <= 0) return;
    if (played < viewStart) {
      setScrollMs(Math.max(0, played - viewSpan * 0.1));
    } else if (played > viewEnd) {
      setScrollMs(Math.min(Math.max(0, duration - viewSpan), played - viewSpan * 0.85));
    }
  }, [played, zoom, viewStart, viewEnd, viewSpan, duration]);

  // Paint interactive Time ruler canvas.
  useEffect(() => {
    const canvas = rulerCanvasRef.current;
    if (!canvas || trackWidth <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(trackWidth * dpr);
    canvas.height = Math.round(RULER_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, trackWidth, RULER_HEIGHT);

    if (viewSpan <= 0) return;
    const ticks = rulerTicks(viewStart, viewEnd, trackWidth);
    ctx.strokeStyle = '#2b2f38';
    ctx.lineWidth = 1;
    for (const t of ticks.minorTicks) {
      const x = Math.round(timeToX(t, viewStart, viewSpan, trackWidth)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT - 5);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();
    }

    ctx.strokeStyle = '#4c5362';
    ctx.fillStyle = '#9ba3b0';
    ctx.font = '10px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textBaseline = 'top';
    for (const t of ticks.majorTicks) {
      const x = timeToX(t, viewStart, viewSpan, trackWidth);
      const px = Math.round(x) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, RULER_HEIGHT - 10);
      ctx.lineTo(px, RULER_HEIGHT);
      ctx.stroke();
      const label = formatRulerTime(t, duration, ticks.majorStepMs);
      const labelWidth = ctx.measureText(label).width;
      const drawX = Math.max(2, Math.min(trackWidth - labelWidth - 2, x + 3));
      ctx.fillText(label, drawX, 4);
    }
  }, [trackWidth, viewStart, viewEnd, viewSpan, duration]);

  // Paint Audio waveform + Cut-map canvas.
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!canvas || trackWidth <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(trackWidth * dpr);
    canvas.height = Math.round(WAVEFORM_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, trackWidth, WAVEFORM_HEIGHT);

    const midY = WAVEFORM_HEIGHT / 2;

    // 1. Cut-map shaded matched section bands & dashed cut lines.
    const shiftBadges: Array<{ x: number; text: string }> = [];
    if (transferSummary && viewSpan > 0) {
      for (const section of transferSummary.sections) {
        const x1 = timeToX(section.destination.startMs, viewStart, viewSpan, trackWidth);
        const x2 = timeToX(section.destination.endMs, viewStart, viewSpan, trackWidth);
        if (x2 < 0 || x1 > trackWidth) continue;
        ctx.fillStyle = 'rgba(45, 140, 235, 0.14)';
        ctx.fillRect(Math.max(0, x1), 0, Math.min(trackWidth, x2) - Math.max(0, x1), WAVEFORM_HEIGHT);

        if (x1 >= 0 && x1 <= trackWidth) {
          ctx.save();
          ctx.strokeStyle = '#3ea6ff';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(Math.round(x1) + 0.5, 0);
          ctx.lineTo(Math.round(x1) + 0.5, WAVEFORM_HEIGHT);
          ctx.stroke();
          ctx.restore();
          shiftBadges.push({ x: x1, text: formatShift(section.offsetMs) });
        }
      }

      // Hatched ghost regions for skipped cues.
      for (const { projected } of skippedMarkers) {
        const x1 = timeToX(projected.startMs, viewStart, viewSpan, trackWidth);
        const x2 = Math.max(x1 + 4, timeToX(projected.endMs, viewStart, viewSpan, trackWidth));
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.fillRect(x1, 2, x2 - x1, WAVEFORM_HEIGHT - 4);
        ctx.strokeStyle = 'rgba(245, 185, 105, 0.8)';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(x1) + 0.5, 2.5, Math.max(3, x2 - x1 - 1), WAVEFORM_HEIGHT - 5);
      }
    }

    // 2. Subtle center zero-line.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(midY) + 0.5);
    ctx.lineTo(trackWidth, Math.round(midY) + 0.5);
    ctx.stroke();

    // 3. Soft-knee percentile-normalized dual-tone mirrored waveform (Resolve / Logic emerald + steel-blue).
    if (peaks && peaks.length >= 2 && viewSpan > 0) {
      const bucketCount = peaks.length / 2;
      const nonZeroMags: number[] = [];
      for (let b = 0; b < bucketCount; b += 1) {
        const mag = Math.max(Math.abs(peaks[b * 2]), Math.abs(peaks[b * 2 + 1]));
        if (mag > 1) nonZeroMags.push(mag);
      }
      let refPeak = 18;
      if (nonZeroMags.length > 0) {
        nonZeroMags.sort((a, b) => a - b);
        const p96 = nonZeroMags[Math.min(nonZeroMags.length - 1, Math.floor(nonZeroMags.length * 0.96))];
        refPeak = Math.max(18, p96);
      }
      const playheadX = timeToX(played, viewStart, viewSpan, trackWidth);
      const maxAmp = WAVEFORM_HEIGHT * 0.44;
      const upperPlayed = '#34d399';
      const upperFuture = 'rgba(52, 211, 153, 0.44)';
      const lowerPlayed = '#38bdf8';
      const lowerFuture = 'rgba(56, 189, 248, 0.40)';
      for (let x = 0; x < trackWidth; x += 1) {
        const t0 = viewStart + (x / trackWidth) * viewSpan;
        const t1 = viewStart + ((x + 1) / trackWidth) * viewSpan;
        const b0 = Math.max(0, Math.floor((t0 / 1000) * PEAKS_PER_SECOND));
        const b1 = Math.min(bucketCount - 1, Math.max(b0, Math.floor((t1 / 1000) * PEAKS_PER_SECOND)));
        if (b0 >= bucketCount) break;
        let min = 127;
        let max = -127;
        for (let b = b0; b <= b1; b += 1) {
          const pMin = peaks[b * 2];
          const pMax = peaks[b * 2 + 1];
          if (pMin < min) min = pMin;
          if (pMax > max) max = pMax;
        }
        const normMax = Math.pow(Math.min(1, Math.max(0, max / refPeak)), 0.72);
        const normMin = Math.pow(Math.min(1, Math.max(0, -min / refPeak)), 0.72);
        const upH = Math.max(1, normMax * maxAmp);
        const dnH = Math.max(1, normMin * maxAmp);
        const playedSide = x <= playheadX;
        ctx.fillStyle = playedSide ? upperPlayed : upperFuture;
        ctx.fillRect(x, midY - upH, 1, upH);
        ctx.fillStyle = playedSide ? lowerPlayed : lowerFuture;
        ctx.fillRect(x, midY, 1, dnH);
      }
    }

    // 4. LosslessCut-style pill badges for section shift labels (always legible above waveform).
    if (shiftBadges.length) {
      ctx.font = '9px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      for (const badge of shiftBadges) {
        const padX = 4;
        const pillH = 13;
        const pillW = Math.ceil(ctx.measureText(badge.text).width) + padX * 2;
        const bx = Math.max(1, Math.min(trackWidth - pillW - 1, Math.round(badge.x) + 3));
        const by = 2;
        ctx.fillStyle = 'rgba(10, 13, 18, 0.88)';
        ctx.fillRect(bx, by, pillW, pillH);
        ctx.strokeStyle = 'rgba(62, 166, 255, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, pillW - 1, pillH - 1);
        ctx.fillStyle = '#9cd0ff';
        ctx.fillText(badge.text, bx + padX, by + pillH / 2 + 0.5);
      }
    }
  }, [trackWidth, viewStart, viewEnd, viewSpan, peaks, played, transferSummary, skippedMarkers]);

  function applyZoom(nextZoom: number, anchorMs = played) {
    const safe = clampZoom(nextZoom);
    if (duration <= 0 || safe === 1) {
      setZoom(1);
      setScrollMs(0);
      return;
    }
    const oldSpan = viewSpan || duration;
    const newSpan = duration / safe;
    const ratio = oldSpan > 0 ? Math.max(0, Math.min(1, (anchorMs - viewStart) / oldSpan)) : 0.5;
    const nextStart = Math.max(0, Math.min(duration - newSpan, anchorMs - ratio * newSpan));
    setZoom(safe);
    setScrollMs(nextStart);
  }

  function scrubAtClientX(clientX: number, target: HTMLElement) {
    if (disabled || viewSpan <= 0) return;
    const rect = target.getBoundingClientRect();
    const nextTime = Math.round(xToTime(clientX - rect.left, viewStart, viewSpan, rect.width));
    onSeek(nextTime);
  }

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (disabled || event.button !== 0 || viewSpan <= 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setScrubbing(true);
    scrubAtClientX(event.clientX, event.currentTarget);
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    if (!scrubbing || disabled) return;
    scrubAtClientX(event.clientX, event.currentTarget);
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>) {
    if (!scrubbing) return;
    setScrubbing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleRulerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || duration <= 0) return;
    const step = event.shiftKey ? 100 : 1000;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onSeek(Math.max(0, played - step));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onSeek(Math.min(duration, played + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onSeek(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      onSeek(duration);
    }
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    if (duration <= 0) return;
    if (event.ctrlKey || event.metaKey || event.altKey) {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const anchor = xToTime(event.clientX - rect.left, viewStart, viewSpan, rect.width);
      applyZoom(zoom * (event.deltaY < 0 ? 1.25 : 0.8), anchor);
    } else if (zoom > 1 && (Math.abs(event.deltaX) > 0 || event.shiftKey)) {
      event.preventDefault();
      const delta = event.deltaX !== 0 ? event.deltaX : event.deltaY;
      const maxStart = Math.max(0, duration - viewSpan);
      setScrollMs((current) => Math.max(0, Math.min(maxStart, current + (delta / Math.max(1, trackWidth)) * viewSpan)));
    }
  }

  const maxScroll = Math.max(0, duration - viewSpan);

  return (
    <section className="timeline" aria-label="Review timeline">
      <div className="timeline-heading">
        <div className="timeline-heading-left">
          <h2>Timeline</h2>
          {transferSummary && (
            <span className="timeline-cut-badge" title="Active transfer cut map">
              Cut map · {transferSummary.sections.length} {transferSummary.sections.length === 1 ? 'section' : 'sections'}
              {transferSummary.skippedCues.length > 0 ? ` · ${transferSummary.skippedCues.length} skipped` : ''}
            </span>
          )}
        </div>
        <div className="timeline-heading-right">
          <div className="timeline-zoom" role="group" aria-label="Timeline zoom">
            <button className="icon-button" type="button" aria-label="Zoom out timeline" title="Zoom out"
              disabled={disabled || zoom <= 1} onClick={() => applyZoom(zoom / 2)}>
              <Minus size={13} />
            </button>
            <span className="timeline-zoom-level">{zoom.toFixed(zoom % 1 === 0 ? 0 : 1)}×</span>
            <button className="icon-button" type="button" aria-label="Zoom in timeline" title="Zoom in"
              disabled={disabled || zoom >= 16} onClick={() => applyZoom(zoom * 2)}>
              <Plus size={13} />
            </button>
            {zoom > 1 && (
              <button className="icon-button" type="button" aria-label="Reset timeline zoom" title="Fit timeline"
                onClick={() => applyZoom(1)}>
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="timeline-tracks">
        <div className="timeline-labels" aria-hidden="true">
          <div className="timeline-label timeline-label-ruler">Time</div>
          <div className="timeline-label timeline-label-cues"><Captions size={13} /><span>Subtitles</span></div>
          <div className="timeline-label timeline-label-wave"><AudioWaveform size={13} /><span>Audio</span></div>
          <div className="timeline-label timeline-label-issues"><Flag size={12} /><span>Issues</span></div>
        </div>
        <div className="timeline-tracks-body" ref={bodyRef} onWheel={handleWheel}>
          {playheadVisible && (
            <div className="timeline-playhead" style={{ left: percent(played) }} aria-hidden="true" />
          )}
          <div
            className="timeline-ruler-track"
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label="Seek video"
            aria-valuemin={0}
            aria-valuemax={duration || 1}
            aria-valuenow={Math.round(played)}
            aria-valuetext={timecode(played, true)}
            aria-disabled={disabled || undefined}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleRulerKeyDown}
          >
            <canvas ref={rulerCanvasRef} className="timeline-ruler-canvas" aria-hidden="true" />
          </div>
          <div className="timeline-cues-track">
            {lanes.length ? (
              <div className="timeline-lanes">
                {transferSummary?.sections.map((section, idx) => {
                  const x = section.destination.startMs;
                  if (x <= viewStart || x >= viewEnd) return null;
                  return <div key={`cut-${idx}`} className="timeline-cut-line" style={{ left: percent(x) }} aria-hidden="true" />;
                })}
                {lanes.map((lane) => (
                  <div key={lane[0].id} className="timeline-lane">
                    {lane.map((cue) => {
                      const previewStart = trimState?.cueId === cue.id && trimState.edge === 'start'
                        ? Math.max(0, Math.min(cue.endMs - 200, trimState.ms))
                        : cue.startMs;
                      const previewEnd = trimState?.cueId === cue.id && trimState.edge === 'end'
                        ? Math.min(duration, Math.max(cue.startMs + 200, trimState.ms))
                        : cue.endMs;
                      const clippedStart = Math.max(viewStart, previewStart);
                      const clippedEnd = Math.min(viewEnd, previewEnd);
                      const startTrimDrag = (edge: 'start' | 'end') => (event: PointerEvent<HTMLSpanElement>) => {
                        if (!canEdit || !onTrimCue || event.button !== 0 || viewSpan <= 0) return;
                        event.stopPropagation();
                        event.preventDefault();
                        const target = event.currentTarget;
                        target.setPointerCapture(event.pointerId);
                        const initialMs = edge === 'start' ? cue.startMs : cue.endMs;
                        setTrimState({ cueId: cue.id, edge, ms: initialMs });
                        const lanesEl = target.closest('.timeline-lanes') as HTMLElement | null;
                        const onMove = (moveEvent: globalThis.PointerEvent) => {
                          if (!lanesEl) return;
                          const rect = lanesEl.getBoundingClientRect();
                          const nextMs = Math.round(xToTime(moveEvent.clientX - rect.left, viewStart, viewSpan, rect.width));
                          setTrimState({ cueId: cue.id, edge, ms: nextMs });
                        };
                        const onUp = (upEvent: globalThis.PointerEvent) => {
                          target.removeEventListener('pointermove', onMove);
                          target.removeEventListener('pointerup', onUp);
                          target.removeEventListener('pointercancel', onUp);
                          if (target.hasPointerCapture(upEvent.pointerId)) target.releasePointerCapture(upEvent.pointerId);
                          let finalMs = initialMs;
                          if (lanesEl) {
                            const rect = lanesEl.getBoundingClientRect();
                            finalMs = Math.round(xToTime(upEvent.clientX - rect.left, viewStart, viewSpan, rect.width));
                          }
                          setTrimState(null);
                          if (finalMs !== initialMs) onTrimCue(cue.id, edge, finalMs);
                        };
                        target.addEventListener('pointermove', onMove);
                        target.addEventListener('pointerup', onUp);
                        target.addEventListener('pointercancel', onUp);
                      };
                      return (
                        <div key={cue.id} className="cue-block-wrap" style={{
                          left: percent(clippedStart),
                          width: percent(Math.max(clippedStart, clippedEnd) - clippedStart + viewStart),
                        }}>
                          <button className="cue-block" type="button" tabIndex={-1}
                            title={`${timecode(cue.startMs, true)} · ${cue.text}`}
                            aria-label={`Seek to subtitle at ${timecode(cue.startMs, true)}. ${cue.text}`}
                            aria-current={activeCues.includes(cue) ? 'time' : undefined} disabled={disabled}
                            onClick={() => onSeek(cue.startMs, cue)}>
                            <span>{cue.text}</span>
                          </button>
                          {canEdit && onTrimCue && (
                            <>
                              <span className="cue-trim-handle left" aria-hidden="true" onPointerDown={startTrimDrag('start')} />
                              <span className="cue-trim-handle right" aria-hidden="true" onPointerDown={startTrimDrag('end')} />
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : <span className="timeline-empty">{cues.length ? 'No cues in zoomed range' : 'No subtitle cues'}</span>}
          </div>
          <div
            className="timeline-waveform-track"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <canvas ref={waveformCanvasRef} className="timeline-waveform-canvas" aria-hidden="true" />
            {skippedMarkers.map(({ cue, projected }) => (
              <button
                key={`skip-${cue.id}`}
                type="button"
                className="timeline-skipped-pin"
                title={`Skipped: ${cue.text} (${unresolvedReasonLabels[cue.reason]})`}
                aria-label={`Jump to skipped cue at ${timecode(projected.startMs, true)}`}
                style={{ left: percent(projected.startMs) }}
                onClick={() => onSeek(projected.startMs)}
              />
            ))}
            {!peaks && waveformState === 'idle' && (
              <span className="timeline-wave-hint">{waveformSource ? 'No audio track' : 'Play or open local video for waveform'}</span>
            )}
            {!peaks && waveformState === 'loading' && (
              <span className="timeline-wave-hint">Loading waveform…</span>
            )}
          </div>
          <div className="timeline-issues-track">
            <div className="timeline-markers">
              {markers.map((group) => {
                const firstOpen = group.find((issue) => issue.status === 'open');
                const issue = firstOpen ?? group[0];
                const label = group.length === 1
                  ? `Open issue at ${timecode(issue.timestampMs, true)}. ${issue.note}`
                  : `Open ${group.length} issues near ${timecode(group[0].timestampMs, true)}`;
                return (
                  <button className="timeline-marker" type="button" key={group[0].id}
                    data-status={firstOpen ? 'open' : 'resolved'} data-category={issue.category}
                    title={label} aria-label={label} disabled={disabled}
                    onClick={() => onIssue(issue)} style={{ left: percent(group[0].timestampMs) }}>
                    <Flag size={11} aria-hidden="true" />
                    <span className="timeline-marker-label">
                      {group.length > 1 ? `${issue.category} · ${group.length}` : issue.category}
                    </span>
                  </button>
                );
              })}
            </div>
            {!markers.length && <span className="timeline-empty">No issues in range</span>}
          </div>
        </div>
      </div>
      {zoom > 1 && maxScroll > 0 && (
        <div className="timeline-pan">
          <div
            className="timeline-pan-track"
            onPointerDown={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
              setScrollMs(Math.max(0, Math.min(maxScroll, ratio * duration - viewSpan / 2)));
            }}
          >
            <div
              className="timeline-pan-thumb"
              style={{
                left: `${(viewStart / duration) * 100}%`,
                width: `${(viewSpan / duration) * 100}%`,
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
