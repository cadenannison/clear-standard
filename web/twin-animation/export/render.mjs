import { chromium } from 'playwright-core';
import { mkdirSync, rmSync } from 'node:fs';
/**
 * Deterministic frame export: frame i is freeze(i * LOOP / N). Frame N would be
 * t = LOOP, which is pixel-identical to frame 0 (qa/loopcheck.mjs), so the loop
 * wraps from the last frame straight back to the first with no duplicate.
 *   FPS=15 W=1600 H=900 node export/render.mjs
 */
const FPS = +(process.env.FPS || 15), W = +(process.env.W || 1600), H = +(process.env.H || 900);
const OUT = process.env.OUT || 'export/frames';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(process.env.BASE_URL || 'http://127.0.0.1:4180/index.html?t=0', { waitUntil: 'load' });
await page.waitForFunction(() => window.__dioramaReady === true);
await page.evaluate(async () => { await document.fonts.ready; for (let t = 0; t < window.__diorama.LOOP; t += 0.1) window.__diorama.freeze(t); });
const LOOP = await page.evaluate(() => window.__diorama.LOOP);
const N = Math.round(LOOP * FPS);
for (let i = 0; i < N; i++) {
  await page.evaluate((t) => window.__diorama.freeze(t), (i * LOOP) / N);
  await page.locator(process.env.SEL || '#stage').screenshot({ path: `${OUT}/f${String(i).padStart(4, '0')}.png` });
}
console.log(`rendered ${N} frames at ${FPS} fps, ${W}x${H}, loop ${LOOP}s`, errors.length ? errors : 'no errors');
await browser.close();
