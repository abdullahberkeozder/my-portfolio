import type { Cue } from './review';

// Adapted from Captiony's timelineUtils.ts (MIT, copyright 2025 Zeikar).
// Source revision f41febbb87dffb2a7b7e28d219dd31cf1752c539.
export function arrangeCuesInLanes(cues: Cue[]): Cue[][] {
  const lanes: Cue[][] = [];
  const sortedCues = [...cues].sort((a, b) => a.startMs - b.startMs);

  for (const cue of sortedCues) {
    const lane = lanes.find((items) => items[items.length - 1].endMs <= cue.startMs);
    if (lane) lane.push(cue);
    else lanes.push([cue]);
  }

  return lanes;
}
