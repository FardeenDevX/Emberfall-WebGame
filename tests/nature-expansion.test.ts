import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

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

import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { createVillageWorld } from '../src/game/VillageWorld';

const NATURE_BASE = '/assets/environment/quaternius-stylized-nature';
const EXPANSION_BASE = '/assets/environment/quaternius-stylized-nature-expansion';

const TREE_FILES = [
  `${NATURE_BASE}/Pine_1.gltf`,
  `${NATURE_BASE}/CommonTree_1.gltf`,
  `${EXPANSION_BASE}/BirchTree_1.gltf`,
  `${EXPANSION_BASE}/MapleTree_1.gltf`,
  `${EXPANSION_BASE}/DeadTree_1.gltf`,
];
const BUSH_FILES = [
  `${NATURE_BASE}/Bush_Common.gltf`,
  `${NATURE_BASE}/Bush_Common_Flowers.gltf`,
  `${EXPANSION_BASE}/Bush_Large_Flowers.gltf`,
];
const GRASS_FILE = `${EXPANSION_BASE}/Grass_Large.gltf`;
const ALL_NATURE_FILES = [...TREE_FILES, ...BUSH_FILES, GRASS_FILE];

function makeFakeRenderer(): THREE.WebGLRenderer {
  return {
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as THREE.WebGLRenderer;
}

function makeFakeGltf(
  name: string,
  options?: {
    offsetY?: number;
    rotateX?: number;
    transparentLeaf?: boolean;
    geo?: THREE.BufferGeometry;
  }
): GLTF {
  const scene = new THREE.Group();
  scene.name = name;
  const geo = options?.geo ?? new THREE.BoxGeometry(0.6, 0.8, 0.6);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x4b7b3b,
    name: `${name}_mat`,
    transparent: Boolean(options?.transparentLeaf),
    map: options?.transparentLeaf ? new THREE.Texture() : null,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `${name}_mesh`;
  if (options?.offsetY) mesh.position.y = options.offsetY;
  if (options?.rotateX) mesh.rotation.x = options.rotateX;
  scene.add(mesh);
  return {
    scene,
    scenes: [scene],
    cameras: [],
    animations: [],
    asset: { version: '2.0' },
    parser: {} as GLTF['parser'],
    userData: {},
  };
}

function getInstancedGroupCount(worldGroup: THREE.Group, name: string): number {
  const grp = worldGroup.children.find((c) => c.name === name);
  if (!grp) return 0;
  const inst = grp.children.find((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
  return inst ? inst.count : 0;
}

test('All 9 Quaternius nature GLTF files exist on disk with zero missing .bin or texture dependencies', () => {
  for (const rel of ALL_NATURE_FILES) {
    const diskPath = path.resolve('public', rel.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(diskPath), `Missing nature GLTF: ${diskPath}`);
    const dir = path.dirname(diskPath);
    const json = JSON.parse(fs.readFileSync(diskPath, 'utf8'));

    for (const buf of json.buffers ?? []) {
      if (buf.uri && !String(buf.uri).startsWith('data:')) {
        const dep = path.join(dir, buf.uri);
        assert.ok(fs.existsSync(dep), `Missing buffer dependency for ${rel}: ${buf.uri}`);
      }
    }
    for (const img of json.images ?? []) {
      if (img.uri && !String(img.uri).startsWith('data:')) {
        const dep = path.join(dir, img.uri);
        assert.ok(fs.existsSync(dep), `Missing texture dependency for ${rel}: ${img.uri}`);
      }
    }
  }
});

test('Phase 1 nature overhaul replaces all 120 trees, 63 valid bushes, and 271 valid grass tufts with instanced Quaternius models', async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  const requestedUrls: string[] = [];

  GLTFLoader.prototype.loadAsync = async function (url: string) {
    requestedUrls.push(url);
    if (url.endsWith('/Pine_1.gltf')) return makeFakeGltf('Pine_1');
    if (url.endsWith('/CommonTree_1.gltf')) return makeFakeGltf('CommonTree_1');
    if (url.endsWith('/BirchTree_1.gltf')) return makeFakeGltf('BirchTree_1', { transparentLeaf: true });
    if (url.endsWith('/MapleTree_1.gltf')) return makeFakeGltf('MapleTree_1', { transparentLeaf: true });
    if (url.endsWith('/DeadTree_1.gltf')) return makeFakeGltf('DeadTree_1');
    if (url.endsWith('/Bush_Common.gltf')) return makeFakeGltf('Bush_Common');
    if (url.endsWith('/Bush_Common_Flowers.gltf')) return makeFakeGltf('Bush_Common_Flowers');
    if (url.endsWith('/Bush_Large_Flowers.gltf')) {
      return makeFakeGltf('Bush_Large_Flowers', { offsetY: -0.5, rotateX: Math.PI * 0.4, transparentLeaf: true });
    }
    if (url.endsWith('/Grass_Large.gltf')) return makeFakeGltf('Grass_Large', { offsetY: 0.25 });
    throw new Error(`Skip unrelated asset in unit test: ${url}`);
  };

  try {
    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();
    const world = createVillageWorld(scene, makeFakeRenderer(), physics, true);
    const statsBeforeReady = physics.getStats();

    await world.ready;

    // All 9 nature URLs requested exactly once
    for (const expected of ALL_NATURE_FILES) {
      const hits = requestedUrls.filter((u) => u.endsWith(expected)).length;
      assert.equal(hits, 1, `Expected exactly 1 load for ${expected}, got ${hits}`);
    }

    // All 120 trees (75 pine + 45 broadleaf) replaced with zero duplicates
    const treeCounts = {
      Pine_1: getInstancedGroupCount(world.group, 'Pine_1'),
      CommonTree_1: getInstancedGroupCount(world.group, 'CommonTree_1'),
      BirchTree_1: getInstancedGroupCount(world.group, 'BirchTree_1'),
      MapleTree_1: getInstancedGroupCount(world.group, 'MapleTree_1'),
      DeadTree_1: getInstancedGroupCount(world.group, 'DeadTree_1'),
    };
    const totalTrees = Object.values(treeCounts).reduce((a, b) => a + b, 0);
    assert.equal(totalTrees, 120, `Expected 120 total instanced trees, got ${totalTrees} (${JSON.stringify(treeCounts)})`);
    assert.ok(treeCounts.Pine_1 > 0 && treeCounts.CommonTree_1 > 0);
    assert.ok(treeCounts.BirchTree_1 > 0 && treeCounts.MapleTree_1 > 0 && treeCounts.DeadTree_1 > 0);

    // Procedural tree InstancedMeshes hidden and detached from collidableTargets
    const visibleFallbackPines = world.group.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count === 75 && c.visible
    );
    const visibleFallbackOaks = world.group.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count === 45 && c.visible
    );
    assert.equal(visibleFallbackPines.length, 0, 'All procedural pine meshes should be hidden/detached');
    assert.equal(visibleFallbackOaks.length, 0, 'All procedural oak meshes should be hidden/detached');

    // BLEND leaf materials converted to crisp cutout alphaTest for InstancedMesh shadows/sorting
    const birchMat = (
      world.group.children.find((c) => c.name === 'BirchTree_1')?.children[0] as THREE.InstancedMesh
    ).material as THREE.MeshStandardMaterial;
    assert.equal(birchMat.transparent, false);
    assert.ok(birchMat.alphaTest > 0);
    assert.equal(birchMat.depthWrite, true);

    // All 63 valid cleared bushes (1 auto-cleared by Phase A Merchant Guild House) replaced with zero duplicates
    const bushCounts = {
      Bush_Common: getInstancedGroupCount(world.group, 'Bush_Common'),
      Bush_Common_Flowers: getInstancedGroupCount(world.group, 'Bush_Common_Flowers'),
      Bush_Large_Flowers: getInstancedGroupCount(world.group, 'Bush_Large_Flowers'),
    };
    const totalBushes = Object.values(bushCounts).reduce((a, b) => a + b, 0);
    assert.equal(totalBushes, 63, `Expected 63 total instanced bushes, got ${totalBushes} (${JSON.stringify(bushCounts)})`);
    const bushLargeGrp = world.group.children.find((c) => c.name === 'Bush_Large_Flowers');
    assert.ok(bushLargeGrp);
    const bushLargeInst = bushLargeGrp.children[0] as THREE.InstancedMesh;
    assert.equal(bushLargeInst.castShadow, false);
    assert.equal(world.collidableTargets.includes(bushLargeInst), false);
    bushLargeInst.geometry.computeBoundingBox();
    assert.ok(
      bushLargeInst.geometry.boundingBox &&
        bushLargeInst.geometry.boundingBox.min.y > -0.25 &&
        bushLargeInst.geometry.boundingBox.min.y < 0.05,
      `Expected Bush_Large_Flowers to be seated flush near ground (min.y=${bushLargeInst.geometry.boundingBox?.min.y})`
    );
    const bushFallback = world.group.children.find(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count === 92
    );
    assert.equal(bushFallback?.visible, false, 'Procedural bushInst should be hidden after full replacement');

    // All 271 valid cleared meadow grass tufts (3 auto-cleared by Phase A Merchant Guild House) replaced with 1 Grass_Large InstancedMesh
    const grassGrp = world.group.children.find((c) => c.name === 'Grass_Large');
    assert.ok(grassGrp, 'Expected Grass_Large group');
    assert.equal(grassGrp.children.length, 1, 'Expected exactly 1 InstancedMesh for Grass_Large');
    const grassInst = grassGrp.children[0] as THREE.InstancedMesh;
    assert.equal(grassInst.count, 271);
    assert.equal(grassInst.castShadow, false);
    assert.equal(grassInst.receiveShadow, false);
    assert.equal(world.collidableTargets.includes(grassInst), false);
    assert.ok(grassInst.instanceColor, 'Expected subtle instanceColor variation on grass');
    grassInst.geometry.computeBoundingBox();
    assert.ok(
      grassInst.geometry.boundingBox && Math.abs(grassInst.geometry.boundingBox.min.y - -0.15) < 0.02,
      `Expected node offsetY=0.25 to be baked into Grass_Large geometry (min.y=${grassInst.geometry.boundingBox?.min.y})`
    );
    const tuftFallback = world.group.children.find(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count === 320
    );
    assert.equal(tuftFallback?.visible, false, 'Procedural tuftInst should be hidden after full replacement');

    // Zero extra physics bodies or colliders added by nature overhaul
    assert.equal(physics.getStats().colliders, statsBeforeReady.colliders);
    assert.equal(physics.getStats().rigidBodies, statsBeforeReady.rigidBodies);

    world.dispose();
    physics.dispose();
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});

test('Partial asset failures keep procedural fallbacks visible only for failed species', async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;

  GLTFLoader.prototype.loadAsync = async function (url: string) {
    if (url.endsWith('/Pine_1.gltf')) return makeFakeGltf('Pine_1');
    if (url.endsWith('/CommonTree_1.gltf')) return makeFakeGltf('CommonTree_1');
    if (url.endsWith('/Bush_Common.gltf')) return makeFakeGltf('Bush_Common');
    // Simulate MapleTree_1, BirchTree_1, DeadTree_1, Bush_Common_Flowers, Bush_Large_Flowers, Grass_Large failing
    throw new Error(`Simulated 404 for ${url}`);
  };

  try {
    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();
    const world = createVillageWorld(scene, makeFakeRenderer(), physics, true);
    await world.ready;

    // Loaded species succeeded
    assert.ok(getInstancedGroupCount(world.group, 'Pine_1') > 0);
    assert.ok(getInstancedGroupCount(world.group, 'CommonTree_1') > 0);
    assert.ok(getInstancedGroupCount(world.group, 'Bush_Common') > 0);

    // Failed species did not mount
    assert.equal(getInstancedGroupCount(world.group, 'BirchTree_1'), 0);
    assert.equal(getInstancedGroupCount(world.group, 'MapleTree_1'), 0);
    assert.equal(getInstancedGroupCount(world.group, 'DeadTree_1'), 0);
    assert.equal(getInstancedGroupCount(world.group, 'Bush_Large_Flowers'), 0);
    assert.equal(getInstancedGroupCount(world.group, 'Grass_Large'), 0);

    // Procedural fallbacks stay visible because replacement was partial
    const bushFallback = world.group.children.find(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count === 92
    );
    const tuftFallback = world.group.children.find(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count === 320
    );
    const pineFallback = world.group.children.find(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count === 75
    );
    assert.equal(pineFallback?.visible, true, 'Procedural pines must stay visible when some tree species fail');
    assert.equal(bushFallback?.visible, true, 'Procedural bushes must stay visible when some bush species fail');
    assert.equal(tuftFallback?.visible, true, 'Procedural grass must stay visible when Grass_Large fails');

    world.dispose();
    physics.dispose();
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});

test('Nature assets are disposed safely and never mounted when world.dispose() runs during loading', async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  const resolvers: Array<() => void> = [];
  let disposedCount = 0;

  GLTFLoader.prototype.loadAsync = function (url: string) {
    if (ALL_NATURE_FILES.some((u) => url.endsWith(u))) {
      const geo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
      const origDispose = geo.dispose.bind(geo);
      geo.dispose = () => {
        disposedCount += 1;
        origDispose();
      };
      return new Promise<GLTF>((resolve) => {
        resolvers.push(() => resolve(makeFakeGltf(url.split('/').pop() ?? 'nature', { geo })));
      });
    }
    return Promise.reject(new Error(`Skip ${url}`));
  };

  try {
    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();
    const world = createVillageWorld(scene, makeFakeRenderer(), physics, true);
    world.dispose();

    const childCountAfterDispose = world.group.children.length;
    resolvers.forEach((fn) => fn());
    await world.ready;

    assert.equal(disposedCount, ALL_NATURE_FILES.length, 'All 9 in-flight nature geometries must be disposed');
    assert.equal(
      world.group.children.length,
      childCountAfterDispose,
      'No nature groups may be added to world.group after dispose()'
    );
    physics.dispose();
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});
