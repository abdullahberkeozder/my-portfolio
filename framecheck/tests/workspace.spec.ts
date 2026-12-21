import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import webpack from 'webpack';
import WebpackDevServer from 'webpack-dev-server';

let server: WebpackDevServer;
let baseURL: string;

test.beforeAll(async () => {
  const config = require('../webpack.config.cjs')({}, { mode: 'production' });
  const compiler = webpack({ ...config, mode: 'production' });
  server = new WebpackDevServer({ ...config.devServer, port: 0 }, compiler);
  await server.start();
  const address = server.server?.address();
  if (!address || typeof address === 'string') throw new Error('The review server did not start.');
  baseURL = `http://127.0.0.1:${address.port}/`;
});

test.afterAll(async () => {
  await server?.stop();
});

test('loads the player on demand and exports a keyboard-created issue', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(baseURL);
  await expect(page.getByRole('heading', { name: 'Sintel' })).toBeVisible();
  const isPlayer = (url: string) => /\/video-player\.[a-f0-9]+\.js$/.test(url);
  expect(requests.some(isPlayer)).toBe(false);
  expect(requests.some((url) => url.endsWith('.mp4'))).toBe(false);

  const cue = page.getByRole('list', { name: 'Subtitle cues' }).getByRole('button', { name: /What brings you/ });
  await cue.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 5.4);
  expect(requests.some(isPlayer)).toBe(true);
  expect(requests.some((url) => url.endsWith('/sintel-sample.mp4'))).toBe(true);
  expect(requests.some((url) => url.includes('/subtitle-import.'))).toBe(false);
  await expect(cue).toHaveAttribute('aria-current', 'time');
  await expect(cue).toBeFocused();

  await page.keyboard.press('i');
  const addDialog = page.getByRole('dialog', { name: 'Add issue' });
  await expect(addDialog).toBeVisible();
  await expect(addDialog.getByRole('button', { name: 'Close dialog' })).not.toBeFocused();
  await expect(addDialog.getByLabel('Category')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(cue).toBeFocused();
  await page.keyboard.press('i');
  await expect(page.getByRole('dialog')).toContainText('00:00:05.400');
  await page.getByLabel('What should be fixed?').fill('Verify the timing against the narration.');
  await page.getByRole('button', { name: 'Save issue' }).click();
  await expect(page.getByText('Verify the timing against the narration.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add issue' })).toBeFocused();
  await page.getByRole('listitem').filter({ hasText: 'Verify the timing' }).getByRole('button', { name: 'Mark resolved' }).click();
  await page.getByRole('button', { name: 'Export issues' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download JSON/ }).click(),
  ]);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report.issues).toContainEqual(expect.objectContaining({
    timestampMs: 5400, status: 'resolved', cue: expect.objectContaining({ text: 'What brings you to\nthe land of the gatekeepers?' }),
  }));

  const video = page.locator('video');
  await page.getByRole('button', { name: 'Play playback' }).click();
  await expect(video).toHaveJSProperty('paused', false);
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).currentTime)).toBeGreaterThan(5.4);
  await page.getByRole('button', { name: 'Pause playback' }).click();
  await expect(video).toHaveJSProperty('paused', true);

  await page.getByRole('heading', { name: 'Sintel', exact: true }).click();
  await page.keyboard.press('Space');
  await expect(video).toHaveJSProperty('paused', false);
  await page.keyboard.press('Space');
  await expect(video).toHaveJSProperty('paused', true);

  const checksTab = page.getByRole('button', { name: /^Checks/ });
  await checksTab.focus();
  await page.keyboard.press('Space');
  await expect(checksTab).toHaveAttribute('aria-pressed', 'true');
  await expect(video).toHaveJSProperty('paused', true);

  const timeline = page.getByRole('region', { name: 'Review timeline' });
  await timeline.getByRole('button', { name: /Open issue at 00:00:11\.000/ }).click();
  await expect(video).toHaveJSProperty('currentTime', 11);
  await expect(page.getByRole('button', { name: 'Seek to issue at 00:00:11.000' }))
    .toHaveAttribute('aria-current', 'true');

  await page.getByRole('button', { name: 'Export issues' }).click();
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download CSV/ }).click(),
  ]);
  expect(await readFile(await csvDownload.path(), 'utf8')).toContain('5400,00:00:05.400,resolved,Timing,Verify the timing');
});

test('imports a local video and subtitle track at mobile width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 820 });
  const subtitleChunk = page.waitForRequest((request) => request.url().includes('/subtitle-import.'));
  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await page.locator('input[accept^="video/"]').setInputFiles(resolve('public/media/sintel-sample.mp4'));
  await expect(page.getByRole('heading', { name: 'sintel-sample' })).toBeVisible();
  await expect(page.locator('video')).toHaveJSProperty('duration', 34);
  await expect(page.getByText('No subtitles loaded.')).toBeVisible();
  await page.locator('input[aria-label="Baseline subtitle file"]').setInputFiles({
    name: 'mobile.srt',
    mimeType: 'application/x-subrip',
    buffer: Buffer.from('1\n00:00:06,000 --> 00:00:08,000\nMobile review cue.\n'),
  });
  await subtitleChunk;
  const cue = page.getByRole('list', { name: 'Subtitle cues' }).getByRole('button', { name: /Mobile review cue/ });
  await cue.click();
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 6);
  await expect(cue).toHaveAttribute('aria-current', 'time');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByText('Load both subtitle versions')).toBeVisible();
  await page.locator('input[aria-label="Revision subtitle file"]').setInputFiles({
    name: 'mobile-revised.vtt',
    mimeType: 'text/vtt',
    buffer: Buffer.from('WEBVTT\n\n00:06.000 --> 00:08.000\nRevised mobile review cue.\n'),
  });
  await expect(page.getByRole('list', { name: 'Subtitle comparison rows' })).toContainText('Revised');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Sample', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sintel', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();

  const original = await readFile(resolve('public/media/sintel-sample.mp4'));
  const mediaInput = page.locator('input[accept^="video/"]');
  await mediaInput.setInputFiles({ name: 'renamed.mp4', mimeType: 'video/mp4', buffer: original });
  await expect(page.getByRole('heading', { name: 'renamed', exact: true })).toBeVisible();
  await expect(cue).toBeVisible();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByText('mobile-revised.vtt', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Subtitle comparison rows' })).toContainText('Revised');
  await mediaInput.setInputFiles({
    name: 'renamed.mp4', mimeType: 'video/mp4', buffer: Buffer.concat([original, Buffer.from([1])]),
  });
  await expect(page.getByText('No subtitles loaded.')).toBeVisible();
  await expect(cue).toHaveCount(0);
});

