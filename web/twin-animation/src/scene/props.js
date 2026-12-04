import * as THREE from 'three';
import { addBox, addCylinder, addSphere, roundedBoxGeometry, makeTube } from '../core/geometry.js';
import { mesh, seg, haloPlane, contactShadow } from './detail.js';
import { createScreen } from './screens.js';
import { SCENE, TABLE, PAD_TOP, PROPS, INSTRUMENT } from '../config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rbox = (g, w, h, d, r, mat, x, y, z, opts = {}) =>
  mesh(g, roundedBoxGeometry(w, h, d, r, 2), mat, x, y, z, opts);

/** Five casters on a star base, radius r. Used by the IV pole, stool and monitor stand. */
function starBase(g, mats, r, legs = 5, y = 0.09) {
  for (let i = 0; i < legs; i++) {
    const a = (i / legs) * Math.PI * 2 + 0.3;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    seg(g, V(0, y, 0), V(x, y - 0.02, z), 0.028, 0.022, mats.metalMid, { segments: 6 });
    addCylinder(g, 0.035, 0.035, 0.03, mats.metalDark, x, y - 0.045, z, { segments: 8, castShadow: false });
    addCylinder(g, 0.032, 0.032, 0.03, mats.rubber, x, 0.032, z, { rotation: [Math.PI / 2, 0, a], segments: 10 });
  }
  addCylinder(g, 0.06, 0.07, 0.06, mats.metal, 0, y, 0, { segments: 14 });
}

export function buildProps(mats, world) {
  const props = new THREE.Group();
  props.name = 'props';
  const screens = [];

  props.add(buildTable(mats));
  props.add(buildLights(mats, world));
  props.add(buildVitals(mats, screens));
  props.add(buildWallMonitor(mats, screens));
  props.add(buildCart(mats, screens));
  props.add(buildIV(mats));
  props.add(buildMayo(mats));
  props.add(buildStool(mats));
  const instrument = buildInstrument(mats);
  props.add(instrument);

  // Contact shadows under every floor-standing prop.
  contactShadow(props, TABLE.x + 0.2, 0, 0, 1.6, 0.42);
  contactShadow(props, PROPS.cart.x, 0, PROPS.cart.z, 1.3, 0.55);
  contactShadow(props, PROPS.vitals.x, 0, PROPS.vitals.z, 0.75, 0.5);
  contactShadow(props, PROPS.iv.x, 0, PROPS.iv.z, 0.75, 0.5);
  contactShadow(props, PROPS.mayo.x + 0.05, 0, PROPS.mayo.z, 0.8, 0.45);
  contactShadow(props, PROPS.stool.x, 0, PROPS.stool.z, 0.7, 0.5);

  return { group: props, screens, instrument };
}

