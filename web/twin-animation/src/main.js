import * as THREE from 'three';
import { PixelPost } from './core/post.js';
import { createMaterials } from './core/materials.js';
import { C } from './core/palette.js';
import { createCamera, updateCamera, CAMERA } from './scene/camera.js';
import { createLighting } from './scene/lighting.js';
import { createDioramaOrbit } from './scene/orbit.js';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { buildRoom } from './scene/room.js';
import { buildProps } from './scene/props.js';
import { buildCast } from './scene/cast.js';
import { createStage } from './scene/stage.js';
import { createTwin, frontsAt } from './scene/twin.js';
import { LOOP, PROPS, SCENE, per, wrap } from './config.js';

/**
 * Twin Theatre: a surgical team operates while the room is scanned into its
 * digital twin. Wire order follows the skill: renderer -> scene -> camera ->
 * post -> lights -> materials -> room/props -> cast -> effects -> stage.
 * Everything drawn is a pure function of t; ?t= and __diorama.freeze(t) are the
 * whole QA surface.
 */
const canvas = document.getElementById('stage');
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

// One real practical: a warm spot from between the lamp heads onto the field.
const lampSpot = new THREE.SpotLight(0xfff1c4, 9, 1.75, 0.55, 0.6, 1.4);
lampSpot.position.set((PROPS.lampA.x + PROPS.lampB.x) / 2, 2.05, (PROPS.lampA.z + PROPS.lampB.z) / 2);
lampSpot.target.position.set(0.0, 1.0, 0.0);
scene.add(lampSpot, lampSpot.target);

const scannerLens = room.getObjectByName('scannerLens');
scannerLens.material = scannerLens.material.clone();

const twin = createTwin({ scene, roots: [room, props.group, castGroup], camera });
const stage = createStage({ cast, instrument: props.instrument });

function draw(T) {
  const t = wrap(T);
  stage.update(t);
  for (const s of props.screens) s.draw(t);
  // Lamp glow breathes gently (k = 2), the two heads out of phase.
  world.lampHeads.forEach((h, i) => {
    h.userData.halo.material.opacity = 0.3 + 0.06 * per(2, t, i * 1.3);
  });
  lampSpot.intensity = 9 + 0.6 * per(2, t);
  const fronts = twin.update(t, scannerLens);
  cutaway();
  post.render(scene, camera);
  return fronts;
}

let orbit = null;
let userMoved = false; // set by a real orbit gesture; freeze() resets the hero view only then
function resize() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  updateCamera(camera, Math.max(0.3, rect.width / rect.height));
  post.setSize(rect.width, rect.height);
  if (orbit) orbit.dispose();
  if (SPIN) { orbit = createSpin(); return; }
  // A decorative hero (window.__DIORAMA_STATIC) takes no input, so wheel and
  // touch scrolling over it scroll the page instead of zooming the camera.
  if (window.__DIORAMA_STATIC === true) { orbit = null; return; }
  orbit = createDioramaOrbit(camera, canvas, {
    target: CAMERA.target, minDistance: camera.userData.distance * 0.35, maxDistance: camera.userData.distance * 1.6,
    onChange: () => { if (frozen != null) draw(frozen); },
  });
  orbit.controls.addEventListener('start', () => { userMoved = true; });
}

/**
 * Explore pages: trackball spin. Rotates freely in every direction (over the top and
 * underneath, not just round), keeps coasting after release, scroll zooms, R resets.
 * Same surface as createDioramaOrbit: { controls, reset, dispose }.
 */
