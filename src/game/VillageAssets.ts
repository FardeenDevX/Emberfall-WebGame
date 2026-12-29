import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetUrl } from './AssetPaths';
import type { PhysicsWorld } from './PhysicsWorld';
import type { BuildingDamageMaterialEntry, BuildingStructure, DestructibleTag } from './VillageBuildings';

export type TrackDisposableFn = <T extends { dispose: () => void }>(item: T) => T;

const MEDIEVAL_BASE = '/assets/environment/medieval-village';
const SHARED_CACHE_FLAG = '__sharedCacheManaged';

export function medievalBuildingUrl(modelName: string): string {
  return assetUrl(`${MEDIEVAL_BASE}/buildings/${modelName}.glb`);
}

export function medievalPropUrl(propName: string): string {
  return assetUrl(`${MEDIEVAL_BASE}/props/${propName}.glb`);
}

export function medievalFantasyPropUrl(propName: string): string {
  return assetUrl(`${MEDIEVAL_BASE}/props/expansion/fantasy-props/Exports/glTF/${propName}.gltf`);
}

export function medievalMegaKitUrl(filename: string): string {
  return assetUrl(`${MEDIEVAL_BASE}/megakit/glTF/${filename}`);
}

export interface CachedAssetLoaderStats {
  requested: number;
  cacheHits: number;
  networkLoads: number;
  retried: number;
}

export interface CachedAssetLoaderHandle {
  loader: GLTFLoader;
  stats: CachedAssetLoaderStats;
  clear: () => void;
}

function isSharedManagedTexture(tex: THREE.Texture): boolean {
  return Boolean(tex.userData && (tex.userData as Record<string, unknown>)[SHARED_CACHE_FLAG]);
}

function normalizeCacheUrl(url: string): string {
  if (typeof window !== 'undefined' && window.location?.href) {
    try {
      return new URL(url, window.location.href).href;
    } catch {
      return url;
    }
  }
  return url;
}

/**
 * Creates a GLTFLoader with cross-GLTF texture deduplication backed by TextureLoader.
 * Avoids duplicate concurrent ImageBitmap/PNG decodes when many modular GLTFs share
 * the same texture atlases (e.g. fantasy-props 108 -> 12, MegaKit 145 pieces -> 19).
 */
