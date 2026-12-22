const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFile, stat, writeFile } = require('node:fs/promises');
const { cpus, release, totalmem } = require('node:os');
const { dirname, parse, resolve } = require('node:path');
const { createInterface } = require('node:readline');
const { text } = require('node:stream/consumers');
const { chromium, expect } = require('@playwright/test');
const { createStaticServer } = require('./serve-dist.cjs');

const terminalMessage = /matched sections? ·|No reliable shared|Audio transfer supports up to|Picture matching supports videos up to/;
const durationGuard = /up to 10 minutes/;
const toMiB = (bytes) => Math.round(bytes / 1048576 * 10) / 10;
const disableAudioDecoder = process.env.FRAMECHECK_BENCHMARK_DISABLE_AUDIO_DECODER === '1';
const disableVideoDecoder = process.env.FRAMECHECK_BENCHMARK_DISABLE_VIDEO_DECODER === '1';

async function sampleMemory(pid) {
  const child = spawn('python', [resolve(__dirname, 'sample-browser-memory.py'), String(pid)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const reader = createInterface({ input: child.stdout });
  const samples = [];
  let inaccessible = 0;
  reader.on('line', (line) => {
    const [bytes, failures] = line.split(' ').map(Number);
    samples.push(bytes);
    inaccessible = Math.max(inaccessible, failures);
  });
  try {
    await Promise.race([
      once(reader, 'line'),
      once(child, 'exit').then(([code]) => { throw new Error(`Memory sampler exited with ${code}`); }),
    ]);
  } catch (error) {
    child.kill();
    throw error;
  }
  return () => {
    reader.close();
    child.kill();
    const peak = Math.max(...samples);
    return { baselineMiB: toMiB(samples[0]), peakMiB: toMiB(peak),
      deltaMiB: toMiB(peak - samples[0]), samples: samples.length, inaccessible };
  };
}

function timestamp(value) {
  const [hours, minutes, seconds, fraction] = value.split(/[:,]/).map(Number);
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + fraction;
}

function evaluateSrt(srt, truth, toleranceMs) {
  const actual = new Map();
  for (const block of srt.trim().split(/\r?\n\r?\n/).filter(Boolean)) {
    const [, interval, ...lines] = block.split(/\r?\n/);
    const text = lines.join('\n');
    if (actual.has(text)) throw new Error(`Duplicate output cue ${text}`);
    actual.set(text, interval.split(' --> ').map(timestamp));
  }
  const cues = truth.map((item) => {
    const exported = actual.get(item.text) ?? null;
    actual.delete(item.text);
    const errorMs = item.expected && exported
      ? Math.max(...item.expected.map((time, i) => Math.abs(time - exported[i]))) : null;
    return { ...item, exported, errorMs };
  });
  const errors = cues.map(({ errorMs }) => errorMs).filter((value) => value !== null).sort((a, b) => a - b);
  const percentile = (p) => errors.length ? errors[Math.ceil(p * errors.length) - 1] : null;
  return {
    toleranceMs,
    transferable: cues.filter(({ expected }) => expected).length,
    correct: errors.filter((value) => value <= toleranceMs).length,
    wrongTime: errors.filter((value) => value > toleranceMs).length,
    missed: cues.filter(({ expected, exported }) => expected && !exported).length,
    removedExported: cues.filter(({ expected, exported }) => !expected && exported).length,
    removedTotal: cues.filter(({ expected }) => !expected).length,
    unknownExported: [...actual.keys()],
    medianErrorMs: percentile(0.5), p95ErrorMs: percentile(0.95), maxErrorMs: percentile(1), cues,
  };
}

async function download(page, transfer, name) {
  const [file] = await Promise.all([
    page.waitForEvent('download'), transfer.getByRole('button', { name, exact: true }).click(),
  ]);
  return text(await file.createReadStream());
}

async function measure(entry, directory, url) {
  const { name, method, source, target, subtitles, sourceMs, targetMs, cues, guard } = entry;
  const server = await chromium.launchServer({ headless: true });
  try {
    const browser = await chromium.connect(server.wsEndpoint());
    const page = await browser.newPage();
    if (disableAudioDecoder) {
      await page.addInitScript(() => Object.defineProperty(window, 'AudioDecoder', { value: undefined }));
    }
    if (disableVideoDecoder) {
      await page.addInitScript(() => Object.defineProperty(window, 'VideoDecoder', { value: undefined }));
    }
    page.setDefaultTimeout(15000);
    await page.goto(url);
    await page.locator('input[accept^="video/"]').first().setInputFiles(resolve(directory, target));
    await expect(page.getByRole('heading', { name: parse(target).name, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Conform', exact: true }).click();
    await page.getByRole('button', { name: `Transfer by ${method}`, exact: true }).click();
    const transfer = page.getByRole('region', { name: `${method === 'audio' ? 'Audio' : 'Picture'} subtitle transfer` });
    await transfer.getByLabel('Source video').setInputFiles(resolve(directory, source));
    await transfer.getByLabel('Source subtitles').setInputFiles(resolve(directory, subtitles));
    const match = transfer.getByRole('button', { name: method === 'audio' ? 'Match audio' : 'Match pictures' });
    await expect(match).toBeEnabled();
    const measuredTargetMs = await page.locator('video').evaluate((video) => video.duration * 1000);
    const stages = await transfer.evaluateHandle((region) => {
      const messages = new Set();
      const observer = new MutationObserver(() => {
        const status = region.querySelector('[role=status]');
        if (status?.textContent) messages.add(status.textContent);
      });
      observer.observe(region, { childList: true, subtree: true, characterData: true });
      return { messages, observer };
    });
    const stopSampling = await sampleMemory(server.process().pid);
    const terminal = transfer.getByRole('status').filter({ hasText: terminalMessage }).or(transfer.getByRole('alert'));
    const started = performance.now();
    let message, elapsedMs, memory;
    try {
      await match.click();
      await terminal.waitFor({ timeout: 240000 });
      elapsedMs = Math.round(performance.now() - started);
      message = await terminal.innerText();
    } finally {
      memory = stopSampling();
    }
    const sizes = await Promise.all([source, target].map(async (file) => toMiB((await stat(resolve(directory, file))).size)));
    const analysisStages = await stages.evaluate(({ messages, observer }) => {
      observer.disconnect();
      return [...messages];
    });
    await stages.dispose();
    const base = { name, method, sourceMs, targetMs, measuredTargetMs, sizesMiB: sizes, analysisStages,
      browserVersion: browser.version(), message, elapsedMs, memory };
    if (guard) {
      if (!durationGuard.test(message)) throw new Error(`${name} did not trigger the duration guard: ${message}`);
      return { ...base, guard: 'passed' };
    }
    if (entry.expectNoMatch && !message.startsWith('No reliable shared')) {
      throw new Error(`${name} should reject the video pair: ${message}`);
    }
    if (!terminalMessage.test(message)) throw new Error(name + ': ' + message);
    if (!message.includes('matched')) return { ...base, accuracy: evaluateSrt('', cues, method === 'audio' ? 32 : 250) };
    const checkbox = transfer.getByRole('checkbox', { name: /Exclude .*unresolved/ });
    if (await checkbox.count()) await checkbox.check();
    const downloadSrt = transfer.getByRole('button', { name: 'Download SRT', exact: true });
    const srt = await downloadSrt.isEnabled() ? await download(page, transfer, 'Download SRT') : '';
    const summaryButton = transfer.getByRole('button', { name: 'Download summary JSON', exact: true });
    const summary = await summaryButton.isEnabled() ? JSON.parse(await download(page, transfer, 'Download summary JSON')) : null;
    return { ...base, accuracy: evaluateSrt(srt, cues, method === 'audio' ? 32 : 250), summary };
  } finally {
    await server.close();
  }
}

async function main() {
  const [, , manifestArg, reportArg, ...names] = process.argv;
  if (!manifestArg || !reportArg) throw new Error('Usage: node scripts/benchmark-browser-transfer.cjs MANIFEST REPORT [CASE ...]');
  const manifest = resolve(manifestArg);
  const entries = JSON.parse(await readFile(manifest, 'utf8'));
  const selected = names.length ? entries.filter(({ name }) => names.includes(name)) : entries;
  if (!selected.length || (names.length && selected.length !== names.length)) throw new Error('Unknown or duplicate case names');
  const runs = Number(process.env.FRAMECHECK_BENCHMARK_RUNS ?? 1);
  if (!Number.isSafeInteger(runs) || runs < 1) throw new Error('FRAMECHECK_BENCHMARK_RUNS must be a positive integer');
  const http = createStaticServer(resolve(__dirname, '../dist'));
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  try {
    const report = { version: 1, disableAudioDecoder, disableVideoDecoder, platform: process.platform, osRelease: release(), cpu: cpus()[0].model,
      logicalCpus: cpus().length, totalMemoryMiB: toMiB(totalmem()), results: [] };
    for (let iteration = 1; iteration <= runs; iteration++) {
      for (const entry of selected) {
        if (entry.guard && iteration !== 1) continue;
        const row = await measure(entry, dirname(manifest), `http://127.0.0.1:${http.address().port}`);
        report.results.push({ iteration, ...row });
        await writeFile(resolve(reportArg), `${JSON.stringify(report, null, 2)}\n`);
        console.log(`${row.name} #${iteration} | ${row.message} | ${row.elapsedMs} ms | ${row.memory.peakMiB} MiB`);
      }
    }
  } finally {
    http.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
