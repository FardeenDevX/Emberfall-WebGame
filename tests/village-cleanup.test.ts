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
import { CURATED_DYNAMIC_PROPS, InteractivePropsSystem } from '../src/game/InteractiveProps';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { applyBuildingImpact, buildMedievalHouses } from '../src/game/VillageBuildings';
import { VillageGatesAndDoors } from '../src/game/VillageGatesAndDoors';
import {
  FANTASY_PROP_VIGNETTES,
  LANDMARK_PLACEMENTS,
  STALL_LOCATIONS,
  VILLAGE_GATE_SPECS,
  WORLD_LAYOUT,
} from '../src/game/VillageLayout';
import type { VillageTextureSet } from '../src/game/VillageTextures';
import { createVillageWorld } from '../src/game/VillageWorld';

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

const FORMER_GATE_POSITIONS: ReadonlyArray<{
  name: string;
  start: [number, number];
  step: [number, number];
  center: [number, number];
  expectPast: (pos: { x: number; z: number }) => boolean;
}> = [
  {
    name: 'South Village Gate',
    start: [0, 12.2],
    step: [0, 0.1],
    center: [0, 14.5],
    expectPast: (p) => p.z > 16.0,
  },
  {
    name: 'North Millward Gate',
    start: [0, -12.2],
    step: [0, -0.1],
    center: [0, -14.5],
    expectPast: (p) => p.z < -16.0,
  },
  {
    name: 'West Tavern Gate',
    start: [-12.2, 0],
    step: [-0.1, 0],
    center: [-14.5, 0],
    expectPast: (p) => p.x < -16.0,
  },
  {
    name: 'East Stable Gate',
    start: [12.2, 0],
    step: [0.1, 0],
    center: [14.5, 0],
    expectPast: (p) => p.x > 16.0,
  },
];

test('all four standalone wooden plaza gates, prompts, raycast targets, and invisible colliders are completely removed', async () => {
  assert.equal(VILLAGE_GATE_SPECS.length, 0, 'VILLAGE_GATE_SPECS must be empty');

  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const parent = new THREE.Group();
  scene.add(parent);
  const tracked: Array<{ dispose: () => void }> = [];
  const buildings = buildMedievalHouses(parent, dummyTextures(), physics, true, (i) => {
    tracked.push(i);
    return i;
  });
  const portals = new VillageGatesAndDoors(physics, buildings, true);
  scene.add(portals.group);
  scene.updateMatrixWorld(true);

  const snapshots = portals.getSnapshots();
  assert.equal(
    snapshots.filter((p) => p.kind === 'gate').length,
    0,
    'No gate portals may be registered'
  );

  // Confirm zero visual meshes exist in portals.group (building doors use embedded GLB meshes)
  let gateMeshCount = 0;
  portals.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) gateMeshCount += 1;
  });
  assert.equal(gateMeshCount, 0, 'No standalone gate panels, posts, lintels, or lanterns may be mounted');

  // Confirm zero raycast hits, zero prompts, zero nav blockers, and unobstructed walking across all 4 former gate locations
  const raycaster = new THREE.Raycaster();
  const setPlayer = (x: number, y: number, z: number) => {
    (
      physics as unknown as {
        charBody: { setTranslation: (p: { x: number; y: number; z: number }, w: boolean) => void };
      }
    ).charBody.setTranslation({ x, y, z }, true);
  };

  for (const g of FORMER_GATE_POSITIONS) {
    assert.equal(
      portals.getNearestInteractable({ x: g.center[0], y: 0, z: g.center[1] }),
      null,
      `No E-key prompt may remain at former ${g.name}`
    );
    assert.equal(
      portals.interactNearest({ x: g.center[0], y: 0, z: g.center[1] }),
      null,
      `E-key interaction must do nothing at former ${g.name}`
    );
    assert.equal(
      portals.isBlockedLine(g.center[0], g.center[1]),
      false,
      `Navigation line must be open at former ${g.name}`
    );

    raycaster.set(new THREE.Vector3(g.start[0], 1.5, g.start[1]), new THREE.Vector3(g.step[0] * 10, 0, g.step[1] * 10));
    raycaster.far = 5.0;
    assert.equal(
      raycaster.intersectObject(portals.group, true).length,
      0,
      `No raycast target may remain at former ${g.name}`
    );

    setPlayer(g.start[0], 0.9, g.start[1]);
    for (let i = 0; i < 60; i++) {
      physics.movePlayer(g.step[0], 0, g.step[1]);
    }
    const end = physics.getPlayerFootPosition();
    assert.ok(
      g.expectPast(end),
      `Capsule must walk cleanly through former ${g.name} (ended at x=${end.x.toFixed(2)}, z=${end.z.toFixed(2)})`
    );
  }

  // Unrelated E-key interactions: all 6 cottage/building doors remain intact
  const doors = snapshots.filter((p) => p.kind === 'door');
  assert.equal(doors.length, 6, 'All 6 building doors remain registered');
  for (const d of doors) {
    assert.equal(d.hasBlockingCollider, true, `${d.label} starts closed with collider`);
    assert.equal(portals.togglePortalById(d.id), true, `${d.label} toggles open`);
  }

  portals.dispose();
  assert.equal(portals.getSnapshots().length, 0, 'portals.dispose clears registered portals');
  tracked.forEach((d) => d.dispose());
  physics.dispose();
});

