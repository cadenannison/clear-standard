import * as THREE from 'three';
import { addBox, addCylinder, roundedBoxGeometry } from '../core/geometry.js';
import { mesh } from './detail.js';
import { SCENE, PROPS } from '../config.js';

/**
 * The slab, the floor and the two back walls of the cutaway operating room.
 * Camera-side walls (+X and +Z) are omitted: the room is the stage.
 */
export function buildRoom(mats) {
  const { hx, hz, thick } = SCENE.slab;
  const H = SCENE.wallH;
  const T = SCENE.wallT;
  const room = new THREE.Group();
  room.name = 'room';

  // Slab body and floor.
  // Floor parts share a group so an explore view can drop them when looking from below.
  const base = new THREE.Group();
  base.name = 'floorBase';
  room.add(base);
  const slab = addBox(base, hx * 2, thick, hz * 2, mats.slabEdge, 0, -thick / 2, 0, { castShadow: false });
  slab.name = 'slab';
  const floor = addBox(base, hx * 2, 0.01, hz * 2, mats.floor, 0, 0.005, 0, { castShadow: false });
  floor.name = 'floor';

  // Tile joints, 0.085 wide so they survive the palette snap.
  const tile = SCENE.tile;
  for (let x = -hx + tile; x < hx - 0.01; x += tile) {
    addBox(base, SCENE.joint, 0.004, hz * 2, mats.floorJoint, x, 0.011, 0, { castShadow: false });
  }
  for (let z = -hz + tile; z < hz - 0.01; z += tile) {
    addBox(base, hx * 2, 0.004, SCENE.joint, mats.floorJoint, 0, 0.012, z, { castShadow: false });
  }

  // Sterile-field floor marking: a mint tape rectangle around the table.
  const zone = { w: 4.4, d: 3.0 };
  for (const [w, d, x, z] of [
    [zone.w, 0.09, 0, zone.d / 2],
    [zone.w, 0.09, 0, -zone.d / 2],
    [0.09, zone.d, zone.w / 2, 0],
    [0.09, zone.d, -zone.w / 2, 0],
  ]) {
    addBox(base, w, 0.006, d, mats.floorStripe, x, 0.014, z, { castShadow: false });
  }

  // Back wall (along X at -Z) and left wall (along Z at -X). Each wall and what hangs
  // on it share a group, so an explore view can drop a wall that faces the camera.
  const back = new THREE.Group();
  back.name = 'wallBack';
  const left = new THREE.Group();
  left.name = 'wallLeft';
  room.add(back, left);
  const backZ = -hz + T / 2;
  const leftX = -hx + T / 2;
  addBox(back, hx * 2, H, T, mats.wall, 0, H / 2, backZ);
  addBox(left, T, H, hz * 2 - T, mats.wall, leftX, H / 2, T / 2);
  // Wall caps read as thickness from 33 degrees.
  addBox(back, hx * 2, 0.04, T + 0.02, mats.wallTop, 0, H + 0.02, backZ, { castShadow: false });
  addBox(left, T + 0.02, 0.04, hz * 2 - T, mats.wallTop, leftX, H + 0.02, T / 2, { castShadow: false });

  // Wainscot, chair rail and skirting on both walls.
  const fz = -hz + T + 0.012;
  const fx = -hx + T + 0.012;
  addBox(back, hx * 2 - T, 1.0, 0.024, mats.wainscot, T / 2, 0.5, fz, { castShadow: false });
  addBox(left, 0.024, 1.0, hz * 2 - T, mats.wainscot, fx, 0.5, T / 2, { castShadow: false });
  addBox(back, hx * 2 - T, 0.05, 0.05, mats.wallTrim, T / 2, 1.02, fz + 0.01, { castShadow: false });
  addBox(left, 0.05, 0.05, hz * 2 - T, mats.wallTrim, fx + 0.01, 1.02, T / 2, { castShadow: false });
  addBox(back, hx * 2 - T, 0.12, 0.04, mats.wallTrim, T / 2, 0.06, fz + 0.008, { castShadow: false });
  addBox(left, 0.04, 0.12, hz * 2 - T, mats.wallTrim, fx + 0.008, 0.06, T / 2, { castShadow: false });

  buildDoor(back, mats, PROPS.door.x, fz);
  buildCabinet(back, mats, PROPS.cabinet.x, fz);
  buildGasPanel(back, mats, PROPS.gasPanel.x, fz);
  buildClock(left, mats, fx, PROPS.clock.z);
  buildScanner(left, mats, fx);
  return room;
}

