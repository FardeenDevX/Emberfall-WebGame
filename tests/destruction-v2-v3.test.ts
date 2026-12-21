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

import { DebrisManager } from '../src/game/DebrisManager';
import { ExplosionSystem } from '../src/game/ExplosionSystem';
import { GAME_CONFIG } from '../src/game/GameConfig';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import {
  evaluateUnsupportedSections,
  getStructuralSupportGraph,
  getStructuralSupportGraphBuildingIds,
  isStructuralDestructionBuilding,
} from '../src/game/StructuralSupportGraph';
import { applyMedievalModelToBuilding } from '../src/game/VillageAssets';
import {
  buildMedievalHouses,
  updateDamagedBuildingsSmoke,
} from '../src/game/VillageBuildings';
import { LANDMARK_PLACEMENTS } from '../src/game/VillageLayout';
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

async function createAllHousesGlbHarness() {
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
  for (const b of buildings) {
    const glb = await loadGlbScene(b.modelName!);
    assert.equal(applyMedievalModelToBuilding(b, glb, true, track, physics), true);
  }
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

  return { scene, physics, debris, explosions, audio, buildings, cleanup };
}

test('V2 Unified: all 6 destructible GLB houses have valid authored support graphs and all 5 landmarks stay excluded', async () => {
  const h = await createAllHousesGlbHarness();

  const ids = getStructuralSupportGraphBuildingIds().sort();
  assert.deepEqual(ids, ['house-1', 'house-2', 'house-3', 'house-4', 'house-5', 'house-6']);

  for (const lm of LANDMARK_PLACEMENTS) {
    assert.equal(isStructuralDestructionBuilding(lm.id), false, `${lm.id} must remain excluded`);
    assert.equal(getStructuralSupportGraph(lm.id), null);
  }

  for (const b of h.buildings) {
    const graph = getStructuralSupportGraph(b.id);
    assert.ok(graph && graph.length >= 4, `${b.id} must have a calibrated support graph`);
    const liveKeys = new Set(b.sections.filter((s) => s.mesh.parent !== null).map((s) => s.key));

    for (const rule of graph) {
      assert.ok(
        liveKeys.has(rule.sectionKey),
        `${b.id} (${b.modelName}) rule target '${rule.sectionKey}' must exist as a live GLB section`
      );
      assert.ok(rule.collapseDelaySec > 0, `${b.id} '${rule.sectionKey}' must have positive stagger delay`);
      for (const parentKey of rule.supportedBy) {
        assert.notEqual(parentKey, rule.sectionKey, `${b.id} rule cannot self-reference`);
        assert.ok(
          liveKeys.has(parentKey),
          `${b.id} (${b.modelName}) parent '${parentKey}' for '${rule.sectionKey}' must exist in GLB`
        );
      }
    }
  }

  // Verify building-specific chimney load paths match actual GLB attachment geometry
  const h2Chimney = getStructuralSupportGraph('house-2')!.find((r) => r.sectionKey === 'chimney')!;
  assert.ok(h2Chimney.supportedBy.includes('wall_right') && h2Chimney.supportedBy.includes('wall_back'));

  const h3Chimney = getStructuralSupportGraph('house-3')!.find((r) => r.sectionKey === 'chimney')!;
  assert.ok(
    h3Chimney.supportedBy.includes('wall_right') &&
      h3Chimney.supportedBy.includes('upper_right') &&
      !h3Chimney.supportedBy.includes('wall_back'),
    'Alderman Manor (House_2) chimney is mounted on the right wing, not the rear wall'
  );

  assert.equal(
    getStructuralSupportGraph('house-5')!.some((r) => r.sectionKey === 'chimney'),
    false,
    'Tavern Hall (Inn) has no chimney section'
  );

  h.cleanup();
});