/* ------------------------------------------------------------------ table */
function buildTable(mats) {
  const g = new THREE.Group();
  g.name = 'orTable';
  g.position.set(TABLE.x, 0, TABLE.z);
  const L = TABLE.len;
  const Wd = TABLE.wid;
  const top = TABLE.topY;
  // Foot plate with four floor locks and a worn foot pedal.
  rbox(g, 0.95, 0.08, 0.56, 0.03, mats.plasticWhite, 0.25, 0.04, 0);
  for (const [x, z] of [[-0.18, -0.24], [-0.18, 0.24], [0.68, -0.24], [0.68, 0.24]]) {
    addCylinder(g, 0.045, 0.05, 0.03, mats.rubber, x, 0.015, z, { segments: 10 });
  }
  rbox(g, 0.16, 0.03, 0.1, 0.01, mats.metalMid, 0.62, 0.095, 0.2);
  addBox(g, 0.1, 0.005, 0.06, mats.metal, 0.62, 0.112, 0.2, { castShadow: false });
  // Column and bellows.
  rbox(g, 0.3, 0.6, 0.24, 0.04, mats.plasticWhite, 0.25, 0.39, 0);
  for (let i = 0; i < 4; i++) {
    rbox(g, 0.33, 0.025, 0.27, 0.01, mats.plasticGrey, 0.25, 0.16 + i * 0.12, 0, { castShadow: false });
  }
  // Top support, frame, and side accessory rails on standoffs.
  rbox(g, 0.8, 0.08, 0.44, 0.03, mats.metalMid, 0.15, top - 0.11, 0);
  rbox(g, L, 0.05, Wd - 0.04, 0.015, mats.metal, 0, top - 0.03, 0);
  for (const s of [-1, 1]) {
    addCylinder(g, 0.014, 0.014, L - 0.3, mats.metalLight, 0, top - 0.035, s * (Wd / 2 + 0.035), {
      rotation: [0, 0, Math.PI / 2], segments: 8,
    });
    for (const x of [-0.75, 0, 0.75]) {
      addBox(g, 0.03, 0.03, 0.05, mats.metalMid, x, top - 0.035, s * (Wd / 2 + 0.01), { castShadow: false });
    }
  }
  // Pad sections: head, torso, legs, with small gaps between.
  const sections = [[-L / 2, -L / 2 + 0.42], [-L / 2 + 0.44, 0.3], [0.32, L / 2]];
  for (const [a, b] of sections) {
    rbox(g, b - a, TABLE.padH, Wd, 0.03, mats.pad, (a + b) / 2, top + TABLE.padH / 2, 0);
  }
  // Arm board on the camera side with its own pad, swung out under the drape edge.
  const arm = new THREE.Group();
  arm.position.set(-0.42, top - 0.02, Wd / 2);
  arm.rotation.y = 0.12;
  g.add(arm);
  rbox(arm, 0.16, 0.035, 0.62, 0.012, mats.metal, 0, 0, 0.33);
  rbox(arm, 0.15, 0.045, 0.58, 0.02, mats.pad, 0, 0.04, 0.33);
  addCylinder(arm, 0.025, 0.025, 0.06, mats.metalMid, 0, -0.03, 0.04, { segments: 8 });
  // Patient's forearm on the board, taped IV site.
  mesh(arm, new THREE.CapsuleGeometry(0.035, 0.36, 4, 10), mats.skinTones[1], 0, 0.1, 0.36, { rotation: [Math.PI / 2, 0, 0] });
  addSphere(arm, 0.042, mats.skinTones[1], 0, 0.1, 0.6, [1, 0.7, 1.2]);
  addBox(arm, 0.06, 0.012, 0.05, mats.label, 0, 0.14, 0.46, { castShadow: false });
  // Two soft straps on the arm.
  addBox(arm, 0.17, 0.02, 0.04, mats.padSide, 0, 0.135, 0.24, { castShadow: false });
  g.userData.ivSite = V(-0.42 + 0.06, top + 0.12, Wd / 2 + 0.46);
  // Gel head ring under the patient's head.
  mesh(g, new THREE.TorusGeometry(0.1, 0.035, 8, 18), mats.plasticMint, -L / 2 + 0.2, PAD_TOP + 0.02, 0, {
    rotation: [Math.PI / 2, 0, 0],
  });
  // Ether screen: an arched bar clamped to both rails with a short drape over it.
  const ex = -0.6;
  const bar = [V(ex, top - 0.03, -Wd / 2 - 0.035), V(ex, 1.38, -0.32), V(ex, 1.48, 0), V(ex, 1.38, 0.32), V(ex, top - 0.03, Wd / 2 + 0.035)];
  g.add(makeTube(bar, 0.016, mats.metalLight, { segments: 24, radialSegments: 6 }));
  for (const s of [-1, 1]) addBox(g, 0.05, 0.06, 0.05, mats.metalMid, ex, top - 0.03, s * (Wd / 2 + 0.035));
  // A narrow drape lip over the bar only: the patient's head stays visible.
  g.add(makeTube(bar.slice(1, 4).map((v) => v.clone().add(V(0.012, -0.02, 0))), 0.03, mats.drapeDark, { segments: 16, radialSegments: 6 }));
  return g;
}

