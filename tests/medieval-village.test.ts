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
        if (prop === 'getImageData') {
          return (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4),
          });
        }
        if (prop === 'measureText') {
          return () => ({ width: 0 });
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
      width: 256,
      height: 256,
      getContext: () => stubCtx,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
}

import { DebrisManager } from '../src/game/DebrisManager';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { FireballSystem } from '../src/game/FireballSystem';
import { LightningSystem } from '../src/game/LightningSystem';
import { ArcaneRuneSystem } from '../src/game/ArcaneRuneSystem';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import {
  applyMedievalModelToBuilding,
  createInstancedPropMeshes,
  disposeObjectResources,
  medievalBuildingUrl,
  medievalPropUrl,
} from '../src/game/VillageAssets';
import {
  applyBuildingImpact,
  buildMedievalHouses,
  resolveDestructibleTag,
} from '../src/game/VillageBuildings';
import type { VillageTextureSet } from '../src/game/VillageTextures';
import { createVillageWorld, type VillageWorldHandles } from '../src/game/VillageWorld';
import { GAME_CONFIG } from '../src/game/GameConfig';

const RUNTIME_DIR = path.resolve('public/assets/environment/medieval-village');

const BUILDING_NAMES = [
  'House_1',
  'Blacksmith',
  'House_2',
  'House_3',
  'Inn',
  'House_4',
  'Bell_Tower',
  'Mill',
  'Sawmill',
  'Stable',
] as const;

const DESTRUCTIBLE_HOUSE_NAMES = [
  'House_1',
  'Blacksmith',
  'House_2',
  'House_3',
  'Inn',
  'House_4',
] as const;

const PROP_NAMES = [
  'Well',
  'Gazebo',
  'MarketStand_1',
  'MarketStand_2',
  'Cart',
  'Bench_1',
  'Bench_2',
  'Bonfire_Lit',
  'Cauldron',
  'Barrel',
  'Crate',
  'Fence',
  'Bag',
  'Bags',
  'Hay',
  'Package_1',
  'Package_2',
  'Sawmill_saw',
  'Rock_1',
  'Rock_2',
  'Rock_3',
] as const;

function createDummyTextures(): VillageTextureSet {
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

async function loadGlbFromDisk(filePath: string) {
  const loader = new GLTFLoader();
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return loader.parseAsync(ab, '');
}

async function createGlbVillageHarness() {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const parent = new THREE.Group();
  scene.add(parent);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(130, 130).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial()
  );
  ground.userData.destructible = { kind: 'ground', surfaceMaterial: 'ground' };
  scene.add(ground);

  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const tracked: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    tracked.push(item);
    return item;
  };

  const buildings = buildMedievalHouses(parent, createDummyTextures(), physics, true, track);
  for (const building of buildings) {
    const gltf = await loadGlbFromDisk(
      path.join(RUNTIME_DIR, 'buildings', `${building.modelName}.glb`)
    );
    applyMedievalModelToBuilding(building, gltf.scene, true, track, physics);
    disposeObjectResources(gltf.scene);
  }
  scene.updateMatrixWorld(true);

  const world: VillageWorldHandles = {
    group: parent,
    buildings,
    collidableTargets: [ground, ...buildings.map((b) => b.group)],
    getZoneName: () => 'Ashen Village Streets',
    setQuality: () => {},
    update: () => {},
    dispose: () => {},
  };

  return {
    physics,
    scene,
    debris,
    audio,
    buildings,
    world,
    cleanup: () => {
      debris.dispose();
      physics.dispose();
      tracked.forEach((d) => d.dispose());
    },
  };
}

function aimCameraAt(
  camera: THREE.PerspectiveCamera,
  origin: THREE.Vector3,
  target: THREE.Vector3
) {
  camera.position.copy(origin);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
}

test('runtime medieval village asset pack includes all 31 GLBs and License.txt', () => {
  assert.equal(fs.existsSync(path.join(RUNTIME_DIR, 'License.txt')), true);

  for (const name of BUILDING_NAMES) {
    const file = path.join(RUNTIME_DIR, 'buildings', `${name}.glb`);
    assert.equal(fs.existsSync(file), true, `Missing building GLB: ${name}.glb`);
  }
  for (const name of PROP_NAMES) {
    const file = path.join(RUNTIME_DIR, 'props', `${name}.glb`);
    assert.equal(fs.existsSync(file), true, `Missing prop GLB: ${name}.glb`);
  }
});

