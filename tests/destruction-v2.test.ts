import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = {
    devicePixelRatio: 1,
    performance: globalThis.performance,
  };
}
if (typeof (globalThis as Record<string, unknown>).ProgressEvent === 'undefined') {
  (globalThis as unknown as { ProgressEvent: unknown }).ProgressEvent = class {};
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

import {
  computeDebrisBlastResponse,
  DebrisManager,
  MATERIAL_PHYSICS_PROFILES,
} from '../src/game/DebrisManager';
import { ExplosionSystem } from '../src/game/ExplosionSystem';
import { GAME_CONFIG } from '../src/game/GameConfig';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import {
  evaluateUnsupportedSections,
  getStructuralSupportGraph,
  isPrototypeStructuralDestructionBuilding,
  PROTOTYPE_DESTRUCTION_BUILDING_ID,
} from '../src/game/StructuralSupportGraph';
import { applyMedievalModelToBuilding } from '../src/game/VillageAssets';
import {
  buildMedievalHouses,
  updateDamagedBuildingsSmoke,
} from '../src/game/VillageBuildings';
import type { VillageTextureSet } from '../src/game/VillageTextures';

const BUILDINGS_DIR = path.resolve('public/assets/environment/medieval-village/buildings');

function dummyTextures(): VillageTextureSet {
  const mk = () => new THREE.Texture() as unknown as THREE.CanvasTexture;
  return {
    skyMap: mk(),
    groundMap: mk(),
    groundRoughness: mk(),
    plasterMap: mk(),
    stoneMap: mk(),
    stoneBump: mk(),
    woodMap: mk(),
    woodBump: mk(),
    roofRedMap: mk(),
    roofSlateMap: mk(),
    roofBump: mk(),
    dispose: () => {},
  };
}

function loadGlbScene(modelName: string): Promise<THREE.Object3D> {
  const buf = fs.readFileSync(path.join(BUILDINGS_DIR, `${modelName}.glb`));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(ab, '', (gltf) => resolve(gltf.scene), reject);
  });
}

async function createHouse1GlbHarness() {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const parent = new THREE.Group();
  scene.add(parent);
  const tracked: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    tracked.push(item);
    return item;
  };
  const buildings = buildMedievalHouses(parent, dummyTextures(), physics, true, track);
  const house1 = buildings.find((b) => b.id === PROTOTYPE_DESTRUCTION_BUILDING_ID)!;
  const glbScene = await loadGlbScene('House_1');
  assert.equal(applyMedievalModelToBuilding(house1, glbScene, true, track, physics), true);

  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const explosions = new ExplosionSystem(scene, physics, debris, audio, null);

  const cleanup = () => {
    explosions.dispose();
    debris.dispose();
    audio.dispose();
    tracked.forEach((d) => d.dispose());
    physics.dispose();
  };

  return { scene, physics, debris, explosions, audio, buildings, house1, cleanup };
}

test('Destruction V2: material physics profiles differentiate stone, wood, and roof_tile', () => {
  const stone = MATERIAL_PHYSICS_PROFILES.stone;
  const wood = MATERIAL_PHYSICS_PROFILES.wood;
  const tile = MATERIAL_PHYSICS_PROFILES.roof_tile;

  assert.ok(stone.density > tile.density && tile.density > wood.density);
  assert.ok(stone.friction > wood.friction);
  assert.ok(stone.restitution < wood.restitution);
  assert.ok(stone.linearDamping > wood.linearDamping);
  assert.ok(stone.angularDamping > wood.angularDamping);
  assert.ok(wood.torqueFactor > stone.torqueFactor);
});

