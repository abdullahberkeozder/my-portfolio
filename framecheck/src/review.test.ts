import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { cuesAt, timecode } from './review';
import { arrangeCuesInLanes } from './cue-lanes';
import { buildIssueCsv, buildPremiereMarkerCsv, buildResolveMarkerEdl, mergeImportedIssues, parseIssueReport } from './issue-report';
import { parseSubtitles } from './subtitle-import';
import { checkSubtitles, defaultQualityLimits } from './subtitle-quality';
import { fingerprintMedia, FULL_HASH_MAX_BYTES } from './media-fingerprint';
import { createHash } from 'node:crypto';
import type { Cue } from './review';
import { compareCueText, compareSubtitles } from './subtitle-comparison';
import { estimateActivityOffset, estimateSubtitleSync, retimeCues } from './subtitle-sync';
import { buildSyncedSrt } from './subtitle-export';
import { alignSubtitleCuts } from './cut-alignment';
import { demoCues, demoCutTrack } from './demo';
import { extractAudioPeaks, transferByAudio, transferByAudioPeaks } from './audio-cut-alignment';
import {
  coarseFrameStepMs, expandVisualSectionBounds, findVisualSections, frameSignature, frameStepMs, refineVisualOffset,
  transferByImage,
} from './visual-cut-alignment';
import { transferMediaSections } from './media-section-transfer';
import { recoverVisualBoundaryCues } from './visual-boundary-recovery';
import { recoverAudioSections } from './audio-cue-recovery';
import { buildTransferSummary, isTransferSummary, transferSummaryFilename } from './transfer-summary';
import { buildReviewBackup, hasReviewData, parseReviewBackup, reviewBackupFilename } from './review-backup';
import { alignByManualAnchors, parseTimecodeMs } from './manual-alignment';
import { isQuotaError } from './useReviewStorage';
import { projectSkippedCueMs, rulerTicks, timeToX, visibleWindow, xToTime } from './timeline-math';
import { computeWaveformPeaks } from './waveform';
import { addCueAt, deleteCue, mergeWithNextCue, splitCue, trimCue } from './cue-ops';
import { applySectionsToSubtitles, batchOutputFilename } from './batch-conform';
import { buildZip, crc32 } from './zip-export';

test('uses picture sequences to transfer a cue after a cut and rejects repeated or static pictures', () => {
  const frames = (count: number, seed: number, brightness = 0) => Array.from({ length: count }, () => {
    const rgba = new Uint8ClampedArray(16 * 10 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = 28 + (seed >>> 24) % 150 + brightness;
      rgba[i + 3] = 255;
    }
    return frameSignature(rgba);
  });
  const opening = frames(24, 99);
  const ending = frames(24, 333);
  const source = [...opening, ...frames(16, 721), ...ending];
  const destination = [...frames(24, 99, 15), ...frames(6, 156), ...frames(24, 333, -12)];
  const subtitles = [[1500, 3500], [5500, 6500], [7000, 8200], [11_000, 13_000]].map(([startMs, endMs], index) =>
    ({ id: String(index), startMs, endMs, text: `Line ${index}` }));
  const result = transferByImage(source, destination, subtitles, 13_500);
  assert.ok('sections' in result);
  assert.deepEqual(result.sections.map(({ offsetMs }) => offsetMs), [0, -2500]);
  assert.deepEqual(result.cues.map(({ id, startMs, endMs }) => [id, startMs, endMs]), [['0', 1500, 3500], ['3', 8500, 10_500]]);
  assert.deepEqual(result.unresolved.map(({ id, reason }) => [id, reason]), [
    ['1', 'outside-matched-sections'],
    ['2', 'outside-matched-sections'],
  ]);
  assert.deepEqual(transferByImage(opening, [...opening, ...opening], subtitles, 12_000), { reason: 'few-anchors' });
  const still = Array.from({ length: 24 }, () => opening[0]);
  assert.deepEqual(transferByImage(still, still, subtitles, 6000), { reason: 'few-anchors' });
  assert.deepEqual(transferByImage(opening, frames(24, 1222), subtitles, 6000), { reason: 'few-anchors' });

  const fast = frames(96, 517);
  const coarseFast = fast.filter((_, index) => index % 4 === 0);
  const scanFast = (target: typeof fast) => findVisualSections(
    coarseFast, target, target.length * frameStepMs, coarseFrameStepMs, frameStepMs,
  );
  for (const phase of [1, 2, 3]) {
    const delayed = [...frames(phase, 133), ...fast];
    const trimmed = fast.slice(phase);
    assert.deepEqual(scanFast(delayed).map(({ offsetMs }) => offsetMs), [phase * frameStepMs]);
    assert.deepEqual(scanFast(trimmed).map(({ offsetMs }) => offsetMs), [-phase * frameStepMs]);
  }
  // Repeats on two different target phases compete in the same search.
  assert.deepEqual(scanFast([...frames(1, 133), ...fast, ...frames(2, 641), ...fast]), []);
  assert.deepEqual(scanFast(frames(100, 1717)), []);

  // Coarse (1000 ms) scan + fine (250 ms) refinement recovers a sub-second (-1750 ms) shift on temporally smooth scenes.
  const smoothScene = (count: number, seed: number) => {
    const base = Array.from({ length: 16 * 10 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return 40 + (seed >>> 24) % 140;
    });
    return Array.from({ length: count }, (_, f) => {
      const rgba = new Uint8ClampedArray(16 * 10 * 4);
      const phase = f * 0.22;
      for (let p = 0; p < 16 * 10; p += 1) {
        const x = p % 16;
        const y = Math.floor(p / 16);
        const val = Math.max(0, Math.min(255, Math.round(base[p] + 35 * Math.sin(x * 0.45 + phase) + 20 * Math.cos(y * 0.5 - phase * 0.7))));
        rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = val;
        rgba[p * 4 + 3] = 255;
      }
      return frameSignature(rgba);
    });
  };
  const longA = smoothScene(64, 401);
  const longB = smoothScene(64, 809);
  const fineSrc = [...longA, ...frames(23, 555), ...longB];
  const fineDst = [...longA, ...frames(16, 666), ...longB]; // second section shifted by -7 frames = -1750 ms
  const coarseSrc = fineSrc.filter((_, i) => i % 4 === 0);
  const coarseDst = fineDst.filter((_, i) => i % 4 === 0);
  const coarse = findVisualSections(coarseSrc, coarseDst, fineDst.length * frameStepMs, coarseFrameStepMs);
  assert.equal(coarse.length, 2);
  const pad = Math.ceil(coarseFrameStepMs / frameStepMs);
  const second = coarse[1];
  const startIdx = Math.round(second.source.startMs / frameStepMs);
  const refinedOffset = refineVisualOffset(
    fineSrc.slice(startIdx, startIdx + 24),
    fineDst.slice(startIdx + Math.round(second.offsetMs / frameStepMs) - pad, startIdx + Math.round(second.offsetMs / frameStepMs) + 24 + pad),
    pad,
    second.offsetMs,
    frameStepMs,
  );
  assert.equal(refinedOffset, -1750);

  // Outward boundary expansion recovers the trimmed cut edges around coarse sections.
  const edgeFrames = 16;
  const secStartIdx = Math.round(second.source.startMs / frameStepMs);
  const secEndIdx = Math.round(second.source.endMs / frameStepMs);
  const offsetFrames = Math.round(refinedOffset / frameStepMs);
  const expanded = expandVisualSectionBounds(
    Array.from({ length: edgeFrames }, (_, i) => fineSrc[secStartIdx - edgeFrames + i] ?? null),
    Array.from({ length: edgeFrames }, (_, i) => fineDst[secStartIdx - edgeFrames + i + offsetFrames] ?? null),
    Array.from({ length: edgeFrames }, (_, i) => fineSrc[secEndIdx + 1 + i] ?? null),
    Array.from({ length: edgeFrames }, (_, i) => fineDst[secEndIdx + 1 + i + offsetFrames] ?? null),
    second.source.startMs,
    second.source.endMs,
    frameStepMs,
  );
  assert.ok(expanded.startMs < second.source.startMs);
  assert.ok(expanded.endMs > second.source.endMs);
});

