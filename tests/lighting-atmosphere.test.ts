import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createInstancedPropMeshes } from '../src/game/VillageAssets';
import { createVillageWorld } from '../src/game/VillageWorld';
import { PhysicsWorld } from '../src/game/PhysicsWorld';

function installVillageTextureMock(): () => void {
  const origDoc = (globalThis as any).document;
  const origCreateEl = origDoc?.createElement?.bind(origDoc);
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    setLineDash() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    roundRect() {},
    fill() {},
    stroke() {},
    fillRect() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };
  (globalThis as any).document = {
    ...(origDoc ?? {}),
    createElement(tag: string) {
      if (tag === 'canvas') {
        return { width: 128, height: 128, getContext: () => fakeCtx };
      }
      return origCreateEl ? origCreateEl(tag) : {};
    },
  };
  return () => {
    (globalThis as any).document = origDoc;
  };
}

test('Phase 4 lighting rig maintains bounded light counts, warm dusk fog, and scalable quality tiers', async () => {
  const restoreDoc = installVillageTextureMock();
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  GLTFLoader.prototype.loadAsync = async () => ({ scene: new THREE.Group() } as any);
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const fakeRenderer = {
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as THREE.WebGLRenderer;

  try {
    const world = createVillageWorld(scene, fakeRenderer, physics, false);

    let hemiCount = 0;
    let dirCount = 0;
    let pointCount = 0;
    let sunLight: THREE.DirectionalLight | null = null;
    let motes: THREE.Points | null = null;

    world.group.traverse((obj) => {
      if (obj instanceof THREE.HemisphereLight) hemiCount++;
      if (obj instanceof THREE.DirectionalLight) {
        dirCount++;
        if (obj.castShadow) sunLight = obj;
      }
      if (obj instanceof THREE.Points) motes = obj;
      if (obj instanceof THREE.PointLight) pointCount++;
    });

    assert.equal(hemiCount, 1, 'Expected exactly 1 HemisphereLight');
    assert.equal(dirCount, 2, 'Expected exactly 2 DirectionalLights (sun + twilight rim)');
    assert.equal(pointCount, 3, 'Expected exactly 3 lantern PointLights before async bonfires');
    const foundSun = sunLight as THREE.DirectionalLight | null;
    const foundMotes = motes as THREE.Points | null;
    assert.ok(foundSun, 'Expected shadow-casting golden-hour sunLight');
    assert.ok(foundMotes, 'Expected ambient floating embers Points layer');

    const fog = scene.fog as THREE.FogExp2;
    assert.ok(fog instanceof THREE.FogExp2, 'Expected FogExp2 atmospheric fog');
    assert.ok(fog.density > 0.003 && fog.density < 0.005, `Unexpected fog density: ${fog.density}`);

    // Scalable quality tiers: low -> medium -> high
    world.setQuality('low', false);
    assert.equal(foundSun.castShadow, false);
    assert.equal(foundMotes.visible, false);
    assert.ok(fog.density > 0.0044, 'Low quality should tighten fog slightly');

    world.setQuality('medium', false);
    assert.equal(foundSun.castShadow, true);
    assert.equal(foundSun.shadow.mapSize.width, 1024);
    assert.equal(foundMotes.visible, true);

    world.setQuality('high', false);
    assert.equal(foundSun.castShadow, true);
    assert.equal(foundSun.shadow.mapSize.width, 2048);
    assert.equal(foundMotes.visible, true);

    world.dispose();
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
    physics.dispose();
    restoreDoc();
  }
});

test('createInstancedPropMeshes respects selective castShadow override for small ground clutter', () => {
  const sample = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.4, 0.4),
    new THREE.MeshStandardMaterial({ color: 0x886644 })
  );
  sample.add(mesh);

  const tracked: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    tracked.push(item);
    return item;
  };
  const targets: THREE.Object3D[] = [];

  const clutterGroup = createInstancedPropMeshes(
    sample,
    [{ x: 0, z: 0, rotY: 0 }],
    false,
    track,
    { kind: 'prop', propName: 'Grain Sack', surfaceMaterial: 'foliage' },
    targets,
    false
  );
  const clutterInst = clutterGroup.children[0] as THREE.InstancedMesh;
  assert.equal(clutterInst.castShadow, false);
  assert.equal(clutterInst.receiveShadow, true);

  const solidGroup = createInstancedPropMeshes(
    sample,
    [{ x: 2, z: 0, rotY: 0 }],
    false,
    track,
    { kind: 'prop', propName: 'Wooden Fence', surfaceMaterial: 'wood' },
    targets
  );
  const solidInst = solidGroup.children[0] as THREE.InstancedMesh;
  assert.equal(solidInst.castShadow, true);
  assert.equal(solidInst.receiveShadow, true);

  tracked.forEach((d) => d.dispose());
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});
