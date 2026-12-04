import * as THREE from 'three';
import { C } from '../core/palette.js';
import { SCENE, win, smoother, easeOutBack, clamp } from '../config.js';
import { LAB_LOOP, SCENARIOS } from './timeline.js';

/**
 * What the simulation "looks like" on the floor: agent dots racing along each
 * scenario's routes with short trails, a heatmap of where time is lost, and a
 * pulsing ring on the change being tested. Plain meshes outside the twin roots,
 * so they draw over the twin. Pure function of t.
 */
const TRAIL = 7; // trail beads behind each agent
const TRAIL_DT = 0.014; // seconds between beads
const MAX_AGENTS = 6;
const HEAT_STEP = 0.275;
const Y = 0.05;

function polyline(points) {
  const segs = [];
  let L = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const len = Math.hypot(bx - ax, bz - az);
    segs.push({ ax, az, bx, bz, len, at: L });
    L += len;
  }
  return { segs, L };
}

function pointAt(pl, d, out) {
  for (const s of pl.segs) {
    if (d <= s.at + s.len || s === pl.segs[pl.segs.length - 1]) {
      const u = clamp((d - s.at) / Math.max(1e-6, s.len), 0, 1);
      return out.set(s.ax + (s.bx - s.ax) * u, Y, s.az + (s.bz - s.az) * u);
    }
  }
  return out;
}

/** Window envelope of a scenario: pop in, hold, pop out. */
export function envelope(u) {
  return easeOutBack(win(u, 0, 0.16)) * (1 - smoother(win(u, 0.86, 1)));
}

export function createFlows(scene) {
  const routes = SCENARIOS.map((s) => s.routes.map((r) => ({ ...r, pl: polyline(r.path) })));

  // Agents + trails: one instanced bead mesh.
  const beadGeo = new THREE.SphereGeometry(0.095, 10, 8);
  const beadMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, MAX_AGENTS * (TRAIL + 1));
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beads.frustumCulled = false;
  beads.renderOrder = 5;
  const headCol = new THREE.Color(C.yellow);
  const trailCols = [C.cyan0, C.cyan1, C.cyan1, C.cyan2, C.cyan2, C.cyan3, C.cyan3].map((h) => new THREE.Color(h));
  for (let i = 0; i < beads.count; i++) beads.setColorAt(i, i % (TRAIL + 1) === 0 ? headCol : trailCols[(i % (TRAIL + 1)) - 1]);
  scene.add(beads);

  // Heatmap tiles over the floor.
  const { hx, hz } = SCENE.slab;
  const cells = [];
  for (let x = -hx + HEAT_STEP / 2; x < hx; x += HEAT_STEP) for (let z = -hz + HEAT_STEP / 2; z < hz; z += HEAT_STEP) cells.push([x, z]);
  const tileGeo = new THREE.PlaneGeometry(HEAT_STEP * 0.86, HEAT_STEP * 0.86).rotateX(-Math.PI / 2);
  const heat = new THREE.InstancedMesh(tileGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), cells.length);
  heat.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  heat.frustumCulled = false;
  heat.renderOrder = 3;
  scene.add(heat);
  const ramp = [C.cyan4, C.cyan3, C.yellow, C.orange, C.red0].map((h) => new THREE.Color(h));
  // Solid steps, no blending: in-between colours snap to muddy greys in the pixel pass.
  const rampAt = (v, out) => out.copy(ramp[Math.min(ramp.length - 1, Math.floor(clamp(v, 0, 0.999) * ramp.length))]);

  // Focus ring on the change.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 4, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.yellow) }));
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 5;
  scene.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.02, 4, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.cyan1) }));
  ring2.rotation.x = -Math.PI / 2;
  ring2.renderOrder = 5;
  scene.add(ring2);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);

  function update(t, state) {
    const active = state.index >= 0 && (state.phase === 'run' || state.phase === 'best');
    const k = active ? envelope(state.u) : 0;
    const s = active ? SCENARIOS[state.index] : null;

    // Agents.
    let n = 0;
    if (s && k > 0.01) {
      for (const r of routes[state.index]) {
        for (let a = 0; a < r.agents && n < MAX_AGENTS; a++, n++) {
          for (let j = 0; j <= TRAIL; j++) {
            const tt = t - j * TRAIL_DT;
            const ph = (r.laps * tt) / LAB_LOOP + a / r.agents;
            const f = ph - Math.floor(ph);
            const pp = f < 0.5 ? f * 2 : 2 - f * 2; // back and forth
            pointAt(r.pl, pp * r.pl.L, p);
            const size = k * (j === 0 ? 1 : 0.85 - j * 0.09);
            m4.compose(p, q, sc.setScalar(Math.max(0.001, size)));
            beads.setMatrixAt(n * (TRAIL + 1) + j, m4);
          }
        }
      }
    }
    for (let i = n * (TRAIL + 1); i < beads.count; i++) beads.setMatrixAt(i, hide);
    beads.instanceMatrix.needsUpdate = true;

    // Heat: builds over the run, so each scenario reads as a fresh simulation.
    const grow = s ? k * smoother(win(state.u, 0.04, 0.55)) : 0;
    cells.forEach(([x, z], i) => {
      let v = 0;
      if (grow > 0) for (const [cx, cz, rad, str] of s.heat) v += str * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (rad * rad));
      v *= grow;
      if (v < 0.16) return heat.setMatrixAt(i, hide);
      m4.makeTranslation(x, 0.035, z);
      heat.setMatrixAt(i, m4);
      heat.setColorAt(i, rampAt(v, col));
    });
    heat.instanceMatrix.needsUpdate = true;
    if (heat.instanceColor) heat.instanceColor.needsUpdate = true;

    // Focus ring: pulses outward twice per run.
    ring.visible = ring2.visible = !!s && k > 0.01;
    if (ring.visible) {
      const [fx, fz] = s.focus;
      const pulse = (state.u * 2) % 1;
      ring.position.set(fx, 0.06, fz);
      ring.scale.setScalar(Math.max(0.001, k * (0.9 + 0.1 * Math.sin(state.u * Math.PI * 4))));
      ring2.position.set(fx, 0.06, fz);
      ring2.scale.setScalar(Math.max(0.001, k * (0.6 + 0.9 * pulse)));
    }
  }

  return { update };
}