test('V2 Unified: all 6 real GLB buildings cascade progressively, stay contained (no slingshots), and settle rubble cleanly', async () => {
  const h = await createAllHousesGlbHarness();
  const ctx = { buildings: h.buildings, playerPosition: new THREE.Vector3(0, 1, 90) };

  for (const b of h.buildings) {
    h.explosions.reset();
    h.debris.clearAllEffects();

    const box = new THREE.Box3().setFromObject(b.group);
    const center = box.getCenter(new THREE.Vector3());
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(b.group.quaternion);
    const origin = center.clone().addScaledVector(front, 2.4).setY(1.8);

    // Step to Stage 3..4 first to validate staggered support-graph queueing
    const stageDamage = Math.ceil(b.maxHealth * 0.58);
    const r1 = h.explosions.triggerExplosion(
      {
        origin,
        normal: front,
        radius: GAME_CONFIG.explosion.chargedFireballRadius,
        maxDamage: stageDamage,
        impulseForce: GAME_CONFIG.explosion.chargedImpulse,
        powerScale: 1.4,
        material: b.sections.find((s) => s.key === 'wall_front')?.material ?? 'wood',
        spawnDebrisChunks: 4,
        directTag: { kind: 'building', buildingId: b.id, surfaceMaterial: 'wood' },
        source: 'fireball',
      },
      ctx
    );
    assert.ok(r1.affectedBuildings.some((a) => a.buildingId === b.id));
    assert.ok(b.damageStage >= 3 && b.damageStage < 5, `${b.id} reached breach stage (${b.damageStage})`);

    const hasUpperPanels = b.sections.some((s) => s.mesh.parent !== null && s.key.startsWith('upper_'));
    if (hasUpperPanels) {
      assert.ok(
        h.explosions.pendingCollapseCount >= 1,
        `${b.id} (${b.modelName}) 2-story breach must queue staggered upper-wall collapse`
      );
    } else {
      // Single-story houses keep the opposite roof slope upright on 1 wall loss, then cascade when a 2nd support fails
      const wallLeft = b.sections.find((s) => s.key === 'wall_left' && !s.detached);
      const wallBack = b.sections.find((s) => s.key === 'wall_back' && !s.detached);
      if (wallLeft) wallLeft.detached = true;
      if (wallBack) wallBack.detached = true;
      const extraCascade = evaluateUnsupportedSections(b, origin, new Set());
      if (wallLeft) wallLeft.detached = false;
      if (wallBack) wallBack.detached = false;
      assert.ok(
        extraCascade.length >= 1,
        `${b.id} (${b.modelName}) 1-story roof/chimney must cascade once supporting walls fail`
      );
    }

    // Let staggered cascade unfold, then finish Stage 5 collapse
    for (let f = 0; f < 45; f++) {
      h.physics.world.step();
      h.explosions.update(0.025, ctx);
      h.debris.update(0.025);
    }

    h.explosions.triggerExplosion(
      {
        origin,
        normal: front,
        radius: GAME_CONFIG.explosion.chargedFireballRadius,
        maxDamage: b.maxHealth,
        impulseForce: GAME_CONFIG.explosion.chargedImpulse,
        powerScale: 1.45,
        material: 'stone',
        spawnDebrisChunks: 5,
        directTag: { kind: 'building', buildingId: b.id, surfaceMaterial: 'stone' },
        source: 'fireball',
      },
      ctx
    );
    assert.equal(b.damageStage, 5, `${b.id} reaches final collapsed state`);
    assert.equal(
      b.sections.reduce((acc, s) => acc + s.colliderHandles.length, 0),
      0,
      `${b.id} releases all static wall colliders at Stage 5`
    );

    let maxPeakY = 0;
    let maxHorizDist = 0;
    let peakActive = 0;
    for (let f = 0; f < 160; f++) {
      h.physics.world.step();
      h.explosions.update(0.025, ctx);
      h.debris.update(0.025);
      peakActive = Math.max(peakActive, h.debris.activeDebrisCount);
      for (const s of b.sections) {
        if (!s.detached || !s.mesh.parent || !s.mesh.visible) continue;
        const obj = s.mesh.parent.type === 'Group' ? s.mesh.parent : s.mesh;
        const sb = new THREE.Box3().setFromObject(obj);
        if (sb.isEmpty()) continue;
        const c = sb.getCenter(new THREE.Vector3());
        maxPeakY = Math.max(maxPeakY, c.y);
        maxHorizDist = Math.max(maxHorizDist, Math.hypot(c.x - b.center.x, c.z - b.center.z));
      }
    }

    assert.ok(peakActive <= GAME_CONFIG.destruction.maxActiveDebris, `${b.id} active debris bounded`);
    assert.ok(h.debris.staticRubbleCount <= 48, `${b.id} static rubble bounded`);
    assert.ok(maxPeakY < 16.5, `${b.id} (${b.modelName}) did not depenetration-slingshot skyward (peakY=${maxPeakY.toFixed(2)}m)`);
    assert.ok(maxHorizDist < 16.5, `${b.id} (${b.modelName}) debris stayed near plinth (maxDist=${maxHorizDist.toFixed(2)}m)`);
  }

  h.cleanup();
});

