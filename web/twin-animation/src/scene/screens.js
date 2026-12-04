import * as THREE from 'three';
import { C } from '../core/palette.js';
import { LOOP, W, per } from '../config.js';

/**
 * Monitor screens as canvas textures redrawn as a pure function of t.
 * The ECG runs at 72 bpm = 12 beats per 10 s loop, and scrolls at a speed whose
 * total travel over the loop is a whole number of beats, so frame 0 == frame LOOP.
 */
export const BEATS = 12;
const PERIOD = LOOP / BEATS;

/** One ECG beat as a function of phase in [0, 1): P, QRS, T. */
function ecg(u) {
  const g = (c, w, a) => a * Math.exp(-((u - c) * (u - c)) / (2 * w * w));
  return g(0.16, 0.025, 0.12) - g(0.33, 0.008, 0.14) + g(0.36, 0.011, 1.0) - g(0.395, 0.009, 0.3) + g(0.62, 0.045, 0.26);
}
/** Pleth: a soft rise and dicrotic notch, lagging the R wave. */
function pleth(u) {
  const v = (u + 0.75) % 1;
  return Math.max(0, Math.sin(Math.min(1, v / 0.38) * Math.PI * 0.5)) * Math.exp(-Math.max(0, v - 0.38) * 3.2) + 0.12 * Math.exp(-((v - 0.55) ** 2) / 0.002);
}
const frac = (x) => x - Math.floor(x);

function heart(ctx, x, y, s, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.35);
  ctx.fill();
}

function trace(ctx, fn, t, x0, x1, yMid, amp, pxPerSec, lw, col) {
  ctx.strokeStyle = col;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let x = x0; x <= x1; x += 2) {
    const tau = t - (x1 - x) / pxPerSec;
    const y = yMid - fn(frac(tau / PERIOD)) * amp;
    if (x === x0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

/** Beat envelope: 1 at each R wave, decaying. */
function beatPulse(t) {
  const u = frac(t / PERIOD - 0.36);
  return Math.exp(-u * 7);
}

const LAYOUTS = {
  // bedside vitals monitor: ECG + pleth, numbers on the right
  vitals(ctx, w, h, t) {
    const pad = w * 0.04;
    const split = w * 0.64;
    trace(ctx, ecg, t, pad, split - pad, h * 0.36, h * 0.24, (split - 2 * pad) / 3.0, w * 0.03, C.red0);
    trace(ctx, pleth, t, pad, split - pad, h * 0.83, h * 0.2, (split - 2 * pad) / 3.0, w * 0.022, C.pleth);
    ctx.fillStyle = C.screen1;
    ctx.fillRect(split, 0, w * 0.012, h);
    const pulse = beatPulse(t);
    heart(ctx, split + w * 0.08, h * 0.08, w * (0.07 + 0.025 * pulse), pulse > 0.5 ? C.red0 : C.red1);
    ctx.fillStyle = C.orange;
    ctx.font = `bold ${Math.round(h * 0.3)}px monospace`;
    ctx.textBaseline = 'top';
    ctx.fillText('72', split + w * 0.15, h * 0.04);
    ctx.fillStyle = C.pleth;
    ctx.font = `bold ${Math.round(h * 0.22)}px monospace`;
    ctx.fillText('98', split + w * 0.15, h * 0.42);
    ctx.fillStyle = C.cyan0;
    ctx.font = `bold ${Math.round(h * 0.14)}px monospace`;
    ctx.fillText('118/76', split + w * 0.05, h * 0.74);
  },
  // big wall display: ECG strip, utilisation bars, a room mini-map
  wall(ctx, w, h, t) {
    const pad = w * 0.03;
    trace(ctx, ecg, t, pad, w * 0.62, h * 0.24, h * 0.16, (w * 0.6) / 3.0, w * 0.014, C.red0);
    ctx.fillStyle = C.orange;
    ctx.font = `bold ${Math.round(h * 0.16)}px monospace`;
    ctx.textBaseline = 'top';
    ctx.fillText('72', w * 0.7, h * 0.06);
    const pulse = beatPulse(t);
    heart(ctx, w * 0.9, h * 0.08, w * (0.045 + 0.015 * pulse), pulse > 0.5 ? C.red0 : C.red1);
    // utilisation bars, breathing slowly (k = 1) so the loop closes
    const bars = [0.62, 0.87, 0.48, 0.74, 0.55, 0.81];
    for (let i = 0; i < bars.length; i++) {
      const v = bars[i] + 0.05 * per(1, t, i * 1.3);
      const bh = v * h * 0.36;
      const bx = pad + i * w * 0.095;
      ctx.fillStyle = i === 1 ? C.orange : C.cyan4;
      ctx.fillRect(bx, h * 0.92 - bh, w * 0.06, bh);
    }
    ctx.fillStyle = C.screen1;
    ctx.fillRect(pad, h * 0.925, w * 0.57, h * 0.012);
    // mini-map of the room with a scanning dot
    const mx = w * 0.68;
    const my = h * 0.44;
    const mw = w * 0.28;
    const mh = h * 0.48;
    ctx.strokeStyle = C.cyan3;
    ctx.lineWidth = w * 0.006;
    ctx.strokeRect(mx, my, mw, mh);
    ctx.fillStyle = C.cyan4;
    ctx.fillRect(mx + mw * 0.35, my + mh * 0.42, mw * 0.3, mh * 0.16);
    const a = W * t * 2;
    ctx.fillStyle = C.red0;
    ctx.fillRect(mx + mw * (0.5 + 0.36 * Math.cos(a)) - w * 0.008, my + mh * (0.5 + 0.36 * Math.sin(a)) - w * 0.008, w * 0.016, w * 0.016);
  },
  // small anaesthesia-machine screen: ECG + CO2 bar
  cart(ctx, w, h, t) {
    const pad = w * 0.05;
    trace(ctx, ecg, t, pad, w - pad, h * 0.38, h * 0.26, (w - 2 * pad) / 2.5, w * 0.035, C.red0);
    const breath = 0.5 + 0.5 * per(5, t, -0.6);
    ctx.fillStyle = C.orange;
    ctx.fillRect(pad, h * 0.92 - breath * h * 0.32, w * 0.5, breath * h * 0.32);
    ctx.fillStyle = C.cyan0;
    ctx.font = `bold ${Math.round(h * 0.2)}px monospace`;
    ctx.textBaseline = 'top';
    ctx.fillText('12', w * 0.66, h * 0.64);
  },
};

export function createScreen(kind, w, h, px = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.round((px * h) / w);
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const meshObj = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  meshObj.castShadow = false;
  meshObj.receiveShadow = false;
  meshObj.name = `screen-${kind}`;
  function draw(t) {
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.fillStyle = C.screen0;
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = C.screen1;
    for (let x = cw * 0.1; x < cw; x += cw * 0.1) ctx.fillRect(x, 0, Math.max(1, cw * 0.004), ch);
    LAYOUTS[kind](ctx, cw, ch, t);
    tex.needsUpdate = true;
  }
  draw(0);
  return { mesh: meshObj, draw, material: mat };
}
