import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";

if (typeof (globalThis as Record<string, unknown>).self === "undefined") {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}
if (typeof (globalThis as Record<string, unknown>).window === "undefined") {
  (globalThis as unknown as { window: unknown }).window = {
    devicePixelRatio: 1,
  };
}
if (typeof (globalThis as Record<string, unknown>).document === "undefined") {
  const stubGradient = { addColorStop: () => {} };
  const stubCtx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (
          prop === "createRadialGradient" ||
          prop === "createLinearGradient"
        ) {
          return () => stubGradient;
        }
        if (prop === "getImageData") {
          return (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4),
          });
        }
        if (prop === "measureText") {
          return () => ({ width: 0 });
        }
        return () => {};
      },
      set() {
        return true;
      },
    },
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

import { PhysicsWorld } from "../src/game/PhysicsWorld";
import { createVillageWorld } from "../src/game/VillageWorld";

const EXPANSION_BASE =
  "/assets/environment/quaternius-stylized-nature-expansion";
const EXPANSION_URLS = [
  `${EXPANSION_BASE}/DeadTree_1.gltf`,
  `${EXPANSION_BASE}/BirchTree_1.gltf`,
  `${EXPANSION_BASE}/MapleTree_1.gltf`,
  `${EXPANSION_BASE}/Bush_Large_Flowers.gltf`,
  `${EXPANSION_BASE}/Grass_Large.gltf`,
];

function makeFakeRenderer(): THREE.WebGLRenderer {
  return {
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as THREE.WebGLRenderer;
}

function makeFakeGltf(
  name: string,
  options?: { offsetY?: number; geo?: THREE.BufferGeometry },
): GLTF {
  const scene = new THREE.Group();
  scene.name = name;
  const geo = options?.geo ?? new THREE.BoxGeometry(0.6, 0.5, 0.6);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x4b7b3b,
    name: `${name}_mat`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `${name}_mesh`;
  if (options?.offsetY) {
    mesh.position.y = options.offsetY;
  }
  scene.add(mesh);
  return {
    scene,
    scenes: [scene],
    cameras: [],
    animations: [],
    asset: { version: "2.0" },
    parser: {} as GLTF["parser"],
    userData: {},
  };
}

function countTreeLabels(
  collidableTargets: THREE.Object3D[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const obj of collidableTargets) {
    const tag = obj.userData?.destructible as
      | { kind?: string; propName?: string }
      | undefined;
    if (tag?.kind === "tree" && tag.propName) {
      counts.set(tag.propName, (counts.get(tag.propName) ?? 0) + 1);
    }
  }
  return counts;
}

test("Nature expansion loads all 5 GLTF models with non-overlapping replacements, single Grass_Large InstancedMesh, and zero extra colliders", async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  const requestedUrls: string[] = [];

  GLTFLoader.prototype.loadAsync = async function (url: string) {
    requestedUrls.push(url);
    if (url.endsWith("/Pine_1.gltf")) return makeFakeGltf("Pine_1");
    if (url.endsWith("/CommonTree_1.gltf")) return makeFakeGltf("CommonTree_1");
    if (url.endsWith("/Bush_Common.gltf")) return makeFakeGltf("Bush_Common");
    if (url.endsWith("/Bush_Common_Flowers.gltf"))
      return makeFakeGltf("Bush_Common_Flowers");
    if (url.endsWith("/DeadTree_1.gltf")) return makeFakeGltf("DeadTree_1");
    if (url.endsWith("/BirchTree_1.gltf")) return makeFakeGltf("BirchTree_1");
    if (url.endsWith("/MapleTree_1.gltf")) return makeFakeGltf("MapleTree_1");
    if (url.endsWith("/Bush_Large_Flowers.gltf"))
      return makeFakeGltf("Bush_Large_Flowers");
    if (url.endsWith("/Grass_Large.gltf")) {
      return makeFakeGltf("Grass_Large", { offsetY: 0.25 });
    }
    throw new Error(`Skip unrelated asset in unit test: ${url}`);
  };

  try {
    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();
    const world = createVillageWorld(scene, makeFakeRenderer(), physics, true);
    const statsBeforeReady = {
      colliders: physics.world.colliders.len(),
      rigidBodies: physics.world.bodies.len(),
    };
    const instancedBeforeReady = world.group.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh,
    );

    await world.ready;

    // All 5 expansion URLs were requested
    for (const expected of EXPANSION_URLS) {
      assert.ok(
        requestedUrls.some((u) => u.endsWith(expected)),
        `Expected expansion URL to be requested: ${expected}`,
      );
    }

    // Existing 2 Pine + 2 Broadleaf preserved, plus 1 Dead + 1 Birch + 1 Maple added
    const treeCounts = countTreeLabels(world.collidableTargets);
    assert.equal(treeCounts.get("Pine Tree"), 6); // 4 instanced layers + 2 GLTF Pine_1
    assert.equal(treeCounts.get("Broadleaf Tree"), 2);
    assert.equal(treeCounts.get("Dead Tree"), 1);
    assert.equal(treeCounts.get("Birch Tree"), 1);
    assert.equal(treeCounts.get("Maple Tree"), 1);

    // Zero duplicate Rapier colliders added by expansion assets
    assert.equal(physics.world.colliders.len(), statsBeforeReady.colliders);
    assert.equal(physics.world.bodies.len(), statsBeforeReady.rigidBodies);

    // Existing bushes (3) + large flower bushes (2) = 5 loaded bush clones (no duplication at 12 & 40)
    const namedBushClones = world.group.children.filter(
      (c) =>
        c.name === "Bush_Common" ||
        c.name === "Bush_Common_Flowers" ||
        c.name === "Bush_Large_Flowers",
    );
    const largeCount = namedBushClones.filter(
      (c) => c.name === "Bush_Large_Flowers",
    ).length;
    const commonCount = namedBushClones.filter(
      (c) => c.name !== "Bush_Large_Flowers",
    ).length;
    assert.equal(
      largeCount,
      2,
      "Expected exactly 2 Bush_Large_Flowers replacements (indexes 12 & 40)",
    );
    assert.equal(
      commonCount,
      3,
      "Expected exactly 3 existing common/flowering bush replacements (4, 20, 30)",
    );

    // Exactly 1 new Grass_Large InstancedMesh added with <=36 patches, shadows off, transform baked, not collidable
    const instancedAfterReady = world.group.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh,
    );
    const addedInstanced = instancedAfterReady.filter(
      (m) => !instancedBeforeReady.includes(m),
    );
    assert.equal(
      addedInstanced.length,
      1,
      "Expected exactly 1 new InstancedMesh for Grass_Large",
    );
    const grassInst = addedInstanced[0];
    assert.ok(
      grassInst.count > 0 && grassInst.count <= 36,
      `Unexpected grass count: ${grassInst.count}`,
    );
    assert.equal(grassInst.castShadow, false);
    assert.equal(grassInst.receiveShadow, false);
    assert.equal(world.collidableTargets.includes(grassInst), false);
    grassInst.geometry.computeBoundingBox();
    assert.ok(
      grassInst.geometry.boundingBox &&
        Math.abs(grassInst.geometry.boundingBox.min.y - 0.0) < 0.02,
      `Expected node offsetY=0.25 to be baked into Grass_Large geometry (min.y=${grassInst.geometry.boundingBox?.min.y})`,
    );
    assert.equal((grassInst.material as THREE.Material).side, THREE.DoubleSide);

    world.dispose();
    physics.dispose();
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});