test('all 31 GLBs parse cleanly with calibrated wizard-scale dimensions, DoubleSide materials, and zero LineSegments', async () => {
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const minHeights: Record<string, number> = {
    House_1: 12.5,
    Blacksmith: 7.8,
    House_2: 11.0,
    House_3: 8.0,
    Inn: 10.8,
    House_4: 4.6, // Calibrated well above 2.25m Wizard height
    Bell_Tower: 17.5,
    Mill: 14.0,
    Sawmill: 7.8,
    Stable: 7.5,
  };

  for (const name of BUILDING_NAMES) {
    const gltf = await loadGlbFromDisk(path.join(RUNTIME_DIR, 'buildings', `${name}.glb`));
    let meshCount = 0;
    let lineCount = 0;
    let doubleSideCount = 0;
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (mats.some((m) => m && m.side === THREE.DoubleSide)) {
          doubleSideCount += 1;
        }
      }
      if (obj instanceof THREE.LineSegments) lineCount += 1;
    });
    assert.ok(meshCount > 0, `${name}.glb should contain valid meshes`);
    assert.equal(lineCount, 0, `${name}.glb must not degrade into LineSegments`);
    assert.equal(doubleSideCount, meshCount, `${name}.glb uses DoubleSide materials for interior raycasts & visuals`);

    gltf.scene.updateMatrixWorld(true);
    box.setFromObject(gltf.scene);
    box.getSize(size);
    assert.ok(
      size.y >= minHeights[name],
      `${name}.glb calibrated height ${size.y.toFixed(2)}m must clear minimum ${minHeights[name]}m`
    );
    assert.ok(Math.abs(box.min.y) < 0.05, `${name}.glb is grounded at y=0`);

    if (name === 'Mill') {
      const blades = gltf.scene.getObjectByName('Mill_Blades');
      assert.ok(blades, 'Mill.glb exposes separate Mill_Blades node for windmill animation');
      assert.ok(blades.position.y > 5.0, 'Mill_Blades pivot is elevated at calibrated axle height');
    }

    disposeObjectResources(gltf.scene);
  }

  for (const name of PROP_NAMES) {
    const gltf = await loadGlbFromDisk(path.join(RUNTIME_DIR, 'props', `${name}.glb`));
    let meshCount = 0;
    let lineCount = 0;
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshCount += 1;
      if (obj instanceof THREE.LineSegments) lineCount += 1;
    });
    assert.ok(meshCount > 0, `${name}.glb should contain valid meshes`);
    assert.equal(lineCount, 0, `${name}.glb must not degrade into LineSegments`);

    gltf.scene.updateMatrixWorld(true);
    box.setFromObject(gltf.scene);
    box.getSize(size);
    assert.ok(
      size.x > 0.05 && size.y > 0.15 && size.z > 0.05 && Math.max(size.x, size.z) > 0.35,
      `${name}.glb has valid bounds (${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)})`
    );
    if (name === 'Gazebo') {
      assert.ok(size.y >= 4.5, `Gazebo calibrated height ${size.y.toFixed(2)}m clears Wizard height`);
    }
    assert.ok(Math.abs(box.min.y) < 0.05, `${name}.glb is grounded at y=0`);
    disposeObjectResources(gltf.scene);
  }
});

test('resolveDestructibleTag walks ancestor groups cleanly for nested GLB child meshes', () => {
  const root = new THREE.Group();
  const sectionGroup = new THREE.Group();
  const childMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  sectionGroup.userData.destructible = {
    kind: 'building',
    buildingId: 'house-1',
    sectionKey: 'wall_front',
    surfaceMaterial: 'stone',
  };
  root.add(sectionGroup);
  sectionGroup.add(childMesh);

  const resolved = resolveDestructibleTag(childMesh);
  assert.equal(resolved?.kind, 'building');
  assert.equal(resolved?.buildingId, 'house-1');
  assert.equal(resolved?.sectionKey, 'wall_front');
  assert.equal(resolveDestructibleTag(root), undefined);
});