test('compares the bundled revision, previews either track and exports both sides of a reported difference', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  expect(requests.some((url) => url.includes('/subtitle-comparison.'))).toBe(false);

  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const list = page.getByRole('list', { name: 'Subtitle comparison rows' });
  const textRow = list.getByRole('listitem').filter({ hasText: 'Text changed' });
  await expect(textRow.locator('del')).toContainText('searching');
  await expect(textRow.locator('ins')).toContainText('looking');
  expect(requests.some((url) => url.includes('/subtitle-comparison.'))).toBe(true);
  await textRow.getByRole('button', { name: /Seek to revision at 00:00:11\.000/ }).click();
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 11);
  await expect(page.locator('.caption-overlay')).toContainText('looking');
  await page.getByLabel('Video captions').selectOption('baseline');
  await expect(page.locator('.caption-overlay')).toContainText('searching');

  await page.getByLabel('Show', { exact: true }).selectOption('timing');
  await expect(list).toContainText('Start +900 ms · End +200 ms');
  await page.getByLabel('Timing tolerance').selectOption('1000');
  await expect(list).toHaveCount(0);
  await page.getByLabel('Show', { exact: true }).selectOption('changes');
  await textRow.getByRole('button', { name: 'Report difference' }).click();
  await expect(page.getByRole('dialog')).toContainText('00:00:11.000');
  await page.getByRole('button', { name: 'Save issue' }).click();
  await expect(page.getByText('sintel-v1.vtt → sintel-v2.vtt')).toBeVisible();
  await page.getByRole('button', { name: 'Export issues' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: /Download JSON/ }).click(),
  ]);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report.issues.at(-1).comparison).toMatchObject({
    kind: 'text',
    baseline: { name: 'sintel-v1.vtt', cues: [{ text: "I'm searching for someone." }] },
    revision: { name: 'sintel-v2.vtt', cues: [{ text: "I'm looking for someone." }] },
  });

  const reviewTrack = page.getByLabel('Review track');
  await expect(reviewTrack).toHaveValue('baseline');
  await reviewTrack.selectOption('revision');
  await page.getByRole('button', { name: /^Subtitles/ }).click();
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText("I'm looking for someone.");
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await expect(reviewTrack).toHaveValue('revision');
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText("I'm looking for someone.");
});

test('detects the delayed example drift, previews, downloads and saves the corrected revision', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(baseURL);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Sync timing', exact: true }).click();
  const sync = page.getByRole('region', { name: 'Subtitle synchronization' });
  await sync.getByRole('button', { name: 'Analyze timing' }).click();
  await expect(sync).toContainText('0.97561×');
  await expect(sync).toContainText('8/8 matching cues');
  await expect(sync).toContainText('−1366 ms');
  expect(requests.some((url) => url.endsWith('.wasm'))).toBe(false);
  await sync.getByRole('button', { name: 'Preview corrected at 00:00:01.250' }).click();
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 1.25);
  await expect(page.locator('.caption-overlay')).toContainText('Thank you.');

  const [download] = await Promise.all([
    page.waitForEvent('download'), sync.getByRole('button', { name: 'Download SRT' }).click(),
  ]);
  expect(await readFile(await download.path(), 'utf8')).toContain('00:00:01,250 --> 00:00:02,300');
  const useRevision = sync.getByRole('button', { name: 'Use as revision' });
  await useRevision.click();
  const replacement = page.getByRole('dialog', { name: 'Replace current revision?' });
  await expect(replacement).toContainText('sintel-v2.vtt');
  await expect(replacement).toContainText('sintel-delayed-synced.srt');
  const [previous] = await Promise.all([
    page.waitForEvent('download'), replacement.getByRole('button', { name: /Download previous SRT/ }).click(),
  ]);
  expect(previous.suggestedFilename()).toBe('sintel-v2-previous.srt');
  const previousSrt = await readFile(await previous.path(), 'utf8');
  expect(previousSrt).toContain("I'm looking for someone.");
  expect(previousSrt).not.toContain("I'm searching for someone.");
  await expect(replacement).toBeVisible();
  await replacement.getByRole('button', { name: 'Keep current revision' }).click();
  await expect(useRevision).toBeEnabled();
  await expect(page.getByLabel('Review track').locator('option[value="revision"]')).toContainText('sintel-v2.vtt');
  await useRevision.click();
  await replacement.getByRole('button', { name: 'Replace revision', exact: true }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await expect(page.getByText('No changes at this tolerance.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByText('sintel-delayed-synced.srt', { exact: true })).toBeVisible();
});

test('previews multiple edit sections and requires a decision before saving unresolved cues', async ({ page }) => {
  await page.goto(baseURL);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Sync timing', exact: true }).click();
  const sync = page.getByRole('region', { name: 'Subtitle synchronization' });
  await sync.getByLabel('Subtitles to retime').selectOption('cut-sample');
  await expect(sync.getByLabel('Timing reference')).toHaveValue('cuts');
  await sync.getByRole('button', { name: 'Analyze timing' }).click();
  await expect(sync.getByRole('status')).toHaveText('3 sections · 2 timing jumps · 7 aligned cues');
  await expect(sync.getByText('−4200 ms')).toBeVisible();
  await expect(sync.getByText('+2500 ms')).toBeVisible();
  await sync.getByRole('button', { name: 'Preview section 2 at 00:00:05.400' }).click();
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 5.4);
  await expect(page.locator('.caption-overlay')).toContainText('What brings you to');

  const downloadButton = sync.getByRole('button', { name: 'Download SRT' });
  const useButton = sync.getByRole('button', { name: 'Use as revision' });
  await expect(downloadButton).toBeDisabled();
  await expect(useButton).toBeDisabled();
  await sync.getByText('Other cut cues to review').click();
  await expect(sync.getByText('Wind howls outside the tent.')).toBeVisible();
  await sync.getByRole('checkbox', { name: 'Exclude 1 unresolved cue from the output' }).check();
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
  const srt = await readFile(await download.path(), 'utf8');
  expect(srt).toContain('00:00:05,400 --> 00:00:09,800');
  expect(srt).not.toContain('Wind howls outside the tent.');
  await useButton.click();
  await page.getByRole('dialog', { name: 'Replace current revision?' })
    .getByRole('button', { name: 'Replace revision', exact: true }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByText('sintel-alternate-cut-aligned.srt', { exact: true })).toBeVisible();
});