export function createCachedAssetLoader(options?: {
  maxRetries?: number;
  retryDelayMs?: number;
}): CachedAssetLoaderHandle {
  const maxRetries = options?.maxRetries ?? 1;
  const retryDelayMs = options?.retryDelayMs ?? 200;
  const stats: CachedAssetLoaderStats = {
    requested: 0,
    cacheHits: 0,
    networkLoads: 0,
    retried: 0,
  };

  const texturePromises = new Map<string, Promise<THREE.Texture>>();
  const ownedBaseTextures = new Set<THREE.Texture>();
  const ownedClones = new Set<THREE.Texture>();
  const baseManager = new THREE.LoadingManager();
  const innerLoader = new THREE.TextureLoader();
  let cleared = false;

  const loadBaseTexture = (url: string, attempt = 0): Promise<THREE.Texture> =>
    new Promise((resolve, reject) => {
      stats.networkLoads += 1;
      innerLoader.load(
        url,
        (tex) => {
          tex.userData = { ...(tex.userData ?? {}), [SHARED_CACHE_FLAG]: true };
          if (cleared) {
            tex.dispose();
            reject(new Error(`Asset loader cleared while loading ${url}`));
            return;
          }
          ownedBaseTextures.add(tex);
          resolve(tex);
        },
        undefined,
        (err) => {
          if (!cleared && attempt < maxRetries) {
            stats.retried += 1;
            setTimeout(() => {
              loadBaseTexture(url, attempt + 1).then(resolve, reject);
            }, retryDelayMs);
            return;
          }
          reject(err);
        }
      );
    });

  class DeduplicatingTextureLoader extends THREE.Loader<THREE.Texture> {
    override load(
      url: string,
      onLoad: (data: THREE.Texture) => void,
      _onProgress?: (event: ProgressEvent) => void,
      onError?: (err: unknown) => void
    ): THREE.Texture {
      const placeholder = new THREE.Texture();
      placeholder.userData = { [SHARED_CACHE_FLAG]: true };
      ownedClones.add(placeholder);

      const resolved = normalizeCacheUrl(this.path ? this.path + url : url);
      stats.requested += 1;

      let pending = texturePromises.get(resolved);
      if (pending) {
        stats.cacheHits += 1;
      } else {
        pending = loadBaseTexture(resolved).catch((err) => {
          texturePromises.delete(resolved);
          throw err;
        });
        texturePromises.set(resolved, pending);
      }

      this.manager.itemStart(resolved);
      pending.then(
        (baseTex) => {
          if (cleared) {
            this.manager.itemEnd(resolved);
            return;
          }
          const cloned = baseTex.clone();
          cloned.userData = { ...(baseTex.userData ?? {}), [SHARED_CACHE_FLAG]: true };
          cloned.needsUpdate = true;
          ownedClones.add(cloned);
          onLoad(cloned);
          this.manager.itemEnd(resolved);
        },
        (err) => {
          this.manager.itemError(resolved);
          this.manager.itemEnd(resolved);
          if (onError) onError(err);
        }
      );

      return placeholder;
    }
  }

  const dedupLoader = new DeduplicatingTextureLoader(baseManager);
  baseManager.addHandler(/\.(png|jpe?g|webp)(\?.*)?$/i, dedupLoader);

  const loader = new GLTFLoader(baseManager);

  const clear = () => {
    if (cleared) return;
    cleared = true;
    texturePromises.clear();
    ownedClones.forEach((t) => t.dispose());
    ownedClones.clear();
    ownedBaseTextures.forEach((t) => t.dispose());
    ownedBaseTextures.clear();
  };

  return { loader, stats, clear };
}

export function disposeObjectResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry) geometries.add(obj.geometry);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      materials.add(m);
      for (const val of Object.values(m)) {
        if (val instanceof THREE.Texture && !isSharedManagedTexture(val)) {
          textures.add(val);
        }
      }
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}

export function trackObjectResources(
  root: THREE.Object3D,
  track: TrackDisposableFn,
  maxAniso = 1
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry) track(obj.geometry);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      track(m);
      for (const val of Object.values(m)) {
        if (val instanceof THREE.Texture) {
          val.anisotropy = maxAniso;
          if (!isSharedManagedTexture(val)) {
            track(val);
          }
        }
      }
    }
  });
}

