import * as THREE from 'three';
import { STAND, mixPose } from './poses.js';
import { solveArm, palmWorld } from './ik.js';
import { CAST, TL, INSTRUMENT, PROPS, per, win, smooth, smoother, lerp, wrap } from '../config.js';

/**
 * The beat sheet as a pure function of t. Staff never translate: they stand on
 * marks and act with torso, head and IK-solved hands. The instrument is owned by
 * exactly one hand at a time, with 0.2-0.25 s ownership blends at each handoff.
 */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HANDOFF = V(...INSTRUMENT.handoff);
const TRAY = V(...INSTRUMENT.trayPos);
const NURSE_OFF = V(0.05, 0.025, 0.045); // nurse palm beside the handoff point
const B_OFF = V(-0.05, -0.015, -0.045);
const TRAY_GRIP = V(0, 0.045, 0.0); // palm hovers just above the instrument
const MONITOR = V(PROPS.vitals.x, PROPS.vitals.screenY, PROPS.vitals.z);

/** Piecewise path through keyed points: [[t, Vector3], ...] with smoother easing. */
function keyed(t, keys, out) {
  if (t <= keys[0][0]) return out.copy(keys[0][1]);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const u = smoother(win(t, keys[i - 1][0], keys[i][0]));
      return out.copy(keys[i - 1][1]).lerp(keys[i][1], u);
    }
  }
  return out.copy(keys[keys.length - 1][1]);
}

/** Standing idle with breathing and a slow weight shift. All k are integers. */
function idlePose(t, ph, lean, headPitch) {
  const breath = per(3, t, ph);
  const shift = per(1, t, ph * 0.7);
  const p = mixPose(STAND, STAND, 0);
  p.torso = [lean + 0.012 * breath, 0, 0];
  p.pelvis = [0, 0, 0.025 * shift];
  p.head = [headPitch + 0.015 * per(2, t, ph + 1), 0, 0];
  p.hipL = [0, 0, 0.02 - 0.025 * shift];
  p.hipR = [0, 0, -0.02 - 0.025 * shift];
  p.kneeL = [0.05 + 0.05 * Math.max(0, shift), 0, 0];
  p.kneeR = [0.05 + 0.05 * Math.max(0, -shift), 0, 0];
  p.ankleL = [-0.03 - 0.02 * Math.max(0, shift), 0, 0];
  p.ankleR = [-0.03 - 0.02 * Math.max(0, -shift), 0, 0];
  p.shoulderL = [0, 0, -0.1 - 0.01 * breath];
  p.shoulderR = [0, 0, 0.1 + 0.01 * breath];
  return p;
}

function placeActor(a, t, pose, yaw) {
  const m = a.mark;
  const sway = 0.012 * per(1, t, m.phase * 0.7);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  a.group.position.set(m.x + c * sway, 0, m.z - s * sway);
  a.group.rotation.set(0, yaw, 0);
  a.setPose(pose);
  a.group.updateMatrixWorld(true);
  a.shadow.position.set(m.x, 0.018, m.z);
}

/** Small working loops for hands on the field. */
function work(t, ph, amp, out) {
  return out.set(amp * per(4, t, ph), 0.012 * per(6, t, ph + 0.8), amp * 0.7 * per(4, t, ph + 1.6));
}

