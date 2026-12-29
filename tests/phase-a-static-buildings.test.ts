import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import type { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {
  HOUSE_BLUEPRINTS,
  LANDMARK_PLACEMENTS,
  STATIC_MEGA_BUILDINGS,
  WORLD_LAYOUT,
  isPointNearAnyStructure,
} from '../src/game/VillageLayout';
import { groundHeightAt } from '../src/game/VillageWorld';
import {
  createCachedAssetLoader,
  createMegaKitResourceCache,
  loadMedievalAssetBatch,
  mergeStaticBuildingByMaterial,
} from '../src/game/VillageAssets';
import {
  MERCHANT_HOUSE_FILES,
  MERCHANT_HOUSE_PLACEMENTS,
} from '../src/game/StaticMegaBuildings';

test('Phase A preserves core 6 houses, 5 landmarks, and prevents duplicate Blacksmith', () => {
  assert.equal(HOUSE_BLUEPRINTS.length, 6);
  assert.equal(LANDMARK_PLACEMENTS.length, 5);
  assert.equal(
    HOUSE_BLUEPRINTS.filter((h) => h.modelName === 'Blacksmith').length,
    1,
    'Must not introduce a duplicate Blacksmith'
  );
  assert.equal(
    STATIC_MEGA_BUILDINGS.filter((s) => /blacksmith|smithy|forge/i.test(s.label)).length,
    0,
    'Static MegaKit buildings must not duplicate the Blacksmith'
  );
});

test('Merchant Guild House primary placement fits flat plateau with safe clearances', () => {
  const merchant = STATIC_MEGA_BUILDINGS.find((s) => s.id === 'static-merchant-01');
  assert.ok(merchant, 'Merchant Guild House must be registered');
  const mx = merchant.x;
  const mz = merchant.z;
  const mRotY = merchant.rotY;
  assert.equal(merchant.status, 'active');
  assert.equal(mx, -38.0);
  assert.equal(mz, -22.0);
  assert.equal(mRotY, 0.35);
  assert.equal(merchant.destructible, false);
  assert.equal(merchant.colliders.length, 3);
  assert.equal(groundHeightAt(mx, mz), 0);

  // Rotate local bounding box corners (12.10 x 12.20m footprint) and verify all inside plateau
  const hx = 6.05;
  const hz = 6.1;
  const cos = Math.cos(mRotY);
  const sin = Math.sin(mRotY);
  for (const sx of [-hx, hx]) {
    for (const sz of [-hz, hz]) {
      const wx: number = mx + sx * cos + sz * sin;
      const wz: number = mz - sx * sin + sz * cos;
      const r: number = Math.hypot(wx, wz);
      assert.ok(
        r < WORLD_LAYOUT.flatPlateauRadius - 1.0,
        `Corner (${wx.toFixed(2)}, ${wz.toFixed(2)}) radius ${r.toFixed(2)} must stay inside flat plateau`
      );
      assert.equal(groundHeightAt(wx, wz), 0);
    }
  }

  for (const h of HOUSE_BLUEPRINTS) {
    const dist = Math.hypot(merchant.x - h.x, merchant.z - h.z);
    assert.ok(
      dist > merchant.keepoutRadius + h.keepoutRadius + 2.0,
      `Merchant Guild House too close to ${h.name}: ${dist.toFixed(2)}m`
    );
  }
  for (const l of LANDMARK_PLACEMENTS) {
    const dist = Math.hypot(merchant.x - l.x, merchant.z - l.z);
    assert.ok(
      dist > merchant.keepoutRadius + l.keepoutRadius + 2.0,
      `Merchant Guild House too close to ${l.label}: ${dist.toFixed(2)}m`
    );
  }

  const spawnDist = Math.hypot(
    merchant.x - WORLD_LAYOUT.spawnPosition.x,
    merchant.z - WORLD_LAYOUT.spawnPosition.z
  );
  assert.ok(spawnDist > 25, `Spawn clearance too small: ${spawnDist.toFixed(2)}m`);
  assert.equal(isPointNearAnyStructure(merchant.x, merchant.z, 0), true);
});

test('Southway Cottage is transparently blocked pending Roof_RoundTiles_6x6.gltf', () => {
  const cottage = STATIC_MEGA_BUILDINGS.find((s) => s.id === 'static-cottage-01');
  assert.ok(cottage, 'Southway Cottage metadata should be recorded');
  assert.equal(cottage.status, 'blocked_missing_asset');
  assert.equal(cottage.x, -12.0);
  assert.equal(cottage.z, 36.0);
  assert.equal(cottage.rotY, -Math.PI / 2);
  assert.deepEqual(cottage.missingAssets, ['Roof_RoundTiles_6x6.gltf', 'Roof_RoundTiles_6x6.bin']);
  // Inactive/blocked building must not reserve collision space until roof asset arrives
  assert.equal(isPointNearAnyStructure(cottage.x, cottage.z, 0), false);
});

test('Runtime MegaKit directory holds valid 29 GLTFs, 29 BINs, and 19 PNG textures', () => {
  const gltfDir = path.resolve(process.cwd(), 'public/assets/environment/medieval-village/megakit/glTF');
  const texDir = gltfDir;
  const fileNames = Object.values(MERCHANT_HOUSE_FILES);
  assert.equal(fileNames.length, 29);
  assert.equal(MERCHANT_HOUSE_PLACEMENTS.length, 145);

  const referencedBins = new Set<string>();
  const referencedTex = new Set<string>();
  for (const fn of fileNames) {
    const full = path.join(gltfDir, fn);
    assert.ok(fs.existsSync(full), `Missing runtime GLTF: ${fn}`);
    const parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as {
      buffers?: Array<{ uri?: string }>;
      images?: Array<{ uri?: string }>;
    };
    for (const buf of parsed.buffers ?? []) {
      if (buf.uri) {
        const bf = path.join(gltfDir, buf.uri);
        assert.ok(fs.existsSync(bf), `Missing BIN referenced by ${fn}: ${buf.uri}`);
        referencedBins.add(buf.uri);
      }
    }
    for (const im of parsed.images ?? []) {
      if (im.uri) {
        assert.ok(!im.uri.includes('/'), `Expected sibling basename URI in ${fn}, got ${im.uri}`);
        const tf = path.resolve(gltfDir, im.uri);
        assert.ok(fs.existsSync(tf), `Missing texture referenced by ${fn}: ${im.uri}`);
        referencedTex.add(path.basename(tf));
      }
    }
  }
  assert.equal(referencedBins.size, 29);
  assert.equal(referencedTex.size, 19);

  // Confirm PNG header/footer integrity and original dev-assets untouched
  for (const t of referencedTex) {
    const buf = fs.readFileSync(path.join(texDir, t));
    assert.deepEqual(
      [buf[0], buf[1], buf[2], buf[3], buf[4], buf[5], buf[6], buf[7]],
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      `Invalid PNG signature in ${t}`
    );
    const orig = path.resolve(process.cwd(), 'dev-assets/medieval-village-megakit-standard/glTF', t);
    assert.ok(fs.existsSync(orig), `Original dev-assets texture must remain untouched: ${t}`);
  }
});

test('loadMedievalAssetBatch enforces bounded concurrency and URL deduplication', async () => {
  let active = 0;
  let peak = 0;
  let totalCalls = 0;
  const mockLoader = {
    async loadAsync(url: string): Promise<GLTF> {
      totalCalls += 1;
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 8));
      active -= 1;
      return { scene: new THREE.Group(), name: url } as unknown as GLTF;
    },
  } as unknown as GLTFLoader;

  const entries = [
    ['a1', '/a.gltf'],
    ['a2', '/a.gltf'],
    ['b', '/b.gltf'],
    ['c', '/c.gltf'],
    ['d', '/d.gltf'],
    ['e', '/e.gltf'],
    ['f', '/f.gltf'],
    ['g', '/g.gltf'],
  ] as const;

  const result = await loadMedievalAssetBatch(mockLoader, entries, 3);
  assert.equal(result.size, 8);
  assert.equal(totalCalls, 7, 'Duplicate URL must only be loaded once');
  assert.ok(peak <= 3, `Expected max concurrency <= 3, saw ${peak}`);
});