test("Nature expansion failures keep procedural fallbacks and do not break existing tree/bush loading", async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;

  GLTFLoader.prototype.loadAsync = async function (url: string) {
    if (url.endsWith("/Pine_1.gltf")) return makeFakeGltf("Pine_1");
    if (url.endsWith("/CommonTree_1.gltf")) return makeFakeGltf("CommonTree_1");
    if (url.endsWith("/Bush_Common.gltf")) return makeFakeGltf("Bush_Common");
    if (url.endsWith("/Bush_Common_Flowers.gltf"))
      return makeFakeGltf("Bush_Common_Flowers");
    throw new Error(`Simulated 404 for ${url}`);
  };

  try {
    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();
    const world = createVillageWorld(scene, makeFakeRenderer(), physics, true);
    const instancedBeforeReady = world.group.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh,
    );

    await world.ready;

    // Existing trees and bushes still loaded cleanly
    const treeCounts = countTreeLabels(world.collidableTargets);
    assert.equal(treeCounts.get("Broadleaf Tree"), 2);
    assert.equal(treeCounts.get("Dead Tree") ?? 0, 0);
    assert.equal(treeCounts.get("Birch Tree") ?? 0, 0);
    assert.equal(treeCounts.get("Maple Tree") ?? 0, 0);

    // No expansion bushes or grass InstancedMesh added
    const namedBushClones = world.group.children.filter(
      (c) => c.name === "Bush_Large_Flowers",
    );
    assert.equal(namedBushClones.length, 0);
    const instancedAfterReady = world.group.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh,
    );
    assert.equal(instancedAfterReady.length, instancedBeforeReady.length);

    // Procedural bushInst at indexes 12 and 40 stays full-size (not hidden to 0.001)
    const bushInst = instancedAfterReady.find((m) => m.count === 92);
    assert.ok(
      bushInst,
      "Expected procedural bush InstancedMesh with 92 instances",
    );
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (const idx of [12, 40]) {
      bushInst.getMatrixAt(idx, mat);
      mat.decompose(pos, quat, scale);
      assert.ok(
        scale.x > 0.1,
        `Procedural bush at index ${idx} should stay visible on load failure`,
      );
    }

    // All 320 procedural tuft instances preserved (none hidden by failed Grass_Large load)
    const tuftInst = instancedAfterReady.find((m) => m.count === 320);
    assert.ok(
      tuftInst,
      "Expected procedural grass InstancedMesh with 320 instances",
    );

    world.dispose();
    physics.dispose();
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});

test("Nature expansion disposes loaded assets safely when world is disposed before promises resolve", async () => {
  const origLoadAsync = GLTFLoader.prototype.loadAsync;
  const resolvers: Array<() => void> = [];
  let disposedCount = 0;

  GLTFLoader.prototype.loadAsync = function (url: string) {
    if (EXPANSION_URLS.some((u) => url.endsWith(u))) {
      const geo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
      const origDispose = geo.dispose.bind(geo);
      geo.dispose = () => {
        disposedCount += 1;
        origDispose();
      };
      return new Promise<GLTF>((resolve) => {
        resolvers.push(() =>
          resolve(makeFakeGltf(url.split("/").pop() ?? "exp", { geo })),
        );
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

    assert.equal(
      disposedCount,
      5,
      "All 5 in-flight expansion geometries should be disposed after world.dispose()",
    );
    assert.equal(
      world.group.children.length,
      childCountAfterDispose,
      "No expansion objects should be added to world.group after dispose()",
    );
    physics.dispose();
  } finally {
    GLTFLoader.prototype.loadAsync = origLoadAsync;
  }
});
