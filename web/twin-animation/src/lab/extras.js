import * as THREE from 'three';
import { addBox, addCylinder, roundedBoxGeometry } from '../core/geometry.js';
import { mesh, seg } from '../scene/detail.js';
import { buildCart } from '../scene/props.js';
import { staff } from '../scene/cast.js';
import { setPose } from '../scene/peopleModel-street.js';
import { STAND, mixPose } from '../scene/poses.js';
import { per } from '../config.js';

/**
 * Props that only exist in some scenarios. They are built before createTwin so
 * they receive twin copies like everything else, then shown with pop(k), k in [0, 1]
 * (a scale pop, never an opacity fade). All authored from primitives.
 */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rbox = (g, w, h, d, r, mat, x, y, z, opts = {}) => mesh(g, roundedBoxGeometry(w, h, d, r, 2), mat, x, y, z, opts);
/** Yaw that turns the rig (faces +Z at 0) toward a floor point. */
const faceYaw = (x, z, tx = 0, tz = 0) => Math.atan2(tx - x, tz - z);

function place(g, x, z, yaw = 0) {
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  return g;
}

function buildCArm(mats) {
  const g = new THREE.Group();
  g.name = 'cArm';
  // Wheeled base and column.
  rbox(g, 0.62, 0.22, 0.9, 0.05, mats.plasticWhite, 0, 0.17, 0.1);
  for (const [x, z] of [[-0.24, -0.28], [0.24, -0.28], [-0.24, 0.48], [0.24, 0.48]]) {
    addCylinder(g, 0.055, 0.055, 0.05, mats.rubber, x, 0.055, z, { rotation: [0, 0, Math.PI / 2], segments: 10 });
  }
  rbox(g, 0.26, 0.95, 0.26, 0.04, mats.plasticWhite, 0, 0.75, 0.32);
  rbox(g, 0.32, 0.12, 0.3, 0.03, mats.plasticTeal, 0, 1.2, 0.32);
  // The C: a half torus standing in the YZ plane, opening toward the table (−Z).
  const c = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 28, Math.PI), mats.plasticWhite);
  c.rotation.set(0, Math.PI / 2, Math.PI / 2);
  c.position.set(0, 1.25, -0.18);
  c.castShadow = true;
  g.add(c);
  // Source (low) and detector (high) at the C's ends.
  rbox(g, 0.26, 0.2, 0.26, 0.04, mats.plasticTealDeep, 0, 0.72, -0.2);
  rbox(g, 0.36, 0.1, 0.36, 0.03, mats.bezel, 0, 1.78, -0.2);
  addBox(g, 0.1, 0.02, 0.02, mats.ledGreen, 0.12, 1.2, 0.48, { castShadow: false });
  return g;
}

function buildVending(mats) {
  const g = new THREE.Group();
  g.name = 'vendingMachine';
  const w = 0.82, h = 1.78, d = 0.62;
  rbox(g, w, h, d, 0.03, mats.plasticTealDeep, 0, h / 2, 0);
  // Glass front with three shelves of snacks in the accent colours.
  addBox(g, w * 0.66, h * 0.62, 0.02, mats.glass, -0.08, h * 0.6, d / 2 + 0.005, { castShadow: false });
  const snack = [mats.accentOrange, mats.accentRed, mats.plasticMint, mats.ivBag];
  for (let row = 0; row < 4; row++) {
    const y = h * 0.36 + row * 0.25;
    addBox(g, w * 0.62, 0.02, 0.04, mats.metal, -0.08, y - 0.06, d / 2 + 0.02, { castShadow: false });
    for (let i = 0; i < 4; i++) addBox(g, 0.09, 0.12, 0.04, snack[(row + i) % 4], -0.08 - 0.21 + i * 0.14, y + 0.02, d / 2 + 0.03, { castShadow: false });
  }
  // Keypad column, coin slot, pickup bin.
  addBox(g, 0.16, 0.36, 0.02, mats.bezel, w / 2 - 0.12, h * 0.62, d / 2 + 0.01, { castShadow: false });
  addBox(g, 0.1, 0.03, 0.02, mats.ledGreen, w / 2 - 0.12, h * 0.75, d / 2 + 0.02, { castShadow: false });
  addBox(g, w * 0.66, 0.16, 0.03, mats.bezel, -0.08, 0.22, d / 2 + 0.01, { castShadow: false });
  return g;
}

