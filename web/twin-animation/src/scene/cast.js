import * as THREE from 'three';
import { buildPerson, setPose } from './peopleModel-street.js';
import { mesh, contactShadow } from './detail.js';
import { addBox, addCylinder, roundedBoxGeometry, makeTube } from '../core/geometry.js';
import { CAST, TABLE, PAD_TOP } from '../config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Bouffant-free surgical cap: crown shell, band, two tie tails at the nape. */
function scrubCap(head, mat, tieMat) {
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.116, 20, 14, 0, Math.PI * 2, 0, 1.5), mat);
  shell.position.set(0, 0.128, -0.008);
  shell.scale.set(1.02, 1.0, 1.05);
  shell.castShadow = true;
  head.add(shell);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.119, 0.119, 0.034, 20, 1, true), mat);
  band.position.set(0, 0.14, -0.008);
  band.scale.set(1.02, 1, 1.05);
  head.add(band);
  for (const s of [-1, 1]) {
    addBox(head, 0.02, 0.075, 0.012, tieMat ?? mat, s * 0.018, 0.09, -0.125, { rotation: [0.25, 0, s * 0.3], castShadow: false });
  }
}

/** Surgical mask: a curved open band over nose and mouth, with ear ties. */
function surgicalMask(head, mat) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(0.118, 0.106, 0.09, 18, 1, true, -1.15, 2.3),
    mat
  );
  m.position.set(0, 0.058, 0.006);
  m.scale.set(1.0, 1.0, 1.1);
  m.castShadow = false;
  head.add(m);
  // Pleat lines, wide enough (>1.5 px) to survive the snap.
  addBox(head, 0.13, 0.008, 0.01, mat, 0, 0.078, 0.128, { castShadow: false });
  for (const s of [-1, 1]) {
    addBox(head, 0.008, 0.008, 0.1, mat, s * 0.103, 0.095, 0.03, { rotation: [0, s * 0.25, 0], castShadow: false });
    addBox(head, 0.008, 0.008, 0.1, mat, s * 0.1, 0.035, 0.03, { rotation: [0.25, s * 0.25, 0], castShadow: false });
  }
}

/** Loupes on the glasses frame: two short barrels. */
function loupes(head, mats) {
  for (const s of [-1, 1]) {
    addCylinder(head, 0.016, 0.019, 0.04, mats.metalDark, s * 0.04, 0.111, 0.13, { rotation: [Math.PI / 2 - 0.2, 0, 0], segments: 10, castShadow: false });
    addCylinder(head, 0.012, 0.012, 0.005, mats.glass, s * 0.04, 0.107, 0.15, { rotation: [Math.PI / 2 - 0.2, 0, 0], segments: 10, castShadow: false });
  }
}

export function staff(mats, spec) {
  const p = buildPerson(mats, {
    skin: spec.skin,
    hair: spec.hair,
    top: spec.top,
    bottom: spec.top,
    shoe: mats.shoe,
    glove: mats.glove,
    sleeve: 'short',
    topStyle: 'scrubs',
    hairStyle: 'buzz',
    glasses: spec.loupes,
  });
  scrubCap(p.joints.head, spec.cap, spec.tie);
  surgicalMask(p.joints.head, spec.mask);
  if (spec.loupes) loupes(p.joints.head, mats);
  // Name badge on the chest pocket: a scale cue and a story detail.
  addBox(p.joints.torso, 0.06, 0.04, 0.01, mats.label, -0.09, 0.33, 0.152, { castShadow: false });
  p.group.name = spec.name;
  return p;
}

/**
 * Four staff on fixed marks and the patient under a teal drape.
 * Returns actors with { group, joints, setPose, shadow, mark }.
 */
export function buildCast(mats, scene) {
  const c = mats.cloth;
  const specs = [
    { key: 'surgeonA', name: 'surgeonA', skin: mats.skinTones[1], hair: mats.hair[1], top: c.teal, cap: c.navy, mask: mats.mask, loupes: true },
    { key: 'surgeonB', name: 'surgeonB', skin: mats.skinTones[3], hair: mats.hair[0], top: c.mint, cap: c.mintLight, mask: mats.maskPale },
    { key: 'nurse', name: 'nurse', skin: mats.skinTones[2], hair: mats.hair[2], top: c.mintLight, cap: c.tealDeep, mask: mats.mask },
    { key: 'anesthetist', name: 'anesthetist', skin: mats.skinTones[4], hair: mats.hair[0], top: c.teal, cap: c.mintLight, tie: c.orange, mask: mats.maskPale },
  ];
  const actors = {};
  for (const s of specs) {
    const p = staff(mats, s);
    const shadow = contactShadow(scene, 0, 0, 0, 0.78, 0.6);
    shadow.name = `${s.key}-shadow`;
    const actor = { ...p, key: s.key, shadow, mark: CAST[s.key], setPose: (pose) => setPose(p, pose) };
    scene.add(p.group);
    actors[s.key] = actor;
  }
  actors.patient = buildPatient(mats, scene);
  return actors;
}

