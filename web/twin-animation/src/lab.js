import * as THREE from 'three';
import { PixelPost } from './core/post.js';
import { createMaterials } from './core/materials.js';
import { C } from './core/palette.js';
import { createCamera, updateCamera, CAMERA } from './scene/camera.js';
import { createLighting } from './scene/lighting.js';
import { createDioramaOrbit } from './scene/orbit.js';
import { buildRoom } from './scene/room.js';
import { buildProps } from './scene/props.js';
import { buildCast } from './scene/cast.js';
import { createStage } from './scene/stage.js';
import { createTwin } from './scene/twin.js';
import { PROPS, per } from './config.js';
import { LAB_LOOP, SPEED, SCENARIOS, labState } from './lab/timeline.js';
import { buildExtras } from './lab/extras.js';
import { createFlows, envelope } from './lab/flows.js';
import { drawHud } from './lab/hud.js';

/**
 * Scenario timelapse: the hero operating room held in its digital twin while an
 * AI agent flashes through scenarios. Same room, cast and twin as src/main.js;
 * staff replay the hero beat sheet at SPEED×. Everything is a pure function of t.
 * Page contract: canvas#stage, optional canvas#hud on top of it.
 */
const canvas = document.getElementById('stage');
const hud = document.getElementById('hud');
const hudCtx = hud ? hud.getContext('2d') : null;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = null;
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
castGroup.name = 'cast';
scene.add(castGroup);
const cast = buildCast(mats, castGroup);
const extras = buildExtras(mats);
scene.add(extras.group);

const lampSpot = new THREE.SpotLight(0xfff1c4, 9, 1.75, 0.55, 0.6, 1.4);
lampSpot.position.set((PROPS.lampA.x + PROPS.lampB.x) / 2, 2.05, (PROPS.lampA.z + PROPS.lampB.z) / 2);
lampSpot.target.position.set(0.0, 1.0, 0.0);
scene.add(lampSpot, lampSpot.target);
const scannerLens = room.getObjectByName('scannerLens');
scannerLens.material = scannerLens.material.clone();

// Extras are built before the twin so they get twin copies too.
const twin = createTwin({ scene, roots: [room, props.group, castGroup, extras.group], camera });
const HOLD = { sF: twin.twinBounds.hi, sR: twin.twinBounds.lo }; // whole room in twin
const stage = createStage({ cast, instrument: props.instrument });
const flows = createFlows(scene);
const screens = [...props.screens, ...extras.screens];
const hideable = { nurse: cast.nurse.group, instrument: props.instrument };

const wrapLab = (t) => ((t % LAB_LOOP) + LAB_LOOP) % LAB_LOOP;

function draw(T) {
  const t = wrapLab(T);
  const tf = (t * SPEED) % 10; // hero beat sheet, fast-forwarded
  const state = labState(t);
  // Undo last frame's "leaves" shrink first: the stage reads the nurse's palm to place
  // the instrument, so a stale scale would make the frame depend on the previous one.
  for (const obj of Object.values(hideable)) { obj.visible = true; obj.scale.setScalar(1); }
  stage.update(tf);
  for (const s of screens) s.draw(tf);
  world.lampHeads.forEach((h, i) => {
    h.userData.halo.material.opacity = 0.3 + 0.06 * per(2, tf, i * 1.3);
  });
  lampSpot.intensity = 9 + 0.6 * per(2, tf);

  // Scenario changes: extras pop in, removed staff pop out.
  const active = state.index >= 0 ? SCENARIOS[state.index] : null;
  const k = active ? envelope(state.u) : 0;
  for (const [id, item] of Object.entries(extras.items)) {
    item.pop(active && active.extras.includes(id) ? k : 0);
    if (item.group.visible && item.update) item.update(tf);
  }
  for (const [id, obj] of Object.entries(hideable)) {
    const out = active && active.hide.includes(id) ? k : 0;
    obj.visible = out < 0.99;
    obj.scale.setScalar(Math.max(0.001, 1 - out));
  }

  flows.update(t, state);
  twin.update(tf, scannerLens, HOLD);
  for (const tg of twin.tags) if (!tg.spec.always) tg.g.visible = false;
  post.render(scene, camera);
  if (hudCtx) drawHud(hudCtx, hud.width, hud.height, state, t);
  return state;
}

let orbit = null;
let userMoved = false;
function resize() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  updateCamera(camera, Math.max(0.3, rect.width / rect.height));
  post.setSize(rect.width, rect.height);
  if (hud) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    hud.width = Math.round(rect.width * dpr);
    hud.height = Math.round(rect.height * dpr);
  }
  if (orbit) orbit.dispose();
  if (window.__DIORAMA_STATIC === true) { orbit = null; return; }
  orbit = createDioramaOrbit(camera, canvas, {
    target: CAMERA.target, minDistance: camera.userData.distance * 0.35, maxDistance: camera.userData.distance * 1.6,
    onChange: () => { if (frozen != null) draw(frozen); },
  });
  orbit.controls.addEventListener('start', () => { userMoved = true; });
}

const params = new URLSearchParams(location.search);
const EMBED = window.__DIORAMA_EMBED === true;
let frozen = params.has('t') ? parseFloat(params.get('t')) : EMBED ? 0 : null;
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
  THREE, scene, camera, renderer, post, cast, mats, stage, twin, lights, C, extras,
  LOOP: LAB_LOOP,
  freeze(t) {
    if (userMoved) { orbit?.reset(); userMoved = false; }
    frozen = t;
    return draw(t);
  },
  seek(t) { frozen = t; return draw(t); },
  play() { frozen = null; },
  state: (t) => labState(t),
  view(pos, target) {
    if (!pos) { orbit?.reset(); userMoved = false; return; }
    camera.position.set(...pos);
    camera.lookAt(...target);
    camera.updateProjectionMatrix();
  },
};
window.__dioramaReady = true;
