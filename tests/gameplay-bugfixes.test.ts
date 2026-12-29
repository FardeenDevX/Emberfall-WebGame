import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';

if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = {
    devicePixelRatio: 1,
    performance: globalThis.performance,
  };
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

import { DebrisManager } from '../src/game/DebrisManager';
import { EffectsManager } from '../src/game/Effects';
import { ParticleTextureLibrary } from '../src/game/ParticleTextureLibrary';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { VALLEY_CONFIG } from '../src/game/ValleyEnvironment';
import { WORLD_LAYOUT } from '../src/game/VillageLayout';
import { createVillageWorld, groundHeightAt } from '../src/game/VillageWorld';
import {
  createLowerBodyWizardClip,
  createRootMotionFreeWizardClip,
  createUpperBodyWizardClip,
  resolveWizardLocomotionState,
  resolveWizardUpperBodyState,
} from '../src/game/WizardModelAdapter';

const mockRenderer = {
  capabilities: { getMaxAnisotropy: () => 4 },
} as unknown as THREE.WebGLRenderer;

test('BUG 1: Rapier terrain heightfield matches groundHeightAt across plateau, roads, slopes, and hills', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const world = createVillageWorld(scene, mockRenderer, physics, true);

  try {
    const samples: Array<[string, number, number]> = [
      ['plaza center', 0, 0],
      ['spawn point', WORLD_LAYOUT.spawnPosition.x, WORLD_LAYOUT.spawnPosition.z],
      ['south avenue', 0, 32],
      ['west trade road', -28, 0],
      ['plateau rim east', 56, 0],
      ['gentle slope east', 68, 12],
      ['outer slope east', 84, 8],
      ['outer hill SE', 72, 72],
      ['outer hill SW', -76, 68],
      ['outer forest NE', 64, -64],
      ['outer forest NW', -68, -62],
      ['steep perimeter north', 24, -84],
    ];

    for (const [label, x, z] of samples) {
      const expectedY = groundHeightAt(x, z);
      const hit = physics.castStaticRay({ x, y: 40, z }, { x: 0, y: -1, z: 0 }, 80);
      assert.ok(hit, `Expected terrain collider hit at ${label} (${x}, ${z})`);
      const hitTag = physics.getColliderTag(hit.colliderHandle);
      // Skip spots directly underneath a tall building or tree trunk; check ground tags strictly
      if (hitTag?.kind === 'ground') {
        assert.ok(
          Math.abs(hit.point.y - expectedY) < 0.08,
          `Heightfield mismatch at ${label} (${x}, ${z}): hit=${hit.point.y.toFixed(3)}, expected=${expectedY.toFixed(3)}`
        );
      }
    }

    // Walk the Rapier character capsule outward onto a clear eastern slope (z = 0, x = 44 -> 82)
    // and verify the player rises with the visual hill instead of sinking to y = 0.
    const startFoot = physics.getPlayerFootPosition();
    assert.equal(groundHeightAt(startFoot.x, startFoot.z), 0, 'Spawn terrain lies on flat plateau y = 0');
    assert.ok(startFoot.y >= 0 && startFoot.y <= 0.2, `Spawn foot height should be near plateau (got ${startFoot.y})`);
    let maxSlopeY = 0;
    for (let step = 0; step < 90; step += 1) {
      const res = physics.movePlayer(0.75, -0.35, 0);
      if (res.x > 64) {
        const terrainY = groundHeightAt(res.x, res.z);
        assert.ok(
          res.y >= terrainY - 0.18,
          `Player sank into slope at x=${res.x.toFixed(2)}: playerY=${res.y.toFixed(3)} < terrainY=${terrainY.toFixed(3)}`
        );
        maxSlopeY = Math.max(maxSlopeY, res.y);
      }
    }
    assert.ok(maxSlopeY > 0.8, `Expected player to climb above 0.8m on outer hill, reached ${maxSlopeY.toFixed(3)}m`);

    // Verify camera far plane encloses the 310m ValleySkyDome so horizon never clips into black void
    const engineSrc = fs.readFileSync(path.resolve('src/game/SandboxEngine.ts'), 'utf8');
    const farMatch = engineSrc.match(/new THREE\.PerspectiveCamera\([^,]+,[^,]+,[^,]+,\s*(\d+)\s*\)/);
    assert.ok(farMatch, 'PerspectiveCamera constructor found');
    assert.ok(Number(farMatch[1]) > 310, `Expected camera far > 310m sky dome radius, got ${farMatch[1]}`);
  } finally {
    world.dispose();
    physics.dispose();
  }
});

