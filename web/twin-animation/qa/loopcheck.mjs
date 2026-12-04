import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
/**
 * Determinism + seam + contact sweep.
 *  1. freeze(0) vs freeze(LOOP): pixel-identical canvas (the loop closes).
 *  2. freeze(t) reached from two different previous frames: identical (pure function of t).
 *  3. Instrument contact: owner's palm within 0.08 m at every 0.05 s outside blends.
 *  4. Position jump of the instrument between 1/60 s samples (no teleport).
 */
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4180/index.html';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(BASE_URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__dioramaReady === true);
const res = await page.evaluate(() => {
  const d = window.__diorama;
  const gl = d.renderer.getContext();
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const grab = (t) => { d.freeze(t); const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
  const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++; return n; };
  const out = {};
  const f0 = grab(0), fL = grab(d.LOOP);
  out.seamDiffPixels = diff(f0, fL);
  const probes = [2.25, 4.4, 6.3, 7.8, 8.9];
  out.determinism = probes.map((t) => { grab(t - 1.3); const a = grab(t); grab(t + 2.1); grab(0.1); const b = grab(t); return { t, diffPixels: diff(a, b) }; });
  // contact sweep
  const worst = { nurse: 0, surgeonB: 0, tray: 0 };
  const bad = [];
  for (let t = 0; t < d.LOOP; t += 0.05) {
    d.freeze(t);
    const c = d.stage.contact();
    if (c.blend > 0) continue;
    const dist = c.owner === 'nurse' ? c.nurse : c.owner === 'B' ? c.surgeonB : c.tray;
    const key = c.owner === 'B' ? 'surgeonB' : c.owner;
    worst[key] = Math.max(worst[key], dist);
    if (dist > 0.08) bad.push({ t: +t.toFixed(2), owner: c.owner, dist });
  }
  out.contactWorst = worst;
  out.contactFailures = bad.slice(0, 10);
  // teleport sweep of the instrument
  let maxStep = 0, at = 0, prev = null;
  for (let t = 0; t <= d.LOOP; t += 1 / 60) {
    d.freeze(t);
    const p = d.entities.instrument.position.clone();
    if (prev) { const s = p.distanceTo(prev); if (s > maxStep) { maxStep = s; at = t; } }
    prev = p;
  }
  out.instrumentMaxStepPerFrame60 = { metres: +maxStep.toFixed(4), at: +at.toFixed(3) };
  return out;
});
res.errors = errors;
console.log(JSON.stringify(res, null, 1));
writeFileSync('qa/loopcheck.json', JSON.stringify(res, null, 2));
await browser.close();
const fail = res.seamDiffPixels !== 0 || res.determinism.some((d) => d.diffPixels !== 0) || res.contactFailures.length || errors.length || res.instrumentMaxStepPerFrame60.metres > 0.06;
if (fail) process.exitCode = 1;