test('Destruction V2: blast response computes true distance falloff, lever-arm torque, and gravity-drop mode', () => {
  const origin = { x: 0, y: 1, z: 0 };
  const near = computeDebrisBlastResponse({
    pieceCenter: { x: 1.0, y: 1.5, z: 0.2 },
    impactOrigin: origin,
    halfExtents: { x: 0.8, y: 0.3, z: 0.2 },
    upwardBoost: 4.8,
    material: 'wood',
    blastRadius: 7.0,
    impulseForce: 14,
    jitterValues: [0.1, 0.1, 0.1],
  });
  const far = computeDebrisBlastResponse({
    pieceCenter: { x: 5.5, y: 1.5, z: 0.2 },
    impactOrigin: origin,
    halfExtents: { x: 0.8, y: 0.3, z: 0.2 },
    upwardBoost: 4.8,
    material: 'wood',
    blastRadius: 7.0,
    impulseForce: 14,
    jitterValues: [0.1, 0.1, 0.1],
  });

  const nearMag = Math.hypot(near.impulse.x, near.impulse.y, near.impulse.z);
  const farMag = Math.hypot(far.impulse.x, far.impulse.y, far.impulse.z);
  assert.ok(near.falloff > far.falloff && nearMag > farMag, 'Closer debris receives stronger blast impulse');

  const torqueMag = Math.hypot(near.torqueImpulse.x, near.torqueImpulse.y, near.torqueImpulse.z);
  assert.ok(torqueMag > 0.05, 'Lever-arm offset creates non-zero angular torque impulse');

  const drop = computeDebrisBlastResponse({
    pieceCenter: { x: 1.5, y: 4.2, z: 0.5 },
    impactOrigin: origin,
    halfExtents: { x: 1.0, y: 0.4, z: 0.3 },
    upwardBoost: 5.2,
    material: 'roof_tile',
    gravityDropOnly: true,
    jitterValues: [0.1, 0.1, 0.1],
  });
  const dropSpeed = Math.hypot(drop.impulse.x, drop.impulse.y, drop.impulse.z) / drop.mass;
  const nearSpeed = nearMag / near.mass;
  assert.ok(drop.impulse.y / drop.mass < 0.7, 'Gravity-drop collapse does not launch skyward');
  assert.ok(dropSpeed < nearSpeed * 0.5, 'Gravity-drop collapse is gentler than direct blast ejection');
});

test('Destruction V2: structural support graphs cover all 6 modular houses, exclude landmarks, and cascade unsupported tiers', async () => {
  const h = await createHouse1GlbHarness();

  assert.equal(isPrototypeStructuralDestructionBuilding('house-1'), true);
  assert.equal(isPrototypeStructuralDestructionBuilding('house-2'), true);
  assert.equal(isPrototypeStructuralDestructionBuilding('house-3'), true);
  assert.equal(isPrototypeStructuralDestructionBuilding('house-4'), true);
  assert.equal(isPrototypeStructuralDestructionBuilding('house-5'), true);
  assert.equal(isPrototypeStructuralDestructionBuilding('house-6'), true);
  assert.equal(getStructuralSupportGraph('landmark-bell-tower'), null);
  assert.equal(getStructuralSupportGraph('landmark-mill'), null);
  assert.ok(getStructuralSupportGraph('house-1')!.length >= 9);
  assert.ok(getStructuralSupportGraph('house-2')!.length >= 5);

  // Detach ground wall_front and roof_front manually on House_1 to inspect cascade evaluation
  const wf = h.house1.sections.find((s) => s.key === 'wall_front')!;
  const rf = h.house1.sections.find((s) => s.key === 'roof_front')!;
  wf.detached = true;
  rf.detached = true;

  const cascade = evaluateUnsupportedSections(h.house1, { x: 0, y: 2, z: 0 }, new Set());
  const keys = new Set(cascade.map((c) => c.sectionKey));
  assert.ok(keys.has('upper_front'), 'Removing wall_front queues unsupported upper_front');
  assert.ok(keys.has('roof_tile_front'), 'Removing roof_front queues unsupported roof_tile_front');

  const upperItem = cascade.find((c) => c.sectionKey === 'upper_front')!;
  const tileItem = cascade.find((c) => c.sectionKey === 'roof_tile_front')!;
  assert.equal(upperItem.tier, 1);
  assert.equal(tileItem.tier, 3);
  assert.ok(upperItem.delaySec > 0 && tileItem.delaySec > 0);

  // Intact building yields zero cascade items
  const blacksmith = h.buildings.find((b) => b.id === 'house-2')!;
  assert.equal(evaluateUnsupportedSections(blacksmith, { x: 0, y: 2, z: 0 }, new Set()).length, 0);

  h.cleanup();
});

