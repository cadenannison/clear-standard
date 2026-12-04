import { C } from '../core/palette.js';
import { SCENARIOS2, TOTAL2, RUNTIME2, BEST2 } from './timeline2.js';

/**
 * Version-two readout: current scenario on the left, a running log of results on
 * the right (newest on top), counter along the bottom. Scales with canvas height.
 */
const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
const SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const fmt = (n) => n.toLocaleString('en-US');
const TONE = {
  good: { bg: C.pleth, fg: C.ink, dot: C.mint6 },
  bad: { bg: C.red1, fg: C.paper, dot: C.red1 },
  neutral: { bg: C.floor1, fg: C.ink, dot: C.grey4 },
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

function chip(g, x, y, text, tone, s, size = 17) {
  g.font = `700 ${Math.round(size * s)}px ${MONO}`;
  const w = g.measureText(text).width + 26 * s;
  const h = (size + 16) * s;
  rr(g, x, y, w, h, h / 2);
  g.fillStyle = TONE[tone].bg;
  g.fill();
  g.fillStyle = TONE[tone].fg;
  g.textBaseline = 'middle';
  g.fillText(text, x + 13 * s, y + h / 2 + s);
}

/** Fit text to a max width by shrinking the font. */
function fitText(g, text, x, y, maxW, weight, size, family) {
  let px = size;
  g.font = `${weight} ${px}px ${family}`;
  while (px > 8 && g.measureText(text).width > maxW) g.font = `${weight} ${--px}px ${family}`;
  g.fillText(text, x, y);
}

export function drawHud2(g, W, H, st, t) {
  g.clearRect(0, 0, W, H);
  const s = Math.min(H / 900, W / 1250);
  const m = 34 * s;
  const fade = st.phase === 'outro' ? 1 - st.u : 1;
  g.save();
  g.globalAlpha = fade;
  g.textBaseline = 'middle';

  // Header.
  g.fillStyle = Math.floor(t * 6) % 2 ? C.cyan4 : C.cyan3;
  g.beginPath();
  g.arc(m + 7 * s, m + 10 * s, 6 * s, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.cyan4;
  g.font = `700 ${Math.round(15 * s)}px ${MONO}`;
  g.fillText('AI AGENT · DIGITAL TWIN', m + 22 * s, m + 11 * s);
  g.fillStyle = C.navy0;
  g.font = `750 ${Math.round(30 * s)}px ${SANS}`;
  g.fillText(st.phase === 'best' ? 'Recommendation ready' : 'Testing scenarios', m, m + 50 * s);

  const colW = Math.min(360 * s, W * 0.27);
  if (st.phase === 'run') {
    const sc = SCENARIOS2[st.index];
    g.globalAlpha = fade * Math.min(1, st.u / 0.08);
    const y = m + 86 * s;
    g.fillStyle = C.cyan4;
    g.font = `700 ${Math.round(15 * s)}px ${MONO}`;
    g.fillText(`SCENARIO ${String(st.scenarioNo).padStart(4, '0')}`, m, y);
    g.fillStyle = C.ink;
    fitText(g, sc.label, m, y + 34 * s, colW, 650, Math.round(24 * s), SANS);
    if (st.u > 0.28) chip(g, m, y + 58 * s, sc.result, sc.tone, s);
    g.globalAlpha = fade;
  }
  if (st.phase === 'best') {
    const sc = SCENARIOS2[BEST2];
    g.globalAlpha = fade * Math.min(1, st.u / 0.1);
    const y = m + 86 * s;
    g.fillStyle = C.navy0;
    g.font = `800 ${Math.round(25 * s)}px ${SANS}`;
    g.fillText(`${fmt(TOTAL2)} scenarios · ${RUNTIME2}`, m, y + 2 * s);
    g.fillStyle = C.grey6;
    g.font = `700 ${Math.round(15 * s)}px ${MONO}`;
    g.fillText('★ BEST SCENARIO', m, y + 40 * s);
    g.fillStyle = C.ink;
    fitText(g, sc.label, m, y + 74 * s, colW, 650, Math.round(24 * s), SANS);
    chip(g, m, y + 98 * s, sc.result, sc.tone, s);
    g.globalAlpha = fade;
  }

  // Results log, right column: newest first, the last eight.
  const lx = W - m - colW;
  g.fillStyle = C.grey6;
  g.font = `700 ${Math.round(13 * s)}px ${MONO}`;
  g.fillText('RESULTS', lx, m + 11 * s);
  // At the end the pick is pinned on top, then the most recent results.
  const recent = st.done.slice().reverse();
  const rows = st.phase === 'best' || st.phase === 'outro' ? [BEST2, ...recent.filter((x) => x !== BEST2)].slice(0, 8) : recent.slice(0, 8);
  rows.forEach((idx, r) => {
    const sc = SCENARIOS2[idx];
    const y = m + 44 * s + r * 50 * s;
    const isBest = st.phase === 'best' && idx === BEST2;
    g.globalAlpha = fade * (1 - r * 0.09);
    if (isBest) {
      rr(g, lx - 10 * s, y - 20 * s, colW + 20 * s, 46 * s, 10 * s);
      g.fillStyle = C.cyan0;
      g.fill();
      g.lineWidth = 2 * s;
      g.strokeStyle = C.yellow;
      g.stroke();
    }
    g.fillStyle = TONE[sc.tone].dot;
    g.beginPath();
    g.arc(lx + 5 * s, y - 4 * s, 5 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = C.ink;
    fitText(g, sc.label, lx + 18 * s, y - 4 * s, colW - 18 * s, 600, Math.round(15 * s), SANS);
    g.fillStyle = sc.tone === 'bad' ? C.red2 : C.grey6;
    fitText(g, sc.result, lx + 18 * s, y + 14 * s, colW - 18 * s, 600, Math.round(12 * s), MONO);
  });
  g.globalAlpha = fade;

  // Counter.
  const bw = Math.min(W - 2 * m, 560 * s);
  const bx = (W - bw) / 2;
  const by = H - m - 14 * s;
  rr(g, bx, by, bw, 10 * s, 5 * s);
  g.fillStyle = C.wall2;
  g.fill();
  if (st.counter > 0) {
    rr(g, bx, by, Math.max(10 * s, (bw * st.counter) / TOTAL2), 10 * s, 5 * s);
    g.fillStyle = st.phase === 'best' ? C.yellow : C.cyan3;
    g.fill();
  }
  g.textAlign = 'center';
  g.fillStyle = C.navy1;
  g.font = `700 ${Math.round(16 * s)}px ${MONO}`;
  g.fillText(`${fmt(st.counter)} / ${fmt(TOTAL2)} scenarios tested`, W / 2, by - 20 * s);
  g.textAlign = 'left';
  g.restore();
}