test('reviews a transferred revision without a baseline and restores its quality issue', async ({ page }) => {
  const target = resolve('tests/fixtures/review-target.mp4');
  const source = resolve('tests/fixtures/review-source.mp4');
  const fastCue = 'This transferred subtitle is too fast.';
  const subtitles = await readFile(resolve('docs/pilot/review-source.srt'));

  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  const videoInput = page.locator('input[accept^="video/"]').first();
  await videoInput.setInputFiles(target);
  await expect(page.getByRole('heading', { name: 'review-target', exact: true })).toBeVisible();
  await expect(page.getByText('No subtitles loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Transfer by picture' }).click();
  const transfer = page.getByRole('region', { name: 'Picture subtitle transfer' });
  await transfer.getByLabel('Source video').setInputFiles(source);
  await transfer.getByLabel('Source subtitles').setInputFiles({
    name: 'review-source.srt', mimeType: 'application/x-subrip', buffer: subtitles,
  });
  await transfer.getByRole('button', { name: 'Match pictures' }).click();
  await expect(transfer.getByRole('status')).toHaveText('2 matched sections · 2 transferable cues');
  await expect(transfer.getByLabel('Transfer video files').locator('dd')).toHaveText(['review-source.mp4', 'review-target.mp4']);
  await expect(transfer).toContainText('−2000 ms');
  await transfer.getByRole('checkbox', { name: 'Exclude 1 unresolved cue from the output' }).check();
  const [summaryDownload] = await Promise.all([
    page.waitForEvent('download'),
    transfer.getByRole('button', { name: 'Download summary JSON' }).click(),
  ]);
  expect(summaryDownload.suggestedFilename()).toBe('review-source-aligned-summary.json');
  const pictureSummary = JSON.parse(await readFile(await summaryDownload.path(), 'utf8'));
  expect(pictureSummary).toMatchObject({
    schemaVersion: 1,
    kind: 'transfer-summary',
    method: 'image',
    files: {
      sourceVideo: 'review-source.mp4',
      sourceSubtitles: 'review-source.srt',
      destinationVideo: 'review-target.mp4',
      outputSubtitles: 'review-source-aligned.srt',
    },
    transferredCueCount: 2,
    skippedCues: [expect.objectContaining({
      startMs: 4500, endMs: 5000, text: 'Removed scene.', reason: 'outside-matched-sections',
    })],
  });
  expect(pictureSummary.sections.map((section: { offsetMs: number }) => section.offsetMs)).toEqual([0, -2000]);
  await transfer.getByRole('button', { name: 'Use as revision' }).click();
  await expect(page.getByText('Load both subtitle versions to compare text and timing.')).toBeVisible();

  const timeline = page.getByRole('region', { name: 'Review timeline' });
  await page.getByRole('button', { name: /^Subtitles/ }).click();
  const list = page.getByRole('list', { name: 'Subtitle cues' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await list.getByRole('button', { name: new RegExp(fastCue) }).click();
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 5.5);
  await expect(page.locator('.caption-overlay')).toContainText(fastCue);
  await expect(timeline.getByRole('button', { name: /Seek to subtitle at 00:00:05\.500/ })).toHaveAttribute('aria-current', 'time');
  await page.getByRole('button', { name: 'Add issue' }).click();
  await expect(page.getByRole('dialog')).toContainText(fastCue);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();

  await page.getByRole('button', { name: /^Checks/ }).click();
  const speed = page.getByRole('list', { name: 'Subtitle quality findings' })
    .getByRole('listitem').filter({ hasText: 'Reading speed' });
  await expect(speed).toContainText(fastCue);
  await speed.getByRole('button', { name: 'Report issue' }).click();
  await expect(page.getByRole('dialog')).toContainText('review-source-aligned.srt');
  await expect(page.getByRole('dialog')).toContainText('00:00:05.500');
  await page.getByRole('button', { name: 'Save issue' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await videoInput.setInputFiles(target);
  await expect(list).toContainText(fastCue);
  await timeline.getByRole('button', { name: /Open issue at 00:00:05\.500\. Reading speed/ }).click();
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 5.5);
  await expect(page.locator('.caption-overlay')).toContainText(fastCue);
  const issue = page.getByRole('list', { name: 'Timestamped issues' }).getByRole('listitem');
  await expect(issue).toContainText(fastCue);
  await expect(issue).toContainText('review-source-aligned.srt');
  await page.getByRole('button', { name: 'Export issues' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: /Download JSON/ }).click(),
  ]);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report.issues).toEqual([expect.objectContaining({
    timestampMs: 5500, cue: expect.objectContaining({ text: fastCue }),
    track: { side: 'revision', name: 'review-source-aligned.srt' },
  })]);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const savedSummary = page.getByRole('region', { name: 'Saved transfer summary' });
  await expect(savedSummary).toContainText('Picture transfer');
  const [reopenedSummaryDownload] = await Promise.all([
    page.waitForEvent('download'),
    savedSummary.getByRole('button', { name: 'Download summary JSON' }).click(),
  ]);
  expect(JSON.parse(await readFile(await reopenedSummaryDownload.path(), 'utf8'))).toEqual(pictureSummary);
});

test('transfers subtitles between two audio cuts and confirms a later imported replacement', async ({ page }) => {
  const target = resolve('tests/fixtures/audio-target.mp4');
  const subtitles = await readFile(resolve('docs/pilot/audio-source.srt'));
  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  const videoInput = page.locator('input[accept^="video/"]').first();
  await videoInput.setInputFiles(target);
  await expect(page.getByRole('heading', { name: 'audio-target', exact: true })).toBeVisible();
  await expect(page.getByText('No subtitles loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Transfer by audio' }).click();
  const transfer = page.getByRole('region', { name: 'Audio subtitle transfer' });
  await transfer.getByLabel('Source video').setInputFiles(resolve('tests/fixtures/audio-source.mp4'));
  await transfer.getByLabel('Source subtitles').setInputFiles({
    name: 'audio-source.srt', mimeType: 'application/x-subrip', buffer: subtitles,
  });
  await transfer.getByRole('button', { name: 'Match audio' }).click();
  await expect(transfer.getByRole('status')).toHaveText('2 matched sections · 2 transferable cues');
  await expect(transfer.getByLabel('Transfer video files').locator('dd')).toHaveText(['audio-source.mp4', 'audio-target.mp4']);
  await transfer.getByText('Other cut cues to review').click();
  await expect(transfer.getByText('Removed audio.')).toBeVisible();
  await transfer.getByRole('button', { name: /Preview section 2/ }).click();
  await expect(page.locator('.caption-overlay')).toContainText('After the audio cut.');
  const position = await page.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime);
  expect(Math.abs(position - 9.306)).toBeLessThanOrEqual(0.032);

  const downloadSrt = transfer.getByRole('button', { name: 'Download SRT' });
  const downloadSummary = transfer.getByRole('button', { name: 'Download summary JSON' });
  const adopt = transfer.getByRole('button', { name: 'Use as revision' });
  await expect(downloadSrt).toBeDisabled();
  await expect(downloadSummary).toBeDisabled();
  await expect(adopt).toBeDisabled();
  await transfer.getByRole('checkbox', { name: 'Exclude 1 unresolved cue from the output' }).check();
  const [download] = await Promise.all([page.waitForEvent('download'), downloadSrt.click()]);
  const alignedSrt = await readFile(await download.path(), 'utf8');
  expect(alignedSrt).toContain('After the audio cut.');
  expect(alignedSrt).not.toContain('Removed audio.');
  const [summaryDownload] = await Promise.all([page.waitForEvent('download'), downloadSummary.click()]);
  expect(summaryDownload.suggestedFilename()).toBe('audio-source-aligned-summary.json');
  const audioSummary = JSON.parse(await readFile(await summaryDownload.path(), 'utf8'));
  expect(audioSummary).toMatchObject({
    schemaVersion: 1,
    kind: 'transfer-summary',
    method: 'audio',
    files: {
      sourceVideo: 'audio-source.mp4',
      sourceSubtitles: 'audio-source.srt',
      destinationVideo: 'audio-target.mp4',
      outputSubtitles: 'audio-source-aligned.srt',
    },
    transferredCueCount: 2,
    skippedCues: [expect.objectContaining({
      startMs: 6300, endMs: 7000, text: 'Removed audio.', reason: 'outside-matched-sections',
    })],
  });
  expect(audioSummary.sections).toHaveLength(2);
  await adopt.click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await videoInput.setInputFiles(target);
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('After the audio cut.');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const savedSummary = page.getByRole('region', { name: 'Saved transfer summary' });
  await expect(savedSummary).toContainText('Audio transfer');
  await expect(savedSummary).toContainText('audio-source.mp4');
  await expect(savedSummary).toContainText('audio-target.mp4');
  const [reopenedSrt] = await Promise.all([
    page.waitForEvent('download'), savedSummary.getByRole('button', { name: 'Download SRT' }).click(),
  ]);
  expect(await readFile(await reopenedSrt.path(), 'utf8')).toBe(alignedSrt);
  const [reopenedSummary] = await Promise.all([
    page.waitForEvent('download'), savedSummary.getByRole('button', { name: 'Download summary JSON' }).click(),
  ]);
  expect(reopenedSummary.suggestedFilename()).toBe('audio-source-aligned-summary.json');
  expect(JSON.parse(await readFile(await reopenedSummary.path(), 'utf8'))).toEqual(audioSummary);
  const revisionInput = page.locator('input[aria-label="Revision subtitle file"]');
  const incoming = {
    name: 'replacement.vtt', mimeType: 'text/vtt',
    buffer: Buffer.from('WEBVTT\n\n00:01.000 --> 00:02.000\nNew revision.\n'),
  };
  await revisionInput.setInputFiles(incoming);
  const replacement = page.getByRole('dialog', { name: 'Replace current revision?' });
  await expect(replacement).toContainText('audio-source-aligned.srt');
  const [backup] = await Promise.all([
    page.waitForEvent('download'), replacement.getByRole('button', { name: /Download previous SRT/ }).click(),
  ]);
  expect(await readFile(await backup.path(), 'utf8')).toBe(alignedSrt);
  await page.keyboard.press('Escape');
  await expect(replacement).toHaveCount(0);
  await expect(savedSummary).toBeVisible();
  await page.getByRole('button', { name: /^Subtitles/ }).click();
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('After the audio cut.');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await revisionInput.setInputFiles(incoming);
  await replacement.getByRole('button', { name: 'Replace revision', exact: true }).click();
  await expect(savedSummary).toHaveCount(0);
  await page.getByRole('button', { name: /^Subtitles/ }).click();
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('New revision.');
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Sample', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sintel', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await videoInput.setInputFiles(target);
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('New revision.');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(savedSummary).toHaveCount(0);
  const undoButton = page.getByRole('button', { name: 'Undo revision change and restore audio-source-aligned.srt' });
  await expect(undoButton).toBeVisible();
  await undoButton.click();
  await expect(undoButton).toHaveCount(0);
  await expect(savedSummary).toBeVisible();
  await expect(savedSummary).toContainText('Audio transfer');
  const [restoredSummary] = await Promise.all([
    page.waitForEvent('download'), savedSummary.getByRole('button', { name: 'Download summary JSON' }).click(),
  ]);
  expect(JSON.parse(await readFile(await restoredSummary.path(), 'utf8'))).toEqual(audioSummary);
  const [restoredSrt] = await Promise.all([
    page.waitForEvent('download'), savedSummary.getByRole('button', { name: 'Download SRT' }).click(),
  ]);
  expect(await readFile(await restoredSrt.path(), 'utf8')).toBe(alignedSrt);
  await page.getByRole('button', { name: /^Subtitles/ }).click();
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('After the audio cut.');
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await videoInput.setInputFiles(target);
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('After the audio cut.');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(savedSummary).toBeVisible();
  await expect(undoButton).toHaveCount(0);
});