test('Destruction V2: House_1 real GLB blast triggers staggered cascade, settled static rubble, embers, and safe disposal', async () => {
  const h = await createHouse1GlbHarness();
  const ctx = { buildings: h.buildings, playerPosition: new THREE.Vector3(0, 1, 90) };

  const houseBox = new THREE.Box3().setFromObject(h.house1.group);
  const center = houseBox.getCenter(new THREE.Vector3());
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(h.house1.group.quaternion);
  const frontOrigin = center.clone().addScaledVector(front, 2.2).setY(1.8);

  // Drive House_1 to Stage 3 (major breach: wall + roof detach -> queues upper/tile support cascade)
  for (let i = 0; i < 4 && h.house1.damageStage < 3; i++) {
    h.explosions.triggerExplosion(
      {
        origin: frontOrigin,
        normal: front,
        radius: 6.5,
        maxDamage: 40,
        impulseForce: 13.5,
        powerScale: 1.25,
        material: 'wood',
        spawnDebrisChunks: 4,
        directTag: { kind: 'building', buildingId: h.house1.id, surfaceMaterial: 'wood' },
        source: 'fireball',
      },
      ctx
    );
  }

  assert.equal(h.house1.damageStage, 3, 'House_1 reaches Stage 3 breach');
  assert.ok(h.explosions.pendingCollapseCount >= 1, 'Stage 3 breach queues staggered structural support collapse');

  // Step simulation so staggered collapses fire, dust emits, and heavy debris falls and settles into static rubble
  let peakActive = 0;
  for (let f = 0; f < 160; f++) {
    h.physics.world.step();
    h.explosions.update(0.03, ctx);
    h.debris.update(0.03);
    peakActive = Math.max(peakActive, h.debris.activeDebrisCount);
  }

  assert.equal(h.explosions.pendingCollapseCount, 0, 'Queued structural collapses resolve cleanly');
  assert.ok(peakActive <= GAME_CONFIG.destruction.maxActiveDebris, 'Dynamic debris stays strictly <= 32');
  assert.ok(h.debris.staticRubbleCount > 0, `Settled structural debris converts into persistent static rubble (count=${h.debris.staticRubbleCount})`);
  assert.ok(h.debris.staticRubbleCount <= 48, 'Static rubble stays strictly bounded');

  // Verify Stage 5 full collapse clears static colliders and keeps plinth/rubble intact
  h.explosions.triggerExplosion(
    {
      origin: frontOrigin,
      normal: front,
      radius: 7.4,
      maxDamage: 200,
      impulseForce: 16,
      powerScale: 1.4,
      material: 'stone',
      spawnDebrisChunks: 5,
      directTag: { kind: 'building', buildingId: h.house1.id, surfaceMaterial: 'stone' },
      source: 'fireball',
    },
    ctx
  );
  assert.equal(h.house1.damageStage, 5, 'House_1 reaches full Stage 5 collapse');
  assert.equal(h.explosions.pendingCollapseCount, 0, 'Stage 5 clears obsolete pending cascades');
  assert.equal(
    h.house1.sections.reduce((acc, s) => acc + s.colliderHandles.length, 0),
    0,
    'All section colliders removed on full collapse'
  );
  assert.equal(
    h.house1.sections.every((s) => s.detached),
    true,
    'All 13 non-plinth structural sections detached on House_1'
  );

  // Repeated hits on collapsed building are safe no-ops
  const debrisBeforeRepeat = h.debris.activeDebrisCount;
  const repeat = h.explosions.triggerExplosion(
    {
      origin: frontOrigin,
      normal: front,
      radius: 6.0,
      maxDamage: 60,
      directTag: { kind: 'building', buildingId: h.house1.id, surfaceMaterial: 'stone' },
      source: 'fireball',
    },
    ctx
  );
  assert.equal(repeat.affectedBuildings.length, 0, 'Already-collapsed House_1 ignores repeat building damage');
  assert.ok(h.debris.activeDebrisCount <= Math.max(debrisBeforeRepeat + 7, GAME_CONFIG.destruction.maxActiveDebris));

  // Update smoke/embers on Stage 5 collapsed ruin safely
  for (let i = 0; i < 30; i++) {
    updateDamagedBuildingsSmoke(h.buildings, 0.05, h.debris);
    h.debris.update(0.05);
  }

  // Disposal removes all dynamic bodies, pending cascades, and static rubble cleanly
  h.explosions.dispose();
  h.debris.dispose();
  assert.equal(h.explosions.pendingCollapseCount, 0);
  assert.equal(h.debris.activeDebrisCount, 0);
  assert.equal(h.debris.staticRubbleCount, 0);

  h.audio.dispose();
  h.physics.dispose();
});

