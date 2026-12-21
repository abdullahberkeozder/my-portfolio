import { useEffect, useRef, useState } from 'react';

interface Props {
  peaks: Int8Array | null;
  positionMs: number;
  volume: number;
  muted: boolean;
  active: boolean;
}

const PEAKS_PER_SECOND = 25;
const SEGMENT_COUNT = 12;
const MIN_DB = -48;

function sampleDb(peaks: Int8Array | null, positionMs: number, volume: number, muted: boolean): number {
  if (!peaks || peaks.length < 2 || muted || volume <= 0) return -Infinity;
  const bucketCount = peaks.length / 2;
  const center = Math.floor((positionMs / 1000) * PEAKS_PER_SECOND);
  let maxMag = 0;
  for (let b = Math.max(0, center - 1); b <= Math.min(bucketCount - 1, center + 1); b += 1) {
    const mag = Math.max(Math.abs(peaks[b * 2]), Math.abs(peaks[b * 2 + 1]));
    if (mag > maxMag) maxMag = mag;
  }
  const linear = (maxMag / 127) * volume;
  if (linear <= 0.0001) return -Infinity;
  return Math.max(MIN_DB, Math.min(0, 20 * Math.log10(linear)));
}

function dbToLitCount(db: number): number {
  if (!Number.isFinite(db) || db <= MIN_DB) return 0;
  return Math.max(0, Math.min(SEGMENT_COUNT, Math.round(((db - MIN_DB) / -MIN_DB) * SEGMENT_COUNT)));
}

export default function AudioMeter({ peaks, positionMs, volume, muted, active }: Props) {
  const currentDb = active ? sampleDb(peaks, positionMs, volume, muted) : -Infinity;
  const lit = dbToLitCount(currentDb);
  const [holdDb, setHoldDb] = useState(-Infinity);
  const holdTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(currentDb)) {
      if (!active) setHoldDb(-Infinity);
      return;
    }
    if (currentDb >= holdDb) {
      setHoldDb(currentDb);
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
      holdTimer.current = window.setTimeout(() => setHoldDb(-Infinity), 900);
    }
  }, [active, currentDb, holdDb]);

  useEffect(() => () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
  }, []);

  const holdIndex = dbToLitCount(holdDb) - 1;
  const dbLabel = Number.isFinite(currentDb) ? `${Math.round(currentDb)} dB` : '-∞';

  return (
    <div className="audio-meter" role="meter" aria-label="Audio level meter"
      aria-valuemin={MIN_DB} aria-valuemax={0}
      aria-valuenow={Number.isFinite(currentDb) ? Math.round(currentDb) : MIN_DB}
      aria-valuetext={dbLabel}
      title={`Peak output: ${dbLabel}`}>
      <div className="audio-meter-top">
        <div className="audio-meter-bars" aria-hidden="true">
          {Array.from({ length: SEGMENT_COUNT }, (_, i) => {
            const zone = i >= 10 ? 'red' : i >= 7 ? 'amber' : 'green';
            const isLit = i < lit;
            const isHold = i === holdIndex && holdIndex >= lit;
            return (
              <span
                key={i}
                className="audio-meter-seg"
                data-zone={zone}
                data-lit={isLit || undefined}
                data-hold={isHold || undefined}
              />
            );
          })}
        </div>
        <span className="audio-meter-readout">{dbLabel}</span>
      </div>
      <div className="audio-meter-scale" aria-hidden="true">
        <span>-∞</span>
        <span>-24</span>
        <span>-12</span>
        <span>-6</span>
        <span>0</span>
      </div>
    </div>
  );
}
