import * as THREE from 'three';
import { CAMERA_CFG, SCENE } from '../config.js';

/**
 * Reset hero three-quarter camera. Distance is solved against fit points
 * (slab corners plus tall props) for a stable margin at each aspect ratio.
 * REQUIRED: attach createDioramaOrbit from orbit.js after fitting in every preset.
 * This module only solves the deterministic hero pose; it never auto-spins.
 */
export const CAMERA = {
  fov: 20.5,
  azimuth: (45.0 * Math.PI) / 180,
  elevation: (33.0 * Math.PI) / 180,
  target: new THREE.Vector3(0, CAMERA_CFG.targetY, 0),
  // Calibrated for this scene (see DESIGN.md): a little more fill, then a
  // subjectScale pull-back for title-overlay paper.
  fillX: CAMERA_CFG.fillX,
  fillY: CAMERA_CFG.fillY,
  // Post-fit camera multiplier. Keep 1.0 for the fitted size; 0.70 makes the
  // diorama 30% smaller linearly and leaves more paper margin. This is a camera
  // move only: slab, world clip, shadows and canvas stay at full scale.
  subjectScale: CAMERA_CFG.subjectScale,
};

/** Fit points: slab corners at deck and underside, plus the back-wall tops. */
const { hx, hz, thick } = SCENE.slab;
export const FIT_POINTS = [
  new THREE.Vector3(-hx, 0.0, -hz),
  new THREE.Vector3(hx, 0.0, -hz),
  new THREE.Vector3(hx, 0.0, hz),
  new THREE.Vector3(-hx, 0.0, hz),
  new THREE.Vector3(-hx, -thick, -hz),
  new THREE.Vector3(hx, -thick, -hz),
  new THREE.Vector3(hx, -thick, hz),
  new THREE.Vector3(-hx, -thick, hz),
  new THREE.Vector3(-hx, SCENE.wallH + 0.05, -hz),
  new THREE.Vector3(hx, SCENE.wallH + 0.05, -hz),
  new THREE.Vector3(-hx, SCENE.wallH + 0.05, hz),
];

export function cameraDirection(out = new THREE.Vector3()) {
  const ce = Math.cos(CAMERA.elevation);
  return out.set(
    ce * Math.cos(CAMERA.azimuth),
    Math.sin(CAMERA.elevation),
    ce * Math.sin(CAMERA.azimuth)
  );
}

function fits(dir, right, up, aspect, distance, points) {
  const tanHalf = Math.tan((CAMERA.fov * Math.PI) / 360);
  const p = new THREE.Vector3();
  for (const fit of points) {
    p.subVectors(fit, CAMERA.target);
    const depth = distance - p.dot(dir);
    if (depth < 0.4) return false;
    const x = p.dot(right) / (depth * tanHalf * aspect);
    const y = p.dot(up) / (depth * tanHalf);
    if (Math.abs(x) > CAMERA.fillX) return false;
    if (Math.abs(y) > CAMERA.fillY) return false;
  }
  return true;
}

export function solveDistance(aspect, points = FIT_POINTS) {
  const a = Math.max(0.3, aspect);
  const dir = cameraDirection();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();

  let lo = 5;
  let hi = 300;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) * 0.5;
    if (fits(dir, right, up, a, mid, points)) hi = mid;
    else lo = mid;
  }
  return hi;
}

export function createCamera(aspect = 1.16, points = FIT_POINTS) {
  const camera = new THREE.PerspectiveCamera(CAMERA.fov, aspect, 0.5, 400);
  updateCamera(camera, aspect, points);
  return camera;
}

/**
 * Centre the projected fit bounds on screen by sliding the target in the
 * camera's right/up plane (the hero angle is unchanged). Two passes converge.
 */
function centreTarget(aspect, points) {
  const dir = cameraDirection();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const tanHalf = Math.tan((CAMERA.fov * Math.PI) / 360);
  for (let pass = 0; pass < 3; pass++) {
    const d = solveDistance(aspect, points);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const p = new THREE.Vector3();
    for (const f of points) {
      p.subVectors(f, CAMERA.target);
      const depth = d - p.dot(dir);
      const x = p.dot(right) / (depth * tanHalf * aspect);
      const y = p.dot(up) / (depth * tanHalf);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    CAMERA.target.addScaledVector(right, cx * d * tanHalf * aspect).addScaledVector(up, cy * d * tanHalf);
  }
}

export function updateCamera(camera, aspect, points = FIT_POINTS) {
  const a = Math.max(0.3, aspect);
  centreTarget(a, points);
  const fit = solveDistance(a, points);
  const scale = CAMERA.subjectScale ?? 1;
  const d = fit / Math.max(0.1, scale);
  const dir = cameraDirection();
  camera.position.copy(CAMERA.target).addScaledVector(dir, d);
  camera.lookAt(CAMERA.target);
  camera.aspect = a;
  camera.near = Math.max(0.3, d * 0.01);
  camera.far = d * 4 + 80;
  camera.updateProjectionMatrix();
  camera.userData.fitDistance = fit;
  camera.userData.subjectScale = scale;
  camera.userData.distance = d;
}