test('recovers a cue across a verified visual fade and withholds dark-only or cut cues', async () => {
  const span = { startMs: 3000, endMs: 7000 };
  const tracked = [{ source: span, offsetMs: 2000, anchors: 5, evidence: [span] }];
  const cues = [[700, 3800], [1400, 2800], [1450, 3800], [2600, 3300]].map(([startMs, endMs], index) =>
    ({ id: String(index), startMs, endMs, text: 'Boundary cue' }));
  const initial = transferMediaSections(tracked, cues);
  const dark = { signature: null, mean: 5, deviation: 1 };
  const image = { signature: Int8Array.from([10, -20, 15]), mean: 70, deviation: 21 };
  const read = (offset: number) => async (start: number, count: number, step: number) =>
    Array.from({ length: count }, (_, i) => {
      const sourceTime = start + step * i - offset;
      if (sourceTime >= 3000) return image;
      return offset && sourceTime < 1200 ? image : dark;
    });
  const result = await recoverVisualBoundaryCues(initial, read(0), read(2000), 8000, 10000);
  assert.ok('sections' in result);
  assert.deepEqual(result.cues.map(({ id, startMs, endMs }) => [id, startMs, endMs]), [['2', 3450, 5800]]);
  assert.deepEqual(result.unresolved.map(({ id }) => id), ['0', '1', '3']);
});

test('transfers cues across audio insertions and deletions and withholds a boundary cue', () => {
  // Deterministic changing spectral shapes, with no shared subtitle text input.
  const clip = (frames: number, seed: number) => {
    const samples = new Float32Array(frames * 16_000);
    for (let start = 0; start < samples.length; start += 1721) {
      const bins = Array.from({ length: 4 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return 6 + seed % 137;
      });
      for (let i = 0; i < Math.min(1721, samples.length - start); i += 1) {
        samples[start + i] = 0.12 * Math.sin(Math.PI * i / 1721) * bins.reduce((amplitude, bin) =>
          amplitude + Math.sin(2 * Math.PI * i * bin / 512), 0);
      }
    }
    return samples;
  };
  const first = clip(5, 125);
  const removed = clip(4, 21);
  const last = clip(5, 4000);
  const source = new Float32Array([...first, ...removed, ...last]);
  const destination = new Float32Array(16_000 * 13 + 93);
  destination.set(first.map((value) => value * 0.6), 93);
  destination.set(clip(3, 77), 80_093);
  destination.set(last, 128_093);
  const input = [[1000, 1700], [4700, 5300], [6300, 7000], [10_300, 11_000]].map(([startMs, endMs], i) =>
    ({ id: String(i), startMs, endMs, text: `Satır ${i}` }));
  const result = transferByAudio(source, destination, input, 13_005);
  assert.ok('sections' in result);
  assert.equal(result.sections.length, 2);
  assert.deepEqual(result.cues.map(({ id }) => id), ['0', '3']);
  assert.ok(Math.abs(result.cues[1].startMs - 9306) <= 24, JSON.stringify(result.sections));
  assert.equal(result.cues[1].endMs - result.cues[1].startMs, 700);
  assert.deepEqual(result.unresolved.map(({ id, reason }) => [id, reason]), [
    ['1', 'crosses-section-boundary'],
    ['2', 'outside-matched-sections'],
  ]);
  assert.deepEqual(transferByAudio(source, clip(13, 221), input, 13_000), { reason: 'few-anchors' });
  assert.deepEqual(transferByAudio(source, new Float32Array(16_000 * 13), input, 13_000), { reason: 'few-anchors' });
  assert.deepEqual(transferByAudio(first, new Float32Array([...first, ...first]), input, 10_000), { reason: 'few-anchors' });

  const anchors = [[1000, 2400], [3500, 4400]].map(([startMs, endMs]) => ({
    source: { startMs, endMs }, offsetMs: 0, anchors: 2, evidence: [{ startMs, endMs }],
  }));
  const candidates = [[2500, 3150], [4350, 4800], [4700, 5300], [6300, 7000]].map(([startMs, endMs], i) =>
    ({ id: String(i), startMs, endMs, text: 'Recovery cue', reason: 'outside-matched-sections' as const }));
  const recovered = transferMediaSections(
    recoverAudioSections(source, destination, 13_005, anchors, candidates),
    candidates,
  );
  assert.ok('sections' in recovered);
  assert.deepEqual(recovered.cues.map(({ id }) => id), ['0', '1']);
  assert.deepEqual(recovered.unresolved.map(({ id }) => id), ['2', '3']);
  const repeatedDestination = new Float32Array([...first, ...first]);
  const repeatedAnchors = [anchors[0], { ...anchors[1], offsetMs: 5000 }];
  assert.deepEqual(recoverAudioSections(first, repeatedDestination, 10_000, repeatedAnchors, [candidates[0]]),
    repeatedAnchors);
});