function buildPatient(mats, scene) {
  const p = buildPerson(mats, {
    skin: mats.skinTones[0],
    hair: mats.hair[3],
    top: mats.cloth.mintLight,
    bottom: mats.cloth.mintLight,
    sleeve: 'short',
    hairStyle: 'buzz',
  });
  scrubCap(p.joints.head, mats.maskPale);
  // Anaesthesia face mask with its connector.
  addCylinder(p.joints.head, 0.055, 0.036, 0.06, mats.plasticMint, 0, 0.07, 0.125, { rotation: [Math.PI / 2, 0, 0], segments: 14 });
  addCylinder(p.joints.head, 0.018, 0.018, 0.06, mats.plasticTealDeep, 0, 0.07, 0.17, { rotation: [Math.PI / 2, 0, 0], segments: 10 });
  setPose(p, {
    torso: [0, 0, 0], head: [-0.12, 0, 0],
    shoulderL: [0, 0, -0.07], shoulderR: [0, 0, 0.07],
    elbowL: [-0.05, 0, 0], elbowR: [-0.05, 0, 0],
    hipL: [0, 0, 0.02], hipR: [0, 0, -0.02],
    kneeL: [0.03, 0, 0], kneeR: [0.03, 0, 0],
    ankleL: [0.35, 0, 0], ankleR: [0.35, 0, 0],
  });
  // Lying supine: inner pitch puts the face up, outer yaw puts the head at -X.
  const holder = new THREE.Group();
  holder.name = 'patient';
  holder.position.set(0.74, PAD_TOP + 0.15, TABLE.z);
  holder.rotation.y = Math.PI / 2;
  p.group.rotation.x = -Math.PI / 2;
  holder.add(p.group);
  scene.add(holder);

  // Drape: torso cover, shin cover, foot tent, side and end hangs, field window.
  const drape = new THREE.Group();
  drape.name = 'drape';
  scene.add(drape);
  const rb = (w, h, d, r, mat, x, y, z) => mesh(drape, roundedBoxGeometry(w, h, d, r, 2), mat, x, y, z);
  rb(0.88, 0.3, 0.68, 0.08, mats.drape, -0.14, 1.11, 0);
  rb(0.42, 0.24, 0.64, 0.07, mats.drape, 0.5, 1.07, 0);
  rb(0.46, 0.36, 0.5, 0.12, mats.drape, 0.86, 1.1, 0);
  for (const s of [-1, 1]) {
    rb(1.72, 0.46, 0.03, 0.012, mats.drapeDark, 0.27, 0.86, s * 0.345);
  }
  rb(0.03, 0.42, 0.7, 0.012, mats.drapeDark, 1.125, 0.88, 0);
  // Surgical field window with a lighter frame and two small retractor blades.
  const fy = 1.262;
  for (const [w, d, x, z] of [[0.38, 0.04, 0.02, 0.13], [0.38, 0.04, 0.02, -0.13], [0.04, 0.22, -0.15, 0], [0.04, 0.22, 0.19, 0]]) {
    addBox(drape, w, 0.012, d, mats.drapeLight, x, fy, z, { castShadow: false });
  }
  addBox(drape, 0.3, 0.008, 0.22, mats.skinTones[2], 0.02, fy - 0.002, 0, { castShadow: false });
  addBox(drape, 0.12, 0.006, 0.05, mats.accentRed, 0.03, fy + 0.002, 0, { castShadow: false });
  for (const s of [-1, 1]) addBox(drape, 0.07, 0.03, 0.012, mats.metalLight, 0.03, fy + 0.012, s * 0.07, { castShadow: false });
  // Breathing circuit from the face mask down to the anaesthesia cart.
  drape.add(makeTube([V(-0.93, 1.25, 0.0), V(-1.05, 1.28, -0.12), V(-1.25, 1.18, -0.42), V(-1.8, 1.12, -0.95), V(-2.25, 1.14, -1.18)], 0.022, mats.plasticMint, { segments: 40, radialSegments: 6 }));
  return { ...p, key: 'patient', holder, drape, setPose: (pose) => setPose(p, pose) };
}
