/**
 * Scenario timelapse: the beat sheet as pure data plus labState(t).
 * No three.js here, so node:test can check the loop and the counter.
 *
 *   intro 0.0–0.6 | 8 runs × 1.2 s, 0.6–10.2 | best 10.2–11.4 | outro 11.4–12.0
 *
 * All figures are illustrative. Copy never mentions days or clocks: the point is an
 * AI testing thousands of variations almost instantly.
 */
export const LAB_LOOP = 12;
/** Staff replay the hero beat sheet at this speed. 5 × 12 s = 6 hero loops: seamless. */
export const SPEED = 5;
export const TOTAL = 10000;
export const RUNTIME = '1.6 s';

const INTRO = 0.6;
const RUN = 1.2;
const BEST_AT = INTRO + RUN * 8; // 10.2
const OUTRO_AT = BEST_AT + 1.2; // 11.4

// Floor waypoints (x, z). Door on the back wall at x 2.45; table at the origin.
const P = {
  door: [2.45, -2.25],
  foot: [1.25, 0.55],
  head: [-1.1, 0.5],
  far: [0.1, -1.15],
  cart: [-2.05, -0.85],
  tray: [1.45, -0.05],
  near: [0.3, 1.45],
  nearR: [2.3, 0.95],
  corner: [-2.3, 1.75],
  back: [-0.35, -2.1],
};
const r = (...names) => names.map((n) => P[n]);

/**
 * routes: floor polylines walked back and forth by `agents` dots, `laps` per loop
 * (integer, so motion is seamless). heat: [x, z, radius, strength] floor hotspots.
 * focus: where the change is, for the highlight ring.
 */
export const SCENARIOS = [
  {
    id: 'nurse2', label: '+1 circulating nurse', result: '+12% on-time starts', tone: 'good',
    extras: ['nurse2'], hide: [], focus: [1.3, 1.15],
    routes: [{ path: r('door', 'nearR', 'foot'), agents: 3, laps: 24 }, { path: r('tray', 'foot', 'near'), agents: 2, laps: 30 }],
    heat: [[1.6, 0.9, 1.0, 0.8], [2.2, -1.5, 0.7, 0.4]],
  },
  {
    id: 'sarah', label: 'Sarah Chen (RN) leaves', result: '−$148K net / quarter', tone: 'bad',
    extras: [], hide: ['nurse', 'instrument'], focus: [1.62, 0.36],
    routes: [{ path: r('door', 'far', 'tray'), agents: 2, laps: 12 }, { path: r('cart', 'head'), agents: 1, laps: 12 }],
    heat: [[1.5, 0.2, 1.1, 1.0], [0.4, -1.2, 0.8, 0.7]],
  },
  {
    id: 'carm', label: 'Mobile C-arm in the room', result: '+9% ortho throughput', tone: 'good',
    extras: ['carm'], hide: [], focus: [-0.15, 1.5],
    routes: [{ path: r('door', 'far', 'head', 'near'), agents: 3, laps: 18 }, { path: r('tray', 'foot'), agents: 1, laps: 24 }],
    heat: [[-0.1, 1.3, 0.9, 0.7], [-1.2, 0.4, 0.6, 0.5]],
  },
  {
    id: 'supply', label: 'Supply cart at the bedside', result: '−3 min per case', tone: 'good',
    extras: ['supplyCart'], hide: [], focus: [0.95, 1.3],
    routes: [{ path: r('near', 'foot', 'tray'), agents: 3, laps: 30 }, { path: r('door', 'nearR'), agents: 1, laps: 12 }],
    heat: [[0.9, 1.0, 0.8, 0.9]],
  },
  {
    id: 'cart2', label: 'Second anesthesia cart', result: '+$41K cost · no gain', tone: 'bad',
    extras: ['cart2'], hide: [], focus: [-2.3, 1.75],
    routes: [{ path: r('corner', 'head', 'cart'), agents: 2, laps: 12 }, { path: r('door', 'far'), agents: 1, laps: 12 }],
    heat: [[-2.1, 1.3, 0.9, 0.6], [-1.9, -0.6, 0.8, 0.6]],
  },
  {
    id: 'vending', label: 'Lobby vending machine 🙃', result: 'No OR impact · +$310 / mo', tone: 'neutral',
    extras: ['vending'], hide: [], focus: [-0.35, -2.2],
    routes: [{ path: r('door', 'back'), agents: 2, laps: 12 }],
    heat: [[-0.35, -1.9, 0.7, 0.5]],
  },
  {
    id: 'tech', label: 'Turnover tech added', result: '+7% OR utilization', tone: 'good',
    extras: ['tech'], hide: [], focus: [-0.6, 1.3],
    routes: [{ path: r('door', 'nearR', 'near', 'head'), agents: 3, laps: 18 }, { path: r('cart', 'head'), agents: 1, laps: 24 }],
    heat: [[-0.5, 1.1, 0.9, 0.7], [1.8, 0.6, 0.7, 0.4]],
  },
  {
    id: 'par', label: 'Cameras retune supply par levels', result: '−$289K waste / 18 mo', tone: 'good',
    extras: [], hide: [], focus: [-2.05, -0.85],
    routes: [{ path: r('door', 'far', 'cart'), agents: 2, laps: 12 }, { path: r('cart', 'head', 'foot', 'tray'), agents: 2, laps: 18 }],
    heat: [[-2.0, -0.9, 0.8, 0.8], [0.2, -0.6, 0.9, 0.5]],
  },
];

/** The scenario the agent recommends at the end. */
export const BEST = 0;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoother = (t) => {
  const u = clamp01(t);
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const frac = (x) => x - Math.floor(x);
const hash = (n) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const BAND = TOTAL / SCENARIOS.length;
/** A plausible-looking scenario id drawn from the band the counter is racing through. */
const scenarioNo = (i) => Math.min(TOTAL, 1 + Math.floor(BAND * i + hash(i + 3) * (BAND - 1)));

export function labState(T) {
  const t = ((T % LAB_LOOP) + LAB_LOOP) % LAB_LOOP;
  if (t < INTRO) return { phase: 'intro', index: -1, u: t / INTRO, counter: 0, scenarioNo: 0 };
  if (t < BEST_AT) {
    const k = (t - INTRO) / RUN;
    const index = Math.min(SCENARIOS.length - 1, Math.floor(k));
    const u = k - index;
    // The counter sprints inside each run: the shown scenario is one sample of thousands.
    const counter = Math.round(BAND * (index + smoother(u / 0.85)));
    return { phase: 'run', index, u, counter, scenarioNo: scenarioNo(index) };
  }
  if (t < OUTRO_AT) return { phase: 'best', index: BEST, u: (t - BEST_AT) / (OUTRO_AT - BEST_AT), counter: TOTAL, scenarioNo: scenarioNo(BEST) };
  return { phase: 'outro', index: -1, u: (t - OUTRO_AT) / (LAB_LOOP - OUTRO_AT), counter: TOTAL, scenarioNo: 0 };
}
