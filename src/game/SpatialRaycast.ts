import * as THREE from 'three';
import { perfMonitor } from './PerfMonitor';

interface CachedTargetBounds {
  target: THREE.Object3D;
  box: THREE.Box3;
  valid: boolean;
  isGround: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  revision: number;
}

const _hitPt = new THREE.Vector3();
const _expandMargin = 0.25;

// WeakMap keyed by each world's collidableTargets array so separate test worlds
// never share stale bounds and disposed worlds are garbage-collected automatically.
const worldCaches = new WeakMap<THREE.Object3D[], SpatialTargetCache>();

/**
 * Broadphase AABB cache for Three.js raycasting against `world.collidableTargets`.
 * Preserves 100% exact recursive triangle intersection results while skipping
 * objects whose world bounding boxes do not intersect the ray segment.
 */
class SpatialTargetCache {
  private entries: CachedTargetBounds[] = [];
  private byTarget = new Map<THREE.Object3D, CachedTargetBounds>();
  private candidates: THREE.Object3D[] = [];
  private lastLength = -1;
  private revision = 0;

  public sync(targets: THREE.Object3D[]): void {
    const lengthChanged = targets.length !== this.lastLength;
    if (!lengthChanged && this.entries.length === targets.length) {
      // Fast check: verify array identity order matches without allocations
      let same = true;
      for (let i = 0; i < targets.length; i++) {
        if (this.entries[i].target !== targets[i]) {
          same = false;
          break;
        }
      }
      if (same) return;
    }

    this.revision += 1;
    const rev = this.revision;
    const nextEntries: CachedTargetBounds[] = [];

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      let entry = this.byTarget.get(target);
      if (!entry) {
        entry = {
          target,
          box: new THREE.Box3(),
          valid: false,
          isGround: target.userData?.destructible?.kind === 'ground',
          worldX: 0,
          worldY: 0,
          worldZ: 0,
          revision: rev,
        };
        this.byTarget.set(target, entry);
      } else {
        entry.revision = rev;
      }
      nextEntries.push(entry);
    }

    // Prune targets removed from collidableTargets
    for (const [obj, entry] of this.byTarget) {
      if (entry.revision !== rev) {
        this.byTarget.delete(obj);
      }
    }

    this.entries = nextEntries;
    this.lastLength = targets.length;
  }

  public invalidateTarget(target: THREE.Object3D): void {
    const entry = this.byTarget.get(target);
    if (entry) entry.valid = false;
  }

  public invalidateAll(): void {
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].valid = false;
    }
  }

  private ensureBounds(entry: CachedTargetBounds): void {
    const obj = entry.target;
    const pos = obj.position;
    if (
      entry.valid &&
      entry.worldX === pos.x &&
      entry.worldY === pos.y &&
      entry.worldZ === pos.z
    ) {
      return;
    }

    obj.updateWorldMatrix(true, false);
    entry.box.makeEmpty();
    if (obj instanceof THREE.InstancedMesh) {
      if (!obj.boundingBox) {
        obj.computeBoundingBox();
      }
      if (obj.boundingBox) {
        entry.box.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
      }
    } else {
      entry.box.setFromObject(obj);
    }

    if (!entry.box.isEmpty()) {
      entry.box.expandByScalar(_expandMargin);
    }
    entry.worldX = pos.x;
    entry.worldY = pos.y;
    entry.worldZ = pos.z;
    entry.valid = true;
  }

  public query(raycaster: THREE.Raycaster, targets: THREE.Object3D[]): THREE.Object3D[] {
    this.sync(targets);
    const out = this.candidates;
    out.length = 0;

    const ray = raycaster.ray;
    const far = Number.isFinite(raycaster.far) ? raycaster.far : Infinity;
    const farSq = Number.isFinite(far) ? (far + _expandMargin) * (far + _expandMargin) : Infinity;
    const origin = ray.origin;

    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (!entry.target.visible) continue;

      this.ensureBounds(entry);
      if (entry.box.isEmpty()) {
        // Never silently drop untagged or dynamically populated meshes with empty bounds
        out.push(entry.target);
        continue;
      }

      // Quick distance reject for short projectile sweep rays
      if (farSq < Infinity && entry.box.distanceToPoint(origin) > far + _expandMargin) {
        continue;
      }

      if (entry.box.containsPoint(origin)) {
        out.push(entry.target);
        continue;
      }

      const hit = ray.intersectBox(entry.box, _hitPt);
      if (hit && hit.distanceToSquared(origin) <= farSq) {
        out.push(entry.target);
      }
    }

    return out;
  }
}

function getCache(targets: THREE.Object3D[]): SpatialTargetCache {
  let cache = worldCaches.get(targets);
  if (!cache) {
    cache = new SpatialTargetCache();
    worldCaches.set(targets, cache);
  }
  return cache;
}

/**
 * Invalidates cached bounds for a single target (e.g. after a building section detaches).
 */
export function invalidateSpatialTarget(
  targets: THREE.Object3D[],
  target: THREE.Object3D
): void {
  worldCaches.get(targets)?.invalidateTarget(target);
}

/**
 * Invalidates all cached bounds for a world's collidable target array.
 */
export function invalidateSpatialTargets(targets: THREE.Object3D[]): void {
  worldCaches.get(targets)?.invalidateAll();
}

/**
 * Spatially-filtered equivalent of `raycaster.intersectObjects(targets, true)`.
 * Always preserves exact terrain, building, obstacle, and instanced mesh hit precision
 * while dramatically reducing recursive triangle tests per frame.
 */
export function raycastCollidableTargets(
  raycaster: THREE.Raycaster,
  targets: THREE.Object3D[],
  recursive = true
): THREE.Intersection[] {
  if (targets.length === 0) return [];
  const startMs = perfMonitor.startTimer();
  const candidates = getCache(targets).query(raycaster, targets);
  perfMonitor.recordRaycast(candidates.length, targets.length);
  const hits = candidates.length > 0 ? raycaster.intersectObjects(candidates, recursive) : [];
  perfMonitor.endTimer('raycastMs', startMs);
  return hits;
}