test('recovers audio cues near section edges and inside matching gaps while withholding replaced gaps', () => {
  const clip = (seconds: number, seed: number) => {
    const samples = new Float32Array(seconds * 16_000);
    for (let start = 0; start < samples.length; start += 1721) {
      const bins = Array.from({ length: 4 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return 6 + seed % 137;
      });
      for (let i = 0; i < Math.min(1721, samples.length - start); i += 1) {
        samples[start + i] = 0.12 * Math.sin(Math.PI * i / 1721) * bins.reduce((amplitude, bin) =>
          amplitude + Math.sin(2 * Math.PI * i * bin / 512), 0);
      }
    }
    return samples;
  };
  const shared = clip(12, 811);
  // Insert a short quiet section inside the middle of the shared clip to create an internal fingerprint gap
  const quiet = new Float32Array(2 * 16_000);
  const srcWithGap = new Float32Array(shared);
  srcWithGap.set(quiet, 5 * 16_000);
  // Add a subtle matching low-energy tone inside the quiet region so matching gap verification passes
  for (let i = 0; i < quiet.length; i += 1) {
    srcWithGap[5 * 16_000 + i] = 0.03 * (Math.sin(2 * Math.PI * i * 440 / 16_000) + Math.sin(2 * Math.PI * i * 1120 / 16_000));
  }
  const dstMatching = new Float32Array(srcWithGap.length);
  dstMatching.set(srcWithGap.map((v) => v * 0.85));

  // Edge cue at [200, 900] (may fall slightly before first coarse window) + gap cue at [5400, 6100]
  const cues: Cue[] = [
    { id: 'edge', startMs: 200, endMs: 900, text: 'Opening edge line' },
    { id: 'gap', startMs: 5400, endMs: 6100, text: 'Inside quiet gap' },
    { id: 'tail', startMs: 11_100, endMs: 11_800, text: 'Trailing edge line' },
  ];
  const matched = transferByAudio(srcWithGap, dstMatching, cues, 12_000);
  assert.ok('sections' in matched);
  assert.deepEqual(matched.cues.map(({ id }) => id), ['edge', 'gap', 'tail']);

  // Now replace ONLY the gap audio in destination with unrelated audio; the gap cue must be withheld!
  const dstReplacedGap = new Float32Array(dstMatching);
  const replacement = clip(2, 9999);
  dstReplacedGap.set(replacement.map((v) => v * 0.8), 5 * 16_000);
  const partial = transferByAudio(srcWithGap, dstReplacedGap, cues, 12_000);
  assert.ok('sections' in partial);
  assert.equal(partial.cues.some(({ id }) => id === 'gap'), false);
  assert.ok(partial.unresolved.some(({ id, reason }) => id === 'gap' && reason === 'insufficient-evidence'));
});

test('maps multiple cuts in order and separates unmatched lines from the output', () => {
  const result = alignSubtitleCuts(demoCues, demoCutTrack.cues, 34_000);
  assert.ok('sections' in result);
  assert.deepEqual(result.sections.map(({ offsetMs }) => offsetMs), [-800, -5000, -2500]);
  assert.deepEqual(result.boundaries.map(({ deltaMs }) => deltaMs), [-4200, 2500]);
  assert.deepEqual(result.boundaries[0].source, { startMs: 5800, endMs: 10_400 });
  assert.deepEqual(result.boundaries[0].destination, { startMs: 5000, endMs: 5400 });
  assert.deepEqual(result.unresolved.map(({ id }) => id), ['demo-cut-extra']);
  assert.deepEqual(result.unmatchedReference.map(({ id }) => id), ['demo-5']);
  assert.deepEqual(result.cues, demoCues.filter(({ id }) => id !== 'demo-5'));
});

test('rejects a shared clock drift across a long gap, a single outlier and sparse evidence', () => {
  const reference = [1000, 5000, 70_000, 74_000, 79_000, 84_000].map((startMs, index) => ({
    id: String(index), text: `Line ${index}`, startMs, endMs: startMs + 850,
  }));
  const changed = (offsetAt: (cue: Cue, index: number) => number) => reference.map((cue, index) => {
    const offset = offsetAt(cue, index);
    return { ...cue, startMs: cue.startMs + offset, endMs: cue.endMs + offset };
  });
  assert.deepEqual(alignSubtitleCuts(reference, changed(({ startMs }) => Math.round(startMs * 0.025)), 100_000), { reason: 'no-cut' });
  assert.deepEqual(alignSubtitleCuts(reference, changed(() => 1000), 100_000), { reason: 'no-cut' });
  assert.deepEqual(alignSubtitleCuts(reference, changed((_, index) => index === 3 ? 2000 : 0), 100_000), { reason: 'no-cut' });
  assert.deepEqual(alignSubtitleCuts(reference, reference.slice(0, 3), 100_000), { reason: 'few-anchors' });
});

test('does not extrapolate, cross a cut, or match text from a reordered or long removed scene', () => {
  const source = demoCutTrack.cues.map((cue) => cue.id === 'demo-2' ? { ...cue, endMs: 14_900 } : cue);
  source.push({ id: 'reordered', startMs: 6600, endMs: 7100, text: demoCues[4].text });
  for (let index = 0; index < 650; index += 1) {
    source.push({ id: `removed-${index}`, startMs: 10_000 + index * 5, endMs: 10_005 + index * 5, text: `Removed line ${index}` });
  }
  const result = alignSubtitleCuts(demoCues, source, 34_000);
  assert.ok('sections' in result);
  assert.equal(result.sections.length, 3);
  assert.equal(result.cues.length, 6);
  assert.equal(result.unresolved.length, 653);
  assert.ok(result.unresolved.some(({ id, reason }) => id === 'demo-2' && reason === 'crosses-section-boundary'));
  assert.ok(result.unresolved.some(({ id, reason }) => id === 'reordered' && reason === 'no-reliable-anchor'));
});

