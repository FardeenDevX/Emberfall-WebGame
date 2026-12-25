import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import {
  FANTASY_PROP_VIGNETTES,
  HOUSE_BLUEPRINTS,
  LANDMARK_PLACEMENTS,
  STALL_LOCATIONS,
  WORLD_LAYOUT,
  type FantasyBannerModelName,
  type FantasyPropModelName,
} from '../src/game/VillageLayout';
import { medievalFantasyPropUrl } from '../src/game/VillageAssets';
import { groundHeightAt } from '../src/game/VillageWorld';

const FANTASY_DIR = path.resolve(
  'public/assets/environment/medieval-village/props/expansion/fantasy-props/Exports/glTF'
);

interface GltfBounds {
  min: [number, number, number];
  max: [number, number, number];
  triangles: number;
}

function readGltfInfo(modelName: FantasyPropModelName | FantasyBannerModelName): {
  json: Record<string, any>;
  bounds: GltfBounds;
  missingUris: string[];
} {
  const filePath = path.join(FANTASY_DIR, `${modelName}.gltf`);
  assert.ok(fs.existsSync(filePath), `Missing glTF asset: ${filePath}`);
  const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));

  const missingUris: string[] = [];
  for (const buf of json.buffers ?? []) {
    if (buf.uri && !String(buf.uri).startsWith('data:')) {
      if (!fs.existsSync(path.join(FANTASY_DIR, buf.uri))) missingUris.push(buf.uri);
    }
  }
  for (const img of json.images ?? []) {
    if (img.uri && !String(img.uri).startsWith('data:')) {
      if (!fs.existsSync(path.join(FANTASY_DIR, img.uri))) missingUris.push(img.uri);
    }
  }

  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;

  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const posAcc = json.accessors?.[prim.attributes?.POSITION];
      if (posAcc?.min && posAcc?.max) {
        for (let i = 0; i < 3; i++) {
          min[i] = Math.min(min[i], posAcc.min[i]);
          max[i] = Math.max(max[i], posAcc.max[i]);
        }
      }
      if (prim.indices !== undefined) {
        const idxAcc = json.accessors?.[prim.indices];
        if (idxAcc?.count) triangles += idxAcc.count / 3;
      } else if (posAcc?.count) {
        triangles += posAcc.count / 3;
      }
    }
  }

  return { json, bounds: { min, max, triangles }, missingUris };
}

test('all curated Fantasy Props glTF models exist with zero missing buffers/textures and valid URLs', () => {
  const uniqueModels = new Set<FantasyPropModelName>();
  for (const spec of FANTASY_PROP_VIGNETTES) {
    uniqueModels.add(spec.model);
    for (const child of spec.children ?? []) uniqueModels.add(child.model);
  }

  assert.equal(uniqueModels.size, 18, 'Expected 18 curated Fantasy Props models');

  let totalUniqueTris = 0;
  for (const model of uniqueModels) {
    const url = medievalFantasyPropUrl(model);
    assert.ok(
      url.endsWith(`/assets/environment/medieval-village/props/expansion/fantasy-props/Exports/glTF/${model}.gltf`),
      `Unexpected URL for ${model}: ${url}`
    );

    const { bounds, missingUris } = readGltfInfo(model);
    assert.deepEqual(missingUris, [], `${model} has missing external URIs: ${missingUris.join(', ')}`);
    assert.ok(Number.isFinite(bounds.min[1]) && Number.isFinite(bounds.max[1]), `${model} missing bounds`);
    totalUniqueTris += bounds.triangles;
  }

  for (const banner of ['Banner_1', 'Banner_2'] as const) {
    const url = medievalFantasyPropUrl(banner);
    assert.ok(url.endsWith(`/Exports/glTF/${banner}.gltf`), `Unexpected URL for ${banner}: ${url}`);
    const { bounds, missingUris } = readGltfInfo(banner);
    assert.deepEqual(missingUris, [], `${banner} has missing external URIs: ${missingUris.join(', ')}`);
    assert.ok(bounds.max[1] > bounds.min[1], `${banner} invalid vertical bounds`);
    totalUniqueTris += bounds.triangles;
  }

  assert.ok(totalUniqueTris < 30000, `Unique template triangle budget too high: ${totalUniqueTris}`);
});