export async function loadMedievalAssetBatch<K extends string>(
  loader: GLTFLoader,
  entries: ReadonlyArray<readonly [K, string]>,
  maxConcurrency = 6
): Promise<Map<K, GLTF>> {
  const uniqueUrls: string[] = [];
  const seen = new Set<string>();
  for (const [, url] of entries) {
    if (!seen.has(url)) {
      seen.add(url);
      uniqueUrls.push(url);
    }
  }

  const byUrl = new Map<string, GLTF>();
  const concurrency = Math.max(1, Math.min(maxConcurrency, uniqueUrls.length || 1));
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < uniqueUrls.length) {
      const idx = cursor;
      cursor += 1;
      const url = uniqueUrls[idx];
      try {
        const gltf = await loader.loadAsync(url);
        byUrl.set(url, gltf);
      } catch (reason) {
        console.warn(`Failed to load medieval asset ${url}:`, reason);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const result = new Map<K, GLTF>();
  for (const [key, url] of entries) {
    const gltf = byUrl.get(url);
    if (gltf) result.set(key, gltf);
  }
  return result;
}

export interface MegaKitResourceCache {
  internTexture: (tex: THREE.Texture | null | undefined, isColorMap: boolean) => THREE.Texture | null;
  internMaterial: (mat: THREE.Material) => THREE.Material;
  getMaterialCount: () => number;
  getTextureCount: () => number;
  dispose: () => void;
}

const DATA_MAP_SLOTS = new Set(['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']);

export function createMegaKitResourceCache(maxAniso = 1): MegaKitResourceCache {
  const textures = new Map<string, THREE.Texture>();
  const materials = new Map<string, THREE.Material>();

  const texKey = (tex: THREE.Texture, isColorMap: boolean): string => {
    const data = tex.source?.data as { currentSrc?: string; src?: string } | undefined;
    const id = (data && (data.currentSrc || data.src)) || tex.name || tex.uuid;
    return `${id}|${isColorMap ? 'srgb' : 'lin'}|${tex.flipY}`;
  };

  const internTexture = (
    tex: THREE.Texture | null | undefined,
    isColorMap: boolean
  ): THREE.Texture | null => {
    if (!tex) return null;
    const key = texKey(tex, isColorMap);
    const existing = textures.get(key);
    if (existing) {
      if (existing !== tex && !isSharedManagedTexture(tex)) tex.dispose();
      return existing;
    }
    tex.colorSpace = isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(maxAniso, 8);
    tex.needsUpdate = true;
    textures.set(key, tex);
    return tex;
  };

  const internMaterial = (mat: THREE.Material): THREE.Material => {
    const key = mat.name || mat.uuid;
    const existing = materials.get(key);
    if (existing) {
      if (existing !== mat) mat.dispose();
      return existing;
    }

    const rec = mat as unknown as Record<string, unknown>;
    for (const slot of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
      const val = rec[slot];
      if (val instanceof THREE.Texture) {
        const isData = DATA_MAP_SLOTS.has(slot) || /_(Normal|ORM|Roughness|Metalness)\./i.test(val.name);
        rec[slot] = internTexture(val, !isData);
      }
    }

    if (mat instanceof THREE.MeshStandardMaterial) {
      if (key === 'MI_WindowGlass') {
        mat.transparent = true;
        mat.opacity = 0.42;
        mat.depthWrite = false;
        mat.roughness = 0.12;
        mat.metalness = 0.15;
        mat.side = THREE.DoubleSide;
      } else if (key === 'MI_Vine') {
        mat.transparent = false;
        mat.alphaTest = 0.45;
        mat.side = THREE.DoubleSide;
      }
      mat.needsUpdate = true;
    }

    materials.set(key, mat);
    return mat;
  };

  const dispose = () => {
    materials.forEach((m) => m.dispose());
    materials.clear();
    textures.forEach((t) => {
      if (!isSharedManagedTexture(t)) t.dispose();
    });
    textures.clear();
  };

  return {
    internTexture,
    internMaterial,
    getMaterialCount: () => materials.size,
    getTextureCount: () => textures.size,
    dispose,
  };
}

export interface MegaKitPlacementSpec {
  id: string;
  asset: string;
  layer: string;
  pos: readonly [number, number, number];
  rotY: number;
  scale: readonly [number, number, number];
}

export interface MergedStaticBuildingResult {
  group: THREE.Group;
  drawCalls: number;
  triangleCount: number;
  pieceCount: number;
}

const _pieceMatrix = new THREE.Matrix4();
const _pieceQuat = new THREE.Quaternion();
const _piecePos = new THREE.Vector3();
const _pieceScale = new THREE.Vector3();
const _pieceEuler = new THREE.Euler();
const _combinedMatrix = new THREE.Matrix4();

function normalizeGeometryForMerge(
  src: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4
): THREE.BufferGeometry {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  geo.applyMatrix4(worldMatrix);
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  // Keep only consistent attributes shared across modular GLTFs
  const allowed = new Set(['position', 'normal', 'uv', 'uv1']);
  for (const attrName of Object.keys(geo.attributes)) {
    if (!allowed.has(attrName)) {
      geo.deleteAttribute(attrName);
    }
  }
  return geo;
}

/**
 * Merges modular static MegaKit building pieces by (material, castShadow) bucket so
 * a 145-piece structure renders in ~9-11 draw calls instead of 230+.
 */
export function mergeStaticBuildingByMaterial(
  placements: ReadonlyArray<MegaKitPlacementSpec>,
  templates: ReadonlyMap<string, THREE.Object3D>,
  cache: MegaKitResourceCache,
  options: {
    name: string;
    isSoftwareGl: boolean;
    noShadowAssets?: ReadonlySet<string>;
    noShadowMaterials?: ReadonlySet<string>;
    track: TrackDisposableFn;
  }
): MergedStaticBuildingResult {
  const group = new THREE.Group();
  group.name = options.name;

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    geometries: THREE.BufferGeometry[];
  }
  const buckets = new Map<string, Bucket>();
  let pieceCount = 0;

  for (const spec of placements) {
    const tpl = templates.get(spec.asset);
    if (!tpl) continue;
    pieceCount += 1;

    _piecePos.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    _pieceEuler.set(0, spec.rotY, 0);
    _pieceQuat.setFromEuler(_pieceEuler);
    _pieceScale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
    _pieceMatrix.compose(_piecePos, _pieceQuat, _pieceScale);

    tpl.updateMatrixWorld(true);
    const assetNoShadow = options.noShadowAssets?.has(spec.asset) ?? false;

    tpl.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || !node.geometry) return;
      const srcMat = Array.isArray(node.material) ? node.material[0] : node.material;
      if (!srcMat) return;
      const mat = cache.internMaterial(srcMat);
      const matNoShadow = options.noShadowMaterials?.has(mat.name) ?? false;
      const castShadow = !options.isSoftwareGl && !assetNoShadow && !matNoShadow;
      const bucketKey = `${mat.uuid}|${castShadow ? 'cs' : 'ns'}`;

      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = { material: mat, castShadow, geometries: [] };
        buckets.set(bucketKey, bucket);
      }

      _combinedMatrix.multiplyMatrices(_pieceMatrix, node.matrixWorld);
      bucket.geometries.push(normalizeGeometryForMerge(node.geometry, _combinedMatrix));
    });
  }

  let drawCalls = 0;
  let triangleCount = 0;

  for (const bucket of buckets.values()) {
    if (bucket.geometries.length === 0) continue;
    // Align uv1 presence across geometries in the same bucket before merging
    const hasUv1 = bucket.geometries.some((g) => Boolean(g.getAttribute('uv1')));
    if (hasUv1) {
      for (const g of bucket.geometries) {
        if (!g.getAttribute('uv1')) {
          const uv = g.getAttribute('uv');
          if (uv) g.setAttribute('uv1', uv.clone());
        }
      }
    }

    const merged = mergeGeometries(bucket.geometries, false);
    bucket.geometries.forEach((g) => g.dispose());
    if (!merged) continue;

    options.track(merged);
    options.track(bucket.material);
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.name = `${options.name}_${bucket.material.name || 'Mat'}${bucket.castShadow ? '' : '_NoShadow'}`;
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = !options.isSoftwareGl;
    group.add(mesh);

    drawCalls += 1;
    const pos = merged.getAttribute('position');
    if (pos) triangleCount += Math.floor(pos.count / 3);
  }

  return { group, drawCalls, triangleCount, pieceCount };
}