test('builds and validates versioned transfer summaries with skipped cue reasons', () => {
  const result = transferMediaSections([
    {
      source: { startMs: 0, endMs: 5000 },
      offsetMs: 500,
      anchors: 10,
      evidence: [{ startMs: 0, endMs: 2000 }],
    },
  ], [
    { id: 'ok', startMs: 500, endMs: 1500, text: 'Matched line' },
    { id: 'weak', startMs: 2500, endMs: 4000, text: 'Weak evidence line' },
    { id: 'edge', startMs: 4500, endMs: 5500, text: 'Boundary line' },
    { id: 'gap', startMs: 6000, endMs: 7000, text: 'Removed line' },
  ]);
  assert.ok('sections' in result);
  const summary = buildTransferSummary({
    method: 'audio',
    result,
    files: {
      sourceVideo: 'cut-a.mp4',
      sourceSubtitles: 'cut-a.srt',
      destinationVideo: 'cut-b.mp4',
      outputSubtitles: 'cut-a-aligned.srt',
    },
    unreadableSourceBlocks: 2,
  });
  assert.equal(summary.schemaVersion, 1);
  assert.equal(summary.kind, 'transfer-summary');
  assert.equal(summary.method, 'audio');
  assert.equal(summary.transferredCueCount, 1);
  assert.equal(summary.unreadableSourceBlocks, 2);
  assert.deepEqual(summary.files, {
    sourceVideo: 'cut-a.mp4',
    sourceSubtitles: 'cut-a.srt',
    destinationVideo: 'cut-b.mp4',
    outputSubtitles: 'cut-a-aligned.srt',
  });
  assert.deepEqual(summary.sections, [{
    source: { startMs: 0, endMs: 5000 },
    destination: { startMs: 500, endMs: 5500 },
    offsetMs: 500,
    anchors: 10,
  }]);
  assert.deepEqual(summary.skippedCues.map(({ id, reason }) => [id, reason]), [
    ['weak', 'insufficient-evidence'],
    ['edge', 'crosses-section-boundary'],
    ['gap', 'outside-matched-sections'],
  ]);
  assert.equal(transferSummaryFilename(summary.files.outputSubtitles), 'cut-a-aligned-summary.json');
  assert.equal(isTransferSummary(summary), true);
  assert.equal(isTransferSummary({ ...summary, schemaVersion: 2 }), false);
  assert.equal(isTransferSummary({ ...summary, kind: 'other' }), false);
  assert.equal(isTransferSummary({ ...summary, method: 'unknown' }), false);
  assert.equal(isTransferSummary({
    ...summary,
    skippedCues: [{ ...summary.skippedCues[0], reason: 'unknown' }],
  }), false);
});

test('builds, parses and validates versioned full review backups', () => {
  const summary = buildTransferSummary({
    method: 'image',
    result: {
      sections: [{
        source: { startMs: 0, endMs: 4000 },
        destination: { startMs: 0, endMs: 4000 },
        offsetMs: 0,
        anchors: 8,
        previewMs: 1000,
      }],
      boundaries: [],
      cues: [{ id: 'c1', startMs: 1000, endMs: 2000, text: 'Transferred cue' }],
      unresolved: [{ id: 'c2', startMs: 4500, endMs: 5000, text: 'Removed', reason: 'outside-matched-sections' }],
      unmatchedReference: [],
    },
    files: {
      sourceVideo: 'src.mp4',
      sourceSubtitles: 'src.srt',
      destinationVideo: 'dst.mp4',
      outputSubtitles: 'src-aligned.srt',
    },
  });
  const emptyContent = {
    cues: [],
    issues: [],
    subtitleName: '',
    qualityLimits: defaultQualityLimits,
  };
  assert.equal(hasReviewData(emptyContent), false);
  assert.equal(hasReviewData({ ...emptyContent, qualityLimits: { ...defaultQualityLimits, maxCps: 25 } }), true);

  const backup = buildReviewBackup(
    { key: 'video:sha256:abc123', filename: 'dst.mp4', durationMs: 8000 },
    {
      ...emptyContent,
      revisionTrack: { name: 'src-aligned.srt', cues: [{ id: 'c1', startMs: 1000, endMs: 2000, text: 'Transferred cue' }] },
      reviewSide: 'revision',
      transferSummary: summary,
      previousRevision: {
        revisionTrack: { name: 'src-aligned.srt', cues: [{ id: 'c1', startMs: 1000, endMs: 2000, text: 'Transferred cue' }] },
        reviewSide: 'revision',
        transferSummary: summary,
      },
      issues: [{
        id: 'i1', timestampMs: 1000, category: 'Timing', note: 'Check pace', status: 'open',
        cue: { id: 'c1', startMs: 1000, endMs: 2000, text: 'Transferred cue' },
        track: { side: 'revision', name: 'src-aligned.srt' },
      }],
    },
  );
  assert.equal(reviewBackupFilename('dst'), 'dst-backup.json');
  assert.equal(backup.content.previousRevision?.revisionTrack.name, 'src-aligned.srt');
  assert.deepEqual(parseReviewBackup(JSON.stringify(backup)), backup);
  assert.throws(() => parseReviewBackup('{not-json'), /valid JSON/);
  assert.throws(() => parseReviewBackup(JSON.stringify(summary)), /transfer summary/);
  assert.throws(() => parseReviewBackup(JSON.stringify({ schemaVersion: 1, issues: [] })), /not a supported/);
  assert.throws(() => parseReviewBackup(JSON.stringify({ ...backup, schemaVersion: 2 })), /not a supported/);
  assert.throws(() => parseReviewBackup(JSON.stringify({
    ...backup, content: { ...backup.content, qualityLimits: { ...defaultQualityLimits, maxCps: 0 } },
  })), /invalid or unsupported/);
  assert.throws(() => parseReviewBackup(JSON.stringify({
    ...backup, content: { ...backup.content, previousRevision: { revisionTrack: null } },
  })), /invalid or unsupported/);

  assert.equal(isQuotaError(new DOMException('full', 'QuotaExceededError')), true);
  assert.equal(isQuotaError(new DOMException('full', 'NS_ERROR_DOM_QUOTA_REACHED')), true);
  assert.equal(isQuotaError(new DOMException('abort', 'AbortError')), false);
  assert.equal(isQuotaError(new Error('other')), false);
});