test('exports a full review backup, rejects mismatches and restores it in a fresh browser profile', async ({ page, browser }) => {
  const target = resolve('tests/fixtures/review-target.mp4');
  const source = resolve('tests/fixtures/review-source.mp4');
  const wrongVideo = resolve('tests/fixtures/audio-target.mp4');
  const renamedTarget = { name: 'renamed-review-target.mp4', mimeType: 'video/mp4', buffer: await readFile(target) };
  const subtitles = [
    '1', '00:00:01,500 --> 00:00:02,500', 'Before the edit.', '',
    '2', '00:00:04,500 --> 00:00:05,000', 'Removed scene.', '',
    '3', '00:00:07,500 --> 00:00:07,900', 'This transferred subtitle is too fast.',
  ].join('\n');

  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await page.locator('input[accept^="video/"]').first().setInputFiles(target);
  await expect(page.getByRole('heading', { name: 'review-target', exact: true })).toBeVisible();
  await page.getByLabel('Baseline subtitle file').setInputFiles({
    name: 'original-baseline.srt', mimeType: 'application/x-subrip',
    buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nOriginal baseline.\n'),
  });
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('Original baseline.');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Transfer by picture' }).click();
  const transfer = page.getByRole('region', { name: 'Picture subtitle transfer' });
  await transfer.getByLabel('Source video').setInputFiles(source);
  await transfer.getByLabel('Source subtitles').setInputFiles({
    name: 'review-source.srt', mimeType: 'application/x-subrip', buffer: Buffer.from(subtitles),
  });
  await transfer.getByRole('button', { name: 'Match pictures' }).click();
  await expect(transfer.getByRole('status')).toHaveText('2 matched sections · 2 transferable cues');
  await transfer.getByRole('checkbox', { name: 'Exclude 1 unresolved cue from the output' }).check();
  const [summaryDownload] = await Promise.all([
    page.waitForEvent('download'),
    transfer.getByRole('button', { name: 'Download summary JSON' }).click(),
  ]);
  const summaryBuffer = await readFile(await summaryDownload.path());
  await transfer.getByRole('button', { name: 'Use as revision' }).click();

  await page.getByRole('button', { name: /^Checks/ }).click();
  await page.getByRole('button', { name: 'Limits', exact: true }).click();
  await page.getByLabel('Characters per second').fill('30');
  await page.getByRole('button', { name: 'Apply limits' }).click();
  await page.getByRole('list', { name: 'Subtitle quality findings' })
    .getByRole('listitem').filter({ hasText: 'Reading speed' })
    .getByRole('button', { name: 'Report issue' }).click();
  await page.getByRole('button', { name: 'Save issue' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Backup', exact: true }).click();
  const [backupDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download review backup/ }).click(),
  ]);
  expect(backupDownload.suggestedFilename()).toBe('review-target-backup.json');
  const backupBuffer = await readFile(await backupDownload.path());
  const parsedBackup = JSON.parse(backupBuffer.toString('utf8'));
  expect(parsedBackup).toMatchObject({
    schemaVersion: 1,
    kind: 'review-backup',
    media: { filename: 'review-target.mp4' },
    content: {
      subtitleName: 'original-baseline.srt',
      cues: [expect.objectContaining({ text: 'Original baseline.' })],
      reviewSide: 'revision',
      qualityLimits: { maxCps: 30 },
      transferSummary: { method: 'image' },
    },
  });
  expect(parsedBackup.media.key).toMatch(/^video:sha256:[a-f0-9]{64}$/);

  const freshContext = await browser.newContext();
  try {
    const fresh = await freshContext.newPage();
    await fresh.goto(baseURL);
    await expect(fresh.getByRole('button', { name: 'Open video' })).toBeEnabled();
    const freshVideo = fresh.locator('input[accept^="video/"]').first();
    const freshBackup = fresh.locator('input[aria-label="Review backup file"]');

    await freshVideo.setInputFiles(wrongVideo);
    await expect(fresh.getByRole('heading', { name: 'audio-target', exact: true })).toBeVisible();
    await freshBackup.setInputFiles({
      name: 'oversized-backup.json', mimeType: 'application/json', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 0x20),
    });
    await expect(fresh.getByText('The review backup file is too large (maximum 10 MiB).')).toBeVisible();
    await expect(fresh.getByText('No subtitles loaded.')).toBeVisible();

    await fresh.getByLabel('Baseline subtitle file').setInputFiles({
      name: 'existing-audio.srt', mimeType: 'application/x-subrip',
      buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nExisting review on the other video.\n'),
    });
    const freshCues = fresh.getByRole('list', { name: 'Subtitle cues' });
    await expect(freshCues).toContainText('Existing review on the other video.');
    await expect(fresh.getByText('Saved on this device', { exact: true })).toBeVisible();
    await freshBackup.setInputFiles({
      name: 'review-target-backup.json', mimeType: 'application/json', buffer: backupBuffer,
    });
    await expect(fresh.getByText('This backup belongs to review-target.mp4, not the open video.')).toBeVisible();
    await expect(fresh.getByRole('dialog', { name: 'Restore review backup?' })).toHaveCount(0);
    await expect(freshCues.getByRole('listitem')).toHaveCount(1);
    await expect(freshCues).toContainText('Existing review on the other video.');
    await expect(fresh.getByText('existing-audio.srt', { exact: true })).toBeVisible();

    await freshVideo.setInputFiles(renamedTarget);
    await expect(fresh.getByRole('heading', { name: 'renamed-review-target', exact: true })).toBeVisible();
    await freshBackup.setInputFiles({
      name: 'review-source-aligned-summary.json', mimeType: 'application/json', buffer: summaryBuffer,
    });
    await expect(fresh.getByText('This file is a transfer summary, not a full review backup.')).toBeVisible();
    await expect(fresh.getByText('No subtitles loaded.')).toBeVisible();

    await freshBackup.setInputFiles({
      name: 'oversized-backup.json', mimeType: 'application/json', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 0x20),
    });
    await expect(fresh.getByText('The review backup file is too large (maximum 10 MiB).')).toBeVisible();
    await expect(fresh.getByText('No subtitles loaded.')).toBeVisible();

    // Finish reading a valid backup only after the user opens another video.
    await fresh.evaluate(() => {
      const readText = File.prototype.text;
      File.prototype.text = async function () {
        const text = await readText.call(this);
        if (this.name !== 'delayed-backup.json') return text;
        const state = document.documentElement.dataset;
        await new Promise<void>((resolve) => {
          document.addEventListener('resume-backup-read', () => resolve(), { once: true });
          state.backupRead = 'waiting';
        });
        window.setTimeout(() => { state.backupRead = 'finished'; }, 0);
        return text;
      };
    });
    await freshBackup.setInputFiles({
      name: 'delayed-backup.json', mimeType: 'application/json', buffer: backupBuffer,
    });
    await expect(fresh.locator('html')).toHaveAttribute('data-backup-read', 'waiting');
    await freshVideo.setInputFiles(wrongVideo);
    await expect(fresh.getByRole('heading', { name: 'audio-target', exact: true })).toBeVisible();
    await fresh.evaluate(() => document.dispatchEvent(new Event('resume-backup-read')));
    await expect(fresh.locator('html')).toHaveAttribute('data-backup-read', 'finished');
    await expect(freshCues.getByRole('listitem')).toHaveCount(1);
    await expect(freshCues).toContainText('Existing review on the other video.');

    await freshVideo.setInputFiles(renamedTarget);
    await expect(fresh.getByRole('heading', { name: 'renamed-review-target', exact: true })).toBeVisible();
    await freshBackup.setInputFiles({
      name: 'review-target-backup.json', mimeType: 'application/json', buffer: backupBuffer,
    });
    await expect(fresh.getByText('Review backup restored.')).toBeVisible();
    await expect(fresh.getByText('Saved on this device', { exact: true })).toBeVisible();
    await expect(fresh.getByRole('list', { name: 'Subtitle cues' })).toContainText('This transferred subtitle is too fast.');
    await expect(fresh.getByLabel('Review track')).toHaveValue('revision');
    await fresh.getByLabel('Review track').selectOption('baseline');
    await expect(freshCues).toContainText('Original baseline.');
    await fresh.getByLabel('Review track').selectOption('revision');

    await fresh.getByRole('button', { name: /^Issues/ }).click();
    await expect(fresh.getByRole('list', { name: 'Timestamped issues' })).toContainText('Reading speed');
    await fresh.getByRole('button', { name: /^Checks/ }).click();
    await fresh.getByRole('button', { name: 'Limits', exact: true }).click();
    await expect(fresh.getByLabel('Characters per second')).toHaveValue('30');
    await fresh.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(fresh.getByRole('region', { name: 'Saved transfer summary' })).toContainText('Picture transfer');

    await freshBackup.setInputFiles({
      name: 'review-target-backup.json', mimeType: 'application/json', buffer: backupBuffer,
    });
    const confirm = fresh.getByRole('dialog', { name: 'Restore review backup?' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Keep current review' }).click();
    await expect(confirm).toHaveCount(0);

    await fresh.reload();
    await expect(fresh.getByRole('button', { name: 'Open video' })).toBeEnabled();
    await freshVideo.setInputFiles(target);
    await expect(freshCues).toContainText('This transferred subtitle is too fast.');
    await expect(fresh.getByText('Saved on this device', { exact: true })).toBeVisible();
    await freshVideo.setInputFiles(wrongVideo);
    await expect(fresh.getByRole('heading', { name: 'audio-target', exact: true })).toBeVisible();
    await expect(freshCues.getByRole('listitem')).toHaveCount(1);
    await expect(freshCues).toContainText('Existing review on the other video.');
    await expect(fresh.getByText('existing-audio.srt', { exact: true })).toBeVisible();
  } finally {
    await freshContext.close();
  }
});