test('Destruction V2: static rubble pool strictly enforces bounded cap (48)', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const geo = new THREE.BoxGeometry(0.4, 0.2, 0.4);
  const mat = new THREE.MeshBasicMaterial();

  for (let i = 0; i < 65; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(i * 0.1, 0.4, 0);
    debris.parkStaticRubble(m, new THREE.Vector3(0, 0, 0));
  }

  assert.equal(debris.staticRubbleCount, 48, 'Static rubble count capped at exactly 48');
  debris.dispose();
  assert.equal(debris.staticRubbleCount, 0, 'Dispose clears all static rubble');
  geo.dispose();
  mat.dispose();
  physics.dispose();
});

test('Destruction V2.1: structural House_1 sections stay contained (no depenetration slingshot) and resist eviction by small chunks', async () => {
  const h = await createHouse1GlbHarness();
  const ctx = { buildings: h.buildings, playerPosition: new THREE.Vector3(0, 1, 90) };
  const houseBox = new THREE.Box3().setFromObject(h.house1.group);
  const center = houseBox.getCenter(new THREE.Vector3());
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(h.house1.group.quaternion);
  const origin = center.clone().addScaledVector(front, 2.2).setY(1.8);

  // Trigger rapid full collapse on House_1 to stress overlapping sections & 32-body cap
  h.explosions.triggerExplosion(
    {
      origin,
      normal: front,
      radius: 7.4,
      maxDamage: 260,
      impulseForce: 18.5,
      powerScale: 1.5,
      material: 'wood',
      spawnDebrisChunks: 7,
      directTag: { kind: 'building', buildingId: h.house1.id, surfaceMaterial: 'wood' },
      source: 'fireball',
    },
    ctx
  );

  // Track peak Y and max horizontal travel of all live GLB sections
  let maxPeakY = 0;
  let maxHorizDist = 0;
  const trackedKeys = new Set<string>();
  for (let f = 0; f < 180; f++) {
    h.physics.world.step();
    h.explosions.update(0.025, ctx);
    h.debris.update(0.025);
    for (const s of h.house1.sections) {
      if (!s.detached || !s.mesh.parent || !s.mesh.visible) continue;
      const obj = s.mesh.parent.type === 'Group' ? s.mesh.parent : s.mesh;
      const b = new THREE.Box3().setFromObject(obj);
      if (b.isEmpty()) continue;
      trackedKeys.add(s.key);
      const c = b.getCenter(new THREE.Vector3());
      maxPeakY = Math.max(maxPeakY, c.y);
      maxHorizDist = Math.max(maxHorizDist, Math.hypot(c.x - h.house1.center.x, c.z - h.house1.center.z));
    }
  }

  assert.ok(trackedKeys.size >= 12, `Expected >= 12 live House_1 GLB sections tracked (got ${trackedKeys.size})`);
  assert.ok(maxPeakY < 16.0, `Overlapping sections must not depenetration-launch skyward (peakY=${maxPeakY.toFixed(2)}m)`);
  assert.ok(maxHorizDist < 14.0, `Collapsed sections must stay near House_1 plinth (maxDist=${maxHorizDist.toFixed(2)}m)`);

  // Verify small dynamic chunks cannot evict structural sections from the 32-body cap
  const geo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
  const mat = new THREE.MeshBasicMaterial();
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(h.house1.center.x + (i % 5) * 0.4, 1.2, h.house1.center.z);
    h.debris.spawnDynamicDebris(m, new THREE.Vector3(0.12, 0.12, 0.12), origin, 3.0, 'stone', undefined, {
      persistAsRubble: true,
    });
  }
  assert.ok(h.debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris);
  assert.ok(h.debris.staticRubbleCount <= 48);

  // Elevated structural sections never freeze midair during normal settling
  const srGroup = (h.debris as unknown as { staticRubbleGroup: THREE.Group }).staticRubbleGroup;
  for (const child of srGroup.children) {
    const b = new THREE.Box3().setFromObject(child);
    if (!b.isEmpty()) {
      assert.ok(b.min.y < 1.25, `Static rubble must not freeze high in midair (minY=${b.min.y.toFixed(2)}m)`);
    }
  }

  // Verify wall/chimney section from House_1 remained in scene (not evicted by small chunks)
  const chimney = h.house1.sections.find((s) => s.key === 'chimney')!;
  const chimneyStillInScene =
    chimney.mesh.parent === srGroup ||
    chimney.mesh.parent?.parent === srGroup ||
    Boolean(chimney.mesh.parent?.parent);
  assert.equal(chimneyStillInScene, true, 'Structural chimney section is preserved in scene across small-chunk spam');

  geo.dispose();
  mat.dispose();
  h.cleanup();
});