test('aligns subtitles with manual anchor points across fixed shift, speed drift and cuts', () => {
  assert.equal(parseTimecodeMs('00:01:02.500'), 62_500);
  assert.equal(parseTimecodeMs('00:01:02,250'), 62_250);
  assert.equal(parseTimecodeMs('01:05.5'), 65_500);
  assert.equal(parseTimecodeMs('9.7'), 9700);
  assert.equal(parseTimecodeMs('00:65:00'), null);
  assert.equal(parseTimecodeMs('-1'), null);
  assert.equal(parseTimecodeMs('bad'), null);

  const cues: Cue[] = [
    { id: '1', startMs: 1000, endMs: 2000, text: 'Opening' },
    { id: '2', startMs: 10_000, endMs: 11_000, text: 'Middle' },
    { id: '3', startMs: 20_000, endMs: 21_000, text: 'Late' },
    { id: '4', startMs: 35_000, endMs: 36_000, text: 'Past end' },
  ];

  // 1 anchor -> fixed shift
  const fixed = alignByManualAnchors(cues, [{ sourceMs: 1000, destinationMs: 1500 }], 36_000);
  assert.ok('sections' in fixed);
  assert.equal(fixed.cues.length, 3);
  assert.equal(fixed.cues[0].startMs, 1500);
  assert.deepEqual(fixed.unresolved.map(({ id, reason }) => [id, reason]), [['4', 'outside-destination-duration']]);

  // 2 anchors -> +0.5% speed change (destination is 1/1.005 faster)
  const drift = alignByManualAnchors(cues.slice(0, 3), [
    { sourceMs: 1000, destinationMs: 995 },
    { sourceMs: 21_000, destinationMs: 20_895 },
  ], 30_000);
  assert.ok('sections' in drift);
  assert.equal(drift.cues.length, 3);
  assert.ok(Math.abs(drift.segments[0].scale - 0.995) < 0.0001);
  assert.ok(Math.abs(drift.cues[1].startMs - 9950) <= 1);
  const summary = buildTransferSummary({
    method: 'manual',
    result: drift,
    files: {
      sourceSubtitles: 'drifted.srt',
      destinationVideo: 'target.mp4',
      outputSubtitles: 'drifted-aligned.srt',
    },
  });
  assert.equal(isTransferSummary(summary), true);

  // Validation rejections
  const dup = alignByManualAnchors(cues, [
    { sourceMs: 1000, destinationMs: 1000 },
    { sourceMs: 1000, destinationMs: 2000 },
  ], 36_000);
  assert.ok('error' in dup);
  const reversed = alignByManualAnchors(cues, [
    { sourceMs: 1000, destinationMs: 5000 },
    { sourceMs: 5000, destinationMs: 4000 },
  ], 36_000);
  assert.ok('error' in reversed);
  const extreme = alignByManualAnchors(cues, [
    { sourceMs: 1000, destinationMs: 1000 },
    { sourceMs: 2000, destinationMs: 5000 },
  ], 36_000);
  assert.ok('error' in extreme);
});

test('parses VTT metadata, multiline text and overlapping cues while skipping a bad block', async () => {
  const input = [
    '\uFEFFWEBVTT example', '', 'NOTE private comment', 'ignored', '',
    'voice-over', '00:01.000 --> 00:03.000 align:start', '<v Narrator>First &amp; second', 'line', '',
    '00:02.000 --> 00:04.000', 'Overlap', '', '00:04.000 --> 00:03.000', 'Invalid',
  ].join('\r\n');
  const { cues, skipped } = await parseSubtitles(input, 'vtt');
  assert.equal(skipped, 1);
  assert.equal(cues[0].text, 'First & second\nline');
  assert.deepEqual(cuesAt(cues, 2000).map(({ text }) => text), ['First & second\nline', 'Overlap']);
  assert.equal(cuesAt(cues, 3000).length, 1);
  assert.equal(cuesAt(cues, 4000).length, 0);
});

test('supports SRT comma timestamps and rejects empty subtitle tracks', async () => {
  const { cues } = await parseSubtitles('1\n00:01:02,003 --> 00:01:05,060\nA cue', 'srt');
  assert.equal(cues[0].startMs, 62_003);
  assert.equal(timecode(cues[0].endMs, true), '00:01:05.060');
  await assert.rejects(() => parseSubtitles('WEBVTT\n\nBroken', 'vtt'), /No valid/);
  await assert.rejects(() => parseSubtitles('An SRT file', 'vtt'), /header/);
});

test('uses separate subtitle lanes only while cues overlap', () => {
  const a = { id: 'a', startMs: 0, endMs: 1000, text: 'A' };
  const b = { id: 'b', startMs: 500, endMs: 1000, text: 'B' };
  const c = { id: 'c', startMs: 1000, endMs: 1500, text: 'C' };
  assert.deepEqual(arrangeCuesInLanes([c, b, a]), [[a, c], [b]]);
});

