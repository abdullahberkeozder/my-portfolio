import type { Cue, Issue } from './review';

export const demo = {
  id: 'stillwater-v1',
  name: 'Stillwater',
  filename: 'stillwater.mp4',
  src: './media/stillwater.mp4',
  poster: './media/stillwater.webp',
  durationMs: 36_000,
};

export const demoCues: Cue[] = [
  { id: 'demo-1', startMs: 0, endMs: 3700, text: 'Before the tide turns,\nthe coast holds its breath.' },
  { id: 'demo-2', startMs: 4800, endMs: 8300, text: 'The sea was already asleep.' },
  { id: 'demo-3', startMs: 9700, endMs: 13_250, text: 'Salt hangs in the air.' },
  { id: 'demo-4', startMs: 14_100, endMs: 17_800, text: 'The water draws back over black stone.' },
  { id: 'demo-5', startMs: 19_200, endMs: 22_850, text: 'Each wave leaves a line of silver.' },
  { id: 'demo-6', startMs: 24_400, endMs: 30_300, text: 'For a moment, nothing moves.' },
  { id: 'demo-7', startMs: 30_100, endMs: 30_800, text: 'Then it starts again.' },
];

export const demoRevision = {
  name: 'stillwater-v2.vtt',
  cues: [
    demoCues[0],
    { ...demoCues[1], text: 'The town was already asleep.' },
    { ...demoCues[2], startMs: 10_600, endMs: 13_450 },
    demoCues[3],
    { id: 'demo-revision-sound', startMs: 18_000, endMs: 18_950, text: '[Waves recede]' },
    demoCues[5],
    { ...demoCues[6], startMs: 30_350, endMs: 34_300 },
  ],
};

export const demoDelayedTrack = {
  name: 'stillwater-delayed.vtt',
  cues: demoCues.map((cue) => ({
    ...cue,
    startMs: Math.round(1400 + cue.startMs * 1.025),
    endMs: Math.round(1400 + cue.endMs * 1.025),
  })),
};

export const demoCutTrack = {
  name: 'stillwater-alternate-cut.vtt',
  cues: [
    ...demoCues.slice(0, 2).map((cue) => ({ ...cue, startMs: cue.startMs + 800, endMs: cue.endMs + 800 })),
    { id: 'demo-cut-extra', startMs: 10_600, endMs: 13_000, text: 'A bell rings beyond the harbour.' },
    ...demoCues.slice(2, 4).map((cue) => ({ ...cue, startMs: cue.startMs + 5000, endMs: cue.endMs + 5000 })),
    ...demoCues.slice(5).map((cue) => ({ ...cue, startMs: cue.startMs + 2500, endMs: cue.endMs + 2500 })),
  ],
};

export const demoIssues: Issue[] = [
  { id: 'demo-issue-1', timestampMs: 4800, category: 'Text', note: 'The narration says “the town,” but the subtitle reads “the sea.”', status: 'open', cue: demoCues[1] },
  { id: 'demo-issue-2', timestampMs: 9700, category: 'Timing', note: 'The subtitle appears before the narration begins.', status: 'open', cue: demoCues[2] },
];