function buildSupplyCart(mats) {
  const g = new THREE.Group();
  g.name = 'supplyCart';
  const w = 0.7, d = 0.46;
  for (const [x, z] of [[-w / 2 + 0.05, -d / 2 + 0.05], [w / 2 - 0.05, -d / 2 + 0.05], [-w / 2 + 0.05, d / 2 - 0.05], [w / 2 - 0.05, d / 2 - 0.05]]) {
    addCylinder(g, 0.015, 0.015, 0.98, mats.metalLight, x, 0.55, z, { segments: 6 });
    addCylinder(g, 0.035, 0.035, 0.04, mats.rubber, x, 0.04, z, { rotation: [Math.PI / 2, 0, 0], segments: 10 });
  }
  const bins = [mats.plasticMint, mats.plasticTeal, mats.ivBag, mats.accentOrange];
  for (let s = 0; s < 3; s++) {
    const y = 0.22 + s * 0.34;
    addBox(g, w, 0.025, d, mats.metal, 0, y, 0);
    for (let i = 0; i < 3; i++) rbox(g, 0.19, 0.12, 0.34, 0.015, bins[(s + i) % 4], -0.22 + i * 0.22, y + 0.075, 0);
  }
  seg(g, V(-w / 2, 1.0, d / 2 + 0.06), V(w / 2, 1.0, d / 2 + 0.06), 0.014, 0.014, mats.metalLight, { segments: 6 });
  return g;
}

/** An extra staff member on a mark, breathing; pose is driven by update(tFast). */
function extraStaff(mats, spec, x, z) {
  const p = staff(mats, spec);
  place(p.group, x, z, faceYaw(x, z));
  const update = (t) => {
    const pose = mixPose(STAND, STAND, 0);
    const b = per(3, t, spec.phase);
    pose.torso = [0.06 + 0.015 * b, 0, 0];
    pose.head = [0.1 + 0.03 * per(2, t, spec.phase), 0.08 * per(1, t, spec.phase), 0];
    pose.shoulderL = [-0.35, 0, -0.12];
    pose.shoulderR = [-0.35 - 0.1 * per(5, t, spec.phase), 0, 0.12];
    pose.elbowL = [-0.9, 0, 0];
    pose.elbowR = [-0.9, 0, 0];
    setPose(p, pose);
  };
  return { group: p.group, person: p, update };
}

export function buildExtras(mats) {
  const group = new THREE.Group();
  group.name = 'labExtras';
  const screens = [];
  const c = mats.cloth;
  const items = {};
  const add = (id, obj, update = null) => {
    group.add(obj);
    obj.visible = false;
    const base = obj.scale.clone();
    items[id] = {
      group: obj,
      update,
      pop(k) {
        obj.visible = k > 0.01;
        if (obj.visible) obj.scale.copy(base).multiplyScalar(Math.max(0.001, k));
      },
    };
  };

  const n2 = extraStaff(mats, { name: 'nurse2', skin: mats.skinTones[0], hair: mats.hair[3], top: c.mintLight, cap: c.teal, mask: mats.mask, phase: 0.9 }, 1.3, 1.15);
  add('nurse2', n2.group, n2.update);
  const tech = extraStaff(mats, { name: 'tech', skin: mats.skinTones[3], hair: mats.hair[1], top: c.navy, cap: c.mintLight, mask: mats.maskPale, phase: 2.3 }, -0.6, 1.3);
  add('tech', tech.group, tech.update);
  add('carm', place(buildCArm(mats), -0.15, 1.55, 0));
  add('supplyCart', place(buildSupplyCart(mats), 0.95, 1.3, 0.2));
  const cart2 = buildCart(mats, screens);
  add('cart2', place(cart2, -2.3, 1.75, 1.9));
  add('vending', place(buildVending(mats), -0.35, -2.2, 0));
  return { group, items, screens };
}
