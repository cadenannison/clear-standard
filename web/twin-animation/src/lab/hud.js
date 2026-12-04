import { C } from '../core/palette.js';
import { SCENARIOS, TOTAL, RUNTIME, BEST } from './timeline.js';

/**
 * The agent's readout, drawn on a 2D canvas over the WebGL stage. Everything scales
 * with the canvas height so it fits any embed. Pure function of state (+ t only for
 * the blinking dot), so frames are reproducible.
 */
const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
const SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const fmt = (n) => n.toLocaleString('en-US');
const pad4 = (n) => String(n).padStart(4, '0');
const TONE = {
  good: { bg: C.pleth, fg: C.ink },
  bad: { bg: C.red1, fg: C.paper },
  neutral: { bg: C.floor1, fg: C.ink },
};

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function chip(g, x, y, text, tone, s) {
  g.font = `700 ${Math.round(17 * s)}px ${MONO}`;
  const w = g.measureText(text).width + 28 * s;
  const h = 34 * s;
  rr(g, x, y, w, h, h / 2);
  g.fillStyle = TONE[tone].bg;
  g.fill();
  g.fillStyle = TONE[tone].fg;
  g.textBaseline = 'middle';
  g.fillText(text, x + 14 * s, y + h / 2 + 1 * s);
  return w;
}

export function drawHud(g, W, H, state, t) {
  g.clearRect(0, 0, W, H);
  const s = Math.min(H / 900, W / 1250);
  const m = 34 * s;
  const fadeOut = state.phase === 'outro' ? 1 - state.u : 1;
  g.save();
  g.globalAlpha = fadeOut;

  // Header: who is doing the testing.
  const blink = Math.floor(t * 4) % 2 === 0;
  g.fillStyle = blink ? C.cyan3 : C.cyan4;
  g.beginPath();
  g.arc(m + 7 * s, m + 10 * s, 6 * s, 0, Math.PI * 2);
  g.fill();
  g.textBaseline = 'middle';
  g.fillStyle = C.cyan4;
  g.font = `700 ${Math.round(15 * s)}px ${MONO}`;
  g.fillText('AI AGENT · DIGITAL TWIN', m + 22 * s, m + 11 * s);
  g.fillStyle = C.navy0;
  g.font = `750 ${Math.round(30 * s)}px ${SANS}`;
  g.fillText(state.phase === 'best' ? 'Recommendation ready' : 'Testing scenarios', m, m + 50 * s);

  // Current scenario card.
  if (state.phase === 'run') {
    const sc = SCENARIOS[state.index];
    const a = Math.min(1, state.u / 0.08);
    g.globalAlpha = fadeOut * a;
    const y = m + 86 * s;
    g.fillStyle = C.cyan4;
    g.font = `700 ${Math.round(15 * s)}px ${MONO}`;
    g.fillText(`SCENARIO ${pad4(state.scenarioNo)}`, m, y);
    g.fillStyle = C.ink;
    g.font = `650 ${Math.round(25 * s)}px ${SANS}`;
    g.fillText(sc.label, m, y + 34 * s);
    // The result lands once the run has "simulated".
    if (state.u > 0.32) chip(g, m, y + 58 * s, sc.result, sc.tone, s);
    g.globalAlpha = fadeOut;
  }

  // End card, in the same column as the scenario cards: the count, the time, the pick.
  if (state.phase === 'best') {
    const sc = SCENARIOS[BEST];
    g.globalAlpha = fadeOut * Math.min(1, state.u / 0.1);
    const y = m + 86 * s;
    g.fillStyle = C.navy0;
    g.font = `800 ${Math.round(25 * s)}px ${SANS}`;
    g.fillText(`${fmt(TOTAL)} scenarios · ${RUNTIME}`, m, y + 2 * s);
    g.fillStyle = C.grey6;
    g.font = `700 ${Math.round(15 * s)}px ${MONO}`;
    g.fillText('★ BEST SCENARIO', m, y + 40 * s);
    g.fillStyle = C.ink;
    g.font = `650 ${Math.round(25 * s)}px ${SANS}`;
    g.fillText(sc.label, m, y + 74 * s);
    chip(g, m, y + 98 * s, sc.result, sc.tone, s);
    g.globalAlpha = fadeOut;
  }

  // Counter bar along the bottom.
  const bw = Math.min(W - 2 * m, 560 * s);
  const bx = (W - bw) / 2;
  const by = H - m - 14 * s;
  rr(g, bx, by, bw, 10 * s, 5 * s);
  g.fillStyle = C.wall2;
  g.fill();
  const f = state.counter / TOTAL;
  if (f > 0) {
    rr(g, bx, by, Math.max(10 * s, bw * f), 10 * s, 5 * s);
    g.fillStyle = state.phase === 'best' ? C.yellow : C.cyan3;
    g.fill();
  }
  g.textAlign = 'center';
  g.fillStyle = C.navy1;
  g.font = `700 ${Math.round(16 * s)}px ${MONO}`;
  g.fillText(`${fmt(state.counter)} / ${fmt(TOTAL)} scenarios tested`, W / 2, by - 20 * s);
  g.textAlign = 'left';
  g.restore();
}