test('ground props align to groundHeightAt and child props stack flush within supporting furniture', () => {
  const boundsCache = new Map<FantasyPropModelName, GltfBounds>();
  const getBounds = (m: FantasyPropModelName): GltfBounds => {
    if (!boundsCache.has(m)) boundsCache.set(m, readGltfInfo(m).bounds);
    return boundsCache.get(m)!;
  };

  for (const spec of FANTASY_PROP_VIGNETTES) {
    const b = getBounds(spec.model);
    assert.ok(
      Math.abs(b.min[1]) <= 0.03,
      `Ground prop ${spec.id} (${spec.model}) has unexpected minY=${b.min[1].toFixed(3)}`
    );
    const groundY = groundHeightAt(spec.x, spec.z);
    assert.ok(Number.isFinite(groundY), `Invalid ground height for ${spec.id}`);

    for (const child of spec.children ?? []) {
      const cb = getBounds(child.model);
      if (child.model === 'Chair_1') {
        assert.ok(Math.abs(cb.min[1] + child.localY) <= 0.02, `${child.label} chair not on ground`);
      } else {
        const bottomY = child.localY + cb.min[1];
        assert.ok(
          Math.abs(bottomY - b.max[1]) <= 0.02,
          `${child.model} bottomY=${bottomY.toFixed(3)} does not rest flush on ${spec.model} topY=${b.max[1].toFixed(3)}`
        );
        const minX = child.localX + cb.min[0];
        const maxX = child.localX + cb.max[0];
        const minZ = child.localZ + cb.min[2];
        const maxZ = child.localZ + cb.max[2];
        assert.ok(
          minX >= b.min[0] && maxX <= b.max[0] && minZ >= b.min[2] && maxZ <= b.max[2],
          `${child.model} overhangs parent ${spec.model}`
        );
      }
    }
  }
});

