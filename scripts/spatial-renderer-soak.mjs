import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const baseUrl = process.env.ACUITY_SOAK_URL ?? 'http://127.0.0.1:4190';
const output = process.env.ACUITY_SOAK_OUTPUT ?? 'outputs/acuity-shell/renderer-soak.json';
const durationMs = Number(process.env.ACUITY_SOAK_DURATION_MS ?? 10 * 60 * 1000);
const sampleEveryMs = 15 * 1000;
const transitionIntervalMs = Number(process.env.ACUITY_SOAK_TRANSITION_INTERVAL_MS ?? 120_000);
const startedAt = new Date().toISOString();
const samples = [];
const transitionChecks = [];
const errors = [];
let browser;

function readStats(page) {
  return page.evaluate(() => {
    const stats = window.__acuitySpatialOverview?.stats;
    if (!stats) return null;
    return {
      instanceId: stats.instanceId,
      webgl: stats.webgl,
      renderedFrames: stats.renderedFrames,
      contextLost: stats.contextLost,
      canvasConnected: stats.canvasConnected,
      lastRenderedAt: stats.lastRenderedAt,
      drawingBuffer: stats.drawingBuffer,
      postTarget: stats.postTarget,
      bloomTarget: stats.bloomTarget,
      particles: stats.particles,
      geometries: stats.geometries,
      textures: stats.textures,
      averageFrameIntervalMs: stats.averageFrameIntervalMs,
      averageCpuSubmitMs: stats.averageCpuSubmitMs,
      lastGpuRenderMs: stats.lastGpuRenderMs,
    };
  });
}

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--use-angle=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(baseUrl + '/#overview', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Institutional intelligence' }).waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForFunction(() => {
    const stats = window.__acuitySpatialOverview?.stats;
    return Boolean(stats && stats.renderedFrames > 0 && stats.instanceId !== 'unavailable');
  }, { timeout: 30_000 });

  const baseline = await readStats(page);
  if (!baseline?.canvasConnected || baseline.contextLost || baseline.particles <= 0 || baseline.drawingBuffer.some(value => value <= 0)) {
    throw new Error('The renderer did not begin in a connected, active state with a nonzero drawing buffer.');
  }
  let lastFrames = baseline.renderedFrames;
  let lastSampleAt = Date.now();
  let nextSampleAt = Date.now() + sampleEveryMs;
  let nextTransitionAt = Date.now() + Math.min(60_000, transitionIntervalMs);

  while (Date.now() - Date.parse(startedAt) < durationMs) {
    if (Date.now() >= nextTransitionAt) {
      const before = await readStats(page);
      await page.evaluate(() => { location.hash = 'workspace'; });
      await page.getByRole('heading', { name: 'AI Workspace' }).waitFor({ state: 'visible' });
      await page.waitForFunction(() => {
        const overview = document.querySelector('.spatial-overview-layer');
        return overview && getComputedStyle(overview).display === 'none';
      }, { timeout: 10_000 });
      let hidden = await readStats(page);
      let hiddenAgain = null;
      const hiddenDeadline = Date.now() + 8_000;
      while (Date.now() < hiddenDeadline) {
        await page.waitForTimeout(250);
        hiddenAgain = await readStats(page);
        if (hidden.renderedFrames === hiddenAgain.renderedFrames && hidden.lastRenderedAt === hiddenAgain.lastRenderedAt) break;
        hidden = hiddenAgain;
      }
      await page.evaluate(() => { location.hash = 'overview'; });
      await page.getByRole('heading', { name: 'Institutional intelligence' }).waitFor({ state: 'visible' });
      await page.waitForFunction(frames => {
        const stats = window.__acuitySpatialOverview?.stats;
        return stats?.renderedFrames > frames && stats.canvasConnected && stats.drawingBuffer.every(value => value > 0);
      }, before.renderedFrames, { timeout: 15_000 });
      const resumed = await readStats(page);
      transitionChecks.push({
        elapsedMs: Date.now() - Date.parse(startedAt),
        sameRenderer: before.instanceId === hidden.instanceId && hidden.instanceId === resumed.instanceId,
        hiddenCanvasConnected: hidden.canvasConnected,
        hiddenFramesStable: hidden.renderedFrames === hiddenAgain.renderedFrames,
        hiddenSampleStable: hidden.lastRenderedAt === hiddenAgain.lastRenderedAt,
        resumedFramesAdvanced: resumed.renderedFrames > before.renderedFrames,
        contextLost: resumed.contextLost,
        geometries: resumed.geometries,
        textures: resumed.textures,
        drawingBuffer: resumed.drawingBuffer,
      });
      const transition = transitionChecks.at(-1);
      if (!transition.sameRenderer || !transition.hiddenCanvasConnected || !transition.hiddenFramesStable || !transition.hiddenSampleStable
        || !transition.resumedFramesAdvanced || transition.contextLost || transition.drawingBuffer.some(value => value <= 0)) {
        errors.push(`Renderer lifecycle check failed at ${transition.elapsedMs} ms.`);
      }
      nextTransitionAt += transitionIntervalMs;
      nextSampleAt = Date.now() + sampleEveryMs;
      lastSampleAt = Date.now();
      continue;
    }

    if (Date.now() >= nextSampleAt) {
      const stats = await readStats(page);
      const elapsedMs = Date.now() - Date.parse(startedAt);
      const intervalMs = Date.now() - lastSampleAt;
      if (!stats || stats.contextLost || !stats.canvasConnected || stats.instanceId !== baseline.instanceId) {
        errors.push(`Renderer continuity failed at ${elapsedMs} ms.`);
      }
      if (stats && stats.renderedFrames <= lastFrames) errors.push(`Submitted frames did not advance during the visible soak at ${elapsedMs} ms.`);
      const frameDelta = (stats?.renderedFrames ?? lastFrames) - lastFrames;
      samples.push({ elapsedMs, intervalMs, frameDelta, submittedFps: frameDelta / (intervalMs / 1000), ...stats });
      lastFrames = stats?.renderedFrames ?? lastFrames;
      lastSampleAt = Date.now();
      nextSampleAt = Date.now() + sampleEveryMs;
      process.stdout.write(JSON.stringify({ elapsedMs, frames: stats?.renderedFrames, contextLost: stats?.contextLost, geometries: stats?.geometries, textures: stats?.textures }) + '\n');
    }
    await page.waitForTimeout(250);
  }

  const final = await readStats(page);
  if (!final || final.geometries !== baseline.geometries || final.textures !== baseline.textures) {
    errors.push('Renderer resource counts changed between the baseline and the final sample.');
  }
  const result = {
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - Date.parse(startedAt),
    url: baseUrl,
    baseline,
    final,
    transitionChecks,
    samples,
    errors,
    passed: errors.length === 0 && transitionChecks.length >= 4 && samples.length >= 25,
  };
  await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  process.stdout.write(JSON.stringify({ passed: result.passed, durationMs: result.durationMs, sampleCount: samples.length, transitionCount: transitionChecks.length, errors }) + '\n');
  if (!result.passed) process.exitCode = 1;
} finally {
  await browser?.close();
}
