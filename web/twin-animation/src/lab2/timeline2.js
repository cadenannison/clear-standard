/**
 * Scenario timelapse, version two: realistic operational what-ifs, faster, with the
 * room's staff and equipment orbiting the table in a motion blur while the table and
 * surgeons hold still in the centre. Pure data + state2(t); node-testable.
 *
 *   intro 0.0–0.5 | 12 runs × 0.8 s, 0.5–10.1 | best 10.1–11.4 | outro 11.4–12.0
 *
 * All figures are illustrative.
 */
export const LOOP2 = 12;
/** Centre beat sheet speed: 2.5 × 12 s = 3 hero loops, seamless. */
export const SPEED2 = 2.5;
export const TOTAL2 = 10000;
export const RUNTIME2 = '1.4 s';
export const RUN2 = 0.8;
const INTRO = 0.5;

export const SCENARIOS2 = [
  { id: 'turnover', tag: 'TURNOVER TEAM +1', pop: 'tech', spot: 0, label: 'Dedicated turnover team', result: '−9 min turnover', tone: 'good', figures: 5, gear: 3 },
  { id: 'induction', tag: 'INDUCTION IN PRE-OP', pop: 'cart2', spot: 1, label: 'Parallel induction in pre-op', result: '+1 case per OR, per day', tone: 'good', figures: 4, gear: 4 },
  { id: 'prepick', tag: 'CARTS PRE-PICKED', pop: 'supplyCart', spot: 2, label: 'Case carts pre-picked the night before', result: '−12 min first-case delay', tone: 'good', figures: 3, gear: 5 },
  { id: 'trays', tag: 'STANDARD TRAYS', pop: 'supplyCart', spot: 0, label: 'Standardize ortho instrument trays', result: '−18% trays reprocessed', tone: 'good', figures: 4, gear: 4 },
  { id: 'scrub2', tag: 'SCRUB TECH +1', pop: 'nurse2', spot: 1, label: 'Second scrub tech for ortho blocks', result: '+6% throughput · +$96K / yr', tone: 'neutral', figures: 5, gear: 3 },
  { id: 'stagger', tag: 'STAGGERED STARTS', pop: null, spot: 2, label: 'Staggered surgeon start times', result: '+14% on-time starts', tone: 'good', figures: 4, gear: 3 },
  { id: 'par', tag: 'PAR LEVELS · CV', pop: 'supplyCart', spot: 1, label: 'Par levels from camera counts', result: '−$289K supply waste', tone: 'good', figures: 3, gear: 5 },
  { id: 'block', tag: 'BLOCK RELEASE', pop: null, spot: 0, label: 'Release unused block time early', result: '+11% OR utilization', tone: 'good', figures: 5, gear: 4 },
  { id: 'carm', tag: 'C-ARM STAGED', pop: 'carm', spot: 2, label: 'C-arm stored next to OR-3', result: '−6 min imaging setup', tone: 'good', figures: 3, gear: 5 },
  { id: 'cutrn', tag: 'CIRCULATOR −1', pop: null, spot: 1, label: 'Cut one circulating nurse', result: '−$148K / qtr · delays +22%', tone: 'bad', figures: 3, gear: 4 },
  { id: 'addon', tag: 'ADD-ON CAP 3 PM', pop: null, spot: 0, label: 'Cap add-on cases after 3 pm', result: '−31% overtime · −4% volume', tone: 'neutral', figures: 4, gear: 4 },
  { id: 'pacu', tag: 'PACU BEDS 6', pop: null, spot: 2, label: 'Expand PACU to 6 beds', result: 'No gain · PACU isn’t the bottleneck', tone: 'neutral', figures: 5, gear: 3 },
];
export const BEST2 = 0;

/** Scenario props that pop into a corner, outside the swirl. Spots are floor (x, z). */
export const POP_ITEMS = ['tech', 'nurse2', 'cart2', 'supplyCart', 'carm'];
export const POP_SPOTS = [[2.7, 2.15], [-2.6, 2.15], [2.75, -1.75]];

