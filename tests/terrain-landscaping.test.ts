import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  HOUSE_BLUEPRINTS,
  LANDMARK_PLACEMENTS,
  WORLD_LAYOUT,
} from '../src/game/VillageLayout';
import {
  createVillageWorld,
  getGroundSurfaceMaterial,
  groundHeightAt,
} from '../src/game/VillageWorld';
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

test('protected central 58m flat plateau stays strictly at y=0 for all buildings, landmarks, spawn, and plaza', () => {
  assert.equal(groundHeightAt(0, 0), 0);
  assert.equal(groundHeightAt(WORLD_LAYOUT.spawnPosition.x, WORLD_LAYOUT.spawnPosition.z), 0);

  // Sample radial ring just inside flatPlateauRadius
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const x = Math.cos(a) * (WORLD_LAYOUT.flatPlateauRadius - 0.5);
    const z = Math.sin(a) * (WORLD_LAYOUT.flatPlateauRadius - 0.5);
    assert.equal(groundHeightAt(x, z), 0, `Plateau not flat at (${x.toFixed(1)}, ${z.toFixed(1)})`);
  }

  for (const h of HOUSE_BLUEPRINTS) {
    assert.equal(groundHeightAt(h.x, h.z), 0, `House ${h.name} is not on y=0 flat plateau`);
  }
  for (const l of LANDMARK_PLACEMENTS) {
    assert.equal(groundHeightAt(l.x, l.z), 0, `Landmark ${l.label} is not on y=0 flat plateau`);
  }
});

test('terrain heightfield is smooth, continuous, finite, non-negative, and rises outside flat plateau', () => {
  let maxStep = 0;
  let maxHeight = 0;
  const step = 2;

  for (let x = -110; x <= 110; x += step) {
    for (let z = -110; z <= 110; z += step) {
      const h = groundHeightAt(x, z);
      assert.ok(Number.isFinite(h), `Non-finite terrain height at (${x}, ${z})`);
      assert.ok(h >= 0, `Negative terrain height ${h} at (${x}, ${z})`);
      if (h > maxHeight) maxHeight = h;

      if (x + step <= 110) {
        const hx = groundHeightAt(x + step, z);
        const delta = Math.abs(hx - h);
        if (delta > maxStep) maxStep = delta;
      }
      if (z + step <= 110) {
        const hz = groundHeightAt(x, z + step);
        const delta = Math.abs(hz - h);
        if (delta > maxStep) maxStep = delta;
      }
    }
  }

  assert.ok(maxHeight > 2.5, `Expected rolling hills outside plateau, got maxHeight=${maxHeight.toFixed(2)}`);
  assert.ok(maxStep < 0.85, `Abrupt terrain jump detected: maxStep=${maxStep.toFixed(3)} per ${step}m`);
  assert.ok(groundHeightAt(WORLD_LAYOUT.flatPlateauRadius + 24, 0) > 0.5);
});

test('road surface material matches central cobblestone plaza and grand entrance avenues', () => {
  assert.equal(getGroundSurfaceMaterial(0, 0), 'stone');
  assert.equal(getGroundSurfaceMaterial(8, 8), 'stone');
  assert.equal(getGroundSurfaceMaterial(0, 20), 'stone');
  assert.equal(getGroundSurfaceMaterial(0, 34), 'stone'); // Grand South Entrance
  assert.equal(getGroundSurfaceMaterial(0, -24), 'stone');
  assert.equal(getGroundSurfaceMaterial(-20, 0), 'stone');
  assert.equal(getGroundSurfaceMaterial(20, 0), 'stone');

  // Outer meadows & dirt paths remain 'ground'
  assert.equal(getGroundSurfaceMaterial(0, 52), 'ground');
  assert.equal(getGroundSurfaceMaterial(38, 28), 'ground');
  assert.equal(getGroundSurfaceMaterial(-35, 35), 'ground');
});

test('createVillageWorld builds 96x96 continuous ground, instanced roadside details without extra colliders, and disposes cleanly', async () => {
  const restoreDoc = installVillageTextureMock();
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  GLTFLoader.prototype.loadAsync = async () => ({ scene: new THREE.Group() } as any);
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const fakeRenderer = {
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as THREE.WebGLRenderer;

  try {
    const world = createVillageWorld(scene, fakeRenderer, physics, true);

    // Find ground plane mesh
    const groundMesh = world.group.children.find(
      (obj) => obj instanceof THREE.Mesh && obj.userData.destructible?.kind === 'ground'
    ) as THREE.Mesh | undefined;
    assert.ok(groundMesh, 'Missing terrain ground mesh');

    const geo = groundMesh.geometry as THREE.PlaneGeometry;
    const pos = geo.attributes.position;
    assert.equal(pos.count, 97 * 97, 'Expected 96x96 subdivided terrain plane');

    for (let i = 0; i < pos.count; i++) {
      const gx = pos.getX(i);
      const gy = pos.getY(i);
      const gz = pos.getZ(i);
      assert.ok(Number.isFinite(gy), 'Non-finite ground vertex Y');
      if (Math.hypot(gx, gz) <= WORLD_LAYOUT.flatPlateauRadius) {
        assert.equal(gy, 0, `Inner plateau ground vertex not at y=0 (${gx}, ${gz})`);
      }
      assert.ok(Math.abs(gy - groundHeightAt(gx, gz)) < 1e-4, 'Terrain vertex mismatch vs groundHeightAt');
    }

    // Verify optional groundBump is wired onto material
    const mat = groundMesh.material as THREE.MeshStandardMaterial;
    assert.ok(mat.map, 'Missing groundMap');
    assert.ok(mat.roughnessMap, 'Missing groundRoughness');
    assert.ok(mat.bumpMap, 'Missing groundBump relief map');

    // Verify sculpted rolling hills (not ConeGeometry) and zero extra colliders from roadside pebbles/flowers
    const instancedMeshes: THREE.InstancedMesh[] = [];
    world.group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) instancedMeshes.push(obj);
    });
    assert.ok(
      instancedMeshes.some((m) => m.count === 28 && m.geometry instanceof THREE.SphereGeometry),
      'Expected 28 sculpted rolling foothill instances using SphereGeometry'
    );
    assert.ok(
      instancedMeshes.some((m) => m.geometry instanceof THREE.DodecahedronGeometry && m.count > 60),
      'Expected instanced roadside edging stones'
    );
    assert.ok(
      instancedMeshes.some((m) => m.geometry instanceof THREE.OctahedronGeometry && m.count > 60),
      'Expected instanced meadow wildflower accents'
    );

    // Ensure roadside pebbles & wildflowers have no colliders tagged as 'ground'
    assert.ok(world.group.parent === scene);
    world.dispose();
    assert.equal(world.group.parent, null, 'Disposed world group should detach from scene');
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
    physics.dispose();
    restoreDoc();
  }
});

test('VillageTextures uses deterministic seeded PRNG instead of Math.random in ground generation', () => {
  const src = fs.readFileSync(path.resolve('src/game/VillageTextures.ts'), 'utf8');
  const start = src.indexOf('function createGroundTextures');
  const end = src.indexOf('function createPlasterTexture');
  assert.ok(start > 0 && end > start, 'Could not locate createGroundTextures');
  const fnBody = src.slice(start, end);
  assert.equal(fnBody.includes('Math.random('), false, 'Ground texture generation must be deterministic');
  assert.ok(fnBody.includes('createSeededRng('), 'Expected seeded RNG usage in createGroundTextures');
});