test('aligns a speed-drifted subtitle file with manual anchor points and persists the summary', async ({ page }) => {
  const target = resolve('tests/fixtures/review-target.mp4');
  const subtitles = [
    '1', '00:00:01,000 --> 00:00:02,000', 'Manual first line.', '',
    '2', '00:00:05,000 --> 00:00:06,000', 'Manual middle line.', '',
    '3', '00:00:15,000 --> 00:00:16,000', 'Manual past end.',
  ].join('\n');

  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  const videoInput = page.locator('input[accept^="video/"]').first();
  await videoInput.setInputFiles(target);
  await expect(page.getByRole('heading', { name: 'review-target', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Manual align' }).click();
  const manual = page.getByRole('region', { name: 'Manual subtitle alignment' });
  await manual.getByLabel('Source subtitles').setInputFiles({
    name: 'drifted.srt', mimeType: 'application/x-subrip', buffer: Buffer.from(subtitles),
  });
  await expect(manual.getByRole('button', { name: 'Align subtitles' })).toBeEnabled();

  await manual.getByLabel('Anchor 1 source time').fill('00:00:01.000');
  await manual.getByLabel('Anchor 1 video time').fill('00:00:01.500');
  await manual.getByLabel('Anchor 2 source time').fill('00:00:05.000');
  await manual.getByLabel('Anchor 2 video time').fill('00:00:05.300');
  await manual.getByRole('button', { name: 'Align subtitles' }).click();

  await expect(manual).toContainText('0.95000×');
  await expect(manual.getByRole('status')).toHaveText('1 matched section · 2 transferable cues');
  await manual.getByRole('checkbox', { name: 'Exclude 1 unresolved cue from the output' }).check();

  const [summaryDownload] = await Promise.all([
    page.waitForEvent('download'),
    manual.getByRole('button', { name: 'Download summary JSON' }).click(),
  ]);
  expect(summaryDownload.suggestedFilename()).toBe('drifted-aligned-summary.json');
  const summary = JSON.parse(await readFile(await summaryDownload.path(), 'utf8'));
  expect(summary).toMatchObject({
    schemaVersion: 1,
    kind: 'transfer-summary',
    method: 'manual',
    files: {
      sourceSubtitles: 'drifted.srt',
      destinationVideo: 'review-target.mp4',
      outputSubtitles: 'drifted-aligned.srt',
    },
    transferredCueCount: 2,
    skippedCues: [expect.objectContaining({
      text: 'Manual past end.', reason: 'outside-destination-duration',
    })],
  });

  await manual.getByRole('button', { name: 'Use as revision' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await videoInput.setInputFiles(target);
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('Manual middle line.');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const saved = page.getByRole('region', { name: 'Saved transfer summary' });
  await expect(saved).toContainText('Manual alignment');
  await expect(saved).toContainText('drifted.srt');
});

for (const transferCase of [
  {
    method: 'audio', action: 'Match audio', worker: /\/audio-transfer-worker\.[^/]+\.js$/,
    target: 'audio-target.mp4', source: 'audio-source.mp4', unrelated: 'public/media/sintel-sample.mp4',
    message: 'No reliable shared audio sections found.',
  },
  {
    method: 'picture', action: 'Match pictures', worker: /\/visual-transfer-worker\.[^/]+\.js$/,
    target: 'review-target.mp4', source: 'review-source.mp4', unrelated: 'tests/fixtures/audio-source.mp4',
    message: 'No reliable shared picture sequences found.',
  },
]) {
  test(`keeps the saved revision after canceled and unmatched ${transferCase.method} transfers`, async ({ page }) => {
    const target = resolve('tests/fixtures', transferCase.target);
    const existing = 'Keep this saved revision.';
    const videoInput = page.locator('input[accept^="video/"]').first();
    await page.goto(baseURL);
    await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
    await videoInput.setInputFiles(target);
    await expect(page.getByText('No subtitles loaded.')).toBeVisible();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await page.getByLabel('Revision subtitle file').setInputFiles({
      name: 'saved.srt', mimeType: 'application/x-subrip',
      buffer: Buffer.from(`1\n00:00:01,000 --> 00:00:02,000\n${existing}\n`),
    });
    await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
    const openTransfer = page.getByRole('button', { name: `Transfer by ${transferCase.method}` });
    await openTransfer.click();
    const transfer = page.getByRole('region', { name: new RegExp(`^${transferCase.method} subtitle transfer$`, 'i') });
    const source = transfer.getByLabel('Source video');
    const subtitleInput = transfer.getByLabel('Source subtitles');
    const incoming = {
      name: 'incoming.srt', mimeType: 'application/x-subrip',
      buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nIncoming subtitle.\n'),
    };
    await source.setInputFiles(resolve('tests/fixtures', transferCase.source));
    await subtitleInput.setInputFiles(incoming);

    async function expectRevisionAfterReopen() {
      await page.reload();
      await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
      await videoInput.setInputFiles(target);
      const list = page.getByRole('list', { name: 'Subtitle cues' });
      await expect(list.getByRole('listitem')).toHaveCount(1);
      await list.getByRole('button', { name: existing }).click();
      await expect(page.locator('video')).toHaveJSProperty('currentTime', 1);
      await expect(page.locator('.caption-overlay')).toHaveText(existing);
      await expect(page.getByText('saved.srt', { exact: true })).toBeVisible();
    }

    // Hold the worker script at the network boundary so Cancel runs during analysis.
    // The retry below loads the real worker and performs the full match.
    let workerRequested = false;
    let releaseWorker!: () => void;
    const workerGate = new Promise<void>((release) => { releaseWorker = release; });
    await page.route(transferCase.worker, async (route) => {
      workerRequested = true;
      await workerGate;
      await route.continue().catch(() => {});
    }, { times: 1 });
    const analyze = transfer.getByRole('button', { name: transferCase.action });
    try {
      await analyze.click();
      await expect.poll(() => workerRequested).toBe(true);
      await transfer.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(transfer.getByRole('status')).toHaveText('Analysis canceled.');
    } finally {
      releaseWorker();
    }
    await expect(analyze).toBeEnabled();
    await expect(transfer.getByRole('button', { name: 'Use as revision' })).toHaveCount(0);
    await expect(page.getByText('saved.srt', { exact: true })).toBeVisible();

    await expectRevisionAfterReopen();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await openTransfer.click();
    await source.setInputFiles(resolve(transferCase.unrelated));
    await subtitleInput.setInputFiles(incoming);
    await analyze.click();
    await expect(transfer.getByRole('status')).toHaveText(transferCase.message);
    await expect(transfer.getByLabel('Transfer video files').locator('dd')).toHaveText([
      transferCase.unrelated.split('/').at(-1)!, transferCase.target,
    ]);
    await expect(transfer.getByRole('button', { name: 'Use as revision' })).toHaveCount(0);
    await expect(transfer.getByRole('button', { name: 'Download SRT' })).toHaveCount(0);
    await expect(page.getByText('saved.srt', { exact: true })).toBeVisible();

    await expectRevisionAfterReopen();
  });
}

test('loads the speech model on demand and estimates a video-based shift', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(baseURL);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Sync timing', exact: true }).click();
  const sync = page.getByRole('region', { name: 'Subtitle synchronization' });
  await sync.getByLabel('Timing reference').selectOption('audio');
  expect(requests.some((url) => url.endsWith('.wasm'))).toBe(false);
  await sync.getByRole('button', { name: 'Analyze timing' }).click();
  await expect(sync.getByText(/% activity overlap/)).toBeVisible({ timeout: 20_000 });
  expect(requests.some((url) => url.endsWith('.wasm'))).toBe(true);
  await expect(sync).toContainText('1.00000×');
  await expect(sync.getByRole('button', { name: 'Download SRT' })).toBeEnabled();
});

test('turns a quality finding into a saved issue and restores custom limits', async ({ page }) => {
  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await page.getByRole('button', { name: /^Checks/ }).click();
  const rows = page.getByRole('list', { name: 'Subtitle quality findings' });
  await expect(rows).toContainText('chars/s · limit 21');
  await expect(rows).toContainText('200 ms with an earlier subtitle');
  await page.getByRole('button', { name: 'Limits', exact: true }).click();
  await page.getByLabel('Characters per second').fill('40');
  await page.getByRole('button', { name: 'Apply limits' }).click();
  await expect(rows.getByText('Reading speed')).toHaveCount(0);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  const overlap = rows.getByRole('listitem').filter({ hasText: '200 ms with an earlier subtitle' });
  await overlap.getByRole('button', { name: /Seek to Overlap/ }).click();
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 28.95);
  await overlap.getByRole('button', { name: 'Report issue' }).click();
  await expect(page.getByRole('dialog')).toContainText('00:00:28.950');
  await expect(page.getByLabel('Category')).toHaveValue('Timing');
  await page.getByRole('button', { name: 'Save issue' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Issues/ }).click();
  await expect(page.getByText('Overlap. 200 ms with an earlier subtitle')).toBeVisible();
  await page.getByRole('button', { name: /^Checks/ }).click();
  await page.getByRole('button', { name: 'Limits', exact: true }).click();
  await expect(page.getByLabel('Characters per second')).toHaveValue('40');
});

test('keeps a stale tab from overwriting a saved review', async ({ page, context }) => {
  const stale = await context.newPage();
  await Promise.all([page.goto(baseURL), stale.goto(baseURL)]);
  for (const tab of [page, stale]) await expect(tab.getByRole('button', { name: 'Add issue' })).toBeEnabled();
  for (const [tab, note] of [[page, 'Saved in the first tab'], [stale, 'Still open in the second tab']] as const) {
    await tab.getByRole('button', { name: 'Add issue' }).click();
    await tab.getByLabel('What should be fixed?').fill(note);
    await tab.getByRole('button', { name: 'Save issue' }).click();
    await expect(tab.getByText(note)).toBeVisible();
    await expect(tab.getByText(tab === page ? 'Saved on this device' : /Another tab changed this review/)).toBeVisible();
  }
  await page.reload();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Issues/ }).click();
  await expect(page.getByText('Saved in the first tab')).toBeVisible();
  await expect(page.getByText('Still open in the second tab')).toHaveCount(0);
});

test('edits, deletes, filters and imports issues without overwriting loaded subtitles', async ({ page, browser }) => {
  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await page.getByRole('button', { name: /^Issues/ }).click();

  const issueList = page.getByRole('list', { name: 'Timestamped issues' });
  await expect(issueList.getByRole('listitem')).toHaveCount(2);

  await page.getByLabel('Filter issues by status').selectOption('resolved');
  await expect(page.getByText('No issues match the current filter.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(issueList.getByRole('listitem')).toHaveCount(2);
  await page.getByLabel('Filter issues by category').selectOption('Timing');
  await expect(issueList.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('region', { name: 'Review timeline' })
    .getByRole('button', { name: /Open issue at 00:00:11\.000/ }).click();
  await expect(issueList.getByRole('listitem')).toHaveCount(2);

  await page.getByRole('button', { name: 'Edit issue at 00:00:11.000' }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit issue' });
  await editDialog.getByLabel('Category').selectOption('Audio');
  await editDialog.getByLabel('What should be fixed?').fill('Updated note for editor.');
  await editDialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(issueList).toContainText('Updated note for editor.');

  await page.getByRole('button', { name: 'Export issues' }).click();
  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download JSON/ }).click(),
  ]);
  const exportedJson = await readFile(await jsonDownload.path());

  await page.getByRole('button', { name: 'Delete issue at 00:00:11.000' }).click();
  await expect(issueList.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo delete' }).click();
  await expect(issueList.getByRole('listitem')).toHaveCount(2);
  await expect(issueList).toContainText('Updated note for editor.');
  await page.getByRole('button', { name: 'Delete issue at 00:00:11.000' }).click();
  await expect(issueList.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: /^Issues/ }).click();
  await expect(issueList.getByRole('listitem')).toHaveCount(1);
  await expect(issueList).not.toContainText('Updated note for editor.');

  const freshContext = await browser.newContext();
  try {
    const fresh = await freshContext.newPage();
    await fresh.goto(baseURL);
    await expect(fresh.getByRole('button', { name: 'Open video' })).toBeEnabled();
    await fresh.locator('input[accept^="video/"]').first().setInputFiles(resolve('tests/fixtures/review-target.mp4'));
    await expect(fresh.getByRole('heading', { name: 'review-target', exact: true })).toBeVisible();
    await fresh.locator('input[aria-label="Baseline subtitle file"]').setInputFiles({
      name: 'receiver.srt', mimeType: 'application/x-subrip',
      buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nKeep receiver subtitles.\n'),
    });
    await expect(fresh.getByRole('list', { name: 'Subtitle cues' })).toContainText('Keep receiver subtitles.');

    await fresh.locator('input[aria-label="Issue report file"]').setInputFiles({
      name: 'empty-issues.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, media: { filename: 'review-target.mp4', durationMs: 6000 }, issues: [] })),
    });
    await expect(fresh.getByText('This report contains no issues to import.')).toBeVisible();

    await fresh.locator('input[aria-label="Issue report file"]').setInputFiles({
      name: 'Sintel-issues.json', mimeType: 'application/json', buffer: exportedJson,
    });
    const confirm = fresh.getByRole('dialog', { name: 'Import issues from another video?' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Import issues' }).click();
    await expect(fresh.getByText('Imported 2 issues.')).toBeVisible();
    await expect(fresh.getByRole('list', { name: 'Timestamped issues' })).toContainText('Updated note for editor.');

    await fresh.getByRole('button', { name: /^Subtitles/ }).click();
    await expect(fresh.getByRole('list', { name: 'Subtitle cues' })).toContainText('Keep receiver subtitles.');

    await fresh.locator('input[aria-label="Issue report file"]').setInputFiles({
      name: 'Sintel-issues.json', mimeType: 'application/json', buffer: exportedJson,
    });
    await fresh.getByRole('dialog', { name: 'Import issues from another video?' })
      .getByRole('button', { name: 'Import issues' }).click();
    await expect(fresh.getByText('All issues in this report are already loaded.')).toBeVisible();
  } finally {
    await freshContext.close();
  }
});

test('switches Review/Conform/Diff modes, edits a subtitle inline, and exports SRT plus NLE markers', async ({ page }) => {
  await page.goto(baseURL);
  await expect(page.getByRole('heading', { name: 'Sintel', exact: true })).toBeVisible();

  const layout = page.locator('.review-layout');
  await expect(layout).toHaveAttribute('data-mode', 'review');
  await page.getByRole('button', { name: 'Conform', exact: true }).click();
  await expect(layout).toHaveAttribute('data-mode', 'conform');
  await expect(page.getByRole('button', { name: 'Transfer by audio' })).toBeVisible();
  await page.getByRole('button', { name: 'Diff', exact: true }).click();
  await expect(layout).toHaveAttribute('data-mode', 'diff');
  await expect(page.getByRole('list', { name: 'Subtitle comparison rows' })).toBeVisible();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(layout).toHaveAttribute('data-mode', 'review');

  await page.getByRole('button', { name: 'Edit subtitle at 00:00:05.400' }).click();
  await page.getByLabel('Subtitle start time').fill('00:00:05.500');
  await page.getByLabel('Subtitle text').fill('<i>What brings you</i> to the gatekeepers?');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('What brings you to the gatekeepers?');
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  const [srtDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export SRT' }).click(),
  ]);
  const srt = await readFile(await srtDownload.path(), 'utf8');
  expect(srt).toContain('00:00:05,500 --> 00:00:09,800');
  expect(srt).toContain('<i>What brings you</i> to the gatekeepers?');

  await page.reload();
  await expect(page.getByRole('list', { name: 'Subtitle cues' })).toContainText('What brings you to the gatekeepers?');

  await page.getByRole('button', { name: 'Export issues' }).click();
  const [premiereDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download Premiere CSV/ }).click(),
  ]);
  const premiereCsv = await readFile(await premiereDownload.path(), 'utf8');
  expect(premiereCsv).toContain('Marker Name,Description,In,Out,Duration,Marker Type');
  expect(premiereCsv).toContain('[Text] Open');

  await page.getByRole('button', { name: 'Export issues' }).click();
  const [resolveDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download Resolve EDL/ }).click(),
  ]);
  const resolveEdl = await readFile(await resolveDownload.path(), 'utf8');
  expect(resolveEdl).toContain('FCM: NON-DROP FRAME');
  expect(resolveEdl).toContain('ResolveColor');
});

