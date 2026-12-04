import * as THREE from 'three';
import { PixelPost } from './core/post.js';
import { createMaterials } from './core/materials.js';
import { C } from './core/palette.js';
import { createCamera, updateCamera } from './scene/camera.js';
import { createLighting } from './scene/lighting.js';
import { buildRoom } from './scene/room.js';
import { buildProps } from './scene/props.js';
import { buildCast, staff } from './scene/cast.js';
import { setPose } from './scene/peopleModel-street.js';
import { walkPose } from './scene/poses.js';
import { createStage } from './scene/stage.js';
import { createTwin, tagTexture } from './scene/twin.js';
import { PROPS, per, win, smoother, easeOutBack } from './config.js';
import { buildExtras } from './lab/extras.js';
import { LOOP2, SPEED2, SCENARIOS2, state2, moversFor, FIGURES, GEAR, POP_SPOTS, LOADING_LOOP, LOADING_SPEED, loadingState } from './lab2/timeline2.js';
import { drawHud2 } from './lab2/hud2.js';

/**
 * Scenario timelapse v2. The room's staff and equipment orbit the table while the
 * table, patient and surgeons stay put; a real motion blur (SUB renders across one
 * shutter, averaged) smears whatever moves fast and leaves the centre crisp.
 * Page contract: canvas#stage (2D, shows the blurred frame), optional canvas#hud.
 */
const params = new URLSearchParams(location.search);
/** 'twin' (blue scan) or 'color' (the real room). */
const LOOK = (window.__LAB_LOOK || params.get('look')) === 'color' ? 'color' : 'twin';
/** 'loading': the text-free swirl loop used as the demo's loading state. */
const LOADING = (window.__LAB_MODE || params.get('mode')) === 'loading';
const LOOP = LOADING ? LOADING_LOOP : LOOP2;
const SPEED = LOADING ? LOADING_SPEED : SPEED2;
const stateAt = LOADING ? loadingState : state2;
const SUB = 14; // renders per displayed frame
const SHUTTER = 1 / 18; // seconds of scene time each frame integrates (longer = more smear)

const view = document.getElementById('stage');
const viewCtx = view.getContext('2d');
const hud = document.getElementById('hud');
const hudCtx = hud ? hud.getContext('2d') : null;
const glCanvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.localClippingEnabled = true;
const tmp = document.createElement('canvas');
const tmpCtx = tmp.getContext('2d');

const scene = new THREE.Scene();
const camera = createCamera(16 / 9);
const post = new PixelPost(renderer, 2400, 1);
const lights = createLighting(renderer, scene);
const mats = createMaterials();
const world = {};
const room = buildRoom(mats);
scene.add(room);
const props = buildProps(mats, world);
scene.add(props.group);
const castGroup = new THREE.Group();
scene.add(castGroup);
const cast = buildCast(mats, castGroup);
const extras = buildExtras(mats);
scene.add(extras.group);
// Three more staff who only appear as movers.
const c = mats.cloth;
const more = [
  staff(mats, { name: 'staff3', skin: mats.skinTones[0], hair: mats.hair[3], top: c.mintLight, cap: c.teal, mask: mats.mask }),
  staff(mats, { name: 'staff4', skin: mats.skinTones[3], hair: mats.hair[1], top: c.navy, cap: c.mintLight, mask: mats.maskPale }),
  staff(mats, { name: 'staff5', skin: mats.skinTones[2], hair: mats.hair[0], top: c.teal, cap: c.tealDeep, mask: mats.mask }),
];
for (const p of more) { p.group.visible = false; extras.group.add(p.group); }
// A second set of scenario props for the corner pop-ups (the first set orbits).
const pops = buildExtras(mats);
scene.add(pops.group);

const lampSpot = new THREE.SpotLight(0xfff1c4, 9, 1.75, 0.55, 0.6, 1.4);
lampSpot.position.set((PROPS.lampA.x + PROPS.lampB.x) / 2, 2.05, (PROPS.lampA.z + PROPS.lampB.z) / 2);
lampSpot.target.position.set(0.0, 1.0, 0.0);
scene.add(lampSpot, lampSpot.target);
const scannerLens = room.getObjectByName('scannerLens');