/* ------------------------------------------------------------- lights */
function lampHead(parent, mats, pos, tilt) {
  const head = new THREE.Group();
  head.position.copy(pos);
  head.rotation.set(tilt[0], 0, tilt[1]);
  parent.add(head);
  // Dome, rim, lens, centre handle with a sterile mint cover.
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.lampShell);
  dome.scale.set(1, 0.42, 1);
  dome.castShadow = true;
  head.add(dome);
  mesh(head, new THREE.TorusGeometry(0.335, 0.028, 6, 28), mats.lampRing, 0, 0, 0, { rotation: [Math.PI / 2, 0, 0] });
  const lens = mesh(head, new THREE.CircleGeometry(0.31, 28), mats.lampLens, 0, -0.005, 0, {
    rotation: [Math.PI / 2, 0, 0], castShadow: false,
  });
  lens.material = mats.lampLens;
  // Lens segments: a ring of LED cells reads as a surgical light, not a dish.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    mesh(head, new THREE.CircleGeometry(0.06, 12), mats.lampLensHot, Math.sin(a) * 0.19, -0.008, Math.cos(a) * 0.19, {
      rotation: [Math.PI / 2, 0, 0], castShadow: false,
    });
  }
  mesh(head, new THREE.CircleGeometry(0.06, 12), mats.lampLensHot, 0, -0.008, 0, { rotation: [Math.PI / 2, 0, 0], castShadow: false });
  addCylinder(head, 0.04, 0.05, 0.14, mats.plasticMint, 0, -0.08, 0, { segments: 12 });
  addSphere(head, 0.045, mats.plasticMint, 0, -0.155, 0, [1, 0.6, 1]);
  // Halo under the lens: radial-alpha card, never a flat quad.
  const halo = haloPlane(head, 0.95, 0.95, '255,236,190', 0.32, 0, -0.03, 0, { rotation: [Math.PI / 2, 0, 0] });
  head.userData.halo = halo;
  return head;
}

function buildLights(mats, world) {
  const g = new THREE.Group();
  g.name = 'surgicalLights';
  const { hz } = SCENE.slab;
  const wallZ = -hz + SCENE.wallT;
  const m = PROPS.lightMount;
  // Wall plate and a short standoff.
  rbox(g, 0.42, 0.42, 0.06, 0.02, mats.metalLight, m.x, m.y - 0.05, wallZ + 0.03);
  addCylinder(g, 0.07, 0.07, 0.24, mats.metal, m.x, m.y, wallZ + 0.16, { rotation: [Math.PI / 2, 0, 0], segments: 14 });
  const hub = V(m.x, m.y, wallZ + 0.3);
  addCylinder(g, 0.1, 0.1, 0.16, mats.metalMid, hub.x, hub.y, hub.z, { segments: 16 });
  // Shared first arm to an elbow, then one spring arm per lamp.
  const elbow = V(m.x - 0.05, m.y, -1.9);
  seg(g, hub, elbow, 0.05, 0.05, mats.metalLight, { segments: 10 });
  addCylinder(g, 0.085, 0.085, 0.18, mats.metalMid, elbow.x, elbow.y, elbow.z, { segments: 16 });
  const heads = [];
  for (const [p, tilt, k] of [
    [PROPS.lampA, [0.18, 0.12], 0],
    [PROPS.lampB, [-0.08, -0.2], 1],
  ]) {
    const top = V(p.x, m.y - 0.12 - k * 0.06, p.z);
    const knuckle = V((elbow.x + top.x) / 2, m.y - 0.05 - k * 0.05, (elbow.z + top.z) / 2);
    seg(g, V(elbow.x, elbow.y - 0.06 - k * 0.06, elbow.z), knuckle, 0.042, 0.042, mats.metalLight, { segments: 10 });
    addSphere(g, 0.06, mats.metalMid, knuckle.x, knuckle.y, knuckle.z);
    seg(g, knuckle, top, 0.038, 0.038, mats.metalLight, { segments: 10 });
    // Spring cover on the arm (a visible construction layer).
    seg(g, knuckle.clone().lerp(top, 0.2), knuckle.clone().lerp(top, 0.7), 0.05, 0.05, mats.plasticWhite, { segments: 10 });
    addSphere(g, 0.055, mats.metalMid, top.x, top.y, top.z);
    const yokeY = p.y + 0.2;
    seg(g, top, V(p.x, yokeY, p.z), 0.03, 0.03, mats.metal, { segments: 8 });
    addSphere(g, 0.05, mats.metalMid, p.x, yokeY, p.z);
    heads.push(lampHead(g, mats, V(p.x, p.y, p.z), tilt));
  }
  g.userData.heads = heads;
  world.lampHeads = heads;
  return g;
}