test('replaces the range seek input with a zoomable ruler timeline and cut-map overlay', async ({ page }) => {
  await page.goto(baseURL);
  const timeline = page.getByRole('region', { name: 'Review timeline' });
  await expect(timeline.locator('input[type="range"]')).toHaveCount(0);

  const slider = timeline.getByRole('slider', { name: 'Seek video' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow', '1000');

  await timeline.getByRole('button', { name: 'Zoom in timeline' }).click();
  await expect(timeline.locator('.timeline-zoom-level')).toHaveText('2×');
  await expect(timeline.locator('.timeline-pan')).toBeVisible();
  await timeline.getByRole('button', { name: 'Reset timeline zoom' }).click();
  await expect(timeline.locator('.timeline-zoom-level')).toHaveText('1×');

  // Verify clicking a cue activates the video & starts the lazy waveform canvas track.
  await page.getByRole('list', { name: 'Subtitle cues' }).getByRole('button', { name: /What brings you/ }).click();
  await expect(timeline.locator('.timeline-waveform-canvas')).toBeVisible();
  await expect(slider).toHaveAttribute('aria-valuenow', '5400');

  // Verify cut-map badge appears after saving a cut alignment with skipped cues.
  await page.getByRole('button', { name: 'Conform', exact: true }).click();
  await page.getByRole('button', { name: 'Sync timing', exact: true }).click();
  const sync = page.getByRole('region', { name: 'Subtitle synchronization' });
  await sync.getByLabel('Subtitles to retime').selectOption('cut-sample');
  await sync.getByRole('button', { name: 'Analyze timing' }).click();
  await sync.getByRole('checkbox', { name: 'Exclude 1 unresolved cue from the output' }).check();
  await sync.getByRole('button', { name: 'Use as revision' }).click();
  await page.getByRole('dialog', { name: 'Replace current revision?' })
    .getByRole('button', { name: 'Replace revision', exact: true }).click();
  await expect(timeline.locator('.timeline-cut-badge')).toContainText('Cut map · 3 sections · 1 skipped');
});

test('supports project FPS export, frame stepping, cue split/merge/add/delete, and undo/redo', async ({ page }) => {
  await page.goto(baseURL);
  await expect(page.getByRole('heading', { name: 'Sintel', exact: true })).toBeVisible();

  await page.getByLabel('Frame rate').selectOption('25');
  await page.getByRole('button', { name: 'Next frame' }).click();
  const slider = page.getByRole('region', { name: 'Review timeline' }).getByRole('slider', { name: 'Seek video' });
  await expect(slider).toHaveAttribute('aria-valuenow', '40');

  await page.getByRole('button', { name: 'Export issues' }).click();
  await expect(page.getByRole('dialog', { name: 'Export issues' })).toContainText('25 fps');
  const [premiereDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download Premiere CSV/ }).click(),
  ]);
  const csv = await readFile(await premiereDownload.path(), 'utf8');
  expect(csv).toContain('00:00:11:00');

  const cuesList = page.getByRole('list', { name: 'Subtitle cues' });
  await expect(cuesList.getByRole('listitem')).toHaveCount(8);

  // Add cue, verify count becomes 9, then undo back to 8 and redo back to 9.
  await page.getByRole('button', { name: 'Add subtitle cue' }).click();
  await expect(cuesList.getByRole('listitem')).toHaveCount(9);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Undo subtitle edit' }).click();
  await expect(cuesList.getByRole('listitem')).toHaveCount(8);
  await page.getByRole('button', { name: 'Redo subtitle edit' }).click();
  await expect(cuesList.getByRole('listitem')).toHaveCount(9);

  // Split a cue inside the inline editor.
  await page.getByRole('button', { name: 'Edit subtitle at 00:00:05.400' }).click();
  await page.getByRole('button', { name: 'Split subtitle' }).click();
  await expect(cuesList.getByRole('listitem')).toHaveCount(10);

  // Delete that cue, then undo deletion back to 10.
  await page.getByRole('button', { name: 'Edit subtitle at 00:00:05.400' }).click();
  await page.getByRole('button', { name: 'Delete subtitle' }).click();
  await expect(cuesList.getByRole('listitem')).toHaveCount(9);
  await page.getByRole('button', { name: 'Undo subtitle edit' }).click();
  await expect(cuesList.getByRole('listitem')).toHaveCount(10);

  // Merge with next cue back to 9.
  await page.getByRole('button', { name: 'Edit subtitle at 00:00:05.400' }).click();
  await page.getByRole('button', { name: 'Merge with next subtitle' }).click();
  await expect(cuesList.getByRole('listitem')).toHaveCount(9);
});