function createSpin() {
  camera.up.set(0, 1, 0); // resize re-solves the hero pose; start upright
  camera.lookAt(CAMERA.target);
  const c = new TrackballControls(camera, canvas);
  c.target.copy(CAMERA.target);
  Object.assign(c, { rotateSpeed: 3.2, zoomSpeed: 1.0, noPan: true, staticMoving: false, dynamicDampingFactor: 0.1 });
  c.minDistance = camera.userData.distance * 0.35;
  c.maxDistance = camera.userData.distance * 1.6;
  c.handleResize();
  c.update();
  const hero = { p: camera.position.clone(), up: camera.up.clone(), t: c.target.clone() };
  const onChange = () => { if (frozen != null) draw(frozen); };
  c.addEventListener('change', onChange);
  c.addEventListener('start', () => { userMoved = true; });
  function reset() {
    camera.position.copy(hero.p);
    camera.up.copy(hero.up);
    c.target.copy(hero.t);
    camera.lookAt(hero.t);
    c.update();
    onChange();
  }
  const key = (e) => { if (e.key.toLowerCase() === 'r' && (e.target === canvas || e.target === document.body)) reset(); };
  window.addEventListener('keydown', key);
  if (canvas.getAttribute('tabindex') === null) canvas.tabIndex = 0;
  return { controls: c, reset, dispose() { c.removeEventListener('change', onChange); window.removeEventListener('keydown', key); c.dispose(); } };
}

// Explore pages (window.__DIORAMA_SPIN) let you spin the room all the way round, so a
// back wall can end up between you and the scene: drop it (with what hangs on it) while
// the camera is on its outer side, like a dollhouse.
const SPIN = window.__DIORAMA_SPIN === true;
const wallBack = room.getObjectByName('wallBack');
const wallLeft = room.getObjectByName('wallLeft');
const wallMonitor = props.group.getObjectByName('wallMonitor');
function cutaway() {
  if (!SPIN) return;
  const { hx, hz } = SCENE.slab;
  const showBack = camera.position.z > -hz;
  const showLeft = camera.position.x > -hx;
  wallBack.visible = showBack;
  wallMonitor.visible = showBack;
  wallLeft.visible = showLeft;
  for (const tg of twin.tags) if (tg.spec.id === 'camera' && !showLeft) tg.g.visible = false;
}

const params = new URLSearchParams(location.search);
// Embedded on a web page (window.__DIORAMA_EMBED), the host drives time with
// freeze(t) or seek(t); the scene never plays on its own clock there.
const EMBED = window.__DIORAMA_EMBED === true;
let frozen = params.has('t') ? parseFloat(params.get('t')) : EMBED ? 0 : null;
const origin = performance.now() - (params.has('from') ? parseFloat(params.get('from')) : 0) * 1000;

resize();
window.addEventListener('resize', () => { resize(); if (frozen != null) draw(frozen); });
draw(frozen ?? 0);

function tick(now) {
  // Momentum: damped orbit keeps easing after release; its change event redraws a frozen frame.
  if (SPIN && orbit) orbit.controls.update();
  if (frozen == null) draw((now - origin) / 1000);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

window.__diorama = {
  THREE, scene, camera, renderer, post, cast, mats, stage, twin, lights, LOOP, C,
  entities: { surgeonA: cast.surgeonA.group, surgeonB: cast.surgeonB.group, nurse: cast.nurse.group, anesthetist: cast.anesthetist.group, instrument: props.instrument },
  freeze(t) {
    // QA freezes from the hero pose: undo any user orbit first. Harness cameras
    // set directly (frames.mjs portraits) are left alone.
    if (userMoved) { orbit?.reset(); userMoved = false; }
    frozen = t;
    return draw(t);
  },
  // Like freeze(t) but keeps the viewer's orbit: for scrubbers on explore pages.
  seek(t) { frozen = t; return draw(t); },
  play() { frozen = null; },
  fronts: frontsAt,
  view(pos, target) {
    if (!pos) { orbit?.reset(); userMoved = false; return; }
    camera.position.set(...pos);
    camera.lookAt(...target);
    camera.updateProjectionMatrix();
  },
  audit: {
    loop: LOOP,
    slab: { x0: -5.5, x1: 5.5, z0: -4.25, z1: 4.25, margin: 0.35 },
    movers: [],
    emitters: [],
  },
};
window.__dioramaReady = true;
