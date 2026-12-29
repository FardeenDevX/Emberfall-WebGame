import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = { devicePixelRatio: 1 };
}
if (typeof (globalThis as Record<string, unknown>).document === 'undefined') {
  const stubGradient = { addColorStop: () => {} };
  const stubCtx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return () => stubGradient;
        }
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 128,
      height: 128,
      getContext: () => stubCtx,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
}

import { PhysicsWorld } from '../src/game/PhysicsWorld';
import {
  HOUSE_BLUEPRINTS,
  LANDMARK_PLACEMENTS,
  WORLD_LAYOUT,
} from '../src/game/VillageLayout';
import {
  createValleyEnvironment,
  VALLEY_CONFIG,
  valleyHeightAt,
} from '../src/game/ValleyEnvironment';
import { createVillageWorld, groundHeightAt } from '../src/game/VillageWorld';

test('valleyHeightAt stays submerged beneath the 58m flat village plateau and rises into surrounding mountain peaks', () => {
  // Inner village plateau must remain strictly clear (<= 0)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const x = Math.cos(a) * (WORLD_LAYOUT.flatPlateauRadius - 1.0);
    const z = Math.sin(a) * (WORLD_LAYOUT.flatPlateauRadius - 1.0);
    assert.ok(valleyHeightAt(x, z) <= 0, `Valley terrain pokes into plateau at (${x}, ${z})`);
  }

  // Outer peaks rise impressively around the valley amphitheater
  let maxPeak = 0;
  for (let a = 0; a < 36; a++) {
    const ang = (a / 36) * Math.PI * 2;
    const h = valleyHeightAt(Math.cos(ang) * 210, Math.sin(ang) * 210);
    assert.ok(Number.isFinite(h), 'Valley height must be finite');
    if (h > maxPeak) maxPeak = h;
  }
  assert.ok(maxPeak > 45, `Expected dramatic alpine peaks >45m, got ${maxPeak.toFixed(1)}m`);
});

test('createValleyEnvironment builds sky dome, cliff, waterfall, alpine lake, spruce forest, LOD, and scales cleanly with quality', () => {
  const env = createValleyEnvironment(4, false);
  const scene = new THREE.Scene();
  scene.add(env.group);

  assert.equal(env.group.name, 'ValleyEnvironmentGroup');
  assert.ok(env.skyMesh.geometry);
  assert.ok(env.cliffMesh.geometry);
  assert.ok(env.waterfallMesh.geometry);
  assert.ok(env.lakeMesh.geometry);
  assert.ok(env.stats.heroSpruceMax > 80, 'Expected substantial hero spruce forest ring');
  assert.ok(env.stats.farSpruceMax > 150, 'Expected distant conifer LOD silhouettes');
  assert.ok(env.stats.talusBoulderCount > 40, 'Expected alpine talus & shore boulders');

  // Waterfall aligns horizontally with the alpine lake plunge pool
  assert.equal(env.waterfallMesh.position.x, VALLEY_CONFIG.waterfallX);
  assert.ok(
    Math.abs(env.waterfallMesh.position.z - VALLEY_CONFIG.lakeCenterZ) <
      VALLEY_CONFIG.lakeRadiusZ,
    'Waterfall must plunge into the northern alpine lake'
  );

  // Confirm zero hero spruce trees intrude inside the protected village plateau, buildings, or spawn
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  for (let i = 0; i < env.heroSpruceInst.count; i++) {
    env.heroSpruceInst.getMatrixAt(i, mat4);
    pos.setFromMatrixPosition(mat4);
    assert.ok(
      Math.hypot(pos.x, pos.z) >= WORLD_LAYOUT.flatPlateauRadius + 4,
      `Spruce tree intrudes plateau at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`
    );
    assert.ok(
      Math.hypot(pos.x - WORLD_LAYOUT.spawnPosition.x, pos.z - WORLD_LAYOUT.spawnPosition.z) > 30
    );
    for (const h of HOUSE_BLUEPRINTS) {
      assert.ok(Math.hypot(pos.x - h.x, pos.z - h.z) > 15);
    }
    for (const l of LANDMARK_PLACEMENTS) {
      assert.ok(Math.hypot(pos.x - l.x, pos.z - l.z) > 15);
    }
  }

  // Quality scaling decreases instance counts predictably
  env.setQuality('high');
  const highCount = env.heroSpruceInst.count;
  env.setQuality('medium');
  const medCount = env.heroSpruceInst.count;
  env.setQuality('low');
  const lowCount = env.heroSpruceInst.count;
  assert.ok(highCount > medCount && medCount > lowCount);

  // Zero-error animated updates and clean disposal
  env.update(1.5, 0.016);
  env.update(4.2, 0.016);
  env.dispose();
  assert.equal(env.group.parent, null);
});

test('VillageWorld integrates ValleyEnvironmentGroup while keeping flat plateau and spawn untouched', async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  GLTFLoader.prototype.loadAsync = async () => ({ scene: new THREE.Group() } as any);
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const fakeRenderer = { capabilities: { getMaxAnisotropy: () => 4 } } as unknown as THREE.WebGLRenderer;

  try {
    const world = createVillageWorld(scene, fakeRenderer, physics, true);
    assert.ok(
      world.group.children.some((c) => c.name === 'ValleyEnvironmentGroup'),
      'Expected ValleyEnvironmentGroup mounted inside VillageWorld'
    );
    assert.equal(groundHeightAt(0, 0), 0);
    assert.equal(groundHeightAt(WORLD_LAYOUT.spawnPosition.x, WORLD_LAYOUT.spawnPosition.z), 0);

    world.setQuality('medium', true);
    world.update(2.0, 0.016);
    world.dispose();
    assert.equal(world.group.parent, null);
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
    physics.dispose();
  }
});