const twin = createTwin({ scene, roots: [room, props.group, castGroup, extras.group, pops.group], camera });
// Twin look: whole room inside the scan. Colour look: no twin anywhere.
const HOLD = LOOK === 'color' ? { sF: twin.twinBounds.lo, sR: twin.twinBounds.lo } : { sF: twin.twinBounds.hi, sR: twin.twinBounds.lo };
const stage = createStage({ cast, instrument: props.instrument });
const screens = [...props.screens, ...extras.screens, ...pops.screens];

// Pop-up tag: one card, leader and anchor dot, retextured per scenario.
// The loading loop keeps tags neutral: it plays under any question, so it never names a scenario.
const variantNo = (i) => String(1 + ((i * 7919 + 383) % 9999)).padStart(4, '0');
const tagTex = SCENARIOS2.map((sc, i) => tagTexture(LOADING ? [`VARIANT ${variantNo(i)}`, 'testing change'] : [sc.tag, sc.result], LOOK === 'color'));
const tagGroup = new THREE.Group();
const card = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.418), new THREE.MeshBasicMaterial({ map: tagTex[0], alphaTest: 0.5, side: THREE.DoubleSide }));
card.renderOrder = 6;
const leader = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.cyan2) }));
const dot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.yellow) }));
tagGroup.add(card, leader, dot);
scene.add(tagGroup);
const POP_TOP = { tech: 1.85, nurse2: 1.85, cart2: 1.5, supplyCart: 1.1, carm: 1.9 };
const UP = new THREE.Vector3(0, 1, 0);

// Everything that can orbit, with its home pose for intro / best / outro.
const person = { nurse: cast.nurse, anesthetist: cast.anesthetist, staff3: more[0], staff4: more[1], staff5: more[2] };
const gearObj = {
  anesthesiaCart: props.group.getObjectByName('anesthesiaCart'),
  vitalsMonitor: props.group.getObjectByName('vitalsMonitor'),
  ivPole: props.group.getObjectByName('ivPole'),
  mayoTray: props.group.getObjectByName('mayoTray'),
  stool: props.group.getObjectByName('stool'),
  supplyCart: extras.items.supplyCart.group,
  carm: extras.items.carm.group,
  cart2: extras.items.cart2.group,
};
const home = {};
for (const [id, o] of Object.entries(gearObj)) home[id] = { p: o.position.clone(), y: o.rotation.y, visible: ['supplyCart', 'carm', 'cart2'].includes(id) ? false : true };
const moverCache = new Map();
const movers = (i) => { if (!moverCache.has(i)) moverCache.set(i, moversFor(i)); return moverCache.get(i); };

function orbit(m, t) {
  const th = Math.PI * 2 * (m.rev * t + m.phase);
  const x = m.a * Math.cos(th);
  const z = m.b * Math.sin(th);
  const s = Math.sign(m.rev);
  const yaw = Math.atan2(-m.a * Math.sin(th) * s, m.b * Math.cos(th) * s); // face along travel
  return { x, z, yaw };
}

