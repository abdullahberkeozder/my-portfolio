import type { Cue, Issue } from './review';

export const demo = {
  id: 'sintel-sample-v1',
  name: 'Sintel',
  filename: 'sintel-sample.mp4',
  src: './media/sintel-sample.mp4',
  poster: './media/sintel-sample.webp',
  durationMs: 34_000,
};

export const demoCues: Cue[] = [
  { id: 'demo-1', startMs: 1250, endMs: 2300, text: 'Thank you.' },
  { id: 'demo-2', startMs: 3500, endMs: 5000, text: 'So...' },
  { id: 'demo-3', startMs: 5400, endMs: 9800, text: 'What brings you to\nthe land of the gatekeepers?' },
  { id: 'demo-4', startMs: 11_000, endMs: 13_500, text: "I'm searching for someone." },
  { id: 'demo-5', startMs: 14_000, endMs: 18_200, text: 'Someone very dear?\nA kindred spirit?' },
  { id: 'demo-6', startMs: 19_400, endMs: 21_000, text: 'A dragon.' },
  { id: 'demo-7', startMs: 24_850, endMs: 29_150, text: 'A dangerous quest for a lone hunter.' },
  { id: 'demo-8', startMs: 28_950, endMs: 30_200, text: "I've been alone for as long as I can remember." },
];

export const demoRevision = {
  name: 'sintel-v2.vtt',
  cues: [
    demoCues[0],
    demoCues[1],
    demoCues[2],
    { ...demoCues[3], text: "I'm looking for someone." },
    { ...demoCues[4], startMs: 14_900, endMs: 18_400 },
    { id: 'demo-revision-sound', startMs: 18_600, endMs: 19_300, text: '[Fire crackles]' },
    demoCues[5],
    demoCues[6],
    demoCues[7],
  ],
};

export const demoDelayedTrack = {
  name: 'sintel-delayed.vtt',
  cues: demoCues.map((cue) => ({
    ...cue,
    startMs: Math.round(1400 + cue.startMs * 1.025),
    endMs: Math.round(1400 + cue.endMs * 1.025),
  })),
};

export const demoCutTrack = {
  name: 'sintel-alternate-cut.vtt',
  cues: [
    ...demoCues.slice(0, 2).map((cue) => ({ ...cue, startMs: cue.startMs + 800, endMs: cue.endMs + 800 })),
    { id: 'demo-cut-extra', startMs: 8000, endMs: 10_200, text: 'Wind howls outside the tent.' },
    ...demoCues.slice(2, 4).map((cue) => ({ ...cue, startMs: cue.startMs + 5000, endMs: cue.endMs + 5000 })),
    ...demoCues.slice(5).map((cue) => ({ ...cue, startMs: cue.startMs + 2500, endMs: cue.endMs + 2500 })),
  ],
};

export const demoIssues: Issue[] = [
  { id: 'demo-issue-1', timestampMs: 11_000, category: 'Text', note: 'Check whether the speaker says “searching” or “looking.”', status: 'open', cue: demoCues[3] },
  { id: 'demo-issue-2', timestampMs: 14_000, category: 'Timing', note: 'The subtitle appears before the speaker begins.', status: 'open', cue: demoCues[4] },
];