test('exports multiline notes, track context and protects spreadsheet formula prefixes', () => {
  const csv = buildIssueCsv('cut, 3.mp4', [{
    id: 'a', timestampMs: 4800, category: 'Timing', status: 'open', note: '=1+1',
    cue: { id: 'a', startMs: 0, endMs: 5000, text: '"First"\nSecond' },
    track: { side: 'revision', name: 'cut-v2.srt' },
  }]);
  assert.match(csv, /"cut, 3\.mp4",4800,00:00:04\.800,open,Timing,'=1\+1,"""First""\nSecond",Revision · cut-v2\.srt/);
});

test('parses, validates and deduplicates imported JSON issue reports', () => {
  const existing = [{
    id: 'i1', timestampMs: 1000, category: 'Timing' as const, status: 'open' as const, note: 'Original', cue: null,
  }];
  const report = {
    schemaVersion: 1,
    media: { filename: 'clip.mp4', durationMs: 12_000 },
    issues: [
      existing[0],
      { id: 'i2', timestampMs: 4000, category: 'Text' as const, status: 'resolved' as const, note: 'Fix typo', cue: null },
    ],
  };
  const parsed = parseIssueReport(JSON.stringify(report));
  assert.equal(parsed.issues.length, 2);
  const merged = mergeImportedIssues(existing, parsed.issues);
  assert.equal(merged.added, 1);
  assert.equal(merged.skipped, 1);
  assert.deepEqual(merged.issues.map(({ id }) => id), ['i1', 'i2']);

  assert.throws(() => parseIssueReport('{bad'), /valid JSON/);
  assert.throws(() => parseIssueReport(JSON.stringify({ schemaVersion: 1, kind: 'transfer-summary' })), /transfer summary/);
  assert.throws(() => parseIssueReport(JSON.stringify({ schemaVersion: 1, kind: 'review-backup' })), /full review backup/);
  assert.throws(() => parseIssueReport(JSON.stringify({ ...report, schemaVersion: 2 })), /not a supported/);
  assert.throws(() => parseIssueReport(JSON.stringify({
    ...report, issues: [{ id: 'bad', timestampMs: -1, category: 'Timing', status: 'open', note: 'x', cue: null }],
  })), /invalid issue/);
});

test('measures Unicode graphemes, reports nested overlaps and leaves touching cues alone', () => {
  const cues = [
    { id: 'a', startMs: 0, endMs: 2000, text: 'a\u0308👩‍🎨' },
    { id: 'b', startMs: 100, endMs: 300, text: 'fast\nline\nthird' },
    { id: 'c', startMs: 600, endMs: 1300, text: 'within' },
    { id: 'd', startMs: 2000, endMs: 3000, text: 'touching' },
  ];
  const findings = checkSubtitles(cues, { ...defaultQualityLimits, maxCharacters: 5 });
  assert.deepEqual(findings.filter((finding) => finding.check === 'overlap').map((finding) => finding.cue.id), ['b', 'c']);
  assert.ok(findings.some((finding) => finding.id === 'b-speed'));
  assert.ok(findings.some((finding) => finding.id === 'b-lines'));
  assert.ok(findings.some((finding) => finding.id === 'b-duration'));
  assert.ok(findings.some((finding) => finding.id === 'd-length'));
  assert.equal(checkSubtitles([cues[0]], { ...defaultQualityLimits, maxCharacters: 2 }).length, 0);
});

test('uses every byte of a media file, independent of its name', async () => {
  const bytes = new Uint8Array(2 * 1024 * 1024 + 3);
  bytes[bytes.length - 2] = 10;
  const first = await fingerprintMedia(new Blob([bytes]));
  assert.equal(first, createHash('sha256').update(bytes).digest('hex'));
  bytes[bytes.length - 2] = 11;
  assert.notEqual(await fingerprintMedia(new Blob([bytes])), first);
});

function cue(text: string, startMs: number, endMs: number): Cue {
  return { id: `${startMs}-${endMs}`, startMs, endMs, text };
}

test('aligns retimed and repeated text without treating later rows as changed after an insertion', () => {
  const base = [cue('Yes', 0, 800), cue('Keep this line', 2000, 2800), cue('Yes', 4000, 4800)];
  const next = [
    cue('Yes', 0, 800), cue('New subtitle', 900, 1200),
    cue('Keep this line', 2900, 3800), cue('Yes', 4000, 4800),
  ];
  const rows = compareSubtitles(base, next);
  assert.deepEqual(rows.map((row) => row.kind), ['unchanged', 'added', 'timing', 'unchanged']);
  assert.equal(rows[2].startDeltaMs, 900);
  assert.equal(rows[2].endDeltaMs, 1000);
  assert.equal(compareSubtitles(base, next, 1000)[2].kind, 'unchanged');
});

test('groups split cues and keeps touching, unrelated cues separate', () => {
  const original = [cue('First and second', 0, 2000), cue('Old tail', 2600, 3000)];
  const revision = [cue('First', 0, 900), cue('And second', 900, 2100), cue('New tail', 3000, 3400)];
  const rows = compareSubtitles(original, revision);
  assert.deepEqual(rows.map((row) => row.kind), ['regrouped', 'removed', 'added']);
  assert.deepEqual(rows[0].baseline.map(({ text }) => text), ['First and second']);
  assert.deepEqual(rows[0].revision.map(({ text }) => text), ['First', 'And second']);
  assert.equal(compareSubtitles(revision, original)[0].revision.length, 1);
});

test('distinguishes changed text from timing and preserves both versions in inline diffs', () => {
  const original = [cue('Ça va, Mina.\nHello.', 0, 2000)];
  const revision = [cue('Ça va, Ada.\nHello.', 100, 2150)];
  assert.equal(compareSubtitles(original, revision, 150)[0].kind, 'text');
  assert.equal(compareSubtitles(original, revision, 100)[0].kind, 'text-timing');
  const diff = compareCueText(original[0].text, revision[0].text);
  assert.equal(diff.filter((part) => !part.added).map(({ value }) => value).join(''), original[0].text);
  assert.equal(diff.filter((part) => !part.removed).map(({ value }) => value).join(''), revision[0].text);
});

test('estimates a fixed subtitle delay and a growing timing drift from text anchors', () => {
  const original = [0, 4300, 9100, 15_400, 23_700, 31_000, 46_700].map((start, index) =>
    cue(`Distinct subtitle ${index}`, start, start + 1200));
  const fixed = original.map((item) => ({ ...item, startMs: item.startMs + 1800, endMs: item.endMs + 1800 }));
  const fixedAnalysis = estimateSubtitleSync(original, fixed);
  assert.ok('suggestion' in fixedAnalysis);
  assert.equal(fixedAnalysis.suggestion.offsetMs, -1800);
  assert.equal(fixedAnalysis.suggestion.scale, 1);

  const stretched = original.map((item) => ({
    ...item, startMs: Math.round(item.startMs * 1.025 + 1400), endMs: Math.round(item.endMs * 1.025 + 1400),
  }));
  const stretchedAnalysis = estimateSubtitleSync(original, stretched);
  assert.ok('suggestion' in stretchedAnalysis);
  assert.ok(Math.abs(stretchedAnalysis.suggestion.scale - 1 / 1.025) < 0.0001);
  const { cues: corrected } = retimeCues(stretched, stretchedAnalysis.suggestion);
  assert.ok(corrected.every((item, index) =>
    Math.abs(item.startMs - original[index].startMs) <= 1 && Math.abs(item.endMs - original[index].endMs) <= 1));
  assert.ok(buildSyncedSrt(corrected).includes('00:00:00,000 --> 00:00:01,200'));
});

test('rejects piecewise cuts instead of applying a global correction', () => {
  const original = [0, 5000, 11_000, 18_000, 27_000, 38_000, 51_000, 60_000].map((start, index) =>
    cue(`Distinct subtitle ${index}`, start, start + 1000));
  const cut = original.map((item, index) => {
    const offset = index < 4 ? -250 : 3200;
    return { ...item, startMs: item.startMs + offset, endMs: item.endMs + offset };
  });
  assert.deepEqual(estimateSubtitleSync(original, cut), { reason: 'nonlinear' });
});

test('finds an audio activity shift and rejects an equally good repeating pattern', () => {
  const speech = [[1000, 1800], [3100, 4000], [6200, 7600], [8100, 9000], [12_500, 13_800]]
    .map(([startMs, endMs]) => ({ startMs, endMs }));
  const subtitles = speech.map(({ startMs, endMs }, index) =>
    cue(`Spoken subtitle ${index}`, startMs + 1320, endMs + 1320));
  const result = estimateActivityOffset(speech, subtitles);
  assert.ok('suggestion' in result);
  assert.ok(Math.abs(result.suggestion.offsetMs + 1320) <= 20);
  assert.deepEqual(estimateActivityOffset([...speech, ...speech.map(({ startMs, endMs }) =>
    ({ startMs: startMs + 20_000, endMs: endMs + 20_000 }))], subtitles), { reason: 'ambiguous' });
});

test('preserves inline HTML and ASS positioning tags across SRT import and export', async () => {
  const input = [
    '1',
    '00:00:01,000 --> 00:00:03,000',
    '{\\an8}<i>Whispered</i> line &amp; check',
  ].join('\n');
  const parsed = await parseSubtitles(input, 'srt');
  assert.equal(parsed.cues.length, 1);
  assert.equal(parsed.cues[0].text, 'Whispered line & check');
  assert.equal(parsed.cues[0].rawText, '{\\an8}<i>Whispered</i> line &amp; check');
  const exported = buildSyncedSrt(parsed.cues);
  assert.ok(exported.includes('{\\an8}<i>Whispered</i> line &amp; check'));
});

test('builds Premiere Pro marker CSV with 24 fps SMPTE timecodes and formula escaping', () => {
  const csv = buildPremiereMarkerCsv('cut.mp4', [
    {
      id: 'm1', timestampMs: 12_500, category: 'Timing', status: 'open',
      note: '=SUM(A1) late entry', cue: { id: 'c1', startMs: 12_500, endMs: 15_000, text: 'Hello\nworld' },
    },
  ]);
  assert.ok(csv.startsWith('Marker Name,Description,In,Out,Duration,Marker Type\r\n'));
  assert.ok(csv.includes('[Timing] Open'));
  assert.ok(csv.includes("'=SUM(A1) late entry"));
  assert.ok(csv.includes('00:00:12:12,00:00:15:00,00:00:02:12,Comment'));
});

test('builds DaVinci Resolve CMX 3600 marker EDL with status and category colors', () => {
  const edl = buildResolveMarkerEdl('Sintel|Cut', [
    { id: 'r1', timestampMs: 5000, category: 'Text', status: 'open', note: 'Typo|here', cue: null },
    { id: 'r2', timestampMs: 1000, category: 'Timing', status: 'resolved', note: 'Fixed', cue: null },
  ]);
  assert.ok(edl.includes('TITLE: Sintel Cut'));
  assert.ok(edl.includes('FCM: NON-DROP FRAME'));
  assert.ok(edl.includes('001  001      V     C        00:00:01:00'));
  assert.ok(edl.includes('|C:ResolveColorGreen |M:[Timing] Fixed |D:1'));
  assert.ok(edl.includes('|C:ResolveColorBlue |M:[Text] Typo here |D:1'));
});

test('computes timeline viewport math, ruler ticks, and projected skipped cues', () => {
  const full = visibleWindow(34_000, 1, 5000);
  assert.deepEqual(full, { startMs: 0, endMs: 34_000, spanMs: 34_000 });
  const zoomed = visibleWindow(34_000, 4, 20_000);
  assert.deepEqual(zoomed, { startMs: 20_000, endMs: 28_500, spanMs: 8500 });
  assert.equal(xToTime(timeToX(24_250, 20_000, 8500, 680), 20_000, 8500, 680), 24_250);

  const ticks = rulerTicks(0, 34_000, 800);
  assert.ok(ticks.majorStepMs >= 2000 && ticks.majorStepMs <= 10_000);
  assert.ok(ticks.majorTicks.length >= 3);
  assert.ok(ticks.minorTicks.length > ticks.majorTicks.length);

  const projected = projectSkippedCueMs(
    { startMs: 12_000, endMs: 13_000 },
    [{ source: { startMs: 10_000, endMs: 20_000 }, destination: { startMs: 12_000, endMs: 22_000 }, offsetMs: 2000, anchors: 8 }],
    34_000,
  );
  assert.deepEqual(projected, { startMs: 14_000, endMs: 15_000 });
});

test('computes interleaved int8 min/max waveform peaks accurately', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 0.25, -1, 1, 0, 0]);
  const peaks = computeWaveformPeaks(samples, 4, 1);
  assert.equal(peaks.length, 4);
  assert.equal(peaks[0], Math.round(-0.5 * 127));
  assert.equal(peaks[1], Math.round(0.5 * 127));
  assert.equal(peaks[2], -127);
  assert.equal(peaks[3], 127);
});