/** Double-swing door on the left wall: frame, two leaves, portholes, push plates. */
function buildDoor(room, mats, xc, fz) {
  const g = new THREE.Group();
  g.name = 'door';
  g.position.set(xc, 0, fz);
  g.rotation.y = -Math.PI / 2; // local +X (door front) -> world +Z
  room.add(g);
  const w = 1.3;
  const h = 2.2;
  addBox(g, 0.06, h + 0.08, 0.08, mats.doorFrame, 0.02, (h + 0.08) / 2, -w / 2 - 0.04);
  addBox(g, 0.06, h + 0.08, 0.08, mats.doorFrame, 0.02, (h + 0.08) / 2, w / 2 + 0.04);
  addBox(g, 0.06, 0.08, w + 0.16, mats.doorFrame, 0.02, h + 0.04, 0);
  for (const s of [-1, 1]) {
    const leafZ = s * (w / 4);
    addBox(g, 0.05, h - 0.02, w / 2 - 0.02, mats.door, 0.03, h / 2, leafZ);
    // Porthole: frame ring and dark glass.
    mesh(g, new THREE.TorusGeometry(0.13, 0.025, 6, 18), mats.doorFrame, 0.06, 1.55, leafZ, {
      rotation: [0, Math.PI / 2, 0], castShadow: false,
    });
    mesh(g, new THREE.CircleGeometry(0.12, 18), mats.bezelLight, 0.057, 1.55, leafZ, {
      rotation: [0, Math.PI / 2, 0], castShadow: false,
    });
    addBox(g, 0.012, 0.03, 0.12, mats.glass, 0.064, 1.6, leafZ - 0.02, { rotation: [0.6, 0, 0], castShadow: false });
    // Push plate and kick plate.
    addBox(g, 0.012, 0.3, 0.1, mats.metal, 0.06, 1.12, leafZ - s * 0.2, { castShadow: false });
    addBox(g, 0.012, 0.25, w / 2 - 0.08, mats.metalMid, 0.06, 0.16, leafZ, { castShadow: false });
  }
  // "In use" lamp above the door: a red lens, a pop of colour.
  addBox(g, 0.06, 0.12, 0.36, mats.bezel, 0.04, h + 0.26, 0);
  addBox(g, 0.02, 0.08, 0.30, mats.ledRed, 0.075, h + 0.26, 0, { castShadow: false });
}

/** Wall cabinet with framed glass doors, shelves and supplies behind them. */
function buildCabinet(room, mats, xc, fz) {
  const g = new THREE.Group();
  g.name = 'cabinet';
  g.position.set(xc, 1.25, fz);
  room.add(g);
  const w = 1.5;
  const h = 1.15;
  const d = 0.36;
  addBox(g, w, h, 0.03, mats.plasticGrey, 0, h / 2, 0.015);
  addBox(g, 0.04, h, d, mats.plasticWhite, -w / 2 + 0.02, h / 2, d / 2);
  addBox(g, 0.04, h, d, mats.plasticWhite, w / 2 - 0.02, h / 2, d / 2);
  addBox(g, w, 0.04, d, mats.plasticWhite, 0, h - 0.02, d / 2);
  addBox(g, w, 0.04, d, mats.plasticWhite, 0, 0.02, d / 2);
  const colours = [mats.plasticMint, mats.plasticWhite, mats.plasticTeal, mats.label, mats.plasticMint];
  for (let r = 0; r < 3; r++) {
    const y = 0.04 + r * 0.37;
    addBox(g, w - 0.08, 0.025, d - 0.04, mats.plasticWhite, 0, y + 0.012, d / 2, { castShadow: false });
    for (let i = 0; i < 6; i++) {
      const bw = 0.16 + ((i * 7 + r * 3) % 4) * 0.025;
      const bh = 0.16 + ((i * 5 + r) % 3) * 0.05;
      const x = -w / 2 + 0.14 + i * 0.22;
      addBox(g, bw, bh, 0.2, colours[(i + r) % colours.length], x, y + 0.025 + bh / 2, 0.15);
    }
  }
  // Glass doors: frames plus two reflection streaks, not a tinted sheet.
  for (const s of [-1, 1]) {
    const cx = s * w / 4;
    addBox(g, 0.035, h - 0.06, 0.03, mats.metal, cx - w / 4 + 0.03, h / 2, d + 0.01, { castShadow: false });
    addBox(g, 0.035, h - 0.06, 0.03, mats.metal, cx + w / 4 - 0.03, h / 2, d + 0.01, { castShadow: false });
    addBox(g, w / 2 - 0.04, 0.035, 0.03, mats.metal, cx, h - 0.05, d + 0.01, { castShadow: false });
    addBox(g, w / 2 - 0.04, 0.035, 0.03, mats.metal, cx, 0.05, d + 0.01, { castShadow: false });
    addBox(g, 0.05, 0.42, 0.01, mats.glass, cx - 0.08, h * 0.6, d + 0.02, { rotation: [0, 0, 0.5], castShadow: false });
    addBox(g, 0.025, 0.3, 0.01, mats.glass, cx + 0.06, h * 0.55, d + 0.02, { rotation: [0, 0, 0.5], castShadow: false });
    addBox(g, 0.02, 0.12, 0.03, mats.metalDark, cx - s * 0.05, h * 0.45, d + 0.035, { castShadow: false });
  }
  // A label strip on top.
  addBox(g, 0.5, 0.08, 0.01, mats.label, 0, h + 0.07, 0.03, { castShadow: false });
}

