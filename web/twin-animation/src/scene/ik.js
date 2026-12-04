import * as THREE from 'three';

/**
 * Two-bone arm IK for the clothed rig, so a palm lands on a world point.
 *
 * The rig hangs the upper arm down -Y from the shoulder and bends the forearm
 * toward local +Z with a negative elbow X. Given a palm target and a pole
 * direction (where the elbow should point), this writes the shoulder quaternion
 * and elbow angle directly. Call after setPose() and after the actor's root is
 * placed; it reads matrixWorld.
 */
const UPPER = 0.30;
const FORE = 0.32; // elbow -> palm centre (wrist 0.26 + 0.06 into the hand)
export const PALM_LOCAL = new THREE.Vector3(0, -0.06, 0.0);

const _t = new THREE.Vector3();
const _d = new THREE.Vector3();
const _u = new THREE.Vector3();
const _f = new THREE.Vector3();
const _x = new THREE.Vector3();
const _p = new THREE.Vector3();
const _m = new THREE.Matrix4();

export function solveArm(actor, side, targetWorld, pole = null) {
  const J = actor.joints;
  const shoulder = side > 0 ? J.shoulderR : J.shoulderL;
  const elbow = side > 0 ? J.elbowR : J.elbowL;
  const parent = shoulder.parent;
  parent.updateMatrixWorld(true);
  _t.copy(targetWorld);
  parent.worldToLocal(_t);
  _d.subVectors(_t, shoulder.position);
  let L = _d.length();
  const reach = UPPER + FORE - 0.004;
  const clamped = L > reach;
  L = Math.min(Math.max(L, 0.12), reach);
  _d.normalize();

  const cosInner = (UPPER * UPPER + FORE * FORE - L * L) / (2 * UPPER * FORE);
  const beta = Math.PI - Math.acos(Math.min(1, Math.max(-1, cosInner)));
  const cosA = (UPPER * UPPER + L * L - FORE * FORE) / (2 * UPPER * L);
  const alpha = Math.acos(Math.min(1, Math.max(-1, cosA)));

  // Pole: elbow out to the side and down, unless the caller says otherwise.
  _p.set(side * 0.85, -1.0, -0.35);
  if (pole) _p.copy(pole);
  _p.addScaledVector(_d, -_p.dot(_d));
  if (_p.lengthSq() < 1e-6) _p.set(side, 0, 0);
  _p.normalize();

  // Upper-arm direction u, and the forearm bend direction f (perpendicular to u).
  _u.copy(_d).multiplyScalar(Math.cos(alpha)).addScaledVector(_p, Math.sin(alpha)).normalize();
  _f.copy(_d).addScaledVector(_u, -_d.dot(_u));
  if (_f.lengthSq() < 1e-8) _f.copy(_p).multiplyScalar(-1);
  _f.normalize();
  // Basis: local -Y -> u, local +Z -> f, local +X = (-u) x f.
  const yAxis = _u.clone().multiplyScalar(-1);
  _x.crossVectors(yAxis, _f).normalize();
  _m.makeBasis(_x, yAxis, _f);
  shoulder.quaternion.setFromRotationMatrix(_m);
  elbow.rotation.set(-beta, 0, 0);
  shoulder.updateMatrixWorld(true);
  return { clamped, distance: _d.length() };
}

/** World position of an actor's palm centre (for contact logs and props). */
export function palmWorld(actor, side, out = new THREE.Vector3()) {
  const w = side > 0 ? actor.joints.wristR : actor.joints.wristL;
  w.updateMatrixWorld(true);
  return w.localToWorld(out.copy(PALM_LOCAL));
}