test('uses fast 5-point sampled SHA-256 fingerprinting for files larger than 32 MiB', async () => {
  const zeroBlock = new Uint8Array(FULL_HASH_MAX_BYTES + 1024);
  const baseHash = await fingerprintMedia(new Blob([zeroBlock]));
  // Mutating the tail byte must change the sampled fingerprint.
  const tailChanged = new Uint8Array(zeroBlock);
  tailChanged[tailChanged.length - 1] = 42;
  const tailHash = await fingerprintMedia(new Blob([tailChanged]));
  assert.notEqual(tailHash, baseHash);
  // Changing total file size must change the sampled fingerprint.
  const resized = new Blob([zeroBlock, new Uint8Array([1])]);
  assert.notEqual(await fingerprintMedia(resized), baseHash);
});

test('transfers subtitles from streaming audio peaks alone without full PCM arrays', () => {
  const clip = (seconds: number, seed: number) => {
    const samples = new Float32Array(seconds * 16_000);
    for (let start = 0; start < samples.length; start += 1721) {
      const bins = Array.from({ length: 4 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return 6 + seed % 137;
      });
      for (let i = 0; i < Math.min(1721, samples.length - start); i += 1) {
        samples[start + i] = 0.12 * Math.sin(Math.PI * i / 1721) * bins.reduce((amp, bin) =>
          amp + Math.sin(2 * Math.PI * i * bin / 512), 0);
      }
    }
    return samples;
  };
  const first = clip(5, 125);
  const removed = clip(4, 21);
  const last = clip(5, 4000);
  const source = new Float32Array([...first, ...removed, ...last]);
  const destination = new Float32Array(16_000 * 13 + 93);
  destination.set(first.map((v) => v * 0.7), 93);
  destination.set(clip(3, 77), 80_093);
  destination.set(last, 128_093);
  const input = [[1000, 1700], [6300, 7000], [10_300, 11_000]].map(([startMs, endMs], i) =>
    ({ id: String(i), startMs, endMs, text: `Line ${i}` }));
  const result = transferByAudioPeaks(extractAudioPeaks(source), extractAudioPeaks(destination), input, 13_005);
  assert.ok('sections' in result);
  assert.equal(result.sections.length, 2);
  assert.deepEqual(result.cues.map(({ id }) => id), ['0', '2']);
  assert.ok(Math.abs(result.cues[1].startMs - 9306) <= 24);
  assert.deepEqual(transferByAudioPeaks(extractAudioPeaks(source), extractAudioPeaks(clip(13, 221)), input, 13_000), { reason: 'few-anchors' });
});

