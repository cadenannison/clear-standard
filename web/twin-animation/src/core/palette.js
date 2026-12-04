/**
 * 64-colour sRGB palette for the operating-room twin. The post pass snaps every
 * pixel to one of these; the shader declares vec3[64], so keep the length at 64.
 * Named entries in C are what materials.js samples; no other colour literal
 * may appear in a material.
 */
export const C = {
  // paper, plaster, floor greys (12)
  paper: '#ffffff', wall0: '#f7f8f6', wall1: '#eef0ee', wall2: '#e4e8e6',
  floor0: '#d8dddb', floor1: '#ccd2d0', floor2: '#bcc3c1', grey3: '#a9b1af',
  grey4: '#949d9b', grey5: '#7e8886', grey6: '#687270', grey7: '#535c5b',
  // deep neutrals, never pure black (4)
  dark0: '#3f4748', dark1: '#2e3537', dark2: '#1f2527', ink: '#151a1c',
  // mint / teal scrub ramp (10)
  mint0: '#e3f5ef', mint1: '#c6ebe0', mint2: '#a6dfcf', mint3: '#86d1bd',
  mint4: '#69c1ab', mint5: '#52ad98', mint6: '#419883', mint7: '#33826f',
  mint8: '#286b5c', mint9: '#1e5449',
  // deep drape teal (4)
  drape0: '#2f8f8a', drape1: '#237873', drape2: '#1a615e', drape3: '#134b4a',
  // skin (6)
  skin0: '#f4d5b8', skin1: '#e8bf9c', skin2: '#d9a77f', skin3: '#c48d64',
  skin4: '#a8714b', skin5: '#7d5236',
  // hair (4)
  hair0: '#2c231e', hair1: '#4a3428', hair2: '#6e4e34', hair3: '#b08a5a',
  // metals (5)
  metal0: '#dfe5e8', metal1: '#c3cdd1', metal2: '#a3aeb3', metal3: '#808c92',
  metal4: '#5d686e',
  // warm lamp whites (3)
  warm0: '#fffbe8', warm1: '#fff1c4', warm2: '#ffe08a',
  // screen pops (4)
  red0: '#ff6a3d', red1: '#e8452c', orange: '#ffa23a', red2: '#c2311f',
  // screen darks (2)
  screen0: '#0f2a33', screen1: '#173d47',
  // twin cyans and navies (8)
  cyan0: '#e6fdff', cyan1: '#9ff4ff', cyan2: '#4fe3f5', cyan3: '#19c4e0',
  cyan4: '#0f8fb0', navy0: '#0b2a45', navy1: '#0e3556', navy2: '#12406a',
  // pleth green (1), tag dot yellow (1)
  pleth: '#7cf0a8', yellow: '#ffd23f',
};

export const PALETTE_HEX = Object.values(C);
if (PALETTE_HEX.length !== 64) {
  throw new Error(`palette must have 64 entries, has ${PALETTE_HEX.length}`);
}

export const PALETTE_RGB = PALETTE_HEX.map((hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
});