const _secBox = new THREE.Box3();
const _secSize = new THREE.Vector3();
const _wallBounds = new THREE.Box3();
const _groundVert = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();

function computeGroundWallBox(
  glbSections: Map<string, THREE.Object3D>,
  outBox: THREE.Box3
): void {
  outBox.makeEmpty();
  for (const wallKey of ['wall_front', 'wall_back', 'wall_left', 'wall_right']) {
    const w = glbSections.get(wallKey);
    if (!w) continue;
    w.updateMatrixWorld(true);
    w.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.geometry?.attributes?.position) return;
      const pos = obj.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        _groundVert.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
        if (_groundVert.y >= 0.65 && _groundVert.y <= 2.45) {
          outBox.expandByPoint(_groundVert);
        }
      }
    });
  }
  if (outBox.isEmpty()) {
    for (const wallKey of ['wall_front', 'wall_back', 'wall_left', 'wall_right']) {
      const w = glbSections.get(wallKey);
      if (w) outBox.expandByObject(w);
    }
  }
}

function collectSectionLocalVertices(
  sectionObj: THREE.Object3D,
  yMin: number,
  yMax: number
): Array<{ x: number; y: number; z: number }> {
  const pts: Array<{ x: number; y: number; z: number }> = [];
  sectionObj.updateMatrixWorld(true);
  sectionObj.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry?.attributes?.position) return;
    const pos = obj.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _groundVert.fromBufferAttribute(pos, i);
      if (_groundVert.y >= yMin && _groundVert.y <= yMax) {
        pts.push({ x: _groundVert.x, y: _groundVert.y, z: _groundVert.z });
      }
    }
  });
  return pts;
}