export function createStage(world) {
  const { cast, instrument } = world;
  const A = cast.surgeonA;
  const B = cast.surgeonB;
  const N = cast.nurse;
  const AN = cast.anesthetist;
  const PT = cast.patient;
  const tmp = V(0, 0, 0);
  const tgt = V(0, 0, 0);
  const tgt2 = V(0, 0, 0);
  const qTray = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.0, 0));
  const pA = V(0, 0, 0);
  const pB = V(0, 0, 0);
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const log = {};

  // Instrument holding pose relative to a wrist: along the hand's +Z, slightly below the palm.
  const HOLD_POS = V(0, -0.07, 0.03);
  function holdFrame(actor, side, outP, outQ) {
    const w = side > 0 ? actor.joints.wristR : actor.joints.wristL;
    w.updateMatrixWorld(true);
    w.localToWorld(outP.copy(HOLD_POS));
    w.getWorldQuaternion(outQ);
    return outP;
  }

  // Field points per surgeon (world), y just above the drape top.
  const fieldA = { R: V(-0.06, 1.33, -0.1), L: V(-0.3, 1.32, -0.09) };
  const fieldB = { R: V(0.22, 1.33, -0.09), L: V(0.06, 1.33, -0.11) };

  function update(T) {
    const t = wrap(T);

    // ---------------- Surgeon A: works, glances at the vitals monitor.
    {
      const m = CAST.surgeonA;
      const g = smooth(win(t, TL.glance[0], TL.glance[0] + 0.35)) * (1 - smooth(win(t, TL.glance[1] - 0.4, TL.glance[1])));
      const pose = idlePose(t, m.phase, 0.26, 0.42 * (1 - g) + 0.02 * g);
      const toMon = Math.atan2(MONITOR.x - m.x, MONITOR.z - m.z) - m.yaw;
      pose.torso[1] = 0.2 * toMon * g;
      pose.head[1] = 0.68 * toMon * g;
      placeActor(A, t, pose, m.yaw);
      solveArm(A, 1, tgt.copy(fieldA.R).add(work(t, m.phase, 0.03, tmp)));
      solveArm(A, -1, tgt.copy(fieldA.L).add(work(t, m.phase + 2.1, 0.02, tmp)));
      log.glance = g;
    }

    // ---------------- Surgeon B: receives, works with it, hands it back.
    {
      const m = CAST.surgeonB;
      const nod = Math.exp(-Math.max(0, t - TL.ownBtoB[0]) * 5) * (t > TL.ownBtoB[0] ? 1 : 0);
      const lookHand = smooth(win(t, 1.8, 2.15)) * (1 - smooth(win(t, 2.6, 3.0))) + smooth(win(t, 7.2, 7.5)) * (1 - smooth(win(t, 8.0, 8.4)));
      const pose = idlePose(t, m.phase, 0.25, 0.4 + 0.08 * nod - 0.05 * lookHand);
      pose.head[1] = 0.55 * lookHand;
      pose.torso[1] = 0.12 * lookHand;
      placeActor(B, t, pose, m.yaw);
      const field = tmp.copy(fieldB.R).add(work(t, m.phase, 0.025, V()));
      const hand = HANDOFF.clone().add(B_OFF);
      keyed(t, [
        [1.75, field.clone()],
        [TL.ownBtoB[0], hand],
        [TL.ownBtoB[1], hand],
        [TL.bToField[1], field.clone()],
        [TL.bOffer[0], field.clone()],
        [TL.bOffer[1], hand],
        [TL.ownBtoN[1], hand],
        [TL.ownBtoN[1] + 0.65, field.clone()],
      ], tgt);
      solveArm(B, 1, tgt);
      solveArm(B, -1, tgt2.copy(fieldB.L).add(work(t, m.phase + 1.3, 0.02, tmp)));
    }

    // ---------------- Scrub nurse: tray -> handoff -> rest, and back again.
    {
      const m = CAST.nurse;
      const pose = idlePose(t, m.phase, 0.18, 0.3);
      const rest = V(m.x, 1.2, m.z).add(V(Math.sin(m.yaw), 0, Math.cos(m.yaw)).multiplyScalar(0.32));
      const grip = TRAY.clone().add(TRAY_GRIP);
      const hand = HANDOFF.clone().add(NURSE_OFF);
      keyed(t, [
        [TL.pickReach[0], rest],
        [TL.pickReach[1], grip],
        [TL.pickReach[1] + 0.2, grip],
        [TL.pass[1], hand],
        [TL.ownBtoB[1], hand],
        [TL.nurseBack[1], rest],
        [TL.nurseReach[0], rest],
        [TL.nurseReach[1], hand],
        [TL.ownBtoN[1], hand],
        [TL.setDown[1] - 0.15, grip],
        [TL.setDown[1] + 0.12, grip],
        [TL.nurseHome[1], rest],
      ], tgt);
      // Torso twist and head follow the working hand.
      const dir = Math.atan2(tgt.x - m.x, tgt.z - m.z) - m.yaw;
      const twist = Math.atan2(Math.sin(dir), Math.cos(dir));
      pose.torso[1] = 0.45 * twist;
      pose.head[1] = 0.35 * twist;
      pose.torso[0] += 0.15 * smooth((1.25 - tgt.y) / 0.2);
      placeActor(N, t, pose, m.yaw);
      solveArm(N, 1, tgt);
      // Off hand held clasped at the chest (sterile posture).
      solveArm(N, -1, tgt2.copy(rest).add(V(0.02, 0.06, 0.0)).add(V(Math.cos(m.yaw), 0, -Math.sin(m.yaw)).multiplyScalar(-0.06)));
    }

    // ---------------- Anaesthetist: hands on the mask, checks the cart monitor.
    {
      const m = CAST.anesthetist;
      const look = smooth(win(t, 5.0, 5.4)) * (1 - smooth(win(t, 6.3, 6.7)));
      const pose = idlePose(t, m.phase, 0.2, 0.28 - 0.15 * look);
      pose.head[1] = -1.0 * look;
      pose.torso[1] = -0.2 * look;
      placeActor(AN, t, pose, m.yaw);
      solveArm(AN, -1, tgt.set(-0.95, 1.29, -0.07).add(V(0, 0.006 * per(5, t), 0)));
      solveArm(AN, 1, tgt2.set(-1.02, 1.22, -0.2).add(V(0, 0.006 * per(5, t), 0)));
    }

    // ---------------- Patient: ventilated breathing lifts the chest a touch.
    {
      const b = 0.5 + 0.5 * per(5, t);
      PT.setPose({
        torso: [0.0, 0, 0], head: [-0.12, 0, 0],
        shoulderL: [0, 0, -0.07], shoulderR: [0, 0, 0.07],
        elbowL: [-0.05, 0, 0], elbowR: [-0.05, 0, 0],
        hipL: [0, 0, 0.02], hipR: [0, 0, -0.02],
        kneeL: [0.03, 0, 0], kneeR: [0.03, 0, 0],
        ankleL: [0.35, 0, 0], ankleR: [0.35, 0, 0],
      });
      PT.joints.torso.scale.set(1, 1, 1 + 0.04 * b);
      PT.drape.children[0].scale.set(1, 1 + 0.025 * b, 1);
      PT.drape.children[0].position.y = 1.11 + 0.004 * b;
    }

    // ---------------- Instrument ownership.
    {
      let owner = 'tray';
      let blend = 0;
      let from = 'tray';
      if (t < TL.pickReach[1]) owner = 'tray';
      else if (t < TL.pickReach[1] + 0.2) { from = 'tray'; owner = 'nurse'; blend = win(t, TL.pickReach[1], TL.pickReach[1] + 0.2); }
      else if (t < TL.ownBtoB[0]) owner = 'nurse';
      else if (t < TL.ownBtoB[1]) { from = 'nurse'; owner = 'B'; blend = win(t, TL.ownBtoB[0], TL.ownBtoB[1]); }
      else if (t < TL.ownBtoN[0]) owner = 'B';
      else if (t < TL.ownBtoN[1]) { from = 'B'; owner = 'nurse'; blend = win(t, TL.ownBtoN[0], TL.ownBtoN[1]); }
      else if (t < TL.setDown[1] - 0.15) owner = 'nurse';
      else if (t < TL.setDown[1]) { from = 'nurse'; owner = 'tray'; blend = win(t, TL.setDown[1] - 0.15, TL.setDown[1]); }
      else owner = 'tray';
      const frame = (who, P, Q) => {
        if (who === 'tray') { P.copy(TRAY); Q.copy(qTray); }
        else if (who === 'nurse') holdFrame(N, 1, P, Q);
        else holdFrame(B, 1, P, Q);
      };
      if (blend > 0 && blend < 1) {
        frame(from, pA, qA);
        frame(owner, pB, qB);
        const u = smooth(blend);
        instrument.position.copy(pA).lerp(pB, u);
        instrument.quaternion.copy(qA).slerp(qB, u);
      } else {
        frame(owner, pA, qA);
        instrument.position.copy(pA);
        instrument.quaternion.copy(qA);
      }
      log.owner = owner;
      log.blend = blend;
    }
  }

  /** Contact log: palm-to-instrument distance for whoever owns it. */
  function contact() {
    const p = instrument.position;
    const nurse = palmWorld(N, 1, V());
    const b = palmWorld(B, 1, V());
    return {
      owner: log.owner,
      blend: log.blend,
      nurse: +nurse.distanceTo(p).toFixed(3),
      surgeonB: +b.distanceTo(p).toFixed(3),
      tray: +p.distanceTo(TRAY).toFixed(3),
    };
  }

  return { update, contact, log };
}
