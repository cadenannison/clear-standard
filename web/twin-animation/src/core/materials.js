import * as THREE from 'three';
import { C } from './palette.js';

/**
 * Every material samples a named palette entry from C. Nothing else.
 * The twin pass later attaches the shared scan clip planes to every material
 * registered here, so solids vanish behind the scan front.
 */
const std = (hex, opts = {}) =>
  new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0.0,
    flatShading: opts.flat ?? false,
    ...(opts.extra ?? {}),
  });

const basic = (hex, opts = {}) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), ...opts });

export function createMaterials() {
  const m = {
    // room
    slabEdge: std(C.grey4),
    floor: std(C.floor0, { roughness: 0.9 }),
    floorJoint: std(C.floor2),
    floorZone: std(C.floor1),
    floorStripe: std(C.mint3),
    wall: std(C.wall1, { roughness: 0.95 }),
    wallTop: std(C.wall2),
    wainscot: std(C.wall2),
    wallTrim: std(C.grey3),
    door: std(C.mint1),
    doorFrame: std(C.grey3),
    glass: std(C.mint0, { roughness: 0.2 }),
    // structure & equipment
    metal: std(C.metal1, { roughness: 0.45, metalness: 0.15 }),
    metalLight: std(C.metal0, { roughness: 0.45, metalness: 0.1 }),
    metalMid: std(C.metal2, { roughness: 0.5, metalness: 0.15 }),
    metalDark: std(C.metal4, { roughness: 0.55, metalness: 0.1 }),
    rubber: std(C.dark1),
    plasticWhite: std(C.wall0),
    plasticGrey: std(C.floor1),
    plasticMint: std(C.mint2),
    plasticTeal: std(C.mint5),
    plasticTealDeep: std(C.mint7),
    pad: std(C.mint8),
    padSide: std(C.mint9),
    drape: std(C.drape1, { roughness: 0.95 }),
    drapeDark: std(C.drape2, { roughness: 0.95 }),
    drapeLight: std(C.drape0, { roughness: 0.95 }),
    towel: std(C.mint1),
    bezel: std(C.dark0),
    bezelLight: std(C.grey6),
    label: std(C.wall0),
    accentRed: std(C.red1),
    accentOrange: std(C.orange),
    ivBag: std(C.cyan0, { roughness: 0.3 }),
    ivFluid: std(C.mint1, { roughness: 0.3 }),
    tube: std(C.wall0, { roughness: 0.3 }),
    lampShell: std(C.wall0, { roughness: 0.5 }),
    lampRing: std(C.metal1),
    scannerBody: std(C.wall0, { roughness: 0.5 }),
    // emissive surfaces (unlit, read straight through the post pass)
    lampLens: basic(C.warm1),
    lampLensHot: basic(C.warm0),
    scannerLens: basic(C.cyan3),
    ledRed: basic(C.red0),
    ledGreen: basic(C.pleth),
    clockFace: std(C.wall0),
    // cast
    skinTones: [std(C.skin0), std(C.skin1), std(C.skin2), std(C.skin3), std(C.skin4)],
    hair: [std(C.hair0), std(C.hair1), std(C.hair2), std(C.hair3)],
    cloth: {
      mint: std(C.mint3, { roughness: 0.95 }),
      mintLight: std(C.mint2, { roughness: 0.95 }),
      teal: std(C.mint5, { roughness: 0.95 }),
      tealDeep: std(C.mint7, { roughness: 0.95 }),
      navy: std(C.navy2, { roughness: 0.95 }),
      orange: std(C.orange, { roughness: 0.95 }),
      charcoal: std(C.dark1),
    },
    glove: std(C.mint0, { roughness: 0.5 }),
    mask: std(C.mint1, { roughness: 0.9 }),
    maskPale: std(C.wall1, { roughness: 0.9 }),
    shoe: std(C.wall0, { roughness: 0.6 }),
    eye: std(C.ink),
    mouth: std(C.skin3),
    bone: std(C.wall0),
    leather: std(C.mint8),
    steelDark: std(C.metal4),
    chrome: std(C.metal0),
    paperMat: std(C.wall0),
  };
  m.paper = m.paperMat;
  return m;
}

/** Collect every material object reachable from the registry (arrays + nested). */
export function allMaterials(mats) {
  const out = new Set();
  const walk = (v) => {
    if (!v) return;
    if (v.isMaterial) out.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(mats);
  return [...out];
}