/* ------------------------------------------------------------ monitors */
export function monitorBody(g, mats, w, h, d, kind, screens, px) {
  rbox(g, w, h, d, 0.03, mats.bezel, 0, 0, 0);
  rbox(g, w + 0.02, h + 0.02, d * 0.5, 0.03, mats.bezelLight, 0, 0, -d * 0.35);
  const scr = createScreen(kind, w * 0.88, h * 0.8, px);
  scr.mesh.position.set(0, h * 0.04, d / 2 + 0.003);
  g.add(scr.mesh);
  screens.push(scr);
  return scr;
}

function buildVitals(mats, screens) {
  const p = PROPS.vitals;
  const g = new THREE.Group();
  g.name = 'vitalsMonitor';
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.yaw;
  starBase(g, mats, 0.28);
  addCylinder(g, 0.022, 0.022, p.screenY - 0.35, mats.metalLight, 0, (p.screenY - 0.35) / 2 + 0.1, 0, { segments: 10 });
  addCylinder(g, 0.04, 0.04, 0.06, mats.metalMid, 0, 1.0, 0, { segments: 12 });
  // A basket on the pole for the leads.
  rbox(g, 0.22, 0.12, 0.14, 0.02, mats.metalMid, 0, 0.9, 0.09);
  const head = new THREE.Group();
  head.position.set(0, p.screenY, 0.04);
  head.rotation.x = -0.12;
  g.add(head);
  rbox(head, 0.1, 0.14, 0.08, 0.02, mats.metalMid, 0, -0.25, -0.06);
  monitorBody(head, mats, 0.66, 0.46, 0.12, 'vitals', screens, 320);
  // Handle, alarm LED, knob row.
  seg(head, V(-0.2, 0.24, -0.02), V(0.2, 0.24, -0.02), 0.016, 0.016, mats.metalLight, { segments: 6 });
  addBox(head, 0.06, 0.025, 0.02, mats.ledRed, 0.26, 0.205, 0.061, { castShadow: false });
  for (let i = 0; i < 4; i++) {
    addCylinder(head, 0.014, 0.014, 0.02, mats.metalLight, -0.2 + i * 0.07, -0.205, 0.065, { rotation: [Math.PI / 2, 0, 0], segments: 8, castShadow: false });
  }
  // Lead cable looping down the pole.
  g.add(makeTube([V(0.1, p.screenY - 0.22, -0.02), V(0.12, 1.15, 0.0), V(0.05, 0.95, 0.06), V(0.02, 0.88, 0.1)], 0.012, mats.rubber, { segments: 20, radialSegments: 5 }));
  return g;
}

function buildWallMonitor(mats, screens) {
  const p = PROPS.wallMonitor;
  const { hz } = SCENE.slab;
  const g = new THREE.Group();
  g.name = 'wallMonitor';
  g.position.set(p.x, p.y, -hz + SCENE.wallT + 0.07);
  addBox(g, 0.3, 0.3, 0.06, mats.metalMid, 0, 0, -0.04);
  monitorBody(g, mats, p.w, p.h, 0.07, 'wall', screens, 512);
  addBox(g, 0.05, 0.02, 0.01, mats.ledGreen, p.w / 2 - 0.08, -p.h / 2 + 0.03, 0.038, { castShadow: false });
  return g;
}