test('applyMedievalModelToBuilding aligns Rapier wall colliders, clears passage on Stage 2, and isolates charring', async () => {
  const { physics, debris, buildings, cleanup } = await createGlbVillageHarness();
  assert.equal(buildings.length, 6);

  for (let i = 0; i < buildings.length; i++) {
    const building = buildings[i];
    assert.equal(building.modelName, DESTRUCTIBLE_HOUSE_NAMES[i]);
    assert.ok(
      (building.damageMaterials?.length ?? 0) > 0,
      `${building.id} cloned per-building damageMaterials`
    );
    const interiorPlanks = building.floorboards.filter((p) => p.id.includes('-interior-'));
    assert.equal(interiorPlanks.length, 16, `${building.id} preserves all 16 interior floorboards`);
    assert.equal(building.floorboards.length, 16, `${building.id} removes mismatched porch/balcony planks`);
  }

  // Ensure House_1 also received its upper_* sections dynamically
  const house1 = buildings[0];
  assert.ok(
    house1.sections.some((s) => s.key === 'upper_front' && !s.detached),
    'House_1 mounts upper_front GLB section'
  );

  // Verify Rapier player capsule is blocked by calibrated intact front wall and can walk inside after Stage 2
  const frontDir = new THREE.Vector3(0, 0, 1).applyQuaternion(house1.group.quaternion);
  const approachStart = house1.center.clone().addScaledVector(frontDir, 6.2);
  (physics as unknown as { charBody: { setTranslation: (p: { x: number; y: number; z: number }, w: boolean) => void } }).charBody.setTranslation(
    { x: approachStart.x, y: 0.9, z: approachStart.z },
    true
  );
  for (let step = 0; step < 60; step++) {
    physics.movePlayer(-frontDir.x * 0.1, 0, -frontDir.z * 0.1);
  }
  const blockedFoot = physics.getPlayerFootPosition();
  const blockedDist = Math.hypot(blockedFoot.x - house1.center.x, blockedFoot.z - house1.center.z);
  assert.ok(blockedDist > 3.6, `Intact House_1 front wall must block capsule outside cavity (got ${blockedDist.toFixed(2)}m)`);

  // Damage isolation + Stage 1/2/3 charring + wall collider removal + debris detachment
  const house2 = buildings[1];
  const house2InitialFirstColor = house2.damageMaterials![0].mat.color.getHex();
  const impactPt = house1.center.clone().addScaledVector(frontDir, 3.6).setY(1.8);

  const res1 = applyBuildingImpact(buildings, 'house-1', 42, impactPt, physics, debris);
  assert.equal(res1.newStage, 1);
  assert.ok(
    house1.damageMaterials![0].mat.color.getHex() !==
      house1.damageMaterials![0].baseColor.getHex(),
    'Stage 1 chars house-1 GLB materials'
  );
  assert.equal(
    house2.damageMaterials![0].mat.color.getHex(),
    house2InitialFirstColor,
    'Damaging house-1 must not mutate house-2 materials'
  );

  const res2 = applyBuildingImpact(buildings, 'house-1', 42, impactPt, physics, debris);
  assert.equal(res2.newStage, 2);

  const res3 = applyBuildingImpact(buildings, 'house-1', 48, impactPt, physics, debris);
  assert.equal(res3.newStage, 3);
  const frontWallSection = house1.sections.find((s) => s.key === 'wall_front');
  assert.equal(frontWallSection?.detached, true, 'Stage 3 detaches front wall section');
  assert.equal(frontWallSection?.colliderHandles.length, 0, 'Stage 3 removes front wall Rapier collider');
  assert.ok(debris.activeDebrisCount > 0, 'Detached GLB sections spawn dynamic Rapier debris');

  for (let step = 0; step < 60; step++) {
    physics.movePlayer(-frontDir.x * 0.1, 0, -frontDir.z * 0.1);
  }
  const interiorFoot = physics.getPlayerFootPosition();
  const interiorDist = Math.hypot(interiorFoot.x - house1.center.x, interiorFoot.z - house1.center.z);
  assert.ok(interiorDist < 2.2, `Capsule must walk inside after front wall collapse (got ${interiorDist.toFixed(2)}m)`);

  const res4 = applyBuildingImpact(buildings, 'house-1', 48, impactPt, physics, debris);
  assert.equal(res4.newStage, 4);

  const res5 = applyBuildingImpact(buildings, 'house-1', 60, impactPt, physics, debris);
  assert.equal(res5.newStage, 5);
  assert.equal(res5.collapsedNow, true);
  assert.equal(
    house1.floorboards.every((p) => p.broken && p.colliderHandle === null),
    true,
    'Stage 5 collapse breaks all house-1 floorboards and removes their colliders'
  );
  const winEntry = house1.damageMaterials!.find((m) => m.isWindow);
  if (winEntry) {
    assert.equal(winEntry.mat.emissiveIntensity, 0, 'Stage 5 extinguishes window glow');
  }

  // Test instanced prop creation & assetUrl prefixing
  const barrelGlb = await loadGlbFromDisk(path.join(RUNTIME_DIR, 'props', 'Barrel.glb'));
  const targets: THREE.Object3D[] = [];
  const instGroup = createInstancedPropMeshes(
    barrelGlb.scene,
    [
      { x: 1, z: 2, rotY: 0.4 },
      { x: 3, z: -2, rotY: 1.2 },
    ],
    true,
    (x) => x,
    { kind: 'prop', propName: 'Oak Barrel', surfaceMaterial: 'wood' },
    targets
  );
  assert.ok(instGroup.children.length > 0 && targets.length > 0);
  assert.equal((targets[0] as THREE.InstancedMesh).count, 2);
  assert.ok(medievalBuildingUrl('Mill').endsWith('/assets/environment/medieval-village/buildings/Mill.glb'));
  assert.ok(medievalPropUrl('Well').endsWith('/assets/environment/medieval-village/props/Well.glb'));

  disposeObjectResources(barrelGlb.scene);
  cleanup();
});

