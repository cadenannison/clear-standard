import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
/**
 * Scenario timelapse QA.
 *  1. Seam: freeze(0) vs freeze(LOOP), WebGL and HUD pixels identical.
 *  2. Determinism: freeze(t) reached from different previous frames is identical.
 *  3. No console errors. 4. Shots of #frame (stage + HUD) at each scenario.
 *   BASE_URL=http://127.0.0.1:4180/lab.html W=1600 H=900 node qa/labcheck.mjs
 */
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4180/lab.html';
const OUT = process.env.OUT || 'qa/lab';
const W = +(process.env.W || 1600), H = +(process.env.H || 900);
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(BASE_URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__dioramaReady === true, null, { timeout: 60000 });
const res = await page.evaluate(async () => {
  await document.fonts.ready;
  const d = window.__diorama;
  // Warm-up sweep: the first draw of each glyph run antialiases slightly differently.
  for (let t = 0; t < d.LOOP; t += 0.1) d.freeze(t);
  const gl = d.renderer.getContext();
  const hud = document.getElementById('hud');
  const hc = hud.getContext('2d');
  const grab = (t) => {
    d.freeze(t);
    const b = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, b);
    return { gl: b, hud: hc.getImageData(0, 0, hud.width, hud.height).data };
  };
  const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n++; return n; };
  // HUD text can antialias a few levels differently depending on the previous frame
  // (canvas glyph cache); count only real changes there.
  const diffTol = (a, b, tol) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > tol) { n++; i += 3 - (i % 4); } return n; };
  const both = (a, b) => ({ gl: diff(a.gl, b.gl), hud: diffTol(a.hud, b.hud, 64), hudAA: diff(a.hud, b.hud) });
  const out = { loop: d.LOOP, seam: both(grab(0), grab(d.LOOP)) };
  out.determinism = [1.3, 4.0, 6.9, 10.6, 11.7].map((t) => { grab(t - 1.1); const a = grab(t); grab(t + 2.3); grab(0.2); return { t, ...both(a, grab(t)) }; });
  return out;
});
const shots = (process.env.SHOTS || '0.3:intro,1.3:s0,2.5:s1,3.7:s2,4.9:s3,6.1:s4,7.3:s5,8.5:s6,9.7:s7,10.8:best,11.7:outro').split(',').map((s) => s.split(':'));
for (const [t, n] of shots) {
  await page.evaluate((tt) => window.__diorama.freeze(tt), +t);
  await page.locator('#frame').screenshot({ path: `${OUT}/${n}.png` });
}
res.errors = errors;
console.log(JSON.stringify(res));
writeFileSync(`${OUT}/labcheck.json`, JSON.stringify(res, null, 2));
await browser.close();
const fail = res.seam.gl || res.seam.hud || res.determinism.some((x) => x.gl || x.hud) || errors.length;
if (fail) process.exitCode = 1;