test('BUG 1: Tree trunk colliders sit on sloped terrain and northern village trees stay clear of alpine lake', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const world = createVillageWorld(scene, mockRenderer, physics, true);

  try {
    let treeColliders = 0;
    let submergedTrees = 0;
    let floatingTrunkColliders = 0;

    const rx = VALLEY_CONFIG.lakeRadiusX + 1.0;
    const rz = VALLEY_CONFIG.lakeRadiusZ + 1.0;

    physics.world.forEachCollider((col) => {
      const tag = physics.getColliderTag(col.handle);
      if (tag?.kind !== 'tree') return;
      treeColliders += 1;
      const pos = col.translation();
      const dx = (pos.x - VALLEY_CONFIG.lakeCenterX) / rx;
      const dz = (pos.z - VALLEY_CONFIG.lakeCenterZ) / rz;
      if (dx * dx + dz * dz <= 1.0) submergedTrees += 1;

      const gy = groundHeightAt(pos.x, pos.z);
      if (pos.y < gy + 0.5) floatingTrunkColliders += 1;
    });

    assert.equal(treeColliders, 120, 'Expected synchronous cylinder trunk colliders for all 120 village trees');
    assert.equal(submergedTrees, 0, 'No village tree trunk may sit inside the alpine tarn lake');
    assert.equal(floatingTrunkColliders, 0, 'All tree trunk colliders must sit above local groundHeightAt(x, z)');
  } finally {
    world.dispose();
    physics.dispose();
  }
});

test('BUG 2: Wizard split-rig clips are mathematically disjoint and preserve live locomotion during casting', () => {
  const gltf = JSON.parse(
    fs.readFileSync(path.resolve('public/assets/characters/wizard/Wizard.gltf'), 'utf8')
  ) as {
    nodes: Array<{ name?: string }>;
    animations: Array<{
      name: string;
      channels: Array<{ target: { node: number; path: string } }>;
    }>;
  };

  for (const clipName of ['Spell1', 'Spell2', 'Staff_Attack', 'Walk', 'Run_Weapon']) {
    const anim = gltf.animations.find((a) => a.name === clipName);
    assert.ok(anim, `Wizard.gltf must include ${clipName}`);
    const tracks = anim.channels.map((ch) => {
      const nodeName = gltf.nodes[ch.target.node]?.name ?? 'unknown';
      const prop =
        ch.target.path === 'rotation'
          ? 'quaternion'
          : ch.target.path === 'translation'
            ? 'position'
            : 'scale';
      return prop === 'quaternion'
        ? new THREE.QuaternionKeyframeTrack(`${nodeName}.${prop}`, [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])
        : new THREE.VectorKeyframeTrack(`${nodeName}.${prop}`, [0, 1], [0, 0, 0, 0, 0, 0]);
    });
    const sourceClip = new THREE.AnimationClip(clipName, 1, tracks);
    const rootFree = createRootMotionFreeWizardClip(sourceClip);
    const upper = createUpperBodyWizardClip(sourceClip);
    const lower = createLowerBodyWizardClip(sourceClip);

    const upperNames = new Set(upper.tracks.map((t) => t.name));
    const lowerNames = new Set(lower.tracks.map((t) => t.name));

    // Disjointness: zero tracks may belong to both upper and lower layers
    for (const name of upperNames) {
      assert.ok(!lowerNames.has(name), `Track ${name} leaked into both layers in ${clipName}`);
    }
    // Completeness: union equals all root-motion-free tracks
    assert.equal(upper.tracks.length + lower.tracks.length, rootFree.tracks.length);

    // Lower-body leg/hip bones must never appear in upper-body cast overlays
    for (const forbidden of ['UpperLeg', 'LowerLeg', 'Foot', 'Hips', 'PoleTarget']) {
      assert.ok(
        ![...upperNames].some((name) => name.includes(forbidden)),
        `Upper-body clip ${clipName} must not override ${forbidden}`
      );
    }
    // Upper-body spell bones must remain present
    assert.ok(upperNames.has('Torso.quaternion'));
    assert.ok(upperNames.has('UpperArm.R.quaternion'));
    assert.ok(upperNames.has('Weapon.R.quaternion'));
    if (rootFree.tracks.some((t) => t.name.startsWith('Wizard_Staff.'))) {
      assert.ok(upperNames.has('Wizard_Staff.quaternion') || [...upperNames].some((n) => n.startsWith('Wizard_Staff.')));
    }
  }

  const base = {
    airborne: false,
    spellCharging: false,
    lightningCharging: false,
    runeDrawing: false,
    dashActive: false,
    recoilRemaining: 0,
    hitReactRemaining: 0,
    spellReadyTimer: 0,
  };

  // Walking + Fireball charge
  assert.equal(resolveWizardLocomotionState({ ...base, speedRatio: 0.7, spellCharging: true }), 'walk');
  assert.equal(resolveWizardUpperBodyState({ ...base, speedRatio: 0.7, spellCharging: true }), 'charge_fire');

  // Running + Stormcall charge
  assert.equal(resolveWizardLocomotionState({ ...base, speedRatio: 1.0, lightningCharging: true }), 'run');
  assert.equal(resolveWizardUpperBodyState({ ...base, speedRatio: 1.0, lightningCharging: true }), 'charge_storm');

  // Sprinting + Arcane Rune draw
  assert.equal(resolveWizardLocomotionState({ ...base, speedRatio: 1.5, runeDrawing: true }), 'sprint');
  assert.equal(resolveWizardUpperBodyState({ ...base, speedRatio: 1.5, runeDrawing: true }), 'rune_prep');

  // Walking during post-cast recoil
  assert.equal(resolveWizardLocomotionState({ ...base, speedRatio: 0.7, recoilRemaining: 0.25 }), 'walk');
  assert.equal(resolveWizardUpperBodyState({ ...base, speedRatio: 0.7, recoilRemaining: 0.25 }), 'release');

  // Full stop -> idle, clean upper layer
  assert.equal(resolveWizardLocomotionState({ ...base, speedRatio: 0 }), 'idle');
  assert.equal(resolveWizardUpperBodyState({ ...base, speedRatio: 0 }), null);

  // Dash (Aetherstep) owns the full body cleanly
  assert.equal(resolveWizardLocomotionState({ ...base, speedRatio: 1.5, dashActive: true, spellCharging: true }), 'dash');
  assert.equal(resolveWizardUpperBodyState({ ...base, speedRatio: 1.5, dashActive: true, spellCharging: true }), null);
});

