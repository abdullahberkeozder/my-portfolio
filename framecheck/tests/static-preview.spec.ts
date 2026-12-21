import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import webpack from 'webpack';

const distDir = resolve('dist');
const { createStaticServer } = require('../scripts/serve-dist.cjs');

let server: Server;
let baseURL: string;
const serverVideoResponses: Array<{ status: number; range: string | undefined; contentRange: string | undefined }> = [];

async function ensureDistBuilt() {
  if (existsSync(resolve(distDir, 'index.html'))) return;
  const config = require('../webpack.config.cjs')({}, { mode: 'production' });
  await new Promise<void>((done, fail) => {
    webpack({ ...config, mode: 'production' }, (error, stats) => {
      if (error) fail(error);
      else if (stats?.hasErrors()) fail(new Error(stats.toString('errors-only')));
      else done();
    });
  });
}

test.beforeAll(async () => {
  await ensureDistBuilt();
  server = createStaticServer(distDir, ({ pathname, ...response }: { pathname: string } & (typeof serverVideoResponses)[number]) => {
    if (pathname === '/media/sintel-sample.mp4') serverVideoResponses.push(response);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Static preview server did not start.');
  baseURL = `http://127.0.0.1:${address.port}/`;
});

test.afterAll(async () => {
  await new Promise<void>((done) => server?.close(() => done()));
});

test('serves the requested video bytes with HTTP 206', async ({ request }) => {
  const media = await readFile(resolve(distDir, 'media/sintel-sample.mp4'));
  const response = await request.get(new URL('media/sintel-sample.mp4', baseURL).href, {
    headers: { Range: 'bytes=128-255' },
  });
  expect(response.status()).toBe(206);
  expect(response.headers()).toMatchObject({
    'accept-ranges': 'bytes',
    'content-range': `bytes 128-255/${media.length}`,
    'content-length': '128',
  });
  expect(await response.body()).toEqual(media.subarray(128, 256));
});

test('reviews a video from the static dist bundle and restores the saved issue', async ({ page }) => {
  serverVideoResponses.length = 0;
  // Local HTTP device previews may lack randomUUID even when localhost has it.
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { configurable: true, value: undefined });
  });
  const pageErrors: string[] = [];
  const failedResponses: string[] = [];
  const loadedChunks: string[] = [];

  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('response', (response) => {
    const url = response.url();
    if (response.status() >= 400) failedResponses.push(`${response.status()} ${url}`);
    if (/\/(video-player|subtitle-comparison)\.[a-f0-9]+\.js$/.test(url)) {
      loadedChunks.push(url);
    }
  });

  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto(baseURL);
  await expect(page.getByRole('heading', { name: 'Sintel', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  expect(loadedChunks).toHaveLength(0);

  const cue = page.getByRole('list', { name: 'Subtitle cues' }).getByRole('button', { name: /What brings you/ });
  await cue.click();
  const video = page.locator('video');
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => Math.abs(el.currentTime - 5.4))).toBeLessThan(0.05);
  await expect.poll(() => serverVideoResponses.some(({ status, range, contentRange }) =>
    status === 206 && Boolean(range?.startsWith('bytes=')) && /^bytes \d+-\d+\/\d+$/.test(contentRange ?? ''))).toBe(true);
  expect(loadedChunks.some((url) => url.includes('/video-player.'))).toBe(true);
  await expect(page.locator('.caption-overlay')).toContainText('What brings you to');
  await expect(page.getByText('Jumped to 00:00:05.400. What brings you to the land of the gatekeepers?', { exact: true })).toHaveAttribute('role', 'status');
  await expect(cue).toHaveAttribute('aria-current', 'time');

  await page.getByRole('button', { name: 'Play playback' }).click();
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(5.4);
  await page.getByRole('button', { name: 'Pause playback' }).click();
  await expect(video).toHaveJSProperty('paused', true);
  await cue.click();
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => Math.abs(el.currentTime - 5.4))).toBeLessThan(0.05);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const addIssue = page.getByRole('button', { name: 'Add issue' });
  await addIssue.click();
  const dialog = page.getByRole('dialog', { name: 'Add issue' });
  await expect(dialog).toContainText(/00:00:05\.4\d\d/);
  const dialogTime = (await dialog.locator('.dialog-time').innerText()).trim();
  const [hh, mm, ssMs] = dialogTime.split(':');
  const [ss, mmm] = ssMs.split('.');
  const expectedTimestampMs = ((Number(hh) * 60 + Number(mm)) * 60 + Number(ss)) * 1000 + Number(mmm);
  await expect(dialog).toContainText('What brings you to');
  const note = 'Check narration timing in the static build.';
  await dialog.getByLabel('What should be fixed?').fill(note);
  await dialog.getByRole('button', { name: 'Save issue' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await expect(addIssue).toBeFocused();

  const exportIssues = page.getByRole('button', { name: 'Export issues' });
  await exportIssues.click();
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: /Download JSON/ }).click(),
  ]);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report.issues).toContainEqual(expect.objectContaining({
    timestampMs: expectedTimestampMs, note, id: expect.stringMatching(/^[a-f0-9-]{36}$/),
  }));
  await expect(exportIssues).toBeFocused();

  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Subtitle comparison rows' })).toBeVisible();
  expect(loadedChunks.some((url) => url.includes('/subtitle-comparison.'))).toBe(true);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

  await page.reload();
  await page.getByRole('button', { name: /^Issues/ }).click();
  const issue = page.getByRole('list', { name: 'Timestamped issues' }).getByRole('listitem').filter({ hasText: note });
  await issue.getByRole('button', { name: `Seek to issue at ${dialogTime}` }).click();
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => Math.abs(el.currentTime - 5.4))).toBeLessThan(0.05);
  await expect(page.locator('.caption-overlay')).toContainText('What brings you to');

  expect(pageErrors).toEqual([]);
  expect(failedResponses).toEqual([]);
});