/* ------------------------------------------------------- anaesthesia cart */
export function buildCart(mats, screens) {
  const p = PROPS.cart;
  const g = new THREE.Group();
  g.name = 'anesthesiaCart';
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.yaw;
  const w = 0.82;
  const d = 0.56;
  const h = 0.98;
  for (const [x, z] of [[-w / 2 + 0.08, -d / 2 + 0.08], [w / 2 - 0.08, -d / 2 + 0.08], [-w / 2 + 0.08, d / 2 - 0.08], [w / 2 - 0.08, d / 2 - 0.08]]) {
    addCylinder(g, 0.04, 0.04, 0.04, mats.rubber, x, 0.045, z, { rotation: [Math.PI / 2, 0, 0], segments: 10 });
    addBox(g, 0.05, 0.06, 0.05, mats.metalDark, x, 0.1, z, { castShadow: false });
  }
  rbox(g, w, h - 0.12, d, 0.03, mats.plasticWhite, 0, 0.13 + (h - 0.12) / 2, 0);
  // Five drawers with handles and colour-coded label strips.
  const labels = [mats.plasticMint, mats.accentOrange, mats.plasticTeal, mats.plasticMint, mats.plasticGrey];
  const dh = (h - 0.2) / 5;
  for (let i = 0; i < 5; i++) {
    const y = 0.18 + dh * (i + 0.5);
    rbox(g, w - 0.08, dh - 0.03, 0.02, 0.008, mats.plasticGrey, 0, y, d / 2 + 0.005);
    addBox(g, 0.28, 0.025, 0.03, mats.metal, 0, y + 0.02, d / 2 + 0.02);
    addBox(g, 0.09, 0.03, 0.01, labels[i], -w / 2 + 0.13, y + 0.01, d / 2 + 0.018, { castShadow: false });
  }
  // Work top with a raised lip, syringe tray, and a side rail with a sharps bin.
  rbox(g, w + 0.06, 0.04, d + 0.06, 0.012, mats.plasticTeal, 0, h + 0.02, 0);
  addBox(g, w + 0.06, 0.05, 0.02, mats.plasticTealDeep, 0, h + 0.06, -d / 2 - 0.02, { castShadow: false });
  rbox(g, 0.3, 0.04, 0.2, 0.01, mats.plasticWhite, 0.18, h + 0.06, 0.1);
  for (let i = 0; i < 4; i++) {
    addCylinder(g, 0.012, 0.012, 0.16, i % 2 ? mats.label : mats.ivBag, 0.1 + i * 0.05, h + 0.09, 0.1, { rotation: [Math.PI / 2, 0, 0], segments: 8, castShadow: false });
    addBox(g, 0.02, 0.012, 0.02, i === 1 ? mats.accentOrange : mats.plasticMint, 0.1 + i * 0.05, h + 0.09, 0.19, { castShadow: false });
  }
  seg(g, V(w / 2 + 0.04, 0.75, -0.2), V(w / 2 + 0.04, 0.75, 0.2), 0.012, 0.012, mats.metalLight, { segments: 6 });
  rbox(g, 0.12, 0.2, 0.16, 0.02, mats.accentRed, w / 2 + 0.1, 0.62, 0.05);
  addBox(g, 0.1, 0.03, 0.12, mats.plasticWhite, w / 2 + 0.1, 0.735, 0.05, { castShadow: false });
  // Two gas cylinders strapped to the back.
  for (const x of [-0.18, 0.12]) {
    addCylinder(g, 0.07, 0.07, 0.72, x < 0 ? mats.plasticMint : mats.plasticWhite, x, 0.5, -d / 2 - 0.08, { segments: 14 });
    addSphere(g, 0.07, x < 0 ? mats.plasticMint : mats.plasticWhite, x, 0.86, -d / 2 - 0.08, [1, 0.6, 1]);
    addCylinder(g, 0.025, 0.025, 0.08, mats.metal, x, 0.92, -d / 2 - 0.08, { segments: 8 });
  }
  addBox(g, 0.5, 0.04, 0.02, mats.metalDark, -0.03, 0.62, -d / 2 - 0.16, { castShadow: false });
  // Monitor on a post on the work top.
  addCylinder(g, 0.025, 0.025, 0.32, mats.metalLight, -0.2, h + 0.2, -0.12, { segments: 10 });
  const mon = new THREE.Group();
  mon.position.set(-0.2, h + 0.48, -0.08);
  mon.rotation.set(-0.1, 0, 0);
  g.add(mon);
  monitorBody(mon, mats, 0.42, 0.3, 0.09, 'cart', screens, 256);
  // Breathing bag on a hook: the anaesthetist's working prop.
  addSphere(g, 0.09, mats.plasticTealDeep, w / 2 - 0.05, h + 0.12, 0.28, [0.8, 1.1, 0.8]);
  seg(g, V(w / 2 - 0.05, h + 0.22, 0.28), V(w / 2 - 0.05, h + 0.34, 0.2), 0.015, 0.015, mats.tube, { segments: 6 });
  return g;
}

