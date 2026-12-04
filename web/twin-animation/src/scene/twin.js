import * as THREE from 'three';
import { C } from '../core/palette.js';
import { SCENE, SCAN, TAGS, TL, win, smoother, easeOutBack, clamp } from '../config.js';

/**
 * The digital-twin pass.
 *
 * Two scan fronts sweep along n (the camera's screen-right): the SCAN front turns
 * the room into its twin, the RESTORE front turns it back. With s = dot(p, n):
 *   twin  where  sR < s < sF
 *   solid everywhere else
 * Solids and their twin copies share the same geometry and swap by complementary
 * clip planes, so there is no opacity fade on any solid (skill rule), and the
 * boundary is exact on every frame.
 */
const N = new THREE.Vector3(...SCAN.n).normalize();
const OFF_LO = SCAN.sMin - 1.0;
const OFF_HI = SCAN.sMax + 1.0;

export function frontsAt(t) {
  const sF = t < TL.scan[0] ? OFF_LO : t < TL.scan[1] ? THREE.MathUtils.lerp(SCAN.sMin, SCAN.sMax, smoother(win(t, TL.scan[0], TL.scan[1]))) : OFF_HI;
  const sR = t < TL.restore[0] ? OFF_LO : t < TL.restore[1] ? THREE.MathUtils.lerp(SCAN.sMin, SCAN.sMax, smoother(win(t, TL.restore[0], TL.restore[1]))) : OFF_HI;
  // Before the scan both fronts are off-low (no twin); after the restore both are off-high.
  return { sF, sR: t < TL.scan[0] ? OFF_LO : sR };
}

const cmat = (hex) => new THREE.Color(hex);