test('central plaza and spawn route are cleared of dynamic props while explosive kegs and outer workyard props remain', async () => {
  for (const spec of CURATED_DYNAMIC_PROPS) {
    const r = Math.hypot(spec.x, spec.z);
    assert.ok(
      r >= 15.0,
      `Dynamic prop ${spec.id} (${spec.x}, ${spec.z}) must sit outside central plaza (r=${r.toFixed(2)}m)`
    );
    const dSpawn = Math.hypot(
      spec.x - WORLD_LAYOUT.spawnPosition.x,
      spec.z - WORLD_LAYOUT.spawnPosition.z
    );
    assert.ok(
      dSpawn >= 8.0,
      `Dynamic prop ${spec.id} (${spec.x}, ${spec.z}) must stay clear of spawn (d=${dSpawn.toFixed(2)}m)`
    );
    assert.ok(
      Math.abs(spec.x) >= 3.5 || Math.abs(spec.z) >= 16.0,
      `Dynamic prop ${spec.id} (${spec.x}, ${spec.z}) must stay off main cardinal road centerlines`
    );
  }

  const explosives = CURATED_DYNAMIC_PROPS.filter((p) => p.explosive);
  assert.equal(explosives.length, 3, 'All 3 explosive powder kegs remain placed in outer yards');

  const physics = await PhysicsWorld.create();
  const props = new InteractivePropsSystem(physics, true);
  assert.equal(props.count, CURATED_DYNAMIC_PROPS.length);
  props.dispose();
  physics.dispose();
});

test('live createVillageWorld keeps plaza walkways free of removed clutter, preserves landmarks & stalls, supports destruction, and disposes cleanly', async () => {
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
    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();
    const world = createVillageWorld(scene, fakeRenderer, physics, true);
    await world.ready;
    scene.updateMatrixWorld(true);

    // Confirm no instanced Barrel, Crate, Bag, Bags, Hay, Package_1, or Package_2 sits in the open plaza walking area
    const clutteredPropNames = new Set([
      'Oak Barrel',
      'Wooden Crate',
      'Grain Sack',
      'Flour Sacks',
      'Hay Bale',
      'Supply Bundle',
      'Merchant Parcel',
    ]);
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    world.group.traverse((obj) => {
      if (!(obj instanceof THREE.InstancedMesh)) return;
      const tag = obj.userData.destructible as { propName?: string } | undefined;
      if (!tag?.propName || !clutteredPropNames.has(tag.propName)) return;
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, mat);
        pos.setFromMatrixPosition(mat).applyMatrix4(obj.matrixWorld);
        const r = Math.hypot(pos.x, pos.z);
        assert.ok(
          r >= 14.5,
          `${tag.propName} instance #${i} (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) must not clutter central plaza (r=${r.toFixed(2)}m)`
        );
        const dSpawn = Math.hypot(
          pos.x - WORLD_LAYOUT.spawnPosition.x,
          pos.z - WORLD_LAYOUT.spawnPosition.z
        );
        assert.ok(
          dSpawn >= 6.0,
          `${tag.propName} instance #${i} (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) must not clutter spawn area (d=${dSpawn.toFixed(2)}m)`
        );
      }
    });

    // Confirm the two removed inner south-plaza market props are gone while outer stall crates & well bucket remain
    const vignetteIds = new Set(FANTASY_PROP_VIGNETTES.map((v) => v.id));
    assert.equal(vignetteIds.has('mkt-sw-chest'), false);
    assert.equal(vignetteIds.has('mkt-se-apples'), false);
    assert.equal(vignetteIds.has('well-bucket'), true);
    assert.equal(vignetteIds.has('mkt-nw-apples'), true);
    assert.equal(vignetteIds.has('mkt-ne-apples'), true);
    assert.equal(vignetteIds.has('mkt-sw-apples'), true);
    assert.equal(vignetteIds.has('mkt-se-carrots'), true);

    // Confirm landmarks & all 4 market stalls are preserved
    assert.equal(STALL_LOCATIONS.length, 4, 'All 4 plaza market stalls remain');
    for (const key of ['Bell_Tower', 'Mill', 'Sawmill', 'Stable', 'Gazebo']) {
      assert.ok(
        LANDMARK_PLACEMENTS.some((l) => l.modelName === key),
        `Landmark ${key} must remain configured`
      );
    }

    // Confirm spawn -> plaza center route is completely clear of static blockers
    const setPlayer = (x: number, y: number, z: number) => {
      (
        physics as unknown as {
          charBody: { setTranslation: (p: { x: number; y: number; z: number }, w: boolean) => void };
        }
      ).charBody.setTranslation({ x, y, z }, true);
    };
    setPlayer(WORLD_LAYOUT.spawnPosition.x, 0.95, WORLD_LAYOUT.spawnPosition.z);
    for (let i = 0; i < 160; i++) {
      physics.movePlayer(0, 0, -0.1);
    }
    const afterWalk = physics.getPlayerFootPosition();
    assert.ok(
      afterWalk.z < 4.0,
      `Player must walk straight from spawn (z=18.5) into open plaza (ended at z=${afterWalk.z.toFixed(2)})`
    );

    // Confirm destructible buildings still take damage cleanly
    const debris = new DebrisManager(scene, physics);
    const house1 = world.buildings[0];
    const hpBefore = house1.health;
    const hit = applyBuildingImpact(
      world.buildings,
      house1.id,
      50,
      house1.center.clone().setY(1.8),
      physics,
      debris
    );
    assert.equal(hit.hitBuilding, true);
    assert.ok(house1.health < hpBefore, 'Destructible buildings still take damage');

    // Clean disposal
    debris.dispose();
    world.dispose();
    physics.dispose();
    assert.equal(scene.children.includes(world.group), false, 'world.dispose removes world group from scene');
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});
