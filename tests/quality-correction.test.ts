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
  BUILDING_DESTRUCTION_SPECS,
  buildDestructionRegistrySnapshot,
} from '../src/game/BuildingDestructionRegistry';
import { DebrisManager } from '../src/game/DebrisManager';
import { ExplosionSystem } from '../src/game/ExplosionSystem';
import { FireballSystem } from '../src/game/FireballSystem';
import { GAME_CONFIG } from '../src/game/GameConfig';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { applyMedievalModelToBuilding } from '../src/game/VillageAssets';
import { buildMedievalHouses } from '../src/game/VillageBuildings';
import { VillageGatesAndDoors } from '../src/game/VillageGatesAndDoors';
import { LANDMARK_PLACEMENTS } from '../src/game/VillageLayout';
import type { VillageTextureSet } from '../src/game/VillageTextures';
import type { VillageWorldHandles } from '../src/game/VillageWorld';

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

function aimCameraAt(camera: THREE.PerspectiveCamera, from: THREE.Vector3, target: THREE.Vector3): void {
  camera.position.copy(from);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
}

async function createRealGlbPipelineHarness() {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const parent = new THREE.Group();
  scene.add(parent);
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const tracked: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    tracked.push(item);
    return item;
  };
  const buildings = buildMedievalHouses(parent, dummyTextures(), physics, true, track);

  for (const b of buildings) {
    if (!b.modelName) continue;
    const glbScene = await loadGlbScene(b.modelName);
    const applied = applyMedievalModelToBuilding(b, glbScene, true, track, physics);
    assert.equal(applied, true, `Real GLB applied cleanly to ${b.modelName}`);
  }

  const explosions = new ExplosionSystem(scene, physics, debris, audio);
  const fireballs = new FireballSystem(scene, physics, debris, audio);
  const world = {
    group: scene,
    buildings,
    collidableTargets: buildings.map((b) => b.group),
    getZoneName: () => 'Test',
    update: () => {},
    dispose: () => {},
  } as unknown as VillageWorldHandles;

  fireballs.setExplosionSystem(explosions, () => ({
    buildings,
    playerPosition: new THREE.Vector3(0, 1, 90),
  }));

  const cleanup = () => {
    fireballs.dispose();
    explosions.dispose();
    debris.dispose();
    tracked.forEach((d) => d.dispose());
    physics.dispose();
  };

  return { scene, physics, debris, explosions, fireballs, buildings, world, cleanup };
}

function fireSingleBall(
  fireballs: FireballSystem,
  explosions: ExplosionSystem,
  debris: DebrisManager,
  world: VillageWorldHandles,
  camera: THREE.PerspectiveCamera,
  targetBuilding: VillageWorldHandles['buildings'][number],
  chargeSec: number
): void {
  const box = new THREE.Box3().setFromObject(targetBuilding.group);
  const center = box.getCenter(new THREE.Vector3());
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(targetBuilding.group.quaternion);
  const stand = targetBuilding.center.clone().addScaledVector(front, 12);
  const wizard = {
    root: { position: stand },
    getStaffTipWorldPosition: (out: THREE.Vector3) => out.copy(stand).setY(1.8),
  } as unknown as Parameters<FireballSystem['releaseAndLaunch']>[1];

  aimCameraAt(camera, stand.clone().setY(1.8), new THREE.Vector3(center.x, 1.9, center.z));
  (fireballs as unknown as { lastLaunchMs: number }).lastLaunchMs = -99999;
  assert.equal(fireballs.startCharge(100), true);
  fireballs.update(chargeSec, 1, wizard, world);
  assert.equal(fireballs.releaseAndLaunch(camera, wizard, world, () => true), true);
  for (let f = 0; f < 50; f++) {
    fireballs.update(0.02, 1 + f * 0.02, wizard, world);
    explosions.update(0.02, {
      buildings: world.buildings,
      playerPosition: new THREE.Vector3(0, 1, 90),
    });
    debris.update(0.02);
  }
}

test('Destruction registry classifies all 6 houses (size/material HP) and all 5 landmarks explicitly', async () => {
  const harness = await createRealGlbPipelineHarness();
  const snapshot = buildDestructionRegistrySnapshot(harness.buildings);

  assert.equal(harness.buildings.length, 6);
  assert.equal(snapshot.length, 6 + LANDMARK_PLACEMENTS.length);

  const byModel = new Map(snapshot.map((e) => [e.modelName, e]));
  assert.equal(byModel.get('House_4')!.maxHealth, 175);
  assert.equal(byModel.get('House_3')!.maxHealth, 210);
  assert.equal(byModel.get('House_1')!.maxHealth, 235);
  assert.equal(byModel.get('Blacksmith')!.maxHealth, 260);
  assert.equal(byModel.get('House_2')!.maxHealth, 295);
  assert.equal(byModel.get('Inn')!.maxHealth, 360);

  // Confirm all 5 monolithic landmarks are explicitly classified as non-destructible
  for (const name of ['Bell_Tower', 'Mill', 'Sawmill', 'Stable', 'Gazebo']) {
    const entry = byModel.get(name);
    assert.ok(entry, `${name} must exist in DestructionRegistry`);
    assert.equal(entry.destructible, false);
    assert.equal(entry.classification, 'static_landmark');
    assert.ok(BUILDING_DESTRUCTION_SPECS[entry.buildingId].notes.length > 0);
  }

  harness.cleanup();
});

