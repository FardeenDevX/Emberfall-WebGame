import * as THREE from 'three';
import { raycastCollidableTargets } from '../src/game/SpatialRaycast';

// Repeatable headless micro-benchmark comparing:
// 1. Naive recursive raycast vs SpatialRaycast broadphase AABB filter
// 2. Old 7-pass Box3.setFromObject() per section vs cached single-pass distance lookup
// 3. Old flipbook clone + needsUpdate=true (forces GPU upload) vs source-sharing UV clone

const targets: THREE.Object3D[] = [];
const groundGeo = new THREE.PlaneGeometry(220, 220, 64, 64).rotateX(-Math.PI / 2);
const mat = new THREE.MeshBasicMaterial();
const ground = new THREE.Mesh(groundGeo, mat);
ground.userData.destructible = { kind: 'ground', surfaceMaterial: 'ground' };
targets.push(ground);

// Build 6 multi-section houses (20 parts each) + 80 village prop/obstacle meshes
const partGeo = new THREE.BoxGeometry(2.2, 2.5, 0.35);
const propGeo = new THREE.BoxGeometry(0.9, 1.4, 0.9);
const sections: THREE.Mesh[] = [];

for (let h = 0; h < 6; h++) {
  const bGroup = new THREE.Group();
  const angle = (h / 6) * Math.PI * 2;
  bGroup.position.set(Math.cos(angle) * 20, 0, Math.sin(angle) * 20);
  for (let s = 0; s < 20; s++) {
    const m = new THREE.Mesh(partGeo, mat);
    m.position.set((s % 5) * 1.5 - 3, Math.floor(s / 5) * 2.0 + 1, (s % 2) * 3 - 1.5);
    m.userData.destructible = { kind: 'building', buildingId: `house_${h}`, surfaceMaterial: 'stone' };
    bGroup.add(m);
    if (h === 0) sections.push(m);
  }
  bGroup.updateMatrixWorld(true);
  targets.push(bGroup);
}

for (let p = 0; p < 80; p++) {
  const prop = new THREE.Mesh(propGeo, mat);
  const a = (p / 80) * Math.PI * 2;
  const r = 10 + (p % 6) * 12;
  prop.position.set(Math.cos(a) * r, 0.7, Math.sin(a) * r);
  prop.updateMatrixWorld(true);
  targets.push(prop);
}
ground.updateMatrixWorld(true);

// 1. Projectile sweep raycast benchmark (300 rays x 1.2m step)
const raycaster = new THREE.Raycaster();
const origin = new THREE.Vector3();
const dir = new THREE.Vector3();

const rays = Array.from({ length: 300 }, (_, i) => {
  const a = (i / 300) * Math.PI * 2;
  return {
    origin: new THREE.Vector3(Math.cos(a) * 10, 1.8, Math.sin(a) * 10),
    dir: new THREE.Vector3(Math.cos(a), -0.05, Math.sin(a)).normalize(),
    far: 1.2,
  };
});

// Warmup JIT
for (const r of rays.slice(0, 20)) {
  raycaster.set(r.origin, r.dir);
  raycaster.far = r.far;
  raycaster.intersectObjects(targets, true);
  raycastCollidableTargets(raycaster, targets, true);
}

const t0 = performance.now();
for (let pass = 0; pass < 5; pass++) {
  for (const r of rays) {
    raycaster.set(r.origin, r.dir);
    raycaster.far = r.far;
    raycaster.intersectObjects(targets, true);
  }
}
const naiveRayMs = performance.now() - t0;

const t1 = performance.now();
for (let pass = 0; pass < 5; pass++) {
  for (const r of rays) {
    raycaster.set(r.origin, r.dir);
    raycaster.far = r.far;
    raycastCollidableTargets(raycaster, targets, true);
  }
}
const spatialRayMs = performance.now() - t1;

// 2. Building section Box3 distance benchmark (200 impacts on 20-section building)
const impactPt = new THREE.Vector3(20, 2.0, 0);
const tmpBox = new THREE.Box3();
const distOf = (m: THREE.Object3D): number => {
  m.updateWorldMatrix(true, true);
  return tmpBox.setFromObject(m).distanceToPoint(impactPt);
};

const t2 = performance.now();
for (let i = 0; i < 200; i++) {
  for (let pass = 0; pass < 7; pass++) {
    for (const s of sections) distOf(s);
  }
}
const uncachedBoxMs = performance.now() - t2;

const t3 = performance.now();
for (let i = 0; i < 200; i++) {
  const map = new Map<THREE.Mesh, number>();
  for (const s of sections) map.set(s, distOf(s));
  for (let pass = 0; pass < 6; pass++) {
    for (const s of sections) map.get(s);
  }
}
const cachedBoxMs = performance.now() - t3;

// 3. Flipbook texture source.version bump count (12 explosions)
const texOld = new THREE.Texture();
texOld.version = 1;
texOld.source.version = 1;
const oldStart = texOld.source.version;
for (let i = 0; i < 12; i++) {
  const c = texOld.clone();
  c.needsUpdate = true; // OLD buggy behavior
  c.dispose();
}
const oldBumps = texOld.source.version - oldStart;

const texNew = new THREE.Texture();
texNew.version = 1;
texNew.source.version = 1;
const newStart = texNew.source.version;
for (let i = 0; i < 12; i++) {
  const prev = texNew.source.version;
  const c = texNew.clone();
  if (prev > 0) c.source.version = prev;
  if (c.version === 0 && texNew.version > 0) c.version = texNew.version;
  c.dispose();
}
const newBumps = texNew.source.version - newStart;

console.log('=== EMBERFALL Performance Benchmark (Node.js) ===');
console.log(
  `Projectile sweep raycasts (1500 rays over ${targets.length} targets, 64x64 terrain):`
);
console.log(`  BEFORE (naive recursive):  ${naiveRayMs.toFixed(2)} ms`);
console.log(`  AFTER  (SpatialRaycast):   ${spatialRayMs.toFixed(2)} ms  (${(naiveRayMs / Math.max(0.001, spatialRayMs)).toFixed(1)}x faster)`);
console.log('Building section distance lookups (200 impacts x 20 sections):');
console.log(`  BEFORE (7x setFromObject): ${uncachedBoxMs.toFixed(2)} ms`);
console.log(`  AFTER  (1x cached Map):    ${cachedBoxMs.toFixed(2)} ms  (${(uncachedBoxMs / Math.max(0.001, cachedBoxMs)).toFixed(1)}x faster)`);
console.log('Flipbook shared texture source.version bumps (12 explosions):');
console.log(`  BEFORE (tex.needsUpdate=true): ${oldBumps} GPU upload triggers`);
console.log(`  AFTER  (shared source clone):  ${newBumps} GPU upload triggers`);

// Cleanup
groundGeo.dispose();
partGeo.dispose();
propGeo.dispose();
mat.dispose();
texOld.dispose();
texNew.dispose();
void origin;
void dir;