/** Things that can orbit: staff figures first, then equipment. */
export const FIGURES = ['nurse', 'anesthetist', 'staff3', 'staff4', 'staff5'];
export const GEAR = ['anesthesiaCart', 'vitalsMonitor', 'ivPole', 'mayoTray', 'stool', 'supplyCart', 'carm', 'cart2'];
export const POOL = [...FIGURES, ...GEAR];

const BEST_AT = INTRO + RUN2 * SCENARIOS2.length; // 10.1
const OUTRO_AT = 11.4;
const frac = (x) => x - Math.floor(x);
const hash = (n) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const smoother = (u) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const BAND = TOTAL2 / SCENARIOS2.length;
const scenarioNo = (i) => Math.min(TOTAL2, 1 + Math.floor(BAND * i + hash(i + 7) * (BAND - 1)));

/** Deterministic pick of k items from list, seeded. */
function pick(list, k, seed) {
  const order = list.map((id, j) => [hash(seed * 31 + j * 7.3), id]).sort((a, b) => a[0] - b[0]);
  return order.slice(0, k).map((x) => x[1]);
}

/**
 * Orbits for scenario i. Staff run an inner ellipse round the table, equipment an
 * outer one; speeds in revolutions per second, alternating direction per lane.
 * Ellipses are centred on the table (long axis x).
 */
export function moversFor(i) {
  const s = SCENARIOS2[i];
  const out = [];
  const figs = pick(FIGURES, s.figures, i + 1);
  figs.forEach((id, j) => {
    const lane = j % 2;
    out.push({ id, a: 1.5 + 0.18 * lane + 0.06 * hash(i * 9 + j), b: 1.1 + 0.15 * lane, rev: (lane ? -1 : 1) * (1.1 + 0.9 * hash(i * 13 + j)), phase: j / figs.length + 0.11 * i });
  });
  const gear = pick(GEAR, s.gear, i + 101);
  gear.forEach((id, j) => {
    const lane = j % 2;
    out.push({ id, a: 2.25 + 0.3 * lane, b: 1.7 + 0.25 * lane, rev: (lane ? 1 : -1) * (0.8 + 0.6 * hash(i * 17 + j)), phase: j / gear.length + 0.07 * i });
  });
  return out;
}

export function state2(T) {
  const t = ((T % LOOP2) + LOOP2) % LOOP2;
  if (t < INTRO) return { phase: 'intro', index: -1, u: t / INTRO, counter: 0, scenarioNo: 0, done: [] };
  if (t < BEST_AT) {
    const k = (t - INTRO) / RUN2;
    const index = Math.min(SCENARIOS2.length - 1, Math.floor(k));
    const u = k - index;
    const counter = Math.round(BAND * (index + smoother(u / 0.9)));
    const done = [];
    for (let j = 0; j < index; j++) done.push(j);
    return { phase: 'run', index, u, counter, scenarioNo: scenarioNo(index), done };
  }
  const all = SCENARIOS2.map((_, j) => j);
  if (t < OUTRO_AT) return { phase: 'best', index: BEST2, u: (t - BEST_AT) / (OUTRO_AT - BEST_AT), counter: TOTAL2, scenarioNo: scenarioNo(BEST2), done: all };
  return { phase: 'outro', index: -1, u: (t - OUTRO_AT) / (LOOP2 - OUTRO_AT), counter: TOTAL2, scenarioNo: 0, done: all };
}

/**
 * Loading loop (the demo's "simulating" state): the swirl only, cycling the twelve
 * mover patterns back to back with no intro, end card or text. 12 × 0.8 s = 9.6 s;
 * the centre beat sheet runs two hero loops in that time, so the seam is clean.
 */
export const LOADING_LOOP = RUN2 * SCENARIOS2.length;
export const LOADING_SPEED = 20 / LOADING_LOOP;
export function loadingState(T) {
  const t = ((T % LOADING_LOOP) + LOADING_LOOP) % LOADING_LOOP;
  const k = t / RUN2;
  const index = Math.min(SCENARIOS2.length - 1, Math.floor(k));
  return { phase: 'run', index, u: k - index, counter: 0, scenarioNo: 0, done: [] };
}