test('createCachedAssetLoader initializes cleanly and clears without errors', () => {
  const handle = createCachedAssetLoader({ maxRetries: 1, retryDelayMs: 10 });
  assert.ok(handle.loader);
  assert.equal(handle.stats.requested, 0);
  handle.clear();
  handle.clear(); // idempotent
});

test('mergeStaticBuildingByMaterial batches pieces and preserves vine/glass material flags', () => {
  const cache = createMegaKitResourceCache(4);
  const tracked: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    tracked.push(item);
    return item;
  };

  const brickMat = new THREE.MeshStandardMaterial({ name: 'MI_Brick' });
  const vineMat = new THREE.MeshStandardMaterial({ name: 'MI_Vine' });
  const glassMat = new THREE.MeshStandardMaterial({ name: 'MI_WindowGlass' });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const gBrick = new THREE.Group();
  gBrick.add(new THREE.Mesh(boxGeo, brickMat));
  const gVine = new THREE.Group();
  gVine.add(new THREE.Mesh(boxGeo.clone(), vineMat));
  const gGlass = new THREE.Group();
  gGlass.add(new THREE.Mesh(boxGeo.clone(), glassMat));

  const templates = new Map<string, THREE.Object3D>([
    ['brick', gBrick],
    ['vine', gVine],
    ['glass', gGlass],
  ]);

  const placements = [
    { id: '1', asset: 'brick', layer: 'w', pos: [0, 0, 0] as const, rotY: 0, scale: [1, 1, 1] as const },
    { id: '2', asset: 'brick', layer: 'w', pos: [2, 0, 0] as const, rotY: 0, scale: [1, 1, 1] as const },
    { id: '3', asset: 'vine', layer: 't', pos: [0, 1, 0] as const, rotY: 0, scale: [1, 1, 1] as const },
    { id: '4', asset: 'glass', layer: 'g', pos: [1, 1, 0] as const, rotY: 0, scale: [1, 1, 1] as const },
  ];

  const merged = mergeStaticBuildingByMaterial(placements, templates, cache, {
    name: 'test-merchant',
    isSoftwareGl: false,
    noShadowMaterials: new Set(['MI_Vine', 'MI_WindowGlass']),
    track,
  });

  assert.equal(merged.pieceCount, 4);
  assert.equal(merged.drawCalls, 3, '2 brick + 1 vine + 1 glass should batch into 3 meshes');
  assert.equal(merged.triangleCount, 4 * 12);

  const vineMesh = merged.group.children.find((c) => c.name.includes('MI_Vine')) as THREE.Mesh;
  assert.equal(vineMesh.castShadow, false);
  assert.equal((vineMesh.material as THREE.MeshStandardMaterial).alphaTest, 0.45);

  const glassMesh = merged.group.children.find((c) => c.name.includes('MI_WindowGlass')) as THREE.Mesh;
  assert.equal(glassMesh.castShadow, false);
  assert.equal((glassMesh.material as THREE.MeshStandardMaterial).transparent, true);
  assert.equal((glassMesh.material as THREE.MeshStandardMaterial).depthWrite, false);

  tracked.forEach((d) => d.dispose());
  cache.dispose();
  boxGeo.dispose();
});