test('batch applies a saved audio cut-map to multiple language subtitle files and exports a ZIP', async ({ page }) => {
  const target = resolve('tests/fixtures/audio-target.mp4');
  const subtitles = await readFile(resolve('docs/pilot/audio-source.srt'));
  await page.goto(baseURL);
  await expect(page.getByRole('button', { name: 'Open video' })).toBeEnabled();
  await page.locator('input[accept^="video/"]').first().setInputFiles(target);
  await expect(page.getByRole('heading', { name: 'audio-target', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await page.getByRole('button', { name: 'Transfer by audio' }).click();
  const transfer = page.getByRole('region', { name: 'Audio subtitle transfer' });
  await transfer.getByLabel('Source video').setInputFiles(resolve('tests/fixtures/audio-source.mp4'));
  await transfer.getByLabel('Source subtitles').setInputFiles({
    name: 'audio-source.srt', mimeType: 'application/x-subrip', buffer: subtitles,
  });
  await transfer.getByRole('button', { name: 'Match audio' }).click();
  await expect(transfer.getByRole('status')).toHaveText('2 matched sections · 2 transferable cues');
  await transfer.getByRole('checkbox', { name: 'Exclude 1 unresolved cue from the output' }).check();
  await transfer.getByRole('button', { name: 'Use as revision' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const savedSummary = page.getByRole('region', { name: 'Saved transfer summary' });
  const batchInput = savedSummary.locator('input[aria-label="Batch apply cut-map to other language subtitle files"]');
  await batchInput.setInputFiles([
    {
      name: 'fr.srt',
      mimeType: 'application/x-subrip',
      buffer: Buffer.from(
        '1\r\n00:00:01,000 --> 00:00:01,700\r\n<i>Bonjour !</i>\r\n\r\n'
        + '2\r\n00:00:06,300 --> 00:00:07,000\r\nScène coupée.\r\n\r\n'
        + '3\r\n00:00:10,300 --> 00:00:11,000\r\nAprès la coupe.\r\n',
      ),
    },
    {
      name: 'de.vtt',
      mimeType: 'text/vtt',
      buffer: Buffer.from(
        'WEBVTT\n\n'
        + '00:01.000 --> 00:01.700\nHallo!\n\n'
        + '00:06.300 --> 00:07.000\nGeschnitten.\n\n'
        + '00:10.300 --> 00:11.000\nNach dem Schnitt.\n',
      ),
    },
  ]);

  await expect(savedSummary.getByRole('status')).toHaveText('2 files conformed · 4 cues aligned · 2 skipped');
  const batchList = savedSummary.getByRole('list', { name: 'Batch conformed subtitle files' });
  await expect(batchList.getByRole('listitem')).toHaveCount(2);
  await expect(batchList).toContainText('fr.srt');
  await expect(batchList).toContainText('de.vtt');

  const [zipDownload] = await Promise.all([
    page.waitForEvent('download'),
    savedSummary.getByRole('button', { name: 'Download ZIP' }).click(),
  ]);
  expect(zipDownload.suggestedFilename()).toBe('audio-target-batch-conformed.zip');
  const zipBytes = await readFile(await zipDownload.path());
  expect(zipBytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const zipText = zipBytes.toString('utf8');
  expect(zipText).toContain('fr-aligned.srt');
  expect(zipText).toContain('de-aligned.srt');
  expect(zipText).toContain('batch-conform-summary.json');
  expect(zipText).toContain('<i>Bonjour !</i>');
  expect(zipText).toContain('Nach dem Schnitt.');

  // Ensure mobile layout stays overflow-free with the batch results rendered.
  await page.setViewportSize({ width: 375, height: 820 });
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBe(375);
});