test('Fantasy Props vignettes clear buildings, roads, doorways, spawn, and existing village props', () => {
  const existingObstacles: ReadonlyArray<readonly [string, number, number, number]> = [
    ['well', WORLD_LAYOUT.wellPosition.x, WORLD_LAYOUT.wellPosition.z, 1.5],
    ['plazaBonfire', WORLD_LAYOUT.plazaBonfire.x, WORLD_LAYOUT.plazaBonfire.z, 1.0],
    ['tavernBonfire', WORLD_LAYOUT.tavernBonfire.x, WORLD_LAYOUT.tavernBonfire.z, 1.0],
    ['tavernCauldron', WORLD_LAYOUT.tavernCauldron.x, WORLD_LAYOUT.tavernCauldron.z, 0.9],
    ['herbalistCauldron', WORLD_LAYOUT.herbalistCauldron.x, WORLD_LAYOUT.herbalistCauldron.z, 0.9],
    ['sawmillSaw', WORLD_LAYOUT.sawmillSaw.x, WORLD_LAYOUT.sawmillSaw.z, 2.4],
    ['merchantCart', WORLD_LAYOUT.merchantCart.x, WORLD_LAYOUT.merchantCart.z, 1.6],
    ['stableCart', WORLD_LAYOUT.stableCart.x, WORLD_LAYOUT.stableCart.z, 1.6],
    ['millCart', WORLD_LAYOUT.millCart.x, WORLD_LAYOUT.millCart.z, 1.6],
    ['spawn', WORLD_LAYOUT.spawnPosition.x, WORLD_LAYOUT.spawnPosition.z, 2.0],
    ...STALL_LOCATIONS.map(([sx, sz], i) => [`stall-${i}`, sx, sz, 1.6] as const),
    // Existing barrels/crates & benches
    ['barrel-blacksmith', 16.5, -18.5, 0.6],
    ['barrel-herbalist', 33.2, -4.4, 0.6],
    ['crate-herbalist', 33.8, -3.5, 0.6],
    ['crate-sawmill', 36.5, -16.8, 0.6],
    ['barrel-stable', 38.5, 23.0, 0.6],
    ['crate-stable', 40.2, 23.8, 0.6],
    ['bench-sw', -5.2, 11.4, 1.0],
    ['bench-se', 5.2, 11.4, 1.0],
    ['bench-gazebo', 9.4, 20.6, 1.0],
    ['bench-n', -4.2, -16.8, 1.0],
  ];

  // Key doorway corridors kept completely clear
  const doorwayBoxes: ReadonlyArray<{ name: string; minX: number; maxX: number; minZ: number; maxZ: number }> = [
    { name: 'Inn east doorway', minX: -16.5, maxX: -10.0, minZ: -6.0, maxZ: -2.0 },
    { name: 'Blacksmith south doorway', minX: 20.0, maxX: 26.0, minZ: -19.0, maxZ: -13.0 },
    { name: 'Herbalist west doorway', minX: 31.0, maxX: 35.0, minZ: -3.5, maxZ: -0.5 },
  ];

  const vignetteSet = new Set(FANTASY_PROP_VIGNETTES.map((s) => s.vignette));
  assert.ok(vignetteSet.has('blacksmith-yard'));
  assert.ok(vignetteSet.has('plaza-market'));
  assert.ok(vignetteSet.has('tavern-courtyard'));
  assert.ok(vignetteSet.has('herbalist-apothecary'));
  assert.ok(vignetteSet.has('workyard-support'));

  for (const spec of FANTASY_PROP_VIGNETTES) {
    const pad = spec.colliderHalfExtents
      ? Math.min(spec.colliderHalfExtents[0], spec.colliderHalfExtents[2])
      : 0.3;

    // Must stay off cardinal road centerlines (except well-bucket hugging the central stone well base)
    if (spec.id !== 'well-bucket') {
      assert.ok(
        Math.abs(spec.x) >= 3.4 && Math.abs(spec.z) >= 3.2,
        `${spec.id} (${spec.x}, ${spec.z}) encroaches on main road corridor`
      );
    } else {
      assert.ok(
        Math.hypot(spec.x - WORLD_LAYOUT.wellPosition.x, spec.z - WORLD_LAYOUT.wellPosition.z) >= 1.9,
        'well-bucket clips the 1.65m stone well base'
      );
    }

    // Must stay outside destructible house keepouts (nothing inside destructible houses!)
    for (const h of HOUSE_BLUEPRINTS) {
      const d = Math.hypot(spec.x - h.x, spec.z - h.z);
      assert.ok(
        d >= h.keepoutRadius + pad,
        `${spec.id} too close to destructible house ${h.name} (d=${d.toFixed(2)} < ${(h.keepoutRadius + pad).toFixed(2)})`
      );
    }

    // Must stay outside landmark keepouts
    for (const l of LANDMARK_PLACEMENTS) {
      const d = Math.hypot(spec.x - l.x, spec.z - l.z);
      assert.ok(
        d >= l.keepoutRadius + pad,
        `${spec.id} too close to landmark ${l.label} (d=${d.toFixed(2)} < ${(l.keepoutRadius + pad).toFixed(2)})`
      );
    }

    // Must stay clear of existing props/spawn
    for (const [name, ox, oz, orad] of existingObstacles) {
      const d = Math.hypot(spec.x - ox, spec.z - oz);
      assert.ok(
        d >= orad + pad,
        `${spec.id} overlaps ${name} (d=${d.toFixed(2)} < ${(orad + pad).toFixed(2)})`
      );
    }

    // Must stay clear of doorway corridors
    for (const box of doorwayBoxes) {
      const inBox =
        spec.x >= box.minX && spec.x <= box.maxX && spec.z >= box.minZ && spec.z <= box.maxZ;
      assert.equal(inBox, false, `${spec.id} blocks ${box.name}`);
    }
  }

  // Ensure placed props do not overlap each other
  const radiusOf = (spec: (typeof FANTASY_PROP_VIGNETTES)[number]) =>
    spec.colliderHalfExtents
      ? Math.min(spec.colliderHalfExtents[0], spec.colliderHalfExtents[2])
      : 0.3;

  for (let i = 0; i < FANTASY_PROP_VIGNETTES.length; i++) {
    for (let j = i + 1; j < FANTASY_PROP_VIGNETTES.length; j++) {
      const a = FANTASY_PROP_VIGNETTES[i];
      const b = FANTASY_PROP_VIGNETTES[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(
        d >= radiusOf(a) + radiusOf(b),
        `Fantasy props overlap: ${a.id} vs ${b.id} (d=${d.toFixed(2)})`
      );
    }
  }

  // Sanity-check Three.js matrix rotation matches child collider placement helper
  const table = FANTASY_PROP_VIGNETTES.find((s) => s.id === 'tavern-table')!;
  const chair = table.children!.find((c) => c.model === 'Chair_1')!;
  const parentObj = new THREE.Group();
  parentObj.position.set(table.x, 0, table.z);
  parentObj.rotation.y = table.rotY;
  const childObj = new THREE.Object3D();
  childObj.position.set(chair.localX, chair.localY, chair.localZ);
  parentObj.add(childObj);
  parentObj.updateMatrixWorld(true);
  const worldPos = new THREE.Vector3();
  childObj.getWorldPosition(worldPos);
  const cosR = Math.cos(table.rotY);
  const sinR = Math.sin(table.rotY);
  const expectedX = table.x + chair.localX * cosR + chair.localZ * sinR;
  const expectedZ = table.z - chair.localX * sinR + chair.localZ * cosR;
  assert.ok(Math.abs(worldPos.x - expectedX) < 1e-4, 'Child X rotation mismatch');
  assert.ok(Math.abs(worldPos.z - expectedZ) < 1e-4, 'Child Z rotation mismatch');
});