/* ---------------------------------------------------------------- IV pole */
function buildIV(mats) {
  const p = PROPS.iv;
  const g = new THREE.Group();
  g.name = 'ivPole';
  g.position.set(p.x, 0, p.z);
  starBase(g, mats, 0.3);
  addCylinder(g, 0.018, 0.018, 1.9, mats.metalLight, 0, 1.05, 0, { segments: 10 });
  addCylinder(g, 0.035, 0.035, 0.06, mats.metalMid, 0, 1.15, 0, { segments: 10 });
  // Hook cross at the top.
  for (const a of [0, Math.PI / 2]) {
    seg(g, V(-Math.cos(a) * 0.14, 1.98, -Math.sin(a) * 0.14), V(Math.cos(a) * 0.14, 1.98, Math.sin(a) * 0.14), 0.01, 0.01, mats.metalLight, { segments: 6 });
  }
  // Half-full bag: shell, fluid band, port, drip chamber.
  const bag = new THREE.Group();
  bag.position.set(0.12, 1.82, 0);
  g.add(bag);
  addBox(bag, 0.006, 0.05, 0.006, mats.metalLight, 0, 0.13, 0, { castShadow: false });
  rbox(bag, 0.16, 0.24, 0.05, 0.02, mats.ivBag, 0, 0, 0);
  rbox(bag, 0.15, 0.11, 0.054, 0.015, mats.ivFluid, 0, -0.06, 0);
  addBox(bag, 0.1, 0.03, 0.056, mats.label, 0, 0.06, 0, { castShadow: false });
  addCylinder(bag, 0.012, 0.012, 0.05, mats.tube, 0, -0.145, 0, { segments: 8 });
  addCylinder(bag, 0.022, 0.022, 0.07, mats.ivBag, 0, -0.205, 0, { segments: 10 });
  return g;
}

