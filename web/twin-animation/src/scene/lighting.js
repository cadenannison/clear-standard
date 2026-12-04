import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createLighting(renderer, scene) {
  // Interior calibration (DESIGN.md): brighter hemisphere for a white room.
  const hemi = new THREE.HemisphereLight(0xeef6f4, 0x9aa3a0, 0.62);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff8ee, 2.7);
  // High and slightly left so the back walls do not shadow the room.
  sun.position.set(-5, 22, 13);
  sun.target.position.set(0, -0.4, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -8.5;
  sun.shadow.camera.right = 8.5;
  sun.shadow.camera.top = 8.5;
  sun.shadow.camera.bottom = -8.5;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 70;
  sun.shadow.bias = -0.00022;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 1.0;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xd2ecef, 0.6);
  fill.position.set(19, 13, -15);
  fill.target.position.set(0, -0.5, 0);
  scene.add(fill);
  scene.add(fill.target);

  // Aquatic subjects set scene.userData.aquatic = true before lighting.
  // A dry scene must not get a cyan bounce from below the deck.
  let waterBounce = null;
  if (scene.userData.aquatic) {
    waterBounce = new THREE.PointLight(0x74cfd2, 1.7, 11, 2.0);
    waterBounce.position.set(0.3, -0.9, 0.0);
    scene.add(waterBounce);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const env = pmrem.fromScene(envScene, 0.035).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.18;
  pmrem.dispose();
  envScene.dispose?.();

  return { sun, hemi, fill, waterBounce, env };
}