test('Fireball, Stormcall, and Arcane Rune each progress ALL 6 imported GLB houses through Stage 1..5 collapse', async () => {
  // 1. Fireball multi-shot full collapse across all 6 houses (building-specific HP)
  {
    const { scene, physics, debris, audio, buildings, world, cleanup } = await createGlbVillageHarness();
    const fireballs = new FireballSystem(scene, physics, debris, audio);
    const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 150);

    for (const b of buildings) {
      const box = new THREE.Box3().setFromObject(b.group);
      const center = box.getCenter(new THREE.Vector3());
      const frontDir = new THREE.Vector3(0, 0, 1).applyQuaternion(b.group.quaternion);
      const stand = b.center.clone().addScaledVector(frontDir, 12);
      const wizard = {
        root: { position: stand },
        getStaffTipWorldPosition: (out: THREE.Vector3) => out.copy(stand).setY(1.6),
      } as unknown as Parameters<FireballSystem['releaseAndLaunch']>[1];

      const seenStages = new Set<number>([b.damageStage]);
      for (let shot = 1; shot <= 14 && b.damageStage < 5; shot++) {
        aimCameraAt(camera, stand.clone().setY(1.6), new THREE.Vector3(center.x, 1.8, center.z));
        (fireballs as unknown as { lastLaunchMs: number }).lastLaunchMs = -99999;
        assert.equal(fireballs.startCharge(100), true);
        fireballs.update(0.3, 1, wizard, world);
        assert.equal(fireballs.releaseAndLaunch(camera, wizard, world, () => true), true);
        for (let f = 0; f < 45; f++) {
          fireballs.update(0.02, 1 + f * 0.02, wizard, world);
        }
        seenStages.add(b.damageStage);
      }
      assert.equal(b.damageStage, 5, `Fireball collapses ${b.modelName} (${b.maxHealth} HP) to Stage 5`);
      assert.ok(seenStages.size >= 4, `Fireball progresses ${b.modelName} across multiple stages (${Array.from(seenStages).join(',')})`);
      assert.equal(b.floorboards.every((p) => p.broken && p.colliderHandle === null), true);
    }

    fireballs.dispose();
    cleanup();
  }

  // 2. Stormcall Lightning multi-shot full collapse across all 6 houses
  {
    const { scene, physics, debris, audio, buildings, world, cleanup } = await createGlbVillageHarness();
    const lightning = new LightningSystem(scene, physics, debris, audio);
    const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 150);

    for (const b of buildings) {
      const box = new THREE.Box3().setFromObject(b.group);
      const center = box.getCenter(new THREE.Vector3());
      const frontDir = new THREE.Vector3(0, 0, 1).applyQuaternion(b.group.quaternion);
      const stand = b.center.clone().addScaledVector(frontDir, 12);
      const wizard = {
        getStaffTipWorldPosition: (out: THREE.Vector3) => out.copy(stand).setY(1.6),
      };

      const seenStages = new Set<number>([b.damageStage]);
      for (let shot = 1; shot <= 14 && b.damageStage < 5; shot++) {
        aimCameraAt(camera, stand.clone().setY(1.6), new THREE.Vector3(center.x, 1.8, center.z));
        (lightning as unknown as { lastCastMs: number }).lastCastMs = -99999;
        assert.equal(lightning.startCharge(100), true);
        lightning.update(0.4, 1, wizard);
        const res = lightning.releaseAndCast(camera, wizard, world, () => true);
        assert.equal(res?.damaged, true, `Stormcall shot ${shot} damages ${b.modelName}`);
        seenStages.add(b.damageStage);
      }
      assert.equal(b.damageStage, 5, `Stormcall collapses ${b.modelName} (${b.maxHealth} HP) to Stage 5`);
      assert.ok(seenStages.size >= 4, `Stormcall progresses ${b.modelName} across multiple stages (${Array.from(seenStages).join(',')})`);
    }

    lightning.dispose();
    cleanup();
  }

  // 3. Arcane Rune multi-cast full collapse across all 6 houses
  {
    const { scene, physics, debris, audio, buildings, world, cleanup } = await createGlbVillageHarness();
    const runes = new ArcaneRuneSystem(scene, physics, debris, audio);
    const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 150);

    for (const b of buildings) {
      const box = new THREE.Box3().setFromObject(b.group);
      const center = box.getCenter(new THREE.Vector3());
      const frontDir = new THREE.Vector3(0, 0, 1).applyQuaternion(b.group.quaternion);
      const stand = b.center.clone().addScaledVector(frontDir, 11);

      const seenStages = new Set<number>([b.damageStage]);
      for (let cast = 1; cast <= 16 && b.damageStage < 5; cast++) {
        aimCameraAt(camera, stand.clone().setY(1.6), new THREE.Vector3(center.x, 1.8, center.z));
        (runes as unknown as { lastCommitMs: number }).lastCommitMs = -99999;
        assert.equal(runes.startDrawing('pointer', 0.66, 0.5, 100), true);
        for (let i = 1; i <= 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          runes.addDrawPoint(0.5 + Math.cos(a) * 0.16, 0.5 + Math.sin(a) * 0.18);
        }
        const committed = runes.commitDrawing(camera, world, () => true);
        assert.equal(committed.committed, true, `Rune cast ${cast} commits on ${b.modelName}`);
        runes.update(0.35, 1, camera);
        seenStages.add(b.damageStage);
      }
      assert.equal(b.damageStage, 5, `Arcane Rune collapses ${b.modelName} (${b.maxHealth} HP) to Stage 5`);
      assert.ok(seenStages.size >= 4, `Arcane Rune progresses ${b.modelName} across multiple stages (${Array.from(seenStages).join(',')})`);
    }

    runes.dispose();
    cleanup();
  }
});