export function tagTexture(lines, light = false) {
  const cw = 640;
  const ch = 176;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d');
  const r = 26;
  g.clearRect(0, 0, cw, ch);
  g.beginPath();
  g.moveTo(r, 4);
  g.arcTo(cw - 4, 4, cw - 4, ch - 4, r);
  g.arcTo(cw - 4, ch - 4, 4, ch - 4, r);
  g.arcTo(4, ch - 4, 4, 4, r);
  g.arcTo(4, 4, cw - 4, 4, r);
  g.closePath();
  g.fillStyle = light ? C.paper : C.navy0;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = light ? C.cyan3 : C.cyan2;
  g.stroke();
  g.fillStyle = C.yellow;
  g.beginPath();
  g.arc(44, 58, 12, 0, Math.PI * 2);
  g.fill();
  g.textBaseline = 'middle';
  // Auto-fit each line to the card so long readouts never clip.
  const fit = (text, size, maxW) => {
    let px = size;
    g.font = `bold ${px}px monospace`;
    while (px > 20 && g.measureText(text).width > maxW) g.font = `bold ${--px}px monospace`;
  };
  g.fillStyle = light ? C.navy1 : C.cyan0;
  fit(lines[0], 54, cw - 72 - 26);
  g.fillText(lines[0], 72, 60);
  g.fillStyle = light ? C.cyan4 : C.cyan2;
  fit(lines[1] ?? '', 40, cw - 72 - 26);
  g.fillText(lines[1] ?? '', 72, 124);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

export function createTwin({ scene, roots, exclude = new Set(), camera }) {
  // Solid planes (clipIntersection): clipped only where s < sF AND s > sR.
  const solidA = new THREE.Plane(N.clone(), 0);
  const solidB = new THREE.Plane(N.clone().negate(), 0);
  // Twin planes (union): visible only where s < sF AND s > sR.
  const twinA = new THREE.Plane(N.clone().negate(), 0);
  const twinB = new THREE.Plane(N.clone(), 0);
  const solidPlanes = [solidA, solidB];
  const twinPlanes = [twinA, twinB];

  const { hx, hz } = SCENE.slab;
  const slabPlanes = [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), hx - 0.01),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), hx - 0.01),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), hz - 0.01),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), hz - 0.01),
  ];

  const body = new THREE.MeshLambertMaterial({
    color: cmat(C.navy2), clippingPlanes: twinPlanes,
    polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2,
  });
  const edge = new THREE.LineBasicMaterial({ color: cmat(C.cyan2), clippingPlanes: twinPlanes });
  const edgeSoft = new THREE.LineBasicMaterial({ color: cmat(C.cyan4), clippingPlanes: twinPlanes });
  const dots = new THREE.PointsMaterial({ color: cmat(C.cyan1), size: 2.0, sizeAttenuation: false, clippingPlanes: twinPlanes });

  // 1. Every solid material gets the solid planes.
  const solidMats = new Set();
  const meshes = [];
  for (const r of roots) {
    r.traverse((o) => {
      if (!o.isMesh || exclude.has(o)) return;
      meshes.push(o);
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => solidMats.add(m));
    });
  }
  for (const m of solidMats) {
    m.clippingPlanes = solidPlanes;
    m.clipIntersection = true;
    m.needsUpdate = true;
  }

  // 2. Twin copies: navy body + cyan feature edges (+ a point cloud on actors/props).
  const edgeCache = new Map();
  const dotCache = new Map();
  let edgeCount = 0;
  let dotCount = 0;
  for (const o of meshes) {
    const ms = Array.isArray(o.material) ? o.material[0] : o.material;
    if (ms.transparent || o.userData.noTwin) continue; // halos and contact shadows
    const geo = o.geometry;
    const twinBody = new THREE.Mesh(geo, body);
    twinBody.userData.twin = true;
    twinBody.castShadow = false;
    twinBody.receiveShadow = false;
    o.add(twinBody);
    let eg = edgeCache.get(geo.uuid);
    if (!eg) {
      eg = new THREE.EdgesGeometry(geo, 28);
      edgeCache.set(geo.uuid, eg);
    }
    if (eg.attributes.position.count > 0) {
      const l = new THREE.LineSegments(eg, o.userData.softEdges ? edgeSoft : edge);
      l.userData.twin = true;
      o.add(l);
      edgeCount += eg.attributes.position.count / 2;
    }
    if (o.userData.twinDots !== false) {
      let dg = dotCache.get(geo.uuid);
      if (!dg) {
        const src = geo.attributes.position;
        const stride = src.count > 600 ? 11 : src.count > 120 ? 6 : 3;
        const arr = [];
        for (let i = 0; i < src.count; i += stride) arr.push(src.getX(i), src.getY(i), src.getZ(i));
        dg = new THREE.BufferGeometry();
        dg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        dotCache.set(geo.uuid, dg);
      }
      const pts = new THREE.Points(dg, dots);
      pts.userData.twin = true;
      o.add(pts);
      dotCount += dg.attributes.position.count;
    }
  }

  // 3. Survey grid on the floor and the two back walls.
  const grid = [];
  const step = 0.55;
  const H = SCENE.wallH;
  const fx = -hx + SCENE.wallT + 0.03;
  const fz = -hz + SCENE.wallT + 0.03;
  for (let x = -hx; x <= hx + 1e-6; x += step) grid.push(x, 0.03, -hz, x, 0.03, hz);
  for (let z = -hz; z <= hz + 1e-6; z += step) grid.push(-hx, 0.03, z, hx, 0.03, z);
  for (let x = -hx; x <= hx + 1e-6; x += step) grid.push(x, 0, fz, x, H, fz);
  for (let y = 0; y <= H + 1e-6; y += step) grid.push(-hx, y, fz, hx, y, fz);
  for (let z = -hz; z <= hz + 1e-6; z += step) grid.push(fx, 0, z, fx, H, z);
  for (let y = 0; y <= H + 1e-6; y += step) grid.push(fx, y, -hz, fx, y, hz);
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3));
  const gridLines = new THREE.LineSegments(gridGeo, edgeSoft);
  gridLines.userData.twin = true;
  scene.add(gridLines);

  // 4. Scan bars: a light sheet seen nearly edge-on, two palette steps wide.
  const M = new THREE.Vector3(N.z * -1, 0, N.x).normalize(); // along the sheet, horizontal
  const barQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(N, new THREE.Vector3(0, 1, 0), M));
  const mkBar = (thick, colour, hgt) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(thick, hgt, 18),
      new THREE.MeshBasicMaterial({ color: cmat(colour), clippingPlanes: slabPlanes })
    );
    m.quaternion.copy(barQ);
    m.castShadow = false;
    m.receiveShadow = false;
    m.renderOrder = 4;
    scene.add(m);
    return m;
  };
  const scanCore = mkBar(0.05, C.cyan1, H - 0.04);
  const scanGlow = mkBar(0.2, C.cyan3, H - 0.06);
  const scanTail = mkBar(0.24, C.cyan4, 0.03); // floor trace trailing the front
  const restoreCore = mkBar(0.04, C.cyan0, H - 0.04);
  const restoreGlow = mkBar(0.14, C.cyan2, H - 0.06);

  // 5. Data tags: card (billboard), leader, anchor dot.
  const tags = TAGS.map((spec) => {
    const g = new THREE.Group();
    g.name = `tag-${spec.id}`;
    const anchor = new THREE.Vector3(...spec.anchor);
    const top = anchor.clone().add(new THREE.Vector3(...spec.lift));
    const card = new THREE.Mesh(
      new THREE.PlaneGeometry(1.52, 0.418),
      new THREE.MeshBasicMaterial({ map: tagTexture(spec.lines, spec.light), alphaTest: 0.5, side: THREE.DoubleSide, depthTest: true })
    );
    card.renderOrder = 6;
    card.position.copy(top);
    g.add(card);
    const leader = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshBasicMaterial({ color: cmat(C.cyan2) }));
    g.add(leader);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: cmat(C.yellow) }));
    dot.position.copy(anchor);
    g.add(dot);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 4, 20), new THREE.MeshBasicMaterial({ color: cmat(C.cyan1) }));
    ring.position.copy(anchor);
    g.add(ring);
    scene.add(g);
    return { spec, g, card, leader, dot, ring, anchor, top, s: anchor.dot(N) };
  });

  const up = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();

  function setBar(m, s, on) {
    m.visible = on;
    if (on) m.position.copy(N).multiplyScalar(s).setY(m.geometry.parameters.height / 2 + 0.012);
  }

  // fronts (optional): pin the scan fronts, e.g. { sF: Infinity-ish, sR: -Infinity-ish }
  // to hold the whole room in its twin (scenario timelapse). Default: the hero beat sheet.
  function update(t, scannerLens, fronts = null) {
    const { sF, sR } = fronts ?? frontsAt(t);
    solidA.constant = -sF;
    solidB.constant = sR;
    twinA.constant = sF;
    twinB.constant = -sR;

    const scanning = !fronts && t >= TL.scan[0] && t < TL.scan[1];
    const restoring = !fronts && t >= TL.restore[0] && t < TL.restore[1];
    setBar(scanCore, sF, scanning);
    setBar(scanGlow, sF - 0.1, scanning);
    setBar(scanTail, sF - 0.18, scanning);
    setBar(restoreCore, sR, restoring);
    setBar(restoreGlow, sR + 0.06, restoring);

    // Scanner lens: engage, work, settle (machine grammar).
    if (scannerLens) {
      const on = smoother(win(t, TL.scannerOn[0], TL.scannerOn[0] + 0.25)) * (1 - smoother(win(t, TL.scannerOn[1] - 0.15, TL.scannerOn[1])));
      scannerLens.material.color.set(on > 0.5 ? C.cyan0 : C.cyan3);
      scannerLens.scale.setScalar(1 + 0.25 * on);
    }

    // Tags open as the scan passes their anchor and close as the restore passes it.
    for (const tg of tags) {
      const open = clamp((sF - tg.s) / SCAN.tagEase, 0, 1);
      const close = clamp((tg.s - sR) / SCAN.tagEase, 0, 1);
      const a = tg.spec.always ? 1 : Math.min(open, close);
      const k = easeOutBack(a);
      const vis = a > 0.03;
      tg.g.visible = vis;
      if (!vis) continue;
      const lift = tmp.copy(tg.top).sub(tg.anchor).multiplyScalar(Math.min(1, a * 1.25));
      tg.card.position.copy(tg.anchor).add(lift);
      tg.card.quaternion.copy(camera.quaternion);
      tg.card.scale.setScalar(Math.max(0.001, k));
      const len = Math.max(0.001, lift.length() - 0.2 * k);
      tg.leader.scale.set(1, len, 1);
      tg.leader.position.copy(tg.anchor).addScaledVector(lift.clone().normalize(), len / 2);
      tg.leader.quaternion.setFromUnitVectors(up, lift.clone().normalize());
      tg.ring.quaternion.copy(camera.quaternion);
      tg.ring.scale.setScalar(0.6 + 0.6 * k);
    }
    return { sF, sR };
  }

  return {
    update,
    tags,
    twinBounds: { lo: OFF_LO, hi: OFF_HI },
    stats: { solidMaterials: solidMats.size, meshes: meshes.length, edges: edgeCount, dots: dotCount },
    planes: { solidPlanes, twinPlanes },
  };
}