function quantile(sortedValues: number[], q: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = THREE.MathUtils.clamp(
    Math.floor((sortedValues.length - 1) * q),
    0,
    sortedValues.length - 1
  );
  return sortedValues[idx];
}

export function applyMedievalModelToBuilding(
  building: BuildingStructure,
  gltfScene: THREE.Object3D,
  isSoftwareGl: boolean,
  track: TrackDisposableFn,
  physics?: PhysicsWorld
): boolean {
  // Clone template hierarchy and clone materials per-building so damage charring is isolated
  const cloned = gltfScene.clone(true);
  const perBuildingMatMap = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const damageMaterials: BuildingDamageMaterialEntry[] = [];

  cloned.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = !isSoftwareGl;
    obj.receiveShadow = !isSoftwareGl;
    if (obj.geometry) track(obj.geometry);

    const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!srcMat) return;
    let clonedMat = perBuildingMatMap.get(srcMat);
    if (!clonedMat) {
      if (srcMat instanceof THREE.MeshStandardMaterial) {
        clonedMat = srcMat.clone();
      } else {
        clonedMat = new THREE.MeshStandardMaterial({
          name: srcMat.name,
          color: 0x8b7e70,
          roughness: 0.85,
        });
      }
      clonedMat.side = THREE.DoubleSide;
      track(clonedMat);
      perBuildingMatMap.set(srcMat, clonedMat);
      damageMaterials.push({
        mat: clonedMat,
        baseColor: clonedMat.color.clone(),
        isWindow: clonedMat.name === 'Windows',
      });
    }
    obj.material = clonedMat;
  });

  // Index pre-split `section_<key>` groups from the GLB
  const glbSections = new Map<string, THREE.Object3D>();
  cloned.traverse((obj) => {
    if (obj.name.startsWith('section_')) {
      glbSections.set(obj.name.slice('section_'.length), obj);
    }
  });

  if (glbSections.size === 0) {
    return false;
  }

  // Measure actual ground-story outer wall bounds (y in 0.65..2.45m) so colliders and interior floorboards
  // fit the authored GLB room cavity without overhanging porches or upper-story cantilevers.
  computeGroundWallBox(glbSections, _wallBounds);
  const wallWidth = _wallBounds.isEmpty() ? 6.0 : _wallBounds.max.x - _wallBounds.min.x;
  const wallDepth = _wallBounds.isEmpty() ? 5.0 : _wallBounds.max.z - _wallBounds.min.z;
  const wallCenterX = _wallBounds.isEmpty() ? 0 : (_wallBounds.min.x + _wallBounds.max.x) * 0.5;
  const wallCenterZ = _wallBounds.isEmpty() ? 0 : (_wallBounds.min.z + _wallBounds.max.z) * 0.5;

  // Replace procedural rectangular plinth & any procedural forge/porch/hearth props with authored GLB
  for (const child of [...building.group.children]) {
    const tag = child.userData.destructible as DestructibleTag | undefined;
    if (tag?.sectionKey === 'plinth' || tag?.kind === 'prop') {
      child.removeFromParent();
    }
  }

  // Clear stale procedural Rapier colliders before mounting calibrated GLB colliders
  if (physics) {
    for (const h of building.colliderHandles) {
      physics.removeCollider(h);
    }
    building.colliderHandles.length = 0;
    for (const sec of building.sections) {
      for (const h of sec.colliderHandles) {
        physics.removeCollider(h);
      }
      sec.colliderHandles.length = 0;
    }
    for (const plank of building.floorboards) {
      if (plank.colliderHandle !== null) {
        physics.removeCollider(plank.colliderHandle);
        plank.colliderHandle = null;
      }
    }
  }

  // Remove procedural-only porch/balcony floorboards on GLB buildings (GLBs author their own porches/steps)
  for (let i = building.floorboards.length - 1; i >= 0; i--) {
    const plank = building.floorboards[i];
    if (!plank.id.includes('-interior-')) {
      plank.mesh.removeFromParent();
      building.floorboards.splice(i, 1);
    }
  }

  // Scale and center all 16 interior floorboards cleanly inside the calibrated GLB ground-floor cavity
  const innerFitW = Math.max(3.6, wallWidth - 1.15);
  const innerFitD = Math.max(3.4, wallDepth - 1.15);
  const interiorDeckWidth = 5.9;
  const interiorDeckDepth = 4.7;
  const plankScaleX = innerFitW / interiorDeckWidth;
  const plankScaleZ = innerFitD / interiorDeckDepth;
  const halfInnerWidth = innerFitW / 2;
  const pitch = innerFitW / 16;

  building.group.updateMatrixWorld(true);
  building.group.getWorldQuaternion(_worldQuat);

  const addLocalCollider = (
    localX: number,
    localY: number,
    localZ: number,
    hx: number,
    hy: number,
    hz: number,
    tag?: { kind: 'building' | 'floorboard'; sectionKey?: string; plankId?: string }
  ): number => {
    _worldPos.set(localX, localY, localZ).applyMatrix4(building.group.matrixWorld);
    const h = physics!.addStaticOrientedBoxCollider(
      _worldPos.x,
      _worldPos.y,
      _worldPos.z,
      hx,
      hy,
      hz,
      _worldQuat.x,
      _worldQuat.y,
      _worldQuat.z,
      _worldQuat.w
    );
    if (tag) {
      physics!.setColliderTag(h, {
        kind: tag.kind,
        buildingId: building.id,
        sectionKey: tag.sectionKey,
        plankId: tag.plankId,
      });
    }
    building.colliderHandles.push(h);
    return h;
  };

  if (physics) {
    // Low steppable interior foundation plinth collider (top <= 0.28m so autostep climbs cleanly)
    addLocalCollider(wallCenterX, 0.14, wallCenterZ, innerFitW * 0.5, 0.14, innerFitD * 0.5, {
      kind: 'building',
      sectionKey: 'plinth',
    });
  }

  let interiorIdx = 0;
  for (const plank of building.floorboards) {
    if (!plank.id.includes('-interior-')) continue;
    plank.mesh.scale.set(plankScaleX, 1, plankScaleZ);
    const px = wallCenterX - halfInnerWidth + pitch * 0.5 + interiorIdx * pitch;
    plank.mesh.position.set(px, 0.34, wallCenterZ);
    plank.halfExtents.set(
      (innerFitW / 16 - 0.02) * 0.5,
      0.08,
      innerFitD * 0.5
    );
    if (physics) {
      plank.colliderHandle = addLocalCollider(
        px,
        0.34,
        wallCenterZ,
        plank.halfExtents.x,
        plank.halfExtents.y,
        plank.halfExtents.z,
        { kind: 'floorboard', plankId: plank.id }
      );
    }
    interiorIdx += 1;
  }

  // Attach permanent GLB stone plinth / threshold steps
  const glbPlinth = glbSections.get('plinth');
  if (glbPlinth) {
    glbPlinth.traverse((child) => {
      child.userData.destructible = {
        kind: 'building',
        buildingId: building.id,
        sectionKey: 'plinth',
        surfaceMaterial: 'stone',
      } satisfies DestructibleTag;
    });
    building.group.add(glbPlinth);
  }

  const measureHalfExtents = (obj: THREE.Object3D): THREE.Vector3 => {
    obj.updateMatrixWorld(true);
    _secBox.setFromObject(obj);
    if (_secBox.isEmpty()) {
      return new THREE.Vector3(1.2, 0.9, 1.2);
    }
    _secBox.getSize(_secSize);
    return new THREE.Vector3(
      THREE.MathUtils.clamp(_secSize.x * 0.44, 0.2, 6.0),
      THREE.MathUtils.clamp(_secSize.y * 0.44, 0.16, 4.5),
      THREE.MathUtils.clamp(_secSize.z * 0.44, 0.2, 6.0)
    );
  };

  // Build sliced per-wall Rapier colliders from actual vertices on that wall section (inset inside visible surfaces)
  // so L-wings or recessed doors never create invisible phantom walls in front of entrances.
  const buildCalibratedWallCollider = (wallKey: string, glbSection: THREE.Object3D): number[] => {
    if (!physics || _wallBounds.isEmpty()) return [];
    const pts = collectSectionLocalVertices(glbSection, 0.72, 2.55);
    const handles: number[] = [];
    const halfThick = 0.16;
    const inset = 0.26;
    const wallCy = 1.75;
    const wallHy = 1.45;
    const sliceCount = 3;

    if (wallKey === 'wall_front' || wallKey === 'wall_back') {
      const isFront = wallKey === 'wall_front';
      const xs = pts.map((p) => p.x);
      const minX = xs.length ? Math.min(...xs) : wallCenterX - wallWidth * 0.48;
      const maxX = xs.length ? Math.max(...xs) : wallCenterX + wallWidth * 0.48;
      const totalSpan = Math.max(1.2, maxX - minX);
      const sliceSpan = totalSpan / sliceCount;

      for (let i = 0; i < sliceCount; i++) {
        const sMin = minX + i * sliceSpan;
        const sMax = minX + (i + 1) * sliceSpan;
        const zs = pts
          .filter((p) => p.x >= sMin - 0.1 && p.x <= sMax + 0.1)
          .map((p) => p.z)
          .sort((a, b) => a - b);
        const planeZ =
          zs.length >= 3
            ? quantile(zs, isFront ? 0.65 : 0.35)
            : isFront
              ? _wallBounds.max.z
              : _wallBounds.min.z;
        const colZ = isFront ? planeZ - inset : planeZ + inset;
        const cx = (sMin + sMax) * 0.5;
        const hx = Math.max(0.38, sliceSpan * 0.48);
        handles.push(
          addLocalCollider(cx, wallCy, colZ, hx, wallHy, halfThick, {
            kind: 'building',
            sectionKey: wallKey,
          })
        );
      }
      return handles;
    }

    if (wallKey === 'wall_left' || wallKey === 'wall_right') {
      const isRight = wallKey === 'wall_right';
      const zs = pts.map((p) => p.z);
      const minZ = zs.length ? Math.min(...zs) : wallCenterZ - wallDepth * 0.48;
      const maxZ = zs.length ? Math.max(...zs) : wallCenterZ + wallDepth * 0.48;
      const totalSpan = Math.max(1.2, maxZ - minZ);
      const sliceSpan = totalSpan / sliceCount;

      for (let i = 0; i < sliceCount; i++) {
        const sMin = minZ + i * sliceSpan;
        const sMax = minZ + (i + 1) * sliceSpan;
        const xs = pts
          .filter((p) => p.z >= sMin - 0.1 && p.z <= sMax + 0.1)
          .map((p) => p.x)
          .sort((a, b) => a - b);
        const planeX =
          xs.length >= 3
            ? quantile(xs, isRight ? 0.65 : 0.35)
            : isRight
              ? _wallBounds.max.x
              : _wallBounds.min.x;
        const colX = isRight ? planeX - inset : planeX + inset;
        const cz = (sMin + sMax) * 0.5;
        const hz = Math.max(0.38, sliceSpan * 0.48);
        handles.push(
          addLocalCollider(colX, wallCy, cz, halfThick, wallHy, hz, {
            kind: 'building',
            sectionKey: wallKey,
          })
        );
      }
      return handles;
    }

    return handles;
  };

  // Map each logical BuildingSection onto its authored GLB mesh group
  const consumedKeys = new Set<string>(['plinth']);
  for (const section of building.sections) {
    const glbSection = glbSections.get(section.key);
    if (glbSection) {
      consumedKeys.add(section.key);
      const parent = section.mesh.parent ?? building.group;
      section.mesh.removeFromParent();
      glbSection.position.set(0, 0, 0);
      glbSection.rotation.set(0, 0, 0);
      glbSection.scale.set(1, 1, 1);

      glbSection.traverse((child) => {
        child.userData.destructible = {
          kind: 'building',
          buildingId: building.id,
          sectionKey: section.key,
          surfaceMaterial: section.material,
        } satisfies DestructibleTag;
      });

      parent.add(glbSection);
      section.mesh = glbSection;
      section.halfExtents.copy(measureHalfExtents(glbSection));
      if (physics && section.key.startsWith('wall_')) {
        section.colliderHandles = buildCalibratedWallCollider(section.key, glbSection);
      }
    } else {
      // Unmapped procedural-only trim: remove from parent so it never intercepts raycasts
      section.mesh.removeFromParent();
      section.mesh.visible = false;
      section.detached = true;
    }
  }

  // Register any additional authored GLB sections (e.g., upper_* on House_1) so every mesh is attached & destructible
  for (const [key, glbSection] of glbSections.entries()) {
    if (consumedKeys.has(key)) continue;
    const isRoof = key.startsWith('roof_');
    const material = isRoof ? 'roof_tile' : key === 'chimney' ? 'stone' : 'wood';
    const priority = key.startsWith('roof_tile_') ? 3 : key === 'chimney' ? 2 : 1;

    glbSection.position.set(0, 0, 0);
    glbSection.rotation.set(0, 0, 0);
    glbSection.scale.set(1, 1, 1);
    glbSection.traverse((child) => {
      child.userData.destructible = {
        kind: 'building',
        buildingId: building.id,
        sectionKey: key,
        surfaceMaterial: material,
      } satisfies DestructibleTag;
    });

    const sectionMaxHp = Math.round(
      building.maxHealth * (priority === 1 ? 0.55 : priority === 2 ? 0.38 : 0.22)
    );
    building.group.add(glbSection);
    building.sections.push({
      key,
      mesh: glbSection,
      halfExtents: measureHalfExtents(glbSection),
      material,
      colliderHandles: physics && key.startsWith('wall_') ? buildCalibratedWallCollider(key, glbSection) : [],
      detached: false,
      priority,
      upwardBoost: isRoof ? 5.6 : 5.0,
      health: sectionMaxHp,
      maxHealth: sectionMaxHp,
    });
  }

  building.damageMaterials = damageMaterials;
  return true;
}