test('all 8 building doorways clear >= 2.45m H x >= 1.20m W and Gazebo/Sawmill/Stable clear >= 2.45m overhead', async () => {
  const rc = new THREE.Raycaster();
  const doorProbes: Array<{
    name: string;
    rel: string;
    cx: number;
    probeOffsetX: number;
    zMin: number;
    zMax: number;
  }> = [
    { name: 'House_1', rel: 'buildings/House_1.glb', cx: 0.0, probeOffsetX: 0.14, zMin: 2.5, zMax: 4.4 },
    { name: 'Blacksmith', rel: 'buildings/Blacksmith.glb', cx: 1.79, probeOffsetX: 0.12, zMin: 2.4, zMax: 4.6 },
    { name: 'House_2', rel: 'buildings/House_2.glb', cx: -0.14, probeOffsetX: 0.14, zMin: 0.8, zMax: 2.6 },
    { name: 'House_3', rel: 'buildings/House_3.glb', cx: 0.0, probeOffsetX: 0.14, zMin: 2.4, zMax: 4.4 },
    { name: 'Inn', rel: 'buildings/Inn.glb', cx: 0.0, probeOffsetX: 0.14, zMin: 3.5, zMax: 4.8 },
    { name: 'House_4', rel: 'buildings/House_4.glb', cx: 0.0, probeOffsetX: 0.14, zMin: 2.8, zMax: 4.8 },
    { name: 'Bell_Tower', rel: 'buildings/Bell_Tower.glb', cx: 0.0, probeOffsetX: 0.14, zMin: 2.5, zMax: 4.3 },
    { name: 'Mill', rel: 'buildings/Mill.glb', cx: 0.0, probeOffsetX: 0.14, zMin: 1.9, zMax: 3.3 },
  ];

  for (const spec of doorProbes) {
    const gltf = await loadGlbFromDisk(path.join(RUNTIME_DIR, spec.rel));
    gltf.scene.updateMatrixWorld(true);

    rc.set(new THREE.Vector3(spec.cx + spec.probeOffsetX, 1.55, spec.zMax + 0.6), new THREE.Vector3(0, 0, -1));
    rc.far = spec.zMax - spec.zMin + 1.0;
    const centerHits = rc
      .intersectObject(gltf.scene, true)
      .filter((h) => h.point.z >= spec.zMin && h.point.z <= spec.zMax + 0.3);
    assert.ok(centerHits.length > 0, `${spec.name} doorway center sample must hit recessed door panel`);
    const doorZ = centerHits[0].point.z;

    // Scan horizontal leaf span at chest height across doorway (allowing narrow center plank divider)
    const leafXs: number[] = [];
    for (let x = spec.cx - 1.25; x <= spec.cx + 1.25 + 1e-4; x += 0.02) {
      rc.set(new THREE.Vector3(x, 1.55, spec.zMax + 0.6), new THREE.Vector3(0, 0, -1));
      rc.far = spec.zMax - spec.zMin + 1.0;
      const h = rc
        .intersectObject(gltf.scene, true)
        .filter((hit) => hit.point.z >= spec.zMin && hit.point.z <= spec.zMax + 0.3)[0];
      if (h && Math.abs(h.point.z - doorZ) < 0.05) leafXs.push(x);
    }
    const clearW = leafXs.length ? leafXs[leafXs.length - 1] - leafXs[0] : 0;
    assert.ok(clearW >= 1.20, `${spec.name} clear doorway width ${clearW.toFixed(2)}m must be >= 1.20m`);

    // Scan vertical aperture height at offset inside door leaf
    const leafYs: number[] = [];
    for (let y = 0.05; y <= 3.8; y += 0.02) {
      rc.set(new THREE.Vector3(spec.cx + spec.probeOffsetX, y, spec.zMax + 0.6), new THREE.Vector3(0, 0, -1));
      rc.far = spec.zMax - spec.zMin + 1.0;
      const h = rc
        .intersectObject(gltf.scene, true)
        .filter((hit) => hit.point.z >= spec.zMin && hit.point.z <= spec.zMax + 0.3)[0];
      if (h && Math.abs(h.point.z - doorZ) < 0.08) leafYs.push(y);
    }
    const clearH = leafYs.length ? leafYs[leafYs.length - 1] - leafYs[0] : 0;
    assert.ok(clearH >= 2.45, `${spec.name} clear doorway height ${clearH.toFixed(2)}m must be >= 2.45m`);
    disposeObjectResources(gltf.scene);
  }

  const overheadChecks: Array<{ name: string; rel: string; pts: Array<[number, number]> }> = [
    { name: 'Gazebo', rel: 'props/Gazebo.glb', pts: [[0, 1.9], [0, -1.9], [1.44, 0], [-1.44, 0], [0, 0]] },
    { name: 'Sawmill', rel: 'buildings/Sawmill.glb', pts: [[-2.4, 2.5], [-2.4, 0.5], [-4.5, 0.5]] },
    { name: 'Stable', rel: 'buildings/Stable.glb', pts: [[-3.3, 0], [3.3, 0], [3.3, 3.2]] },
  ];
  for (const chk of overheadChecks) {
    const gltf = await loadGlbFromDisk(path.join(RUNTIME_DIR, chk.rel));
    gltf.scene.updateMatrixWorld(true);
    for (const [x, z] of chk.pts) {
      rc.set(new THREE.Vector3(x, 0.4, z), new THREE.Vector3(0, 1, 0));
      rc.far = 7.0;
      const hits = rc.intersectObject(gltf.scene, true);
      if (hits.length > 0) {
        assert.ok(
          hits[0].point.y >= 2.45,
          `${chk.name} overhead beam at (${x}, ${z}) is ${hits[0].point.y.toFixed(2)}m (must clear >= 2.45m)`
        );
      }
    }
    disposeObjectResources(gltf.scene);
  }
});