/* ------------------------------------------------------------- Mayo stand */
function buildMayo(mats) {
  const p = PROPS.mayo;
  const g = new THREE.Group();
  g.name = 'mayoTray';
  g.position.set(p.x, 0, p.z);
  // U base: two runners, a cross bar at the post end, three casters.
  for (const s of [-1, 1]) {
    addBox(g, 0.5, 0.04, 0.04, mats.metalMid, 0.0, 0.08, s * 0.2);
    addCylinder(g, 0.03, 0.03, 0.03, mats.rubber, -0.22, 0.03, s * 0.2, { rotation: [Math.PI / 2, 0, 0], segments: 10 });
  }
  addBox(g, 0.04, 0.04, 0.44, mats.metalMid, 0.23, 0.08, 0);
  addCylinder(g, 0.03, 0.03, 0.03, mats.rubber, 0.23, 0.03, 0, { rotation: [Math.PI / 2, 0, 0], segments: 10 });
  // Post, height collar and arm to the tray.
  addCylinder(g, 0.025, 0.025, p.trayY - 0.12, mats.metalLight, 0.23, (p.trayY - 0.12) / 2 + 0.1, 0, { segments: 10 });
  addCylinder(g, 0.04, 0.04, 0.07, mats.metalMid, 0.23, 0.62, 0, { segments: 10 });
  addBox(g, 0.08, 0.03, 0.06, mats.metalMid, 0.21, p.trayY - 0.04, 0);
  // Tray, rim, sterile towel and the instrument row.
  rbox(g, 0.5, 0.02, 0.36, 0.006, mats.metal, 0, p.trayY - 0.01, 0);
  for (const s of [-1, 1]) {
    addBox(g, 0.5, 0.03, 0.012, mats.metal, 0, p.trayY + 0.01, s * 0.18, { castShadow: false });
    addBox(g, 0.012, 0.03, 0.36, mats.metal, s * 0.25, p.trayY + 0.01, 0, { castShadow: false });
  }
  rbox(g, 0.46, 0.008, 0.32, 0.004, mats.towel, 0, p.trayY + 0.006, 0, { castShadow: false });
  const tools = [[-0.17, 0.15], [-0.1, 0.17], [-0.03, 0.14], [0.11, 0.16], [0.18, 0.12]];
  for (const [x, len] of tools) {
    addBox(g, 0.018, 0.01, len, mats.metalLight, x, p.trayY + 0.016, 0.02, { castShadow: false });
    mesh(g, new THREE.TorusGeometry(0.016, 0.005, 4, 8), mats.metalLight, x, p.trayY + 0.016, 0.02 + len / 2 + 0.012, {
      rotation: [Math.PI / 2, 0, 0], castShadow: false,
    });
  }
  // A folded gauze pack and a counted-sponge marker.
  rbox(g, 0.1, 0.02, 0.08, 0.006, mats.label, 0.16, p.trayY + 0.02, -0.12, { castShadow: false });
  addBox(g, 0.03, 0.022, 0.03, mats.accentOrange, 0.09, p.trayY + 0.02, -0.12, { castShadow: false });
  return g;
}

/* ------------------------------------------------------------------ stool */
function buildStool(mats) {
  const p = PROPS.stool;
  const g = new THREE.Group();
  g.name = 'stool';
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.yaw;
  starBase(g, mats, 0.27);
  addCylinder(g, 0.035, 0.035, 0.24, mats.metalDark, 0, 0.24, 0, { segments: 12 });
  addCylinder(g, 0.024, 0.024, 0.18, mats.metalLight, 0, 0.44, 0, { segments: 10 });
  mesh(g, new THREE.TorusGeometry(0.2, 0.013, 6, 20), mats.metalLight, 0, 0.32, 0, { rotation: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    seg(g, V(0, 0.32, 0), V(Math.sin(a) * 0.2, 0.32, Math.cos(a) * 0.2), 0.008, 0.008, mats.metalLight, { segments: 5 });
  }
  addCylinder(g, 0.2, 0.18, 0.05, mats.metalMid, 0, 0.54, 0, { segments: 22 });
  rbox(g, 0.42, 0.08, 0.42, 0.04, mats.plasticTeal, 0, 0.6, 0);
  addCylinder(g, 0.04, 0.04, 0.05, mats.metalDark, 0.08, 0.5, 0.0, { rotation: [0, 0, 0.6], segments: 8 });
  return g;
}

/* ------------------------------------------------------------- instrument */
function buildInstrument(mats) {
  // A ringed clamp, ~0.22 m. Origin at its centre; long axis on local +Z.
  const g = new THREE.Group();
  g.name = 'instrument';
  addBox(g, 0.016, 0.012, 0.15, mats.metalLight, 0, 0, 0.04, { castShadow: false });
  addBox(g, 0.01, 0.01, 0.05, mats.metalLight, 0, 0, 0.13, { castShadow: false });
  for (const s of [-1, 1]) {
    mesh(g, new THREE.TorusGeometry(0.02, 0.006, 4, 10), mats.metalLight, s * 0.018, 0, -0.055, {
      rotation: [Math.PI / 2, 0, 0], castShadow: false,
    });
  }
  addSphere(g, 0.01, mats.metalMid, 0, 0, 0.01, [1, 1, 1], { castShadow: false });
  g.scale.setScalar(1.4);
  g.position.set(...INSTRUMENT.trayPos);
  return g;
}