/** Medical gas outlet panel beside the anaesthesia station. */
function buildGasPanel(room, mats, xc, fz) {
  const g = new THREE.Group();
  g.name = 'gasPanel';
  g.position.set(xc, 1.35, fz);
  room.add(g);
  addBox(g, 0.78, 0.36, 0.04, mats.metalLight, 0, 0, 0.02);
  addBox(g, 0.82, 0.04, 0.05, mats.metalMid, 0, 0.2, 0.025, { castShadow: false });
  const tints = [mats.plasticMint, mats.plasticGrey, mats.accentOrange, mats.plasticTeal];
  for (let i = 0; i < 4; i++) {
    const x = -0.27 + i * 0.18;
    addCylinder(g, 0.05, 0.05, 0.03, mats.metal, x, -0.02, 0.05, { rotation: [Math.PI / 2, 0, 0], segments: 14 });
    addCylinder(g, 0.022, 0.022, 0.03, mats.metalDark, x, -0.02, 0.068, { rotation: [Math.PI / 2, 0, 0], segments: 10, castShadow: false });
    addBox(g, 0.12, 0.05, 0.01, tints[i], x, 0.11, 0.045, { castShadow: false });
  }
}

/** A plain wall clock: rim, face, two hands. A scale cue, not a timer. */
function buildClock(room, mats, fx, zc) {
  const g = new THREE.Group();
  g.name = 'clock';
  g.position.set(fx + 0.03, 2.3, zc);
  g.rotation.y = Math.PI / 2; // face +X off the left wall
  room.add(g);
  mesh(g, new THREE.CylinderGeometry(0.24, 0.24, 0.05, 24), mats.metalMid, 0, 0, 0, { rotation: [Math.PI / 2, 0, 0] });
  mesh(g, new THREE.CylinderGeometry(0.21, 0.21, 0.02, 24), mats.clockFace, 0, 0, 0.022, { rotation: [Math.PI / 2, 0, 0], castShadow: false });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addBox(g, 0.022, i % 3 === 0 ? 0.05 : 0.03, 0.01, mats.bezel, Math.sin(a) * 0.17, Math.cos(a) * 0.17, 0.035, {
      rotation: [0, 0, -a], castShadow: false,
    });
  }
  addBox(g, 0.024, 0.13, 0.01, mats.bezel, 0.03, 0.055, 0.04, { rotation: [0, 0, -0.5], castShadow: false });
  addBox(g, 0.016, 0.17, 0.01, mats.bezel, -0.07, -0.02, 0.042, { rotation: [0, 0, 1.85], castShadow: false });
  addCylinder(g, 0.018, 0.018, 0.02, mats.accentRed, 0, 0, 0.045, { rotation: [Math.PI / 2, 0, 0], castShadow: false });
}

/** The room scanner: wall bracket, puck housing, lens ring, cyan lens, status LED. */
function buildScanner(room, mats, fx) {
  const g = new THREE.Group();
  g.name = 'roomScanner';
  g.position.set(fx, PROPS.scanner.y, PROPS.scanner.z);
  room.add(g);
  addBox(g, 0.03, 0.34, 0.26, mats.metalMid, 0.015, 0, 0);
  addBox(g, 0.16, 0.05, 0.06, mats.metal, 0.09, 0.07, 0);
  const head = new THREE.Group();
  head.position.set(0.2, 0.02, 0);
  head.rotation.z = -0.25;
  g.add(head);
  mesh(head, roundedBoxGeometry(0.2, 0.16, 0.24, 0.05), mats.scannerBody, 0, 0, 0);
  mesh(head, new THREE.TorusGeometry(0.06, 0.016, 6, 16), mats.metalDark, 0.1, 0, 0, { rotation: [0, Math.PI / 2, 0], castShadow: false });
  const lens = mesh(head, new THREE.CircleGeometry(0.055, 16), mats.scannerLens, 0.105, 0, 0, {
    rotation: [0, Math.PI / 2, 0], castShadow: false,
  });
  lens.name = 'scannerLens';
  addBox(head, 0.01, 0.02, 0.02, mats.ledGreen, 0.1, 0.055, 0.08, { castShadow: false });
  g.userData.lens = lens;
  g.userData.head = head;
}