export interface PropPlacement {
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  scale?: number;
}

export function createInstancedPropMeshes(
  gltfScene: THREE.Object3D,
  placements: PropPlacement[],
  isSoftwareGl: boolean,
  track: TrackDisposableFn,
  tag: DestructibleTag,
  collidableTargets: THREE.Object3D[],
  castShadow = !isSoftwareGl
): THREE.Group {
  const container = new THREE.Group();
  if (placements.length === 0) return container;

  gltfScene.updateMatrixWorld(true);
  const subMeshes: THREE.Mesh[] = [];
  gltfScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      subMeshes.push(obj);
    }
  });

  const dummy = new THREE.Object3D();
  const instanceMat = new THREE.Matrix4();

  for (const sub of subMeshes) {
    const geo = track(sub.geometry.clone());
    geo.applyMatrix4(sub.matrixWorld);

    const srcMat = Array.isArray(sub.material) ? sub.material[0] : sub.material;
    if (!srcMat) continue;
    track(srcMat);

    const inst = new THREE.InstancedMesh(geo, srcMat, placements.length);
    inst.castShadow = castShadow && !isSoftwareGl;
    inst.receiveShadow = !isSoftwareGl;

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y ?? 0, p.z);
      dummy.rotation.set(0, p.rotY ?? 0, 0);
      dummy.scale.setScalar(p.scale ?? 1);
      dummy.updateMatrix();
      instanceMat.copy(dummy.matrix);
      inst.setMatrixAt(i, instanceMat);
    }

    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.userData.destructible = tag;
    collidableTargets.push(inst);
    container.add(inst);
  }

  return container;
}
