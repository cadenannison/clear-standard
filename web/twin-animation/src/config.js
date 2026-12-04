/**
 * Scene constants for "Twin Theatre". Every number the scene reads lives here,
 * in metres and seconds, so DESIGN.md and the code can be checked against one
 * file. Everything that moves is a pure function of t in [0, LOOP).
 */

export const LOOP = 10.0;
export const TAU = Math.PI * 2;
/** Base angular frequency: any sin(k * W * t) with integer k is seamless. */
export const W = TAU / LOOP;

export const SCENE = {
  slab: { hx: 3.3, hz: 2.7, thick: 0.42 },
  wallH: 3.0,
  wallT: 0.16,
  tile: 0.825, // floor joint spacing
  joint: 0.085, // joint width (thinner rasterises to dots)
};

/** Camera knobs that differ from the skill's pixel invariants (calibrated). */
export const CAMERA_CFG = {
  fillX: 0.86,
  fillY: 0.88,
  subjectScale: 0.86, // camera-only pull back: paper margin for the title overlay
  targetY: 0.55,
};

export const TABLE = { x: 0, z: 0, len: 2.1, wid: 0.56, topY: 0.86, padH: 0.07 };
export const PAD_TOP = TABLE.topY + TABLE.padH; // 0.93

/** Staff marks. yaw is rotation.y; the rig faces +Z at yaw 0. */
export const CAST = {
  surgeonA: { x: -0.32, z: -0.70, yaw: 0.0, phase: 0.3 },
  surgeonB: { x: 0.50, z: -0.70, yaw: 0.12, phase: 1.7 },
  nurse: { x: 1.62, z: 0.36, yaw: -2.45, phase: 2.9 },
  anesthetist: { x: -1.52, z: -0.3, yaw: 1.22, phase: 4.1 },
};

export const PROPS = {
  mayo: { x: 1.76, z: -0.46, trayY: 1.02 },
  cart: { x: -2.5, z: -1.3, yaw: 0.55 },
  vitals: { x: -2.3, z: 0.8, yaw: 1.05, screenY: 1.55 },
  iv: { x: -1.32, z: 0.98 },
  stool: { x: 2.15, z: 1.55, yaw: 0.4 },
  wallMonitor: { x: 0.78, y: 1.9, w: 1.5, h: 0.86 },
  lightMount: { x: -0.1, y: 2.95 },
  lampA: { x: -0.38, y: 2.02, z: 0.08 },
  lampB: { x: 0.62, y: 2.12, z: -0.18 },
  scanner: { z: 1.85, y: 2.5 },
  door: { x: 2.45 },
  cabinet: { x: -2.42 },
  gasPanel: { x: -1.05 },
  clock: { z: -1.35 },
};

/** Instrument path anchors (world). */
export const INSTRUMENT = {
  trayPos: [1.70, PROPS.mayo.trayY + 0.024, -0.42],
  handoff: [1.07, 1.17, -0.27],
};

/** Beat table, absolute seconds. Monotonic per actor. */
export const TL = {
  pickReach: [0.75, 1.15], // nurse reaches to tray, grips at 1.15
  pass: [1.15, 2.2], // nurse carries instrument to the handoff point
  ownBtoB: [2.2, 2.45], // ownership blend nurse -> surgeon B
  bToField: [2.45, 3.1], // surgeon B brings it to the field
  nurseBack: [2.45, 3.2],
  glance: [2.0, 3.4], // surgeon A looks at the vitals monitor
  scannerOn: [3.35, 5.75],
  scan: [3.6, 5.6],
  restore: [7.0, 8.6],
  bOffer: [7.1, 7.7], // surgeon B offers it back
  nurseReach: [7.25, 7.7],
  ownBtoN: [7.7, 7.95],
  setDown: [7.95, 9.05], // nurse carries it to the tray and lets go
  nurseHome: [9.05, 9.8],
};

/** Scan plane: s = dot(p, n). n is the camera's screen-right, so the bar sweeps left -> right. */
export const SCAN = {
  n: [Math.SQRT1_2, 0, -Math.SQRT1_2],
  sMin: -4.5,
  sMax: 4.5,
  tagEase: 0.9, // metres past the anchor before a tag is fully open
};

/** Data tags: anchor (world), offset of the card above it, text lines. */
export const TAGS = [
  { id: 'fall', anchor: [-0.3, 1.27, 0.08], lift: [-0.1, 1.05, 0.55], lines: ['FALL RISK: LOW', 'score 1 / 5'] },
  { id: 'util', anchor: [0.78, 2.36, -2.5], lift: [0.1, 0.5, 0.75], lines: ['OR UTILIZATION 87%', 'turnover 18 min'] },
  { id: 'vitals', anchor: [-2.3, 1.36, 0.8], lift: [0.05, -0.62, 0.95], lines: ['HR 72  SpO2 98%', 'stable 42 min'] },
  { id: 'count', anchor: [1.76, 1.08, -0.46], lift: [0.55, 0.95, 0.55], lines: ['INSTRUMENTS 14/14', 'count verified'] },
  // Persistent product callout on the wall scanner (user request): visible all loop.
  { id: 'camera', anchor: [-3.06, 2.5, 1.85], lift: [1.3, 0.62, -0.62], lines: ['DAENTRA CAMERA', '3D clinic scanner'], always: true, light: true },
  { id: 'zone', anchor: [2.2, 0.03, 1.5], lift: [0.25, 1.15, 0.35], lines: ['STERILE FIELD OK', 'staff 4 · sync 0.4 s'] },
];

export const EXPORT = { w: 1600, h: 900 };

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
export const smoother = (t) => {
  const u = clamp(t, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};
export const win = (t, a, b) => clamp((t - a) / Math.max(1e-6, b - a), 0, 1);
export const easeOutBack = (u) => {
  const c = 1.9;
  const x = clamp(u, 0, 1) - 1;
  return 1 + (c + 1) * x * x * x + c * x * x;
};
/** Seamless periodic: integer k only. */
export const per = (k, t, ph = 0) => Math.sin(k * W * t + ph);
export const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const wrap = (t) => ((t % LOOP) + LOOP) % LOOP;

/** Flat deck. */
export function groundY() {
  return 0;
}