test('V3 Cinematic & Aftermath: ordinary vs charged distinction, bounded ground fires/rings/particles, simultaneous impacts, reset & audio safety', async () => {
  const h = await createAllHousesGlbHarness();
  const ctx = { buildings: h.buildings, playerPosition: new THREE.Vector3(0, 1, 18.5) };

  // Throttled audio calls are safe in headless Node environment
  h.audio.playStructuralCreak('wood', 10);
  h.audio.playStructuralCreak('stone', 12);
  h.audio.playDebrisLanding('stone', 6.5, 10, true);
  h.audio.playDebrisLanding('wood', 5.2, 10, false);
  h.audio.playDebrisLanding('roof_tile', 4.4, 10, false);
  h.audio.playDebrisLanding('metal', 5.8, 10, false);

  // 1. Ordinary low-power ground impact produces NO lingering ground fire
  h.explosions.triggerExplosion(
    {
      origin: new THREE.Vector3(0, 0.4, 12),
      normal: new THREE.Vector3(0, 1, 0),
      radius: GAME_CONFIG.explosion.baseFireballRadius,
      maxDamage: GAME_CONFIG.explosion.baseFireballDamage,
      impulseForce: GAME_CONFIG.explosion.defaultImpulse,
      powerScale: 1.0,
      material: 'ground',
      source: 'fireball',
    },
    ctx
  );
  assert.equal(h.debris.groundFireCount, 0, 'Ordinary Fireball must not spawn lingering ground fire');
  assert.ok(h.debris.ringCount >= 2, 'Ordinary impact still spawns blast/shockwave rings');

  // 2. Charged Fireball spawns lingering ground fire + shockwave + radial dust wave
  h.explosions.triggerExplosion(
    {
      origin: new THREE.Vector3(2, 0.6, 12),
      normal: new THREE.Vector3(0, 1, 0),
      radius: GAME_CONFIG.explosion.chargedFireballRadius,
      maxDamage: GAME_CONFIG.explosion.chargedFireballDamage,
      impulseForce: GAME_CONFIG.explosion.chargedImpulse,
      powerScale: 1.45,
      material: 'ground',
      source: 'fireball',
    },
    ctx
  );
  assert.equal(h.debris.groundFireCount, 1, 'Charged Fireball spawns lingering ground fire aftermath');

  // 3. Simultaneous multi-building impacts respect every resource cap
  for (let i = 0; i < 14; i++) {
    const target = h.buildings[i % 2];
    h.explosions.triggerExplosion(
      {
        origin: target.center.clone().setY(1.2),
        normal: new THREE.Vector3(0, 1, 0),
        radius: GAME_CONFIG.explosion.chargedFireballRadius,
        maxDamage: 30,
        impulseForce: GAME_CONFIG.explosion.chargedImpulse,
        powerScale: 1.45,
        material: i % 2 === 0 ? 'stone' : 'wood',
        source: 'fireball',
      },
      ctx
    );
  }
  assert.ok(h.debris.groundFireCount <= 10, `Ground fire pool strictly capped (${h.debris.groundFireCount})`);
  assert.ok(h.debris.ringCount <= 24, `Ring pool strictly capped (${h.debris.ringCount})`);
  assert.ok(h.debris.scorchDecalCount <= 42, `Scorch decal pool strictly capped (${h.debris.scorchDecalCount})`);
  assert.ok(h.debris.activeParticleCount <= 180, `Particle pool strictly capped (${h.debris.activeParticleCount})`);
  assert.ok(h.debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris);
  assert.ok(h.debris.staticRubbleCount <= 48);

  // 4. Smoke/ember aftermath ticks cleanly for damaged & collapsed ruins and tapers over time
  for (let t = 0; t < 20; t++) {
    updateDamagedBuildingsSmoke(h.buildings, 1.0, h.debris);
    h.debris.update(0.1);
  }
  assert.ok(h.debris.activeParticleCount <= 180);

  // 5. Ground fires naturally expire and clear over their lifetime (~10s max)
  for (let s = 0; s < 12; s++) {
    h.debris.update(1.0);
  }
  assert.equal(h.debris.groundFireCount, 0, 'All lingering ground fires fade out and self-clean');

  // 6. reset() + clearAllEffects() flush everything cleanly without throwing
  h.explosions.triggerExplosion(
    {
      origin: new THREE.Vector3(0, 0.5, 10),
      normal: new THREE.Vector3(0, 1, 0),
      radius: GAME_CONFIG.explosion.chargedFireballRadius,
      maxDamage: 62,
      powerScale: 1.5,
      material: 'stone',
      source: 'fireball',
    },
    ctx
  );
  h.explosions.reset();
  h.debris.clearAllEffects();
  assert.equal(h.explosions.pendingChainCount, 0);
  assert.equal(h.explosions.pendingCollapseCount, 0);
  assert.equal(h.debris.activeDebrisCount, 0);
  assert.equal(h.debris.staticRubbleCount, 0);
  assert.equal(h.debris.groundFireCount, 0);
  assert.equal(h.debris.ringCount, 0);
  assert.equal(h.debris.scorchDecalCount, 0);
  assert.equal(h.debris.activeParticleCount, 0);

  h.cleanup();
});