test('BUG 3: Spell VFX never map dark-fringed full-quad textures onto hollow rings, 3D smoke, or harsh scorch decals', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const slopeHeight = (x: number, z: number) => 2.5 + (x + z) * 0.01;
  const debris = new DebrisManager(scene, physics, slopeHeight);
  const effects = new EffectsManager(scene);
  const lib = new ParticleTextureLibrary();

  const fakeCircle = new THREE.Texture();
  const fakeScorch = new THREE.Texture();
  const fakeSmoke = new THREE.Texture();
  const fakeDirt = new THREE.Texture();
  const fakeSpark = new THREE.Texture();
  const fakeFlare = new THREE.Texture();
  const fakeFlame = new THREE.Texture();
  lib.textures.circle = fakeCircle;
  lib.textures.scorch = fakeScorch;
  lib.textures.smokeLight = fakeSmoke;
  lib.textures.dirt = fakeDirt;
  lib.textures.spark = fakeSpark;
  lib.textures.flare = fakeFlare;
  lib.textures.flame = fakeFlame;
  debris.attachParticleTextures(lib);

  try {
    // Fireball / Arcane Rune ground impact on sloped terrain
    debris.spawnImpactFX(
      new THREE.Vector3(10, slopeHeight(10, 5), 5),
      new THREE.Vector3(0, 1, 0),
      'ground',
      1.25,
      true,
      { blastRadius: 6.0, isCharged: true, spawnGroundFire: true }
    );
    // Aetherstep burst on sloped terrain
    debris.spawnAetherstepBurst(new THREE.Vector3(10, slopeHeight(10, 5), 5), 0, -1, true, false);
    // Stormcall burst
    effects.spawnImpactBurst(new THREE.Vector3(10, slopeHeight(10, 5) + 0.5, 5), 0x67e8f9, 10);

    scene.updateMatrixWorld(true);
    const ringWorldPos = new THREE.Vector3();
    let ringCount = 0;
    let scorchCount = 0;
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      assert.equal(obj.castShadow, false, `VFX mesh "${obj.name || obj.type}" must not cast shadows`);
      assert.equal(obj.receiveShadow, false, `VFX mesh "${obj.name || obj.type}" must not receive shadows`);

      const mat = obj.material as THREE.MeshBasicMaterial;
      if (obj.geometry instanceof THREE.RingGeometry) {
        ringCount += 1;
        obj.getWorldPosition(ringWorldPos);
        assert.notEqual(mat.map, fakeCircle, 'RingGeometry must never use full-quad dark-fringed circle_05.png');
        assert.equal(mat.depthWrite, false, 'Expanding ring must have depthWrite=false');
        assert.ok(ringWorldPos.y >= slopeHeight(10, 5), 'Ground ring must spawn at or above local slope height');
      }
      if (obj.name === 'Impact scorch decal') {
        scorchCount += 1;
        assert.notEqual(mat.map, fakeScorch, 'Scorch decal must keep feathered ash texture instead of dark disc');
        assert.equal(mat.depthWrite, false, 'Scorch decal must have depthWrite=false');
        assert.ok(mat.opacity <= 0.65, `Scorch opacity should stay subtle (got ${mat.opacity})`);
      }
      if (obj.geometry instanceof THREE.DodecahedronGeometry && mat instanceof THREE.MeshBasicMaterial) {
        assert.notEqual(mat.map, fakeSmoke, '3D smoke polyhedron must not map dark 2D smoke_04.png');
        assert.notEqual(mat.map, fakeDirt, '3D dust polyhedron must not map hollow 2D dirt_02.png');
      }
    });

    assert.ok(ringCount >= 4, `Expected ring meshes from Fireball/Aetherstep/Stormcall, got ${ringCount}`);
    assert.equal(scorchCount, 1, 'Expected 1 feathered scorch decal from ground impact');
  } finally {
    effects.dispose();
    debris.dispose();
    lib.dispose();
    physics.dispose();
  }
});
