import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Captions, Flag } from 'lucide-react';
import { arrangeCuesInLanes } from './cue-lanes';
import { timecode, type Cue, type Issue } from './review';

interface Props {
  duration: number;
  position: number;
  cues: Cue[];
  issues: Issue[];
  activeCues: Cue[];
  disabled: boolean;
  onSeek: (timestampMs: number, cue?: Cue) => void;
  onIssue: (issue: Issue) => void;
}

function groupMarkers(issues: Issue[], duration: number, trackWidth: number): Issue[][] {
  const groups: Issue[][] = [];
  const minimumSpacingMs = 28 * duration / Math.max(28, trackWidth);
  const sorted = issues.filter((issue) => issue.timestampMs <= duration)
    .sort((a, b) => a.timestampMs - b.timestampMs);

  for (const issue of sorted) {
    const group = groups.at(-1);
    if (group && issue.timestampMs - group[0].timestampMs < minimumSpacingMs) group.push(issue);
    else groups.push([issue]);
  }
  return groups;
}

export function ReviewTimeline({ duration, position, cues, issues, activeCues, disabled, onSeek, onIssue }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState(640);
  const lanes = useMemo(() => arrangeCuesInLanes(cues.filter((cue) => cue.startMs < duration)), [cues, duration]);
  const markers = useMemo(() => duration ? groupMarkers(issues, duration, trackWidth) : [], [issues, duration, trackWidth]);
  const played = Math.min(position, duration);
  const percent = (time: number) => `${duration ? time * 100 / duration : 0}%`;

  useEffect(() => {
    if (!track.current) return;
    const observer = new ResizeObserver(([entry]) => setTrackWidth(entry.contentRect.width - 18));
    observer.observe(track.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="timeline" aria-label="Review timeline">
      <div className="timeline-heading">
        <h2>Timeline</h2>
        <span className="timeline-position">{timecode(played, true)}</span>
      </div>
      <div className="timeline-grid">
        <div className="timeline-label" aria-hidden="true">Time</div>
        <div className="timeline-ruler" aria-hidden="true">
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
            <span key={fraction}>{timecode(duration * fraction).slice(duration < 3_600_000 ? 3 : 0)}</span>
          ))}
        </div>
        <div className="timeline-label"><Captions size={14} aria-hidden="true" /><span>Subtitles</span></div>
        <div className="timeline-cues">
          {lanes.length ? (
            <div className="timeline-cue-area">
              <div className="timeline-playhead" style={{ left: percent(played) }} aria-hidden="true" />
              {lanes.map((lane) => (
                <div key={lane[0].id} className="timeline-lane">
                  {lane.map((cue) => (
                    <button className="cue-block" type="button" tabIndex={-1} key={cue.id}
                      title={`${timecode(cue.startMs, true)} · ${cue.text}`}
                      aria-label={`Seek to subtitle at ${timecode(cue.startMs, true)}. ${cue.text}`}
                      aria-current={activeCues.includes(cue) ? 'time' : undefined} disabled={disabled}
                      onClick={() => onSeek(cue.startMs, cue)} style={{
                        left: percent(cue.startMs),
                        width: percent(Math.min(duration, cue.endMs) - cue.startMs),
                      }}>
                      <span>{cue.text}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ) : <span className="timeline-empty">No subtitle cues</span>}
        </div>
        <div className="timeline-label"><Flag size={13} aria-hidden="true" /><span>Issues</span></div>
        <div className="timeline-issues" ref={track}>
          <div className="timeline-markers">
            {markers.map((group) => {
              const firstOpen = group.find((issue) => issue.status === 'open');
              const issue = firstOpen ?? group[0];
              const label = group.length === 1
                ? `Open issue at ${timecode(issue.timestampMs, true)}. ${issue.note}`
                : `Open ${group.length} issues near ${timecode(group[0].timestampMs, true)}`;
              return (
                <button className="timeline-marker" type="button" key={group[0].id}
                  data-status={firstOpen ? 'open' : 'resolved'} title={label} aria-label={label} disabled={disabled}
                  onClick={() => onIssue(issue)} style={{ left: percent(group[0].timestampMs) }}>
                  <Flag size={13} aria-hidden="true" />
                  {group.length > 1 && <span>{group.length}</span>}
                </button>
              );
            })}
          </div>
          {!markers.length && <span className="timeline-empty">No issues in range</span>}
        </div>
        <div className="timeline-label" aria-hidden="true">Seek</div>
        <div className="timeline-seek">
          <input className="seek-input" type="range" min={0} max={duration || 1} step={1} value={played}
            aria-label="Seek video" aria-valuetext={timecode(played, true)} disabled={disabled}
            onChange={(event) => onSeek(Number(event.target.value))}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                onSeek(played + (event.key === 'ArrowLeft' ? -1000 : 1000));
              }
            }} style={{ '--progress': percent(played) } as CSSProperties} />
        </div>
      </div>
    </section>
  );
}