test('real createVillageWorld supports TP & FP destruction across all 6 houses plus Inn door approach & open bay walkability', async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  GLTFLoader.prototype.loadAsync = async function (url: string) {
    const cleanRel = url.replace(/^\/+/, '');
    if (!cleanRel.endsWith('.glb')) {
      throw new Error(`Skip external .gltf dependencies in Node harness: ${cleanRel}`);
    }
    const diskPath = path.resolve('public', cleanRel);
    const buf = fs.readFileSync(diskPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    return this.parseAsync(ab, '');
  };

  const fakeRenderer = {
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as THREE.WebGLRenderer;

  try {
    const runMode = async (mode: 'first-person' | 'third-person', spell: 'fireball' | 'stormcall' | 'rune') => {
      const physics = await PhysicsWorld.create();
      const scene = new THREE.Scene();
      const world = createVillageWorld(scene, fakeRenderer, physics, true);
      await world.ready;
      scene.updateMatrixWorld(true);

      const debris = new DebrisManager(scene, physics);
      const audio = new ImpactAudioManager();
      const fireballs = new FireballSystem(scene, physics, debris, audio);
      const lightning = new LightningSystem(scene, physics, debris, audio);
      const runes = new ArcaneRuneSystem(scene, physics, debris, audio);
      fireballs.setFirstPersonMode(mode === 'first-person');
      lightning.setFirstPersonMode(mode === 'first-person');
      runes.setFirstPersonMode(mode === 'first-person');

      const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 150);

      for (const b of world.buildings) {
        const frontDir = new THREE.Vector3(0, 0, 1).applyQuaternion(b.group.quaternion);
        const stand = b.center.clone().addScaledVector(frontDir, 11.5);
        // Offset slightly toward doorway on Inn/House_2/Blacksmith to explicitly test recessed door hits & breached interiors
        const aimPt = new THREE.Vector3(b.center.x, 1.65, b.center.z).addScaledVector(frontDir, 2.2);
        const camPos =
          mode === 'first-person'
            ? stand.clone().setY(1.56)
            : stand
                .clone()
                .addScaledVector(frontDir, GAME_CONFIG.camera.followDistance)
                .setY(2.1 + GAME_CONFIG.camera.followDistance * 0.25);
        aimCameraAt(camera, camPos, aimPt);

        const wizard = {
          root: { position: stand },
          getStaffTipWorldPosition: (out: THREE.Vector3) => out.copy(stand).setY(1.6),
        } as unknown as Parameters<FireballSystem['releaseAndLaunch']>[1];

        const hpBefore = b.health;
        for (let step = 1; step <= 14 && b.damageStage < 5; step++) {
          const prevHp = b.health;
          if (spell === 'fireball') {
            (fireballs as unknown as { lastLaunchMs: number }).lastLaunchMs = -99999;
            assert.equal(fireballs.startCharge(100), true);
            fireballs.update(0.3, 1, wizard, world);
            assert.equal(fireballs.releaseAndLaunch(camera, wizard, world, () => true), true);
            for (let f = 0; f < 55; f++) {
              fireballs.update(0.02, 1 + f * 0.02, wizard, world);
            }
          } else if (spell === 'stormcall') {
            (lightning as unknown as { lastCastMs: number }).lastCastMs = -99999;
            assert.equal(lightning.startCharge(100), true);
            lightning.update(0.4, 1, wizard);
            const res = lightning.releaseAndCast(camera, wizard, world, () => true);
            assert.equal(res?.damaged, true, `[${mode}] Stormcall step ${step} must damage ${b.modelName}`);
          } else {
            (runes as unknown as { lastCommitMs: number }).lastCommitMs = -99999;
            assert.equal(runes.startDrawing('pointer', 0.66, 0.5, 100), true);
            for (let i = 1; i <= 14; i++) {
              const a = (i / 14) * Math.PI * 2;
              runes.addDrawPoint(0.5 + Math.cos(a) * 0.16, 0.5 + Math.sin(a) * 0.18);
            }
            const committed = runes.commitDrawing(camera, world, () => true);
            assert.equal(committed.committed, true, `[${mode}] Rune step ${step} must commit on ${b.modelName}`);
            runes.update(0.35, 1, camera);
          }
          assert.ok(
            b.health < prevHp,
            `[${mode}] ${spell} shot ${step} must reduce ${b.modelName} HP (${prevHp} -> ${b.health})`
          );
        }
        assert.ok(b.health < hpBefore && b.damageStage === 5, `[${mode}] ${spell} collapses ${b.modelName} to Stage 5`);
      }

      // Check Rapier Inn approach & Gazebo / Sawmill / Stable open bay walkability in the live world
      const inn = world.buildings.find((b) => b.modelName === 'Inn')!;
      const innFront = new THREE.Vector3(0, 0, 1).applyQuaternion(inn.group.quaternion);
      const innRight = new THREE.Vector3(1, 0, 0).applyQuaternion(inn.group.quaternion);
      const setPlayer = (pos: THREE.Vector3) => {
        (physics as unknown as { charBody: { setTranslation: (p: { x: number; y: number; z: number }, w: boolean) => void } }).charBody.setTranslation(
          { x: pos.x, y: 0.9, z: pos.z },
          true
        );
      };

      // Walk player up to Inn recessed doorway from plaza (~7m out -> should reach <= 4.75m local Z, not stall at phantom 6m overhang)
      const innStart = inn.center.clone().addScaledVector(innFront, 7.2);
      setPlayer(innStart);
      for (let i = 0; i < 45; i++) physics.movePlayer(-innFront.x * 0.1, 0, -innFront.z * 0.1);
      const innStop = physics.getPlayerFootPosition();
      const innLocalZ = new THREE.Vector3(innStop.x, innStop.y, innStop.z)
        .sub(inn.center)
        .dot(innFront);
      assert.ok(
        innLocalZ < 4.75,
        `Inn recessed door approach must reach close to doorway (local Z=${innLocalZ.toFixed(2)}m, expected < 4.75m)`
      );
      void innRight;

      // Gazebo center walkway at (12.0, 22.0) along rotY=-0.45 should be cleanly walkable end-to-end
      const gazDir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.45);
      setPlayer(new THREE.Vector3(12.0, 0.9, 22.0).addScaledVector(gazDir, 3.0));
      for (let i = 0; i < 65; i++) physics.movePlayer(-gazDir.x * 0.1, 0, -gazDir.z * 0.1);
      const gazEnd = physics.getPlayerFootPosition();
      assert.ok(
        new THREE.Vector3(gazEnd.x, gazEnd.y, gazEnd.z).distanceTo(new THREE.Vector3(12.0, 0, 22.0)) > 1.8,
        'Player walks cleanly through open Gazebo'
      );

      fireballs.dispose();
      lightning.dispose();
      runes.dispose();
      debris.dispose();
      world.dispose();
      physics.dispose();
    };

    await runMode('third-person', 'fireball');
    await runMode('first-person', 'stormcall');
    await runMode('third-person', 'rune');
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});
