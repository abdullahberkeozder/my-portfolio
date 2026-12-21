import { useState } from 'react';
import { Download, Scissors } from 'lucide-react';
import type { CutAlignment, UnresolvedCue } from './cut-alignment';
import { downloadSrt } from './subtitle-export';
import { timecode, type Cue, type SubtitleTrack } from './review';
import { signedMs } from './subtitle-comparison';
import type { TimeSpan } from './subtitle-sync';
import {
  buildTransferSummary, downloadTransferSummary, unresolvedReasonLabels, type TransferSummary,
} from './transfer-summary';
import BatchConformBox from './BatchConformBox';

interface Props {
  result: Extract<CutAlignment, { sections: unknown }>;
  sourceName: string;
  sourceVideoName?: string;
  destinationVideoName: string;
  referenceName?: string;
  unreadableSourceBlocks?: number;
  canEdit: boolean;
  method?: 'audio' | 'image' | 'manual';
  onPreview: (track: SubtitleTrack, ms: number) => void;
  onUse: (track: SubtitleTrack, summary: TransferSummary) => void;
}

function range({ startMs, endMs }: TimeSpan) {
  return `${timecode(startMs, true)} – ${timecode(endMs, true)}`;
}

function CueList({ label, cues }: { label: string; cues: Array<Cue | UnresolvedCue> }) {
  if (!cues.length) return null;
  return (
    <details className="cut-review-list">
      <summary>{label} <span>{cues.length}</span></summary>
      <ul>
        {cues.map((cue) => (
          <li key={cue.id}>
            <time>{timecode(cue.startMs, true)}</time>
            <span>
              {cue.text}
              {'reason' in cue && <span className="cut-review-reason">{unresolvedReasonLabels[cue.reason]}</span>}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

const labels = {
  audio: { heading: 'Shared audio sections', evidence: 'matching audio windows' },
  image: { heading: 'Shared picture sections', evidence: 'matching picture samples' },
  manual: { heading: 'Manual anchor alignment', evidence: 'manual anchors' },
};

export default function CutAlignmentResult({
  result, sourceName, sourceVideoName, destinationVideoName, referenceName, unreadableSourceBlocks,
  canEdit, method, onPreview, onUse,
}: Props) {
  const [omitUnresolved, setOmitUnresolved] = useState(false);
  const { sections, boundaries, cues, unresolved, unmatchedReference } = result;
  const track = { name: `${sourceName.replace(/\.[^.]+$/, '')}-aligned.srt`, cues };
  const summary = buildTransferSummary({
    method: method ?? 'subtitle-cuts',
    result,
    files: {
      sourceVideo: sourceVideoName,
      sourceSubtitles: sourceName,
      destinationVideo: destinationVideoName,
      referenceSubtitles: referenceName,
      outputSubtitles: track.name,
    },
    unreadableSourceBlocks,
  });
  const canExport = cues.length > 0 && (unresolved.length === 0 || omitUnresolved);
  const label = method && labels[method];
  return (
    <div className="sync-result cut-result">
      <div className="cut-result-heading">
        <h3>{label?.heading ?? 'Cut alignment'}</h3>
        <p role="status">{label
          ? `${sections.length} matched ${sections.length === 1 ? 'section' : 'sections'} · ${cues.length} transferable ${cues.length === 1 ? 'cue' : 'cues'}`
          : `${sections.length} sections · ${boundaries.length} timing ${boundaries.length === 1 ? 'jump' : 'jumps'} · ${cues.length} aligned cues`}</p>
      </div>
      <ol className="cut-sections" aria-label="Alignment sections">
        {sections.map((section, index) => {
          const boundary = boundaries[index];
          const previewMs = section.previewMs ?? (method === 'image' ? section.destination.startMs : null);
          return (
            <li key={index}>
              <div className="cut-section">
                <div className="cut-section-heading">
                  <h4>Section {index + 1}</h4>
                  <span className="cut-shift">{signedMs(section.offsetMs)}</span>
                </div>
                <dl className="cut-ranges">
                  <dt>Other cut</dt><dd>{range(section.source)}</dd>
                  <dt>This video</dt><dd>{range(section.destination)}</dd>
                </dl>
                <div className="cut-section-preview">
                  <span>{section.anchors} {label?.evidence ?? 'matching cues'}</span>
                  {previewMs !== null && (
                    <button type="button" className="issue-time" aria-label={`Preview section ${index + 1} at ${timecode(previewMs, true)}`}
                      onClick={() => onPreview(track, previewMs)}>{timecode(previewMs, true)}</button>
                  )}
                </div>
              </div>
              {boundary && (
                <div className="cut-boundary">
                  <h4><Scissors size={13} aria-hidden="true" /> Possible cut <span>{signedMs(boundary.deltaMs)}</span></h4>
                  <dl className="cut-ranges">
                    <dt>Other cut</dt><dd>{range(boundary.source)}</dd>
                    <dt>This video</dt><dd>{range(boundary.destination)}</dd>
                  </dl>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <CueList label="Other cut cues to review" cues={unresolved} />
      <CueList label="Unmatched lines in this video’s baseline" cues={unmatchedReference} />
      {unresolved.length > 0 && cues.length > 0 && (
        <label className="cut-confirm">
          <input type="checkbox" checked={omitUnresolved} onChange={(event) => setOmitUnresolved(event.target.checked)} />
          Exclude {unresolved.length} unresolved {unresolved.length === 1 ? 'cue' : 'cues'} from the output
        </label>
      )}
      <div className="sync-actions">
        <button type="button" className="button" disabled={!canExport} onClick={() => downloadSrt(track)}>
          <Download size={15} /> Download SRT
        </button>
        <button type="button" className="button" disabled={!canExport} onClick={() => downloadTransferSummary(summary)}>
          <Download size={15} /> Download summary JSON
        </button>
        <button className="button primary" type="button" disabled={!canEdit || !canExport} onClick={() => onUse(track, summary)}>
          Use as revision
        </button>
      </div>
      {sections.length > 0 && <BatchConformBox summary={summary} />}
    </div>
  );
}
