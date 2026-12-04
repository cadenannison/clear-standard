import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
/**
 * Quick frozen-frame tour at the export size, with console errors, twin stats
 * and the instrument contact log at each timestamp.
 *   SHOTS="0.6:idle,2.25:handoff" OUT=qa/shots node qa/snap.mjs
 */
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4180/index.html';
const OUT = process.env.OUT || 'qa/shots';
const W = +(process.env.W || 1600), H = +(process.env.H || 900);
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const shots = (process.env.SHOTS || '0.6:idle').split(',').map((s) => s.split(':')).map(([t, n]) => ({ t: +t, n: n || `t${t}` }));
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(BASE_URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__dioramaReady === true, null, { timeout: 60000 });
const stats = await page.evaluate(() => ({ twin: window.__diorama.twin.stats, post: [window.__diorama.post.size.x, window.__diorama.post.size.y] }));
console.log('stats', JSON.stringify(stats));
const report = [];
for (const s of shots) {
  const info = await page.evaluate((t) => {
    const d = window.__diorama;
    const f = d.freeze(t);
    return { fronts: f, contact: d.stage.contact(), calls: d.renderer.info.render.calls, tris: d.renderer.info.render.triangles };
  }, s.t);
  await page.locator('#stage').screenshot({ path: `${OUT}/${s.n}.png` });
  report.push({ ...s, ...info });
  console.log(s.n, s.t, JSON.stringify(info));
}
writeFileSync(`${OUT}/snap.json`, JSON.stringify({ stats, report, errors }, null, 2));
console.log(errors.length ? `ERRORS: ${errors.join(' | ')}` : 'no console errors');
await browser.close();
if (errors.length) process.exitCode = 1;