/** Pose the whole scene at time ts and render one (unblurred) frame into glCanvas. */
function renderAt(ts) {
  const t = ((ts % LOOP) + LOOP) % LOOP;
  const tf = (t * SPEED) % 10;
  const st = stateAt(t);
  stage.update(tf);
  for (const s of screens) s.draw(tf);
  world.lampHeads.forEach((h, i) => { h.userData.halo.material.opacity = 0.3 + 0.06 * per(2, tf, i * 1.3); });
  lampSpot.intensity = 9 + 0.6 * per(2, tf);

  const running = st.phase === 'run';
  const active = running ? new Map(movers(st.index).map((m) => [m.id, m])) : new Map();
  // Staff.
  for (const id of FIGURES) {
    const p = person[id];
    const m = active.get(id);
    if (m) {
      const o = orbit(m, t);
      p.group.visible = true;
      p.group.position.set(o.x, 0, o.z);
      p.group.rotation.set(0, o.yaw, 0);
      setPose(p, walkPose(Math.PI * 2 * 9 * t + m.phase * 6, { amp: 0.5, armAmp: 0.6, lean: 0.18 }));
    } else {
      // Off the floor during runs; on their marks (the stage pose) otherwise.
      p.group.visible = !running && (id === 'nurse' || id === 'anesthetist');
    }
  }
  props.instrument.visible = !running;
  // Equipment.
  for (const id of GEAR) {
    const o = gearObj[id];
    const m = active.get(id);
    if (m) {
      const q = orbit(m, t);
      o.visible = true;
      o.scale.setScalar(1);
      o.position.set(q.x, 0, q.z);
      o.rotation.set(0, q.yaw, 0);
    } else {
      o.visible = !running && home[id].visible;
      o.scale.setScalar(1);
      o.position.copy(home[id].p);
      o.rotation.set(0, home[id].y, 0);
    }
  }

  // Corner pop-ups: the change under test springs into the room, its tag above it.
  const showing = st.phase === 'run' || st.phase === 'best' ? SCENARIOS2[st.index] : null;
  const out = 1 - smoother(win(st.u, 0.86, 1));
  const kObj = showing ? easeOutBack(win(st.u, 0.04, 0.2)) * out : 0;
  const kTag = showing ? easeOutBack(win(st.u, 0.12, 0.3)) * out : 0;
  for (const [id, item] of Object.entries(pops.items)) {
    const on = showing && showing.pop === id ? kObj : 0;
    item.pop(on);
    if (item.group.visible) {
      const [x, z] = POP_SPOTS[showing.spot];
      item.group.position.set(x, 0, z);
      item.group.rotation.set(0, Math.atan2(-x, -z), 0);
      if (item.update) item.update(tf);
    }
  }
  tagGroup.visible = kTag > 0.02;
  if (tagGroup.visible) {
    const [x, z] = POP_SPOTS[showing.spot];
    const y0 = showing.pop ? POP_TOP[showing.pop] : 0.05;
    const lift = (showing.pop ? 0.55 : 1.15) * Math.min(1, kTag * 1.2);
    card.material.map = tagTex[st.index];
    dot.position.set(x, y0, z);
    card.position.set(x, y0 + lift + 0.2, z);
    card.quaternion.copy(camera.quaternion);
    card.scale.setScalar(Math.max(0.001, kTag));
    leader.scale.set(1, Math.max(0.001, lift), 1);
    leader.position.set(x, y0 + lift / 2, z);
    leader.quaternion.identity();
  }

  twin.update(tf, scannerLens, HOLD);
  for (const tg of twin.tags) if (!tg.spec.always) tg.g.visible = false;
  post.render(scene, camera);
  return st;
}

/** One displayed frame: SUB renders across the shutter, averaged over white paper. */
function draw(T) {
  const W = view.width, H = view.height;
  let st = null;
  for (let j = 0; j < SUB; j++) {
    const ts = T - SHUTTER * (j / SUB);
    const s = renderAt(ts);
    if (j === 0) st = s;
    tmpCtx.globalAlpha = 1;
    tmpCtx.fillStyle = C.paper;
    tmpCtx.fillRect(0, 0, W, H);
    tmpCtx.drawImage(glCanvas, 0, 0, W, H);
    viewCtx.globalAlpha = 1 / (j + 1);
    viewCtx.drawImage(tmp, 0, 0);
  }
  viewCtx.globalAlpha = 1;
  if (hudCtx && !LOADING) drawHud2(hudCtx, hud.width, hud.height, st, ((T % LOOP) + LOOP) % LOOP);
  return st;
}

function resize() {
  const rect = view.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  updateCamera(camera, Math.max(0.3, rect.width / rect.height));
  post.setSize(rect.width, rect.height);
  view.width = tmp.width = post.size.x;
  view.height = tmp.height = post.size.y;
  if (hud) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    hud.width = Math.round(rect.width * dpr);
    hud.height = Math.round(rect.height * dpr);
  }
}

let frozen = params.has('t') ? parseFloat(params.get('t')) : window.__DIORAMA_EMBED === true ? 0 : null;
const origin = performance.now();
resize();
window.addEventListener('resize', () => { resize(); if (frozen != null) draw(frozen); });
draw(frozen ?? 0);
function tick(now) {
  if (frozen == null) draw((now - origin) / 1000);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

window.__diorama = {
  THREE, scene, camera, renderer, post, cast, lights, LOOP, SUB, LOOK, LOADING,
  freeze(t) { frozen = t; return draw(t); },
  seek(t) { frozen = t; return draw(t); },
  play() { frozen = null; },
  state: (t) => stateAt(t),
};
window.__dioramaReady = true;