test('performs add, split, merge, delete, and clamped trim cue operations accurately', () => {
  const initial: Cue[] = [
    { id: 'c1', startMs: 1000, endMs: 4000, text: 'First line\nSecond line' },
    { id: 'c2', startMs: 4500, endMs: 6500, text: 'Third line' },
  ];
  const added = addCueAt(initial, 7000, 8000, 'c3');
  assert.equal(added.cues.length, 3);
  assert.deepEqual([added.created.startMs, added.created.endMs], [7000, 8000]);

  const split = splitCue(initial, 'c1', 2500, 'c1b');
  assert.equal(split.length, 3);
  assert.equal(split[0].text, 'First line');
  assert.equal(split[0].endMs, 2500);
  assert.equal(split[1].text, 'Second line');
  assert.equal(split[1].startMs, 2500);

  const merged = mergeWithNextCue(initial, 'c1');
  assert.equal(merged.length, 1);
  assert.deepEqual([merged[0].startMs, merged[0].endMs], [1000, 6500]);
  assert.equal(merged[0].text, 'First line\nSecond line\nThird line');

  const trimmed = trimCue(initial, 'c1', 'start', 3950, 8000);
  assert.equal(trimmed[0].startMs, 3800); // clamped to preserve 200 ms minimum duration

  const deleted = deleteCue(initial, 'c1');
  assert.deepEqual(deleted.map(({ id }) => id), ['c2']);
});

test('exports Premiere CSV and Resolve EDL using custom project frame rates (25 fps / 29.97 fps)', () => {
  const issues = [{ id: 'f1', timestampMs: 11_200, category: 'Timing' as const, status: 'open' as const, note: 'Check sync', cue: null }];
  const csv25 = buildPremiereMarkerCsv('ep.mp4', issues, 25);
  assert.ok(csv25.includes('00:00:11:05'));
  const edl25 = buildResolveMarkerEdl('ep.mp4', issues, 25);
  assert.ok(edl25.includes('00:00:11:05'));
  const csv30 = buildPremiereMarkerCsv('ep.mp4', [{ ...issues[0], timestampMs: 10_500 }], 29.97);
  assert.ok(csv30.includes('00:00:10:14'));
});

test('builds a valid store-mode ZIP archive with UTF-8 filenames and IEEE CRC-32', () => {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const entries = [
    { name: 'türkçe-aligned.srt', data: encoder.encode('1\r\n00:00:01,000 --> 00:00:02,000\r\nMerhaba!\r\n') },
    { name: 'batch-conform-summary.json', data: encoder.encode('{"ok":true}') },
  ];
  const zip = buildZip(entries);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // First local header
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint16(6, true), 0x0800);
  assert.equal(view.getUint16(8, true), 0);
  assert.equal(view.getUint32(14, true), crc32(entries[0].data));
  const nameLen0 = view.getUint16(26, true);
  const dataLen0 = view.getUint32(18, true);
  assert.equal(decoder.decode(zip.subarray(30, 30 + nameLen0)), entries[0].name);
  assert.deepEqual(zip.subarray(30 + nameLen0, 30 + nameLen0 + dataLen0), entries[0].data);
  // Second local header immediately follows first entry
  const local1Offset = 30 + nameLen0 + dataLen0;
  assert.equal(view.getUint32(local1Offset, true), 0x04034b50);
  assert.equal(view.getUint32(local1Offset + 14, true), crc32(entries[1].data));
  const nameLen1 = view.getUint16(local1Offset + 26, true);
  const dataLen1 = view.getUint32(local1Offset + 18, true);
  assert.equal(decoder.decode(zip.subarray(local1Offset + 30, local1Offset + 30 + nameLen1)), entries[1].name);
  assert.deepEqual(zip.subarray(local1Offset + 30 + nameLen1, local1Offset + 30 + nameLen1 + dataLen1), entries[1].data);
  // Central directory & EOCD
  const cdOffset = local1Offset + 30 + nameLen1 + dataLen1;
  assert.equal(view.getUint32(cdOffset, true), 0x02014b50);
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
  assert.equal(view.getUint32(eocdOffset + 16, true), cdOffset);
});

test('batch applies saved transfer sections to multi-language subtitles preserving styling and skipping cut gaps', () => {
  const sections = [
    { source: { startMs: 0, endMs: 5000 }, destination: { startMs: 0, endMs: 5000 }, offsetMs: 0, anchors: 8 },
    { source: { startMs: 8000, endMs: 14_000 }, destination: { startMs: 7000, endMs: 13_000 }, offsetMs: -1000, anchors: 10 },
  ];
  const french: Cue[] = [
    { id: 'fr-1', startMs: 1000, endMs: 2500, text: 'Bonjour !', rawText: '<i>Bonjour !</i>' },
    { id: 'fr-2', startMs: 5500, endMs: 7000, text: 'Scène coupée.' },
    { id: 'fr-3', startMs: 9500, endMs: 11_000, text: 'Après la coupe.' },
  ];
  const aligned = applySectionsToSubtitles(sections, french);
  assert.deepEqual(
    aligned.cues.map(({ id, startMs, endMs, rawText }) => [id, startMs, endMs, rawText]),
    [
      ['fr-1', 1000, 2500, '<i>Bonjour !</i>'],
      ['fr-3', 8500, 10_000, undefined],
    ],
  );
  assert.deepEqual(aligned.unresolved.map(({ id, reason }) => [id, reason]), [['fr-2', 'outside-matched-sections']]);
  // Deduplicates duplicate output names across files with the same stem.
  const used = new Set<string>();
  assert.equal(batchOutputFilename('episode.srt', used), 'episode-aligned.srt');
  assert.equal(batchOutputFilename('episode.vtt', used), 'episode-aligned-2.srt');
});