test('Full GLB pipeline: FireballSystem -> ExplosionSystem -> individual houses (ordinary & charged) -> Rapier debris', async () => {
  const modelOrder = ['House_1', 'Blacksmith', 'House_2', 'House_3', 'Inn', 'House_4'];
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 150);

  const ordinaryResults = new Map<string, { shots: number; stages: number[]; debrisPeak: number; collidersAfter: number; sectionsDetached: number; totalSections: number }>();
  const chargedResults = new Map<string, { shots: number; stages: number[]; debrisPeak: number }>();

  // 1. Ordinary Fireballs (minimal charge = 34 dmg) individually on each real GLB house
  for (const modelName of modelOrder) {
    const h = await createRealGlbPipelineHarness();
    const b = h.buildings.find((item) => item.modelName === modelName)!;
    const collidersBefore = b.sections.reduce((acc, s) => acc + s.colliderHandles.length, 0);
    assert.ok(collidersBefore > 0, `${modelName} has active static Rapier wall colliders before blast`);

    const stages: number[] = [b.damageStage];
    let debrisPeak = 0;
    let shots = 0;
    for (let i = 0; i < 16 && b.damageStage < 5; i++) {
      fireSingleBall(h.fireballs, h.explosions, h.debris, h.world, camera, b, 0.13);
      shots += 1;
      if (stages[stages.length - 1] !== b.damageStage) stages.push(b.damageStage);
      debrisPeak = Math.max(debrisPeak, h.debris.activeDebrisCount);
    }

    assert.equal(b.damageStage, 5, `${modelName} collapses to Stage 5 under ordinary Fireballs`);
    assert.ok(shots >= 5, `${modelName} must NOT collapse in 2-3 ordinary Fireballs (took ${shots})`);
    assert.ok(debrisPeak > 0 && debrisPeak <= GAME_CONFIG.destruction.maxActiveDebris, `${modelName} spawns bounded Rapier debris (peak=${debrisPeak})`);
    assert.ok(stages.length >= 5, `${modelName} progresses through distinct stages (${stages.join('->')})`);
    const collidersAfter = b.sections.reduce((acc, s) => acc + s.colliderHandles.length, 0);
    assert.equal(collidersAfter, 0, `${modelName} clears all static section colliders after collapse`);

    ordinaryResults.set(modelName, {
      shots,
      stages,
      debrisPeak,
      collidersAfter,
      sectionsDetached: b.sections.filter((s) => s.detached).length,
      totalSections: b.sections.length,
    });
    h.cleanup();
  }

  // 2. Fully charged Fireballs (max charge = 62 dmg) individually on each real GLB house
  for (const modelName of modelOrder) {
    const h = await createRealGlbPipelineHarness();
    const b = h.buildings.find((item) => item.modelName === modelName)!;
    const stages: number[] = [b.damageStage];
    let debrisPeak = 0;
    let shots = 0;
    for (let i = 0; i < 10 && b.damageStage < 5; i++) {
      fireSingleBall(h.fireballs, h.explosions, h.debris, h.world, camera, b, 1.2);
      shots += 1;
      if (stages[stages.length - 1] !== b.damageStage) stages.push(b.damageStage);
      debrisPeak = Math.max(debrisPeak, h.debris.activeDebrisCount);
    }
    assert.equal(b.damageStage, 5, `${modelName} collapses to Stage 5 under charged Fireballs`);
    assert.ok(shots >= 3, `${modelName} resists <3 max-charge Fireballs (took ${shots})`);
    chargedResults.set(modelName, { shots, stages, debrisPeak });
    h.cleanup();
  }

  // Gameplay balance assertions against user targets:
  // Standard houses (House_1, House_3): 6-8 ordinary or 3-4 charged
  for (const std of ['House_1', 'House_3']) {
    const ord = ordinaryResults.get(std)!.shots;
    const chg = chargedResults.get(std)!.shots;
    assert.ok(ord >= 6 && ord <= 8, `${std} ordinary shots (${ord}) within 6-8 target`);
    assert.ok(chg >= 3 && chg <= 4, `${std} charged shots (${chg}) within 3-4 target`);
  }
  // Size hierarchy: Inn > House_4
  assert.ok(
    ordinaryResults.get('Inn')!.shots > ordinaryResults.get('House_4')!.shots,
    'Inn requires more ordinary Fireballs than Herbalist Hut'
  );
  assert.ok(
    chargedResults.get('Inn')!.shots > chargedResults.get('House_4')!.shots,
    'Inn requires more charged Fireballs than Herbalist Hut'
  );

  // Confirm zero duplicate visual door meshes attached to real GLB houses
  const doorHarness = await createRealGlbPipelineHarness();
  const gates = new VillageGatesAndDoors(doorHarness.physics, doorHarness.buildings, true);
  for (const p of gates.getSnapshots().filter((s) => s.kind === 'door')) {
    assert.equal(p.hasEmbeddedModelDoor, true);
    assert.equal(p.hasVisualLeaf, false);
    assert.equal(p.leafCount, 1);
  }
  gates.group.traverse((obj) => {
    if (obj.name.startsWith('entrance-')) {
      assert.equal(obj.children.length, 0, `${obj.name} attaches zero duplicate door meshes`);
    }
  });
  gates.dispose();
  doorHarness.cleanup();

  // Print exact per-building runtime validation summary
  console.log('\nPer-building runtime validation (FireballSystem -> ExplosionSystem -> GLB -> Rapier debris):');
  for (const m of modelOrder) {
    const o = ordinaryResults.get(m)!;
    const c = chargedResults.get(m)!;
    const spec = Object.values(BUILDING_DESTRUCTION_SPECS).find((s) => s.modelName === m)!;
    console.log(
      `  ${m.padEnd(11)} HP=${spec.maxHealth} | ordinary=${o.shots} shots [${o.stages.join('->')}] | charged=${c.shots} shots [${c.stages.join('->')}] | detached=${o.sectionsDetached}/${o.totalSections} | collidersAfter=${o.collidersAfter} | peakDebris=${o.debrisPeak}`
    );
  }
});
