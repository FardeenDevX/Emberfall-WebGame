import * as THREE from 'three';
import { GAME_CONFIG } from './GameConfig';
import { SurfaceMaterial } from './ImpactAudio';
import type { BuildingSection, BuildingStructure } from './VillageBuildings';
import type { DebrisManager } from './DebrisManager';
import type { PhysicsWorld } from './PhysicsWorld';

export type BlockKind = 'masonry' | 'plaster' | 'beam' | 'roof_tile' | 'chimney_brick';

export interface BlockMaterialProfile {
  maxHealth: number;
  blastResistance: number;
  impulseScale: number;
  roughness: number;
  metalness: number;
  defaultColor: number;
  surfaceMaterial: SurfaceMaterial;
}

export const BLOCK_MATERIAL_PROFILES: Readonly<Record<BlockKind, BlockMaterialProfile>> = {
  masonry: {
    maxHealth: 42,
    blastResistance: 1.0,
    impulseScale: 0.72,
    roughness: 0.9,
    metalness: 0.04,
    defaultColor: 0x7e7971,
    surfaceMaterial: 'stone',
  },
  plaster: {
    maxHealth: 20,
    blastResistance: 0.62,
    impulseScale: 1.08,
    roughness: 0.94,
    metalness: 0.01,
    defaultColor: 0xcab8a2,
    surfaceMaterial: 'stone',
  },
  beam: {
    maxHealth: 30,
    blastResistance: 0.88,
    impulseScale: 0.82,
    roughness: 0.86,
    metalness: 0.03,
    defaultColor: 0x62422a,
    surfaceMaterial: 'wood',
  },
  roof_tile: {
    maxHealth: 16,
    blastResistance: 0.55,
    impulseScale: 1.18,
    roughness: 0.78,
    metalness: 0.05,
    defaultColor: 0x913c2b,
    surfaceMaterial: 'roof_tile',
  },
  chimney_brick: {
    maxHealth: 26,
    blastResistance: 0.78,
    impulseScale: 0.88,
    roughness: 0.92,
    metalness: 0.03,
    defaultColor: 0x724638,
    surfaceMaterial: 'stone',
  },
};

export interface StructuralBlockNode {
  blockId: string;
  buildingId: string;
  sectionKey: string;
  kind: BlockKind;
  gridCoord: [number, number, number];
  worldCenter: THREE.Vector3;
  halfExtents: THREE.Vector3;
  rotationY: number;
  supportIds: string[];
  neighborIds: string[];
  health: number;
  maxHealth: number;
  detached: boolean;
  groundAnchored: boolean;
  surfaceMaterial: SurfaceMaterial;
  colorHex: number;
}

export interface BuildingBlockState {
  buildingId: string;
  buildingName: string;
  modelName: string;
  maxHealth: number;
  sectionCount: number;
  blocks: StructuralBlockNode[];
  blockById: Map<string, StructuralBlockNode>;
  blocksBySection: Map<string, StructuralBlockNode[]>;
  detachedCount: number;
  sampledColors: Record<BlockKind, number>;
  sampledMaterials: Map<BlockKind, THREE.MeshStandardMaterial>;
  cavityGroup: THREE.Group;
  cavityMeshes: THREE.Mesh[];
}

export interface BlockDamageHitResult {
  hitBlocks: StructuralBlockNode[];
  detachedBlocks: StructuralBlockNode[];
  damagedOnlyCount: number;
}

export interface PendingBlockCollapse {
  buildingId: string;
  blockId: string;
  delaySec: number;
  impactOrigin: THREE.Vector3;
  tier: number;
}

export interface BlockSystemStats {
  trackedBuildings: number;
  totalBlocks: number;
  detachedBlocks: number;
  pendingCascades: number;
  activeBlockVisuals: number;
  maxBlockVisuals: number;
  pooledBlockVisuals: number;
  rigidBodies: number;
}

const DEFAULT_KIND_COLORS: Record<BlockKind, number> = {
  masonry: BLOCK_MATERIAL_PROFILES.masonry.defaultColor,
  plaster: BLOCK_MATERIAL_PROFILES.plaster.defaultColor,
  beam: BLOCK_MATERIAL_PROFILES.beam.defaultColor,
  roof_tile: BLOCK_MATERIAL_PROFILES.roof_tile.defaultColor,
  chimney_brick: BLOCK_MATERIAL_PROFILES.chimney_brick.defaultColor,
};

const MAX_CAVITY_MARKS_PER_BUILDING = 28;
const MAX_ACTIVE_BLOCK_VISUALS = 44;
const MAX_POOLED_BLOCK_VISUALS = 48;
const BLOCK_CLEANUP_DISTANCE = 68;
const MAX_DYNAMIC_BLOCK_BUDGET = 14;
const MAX_BLOCKS_PER_BLAST = 6;
const MAX_CASCADE_PER_HIT = 14;
const MAX_BLOCK_IMPULSE_FORCE = 14;

const ALL_BLOCK_KINDS: ReadonlyArray<BlockKind> = [
  'masonry',
  'plaster',
  'beam',
  'roof_tile',
  'chimney_brick',
];

const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpHalf = new THREE.Vector3();
const _tmpNormal = new THREE.Vector3(0, 1, 0);
const _tmpOutDir = new THREE.Vector3();
const _tmpBlastDir = new THREE.Vector3();

/** Deterministic FNV-1a hash returning a signed unit float in [-1, 1]. */
function deterministicUnit(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function classifySectionKind(section: BuildingSection): BlockKind {
  const k = section.key.toLowerCase();
  if (k.includes('chimney')) return 'chimney_brick';
  if (k.includes('roof_tile') || k.includes('roof_') || section.material === 'roof_tile') {
    return 'roof_tile';
  }
  if (k.startsWith('wall_')) {
    return section.material === 'stone' ? 'masonry' : 'plaster';
  }
  if (k.startsWith('upper_') || k.startsWith('gable')) {
    return 'plaster';
  }
  if (
    k.includes('beam') ||
    k.includes('post') ||
    k.includes('porch') ||
    k.includes('balcony') ||
    k.includes('lean_to') ||
    section.material === 'wood'
  ) {
    return 'beam';
  }
  return section.material === 'stone' ? 'masonry' : 'plaster';
}

function samplePrimaryMaterial(
  section: BuildingSection
): { colorHex: number; map: THREE.Texture | null; roughness: number; metalness: number } {
  let foundColor: number | null = null;
  let foundMap: THREE.Texture | null = null;
  let foundRoughness = 0.86;
  let foundMetalness = 0.04;

  section.mesh.traverse((child) => {
    if (foundColor !== null) return;
    if (!(child instanceof THREE.Mesh)) return;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (mat instanceof THREE.MeshStandardMaterial) {
      foundColor = mat.color.getHex();
      foundMap = mat.map ?? null;
      foundRoughness = Number.isFinite(mat.roughness) ? mat.roughness : 0.86;
      foundMetalness = Number.isFinite(mat.metalness) ? mat.metalness : 0.04;
    }
  });

  const fallbackKind = classifySectionKind(section);
  return {
    colorHex: foundColor ?? DEFAULT_KIND_COLORS[fallbackKind],
    map: foundMap,
    roughness: foundRoughness,
    metalness: foundMetalness,
  };
}

interface ProceduralBlockTextures {
  byKind: Record<BlockKind, THREE.Texture | null>;
  cavity: THREE.Texture | null;
  dispose: () => void;
}

function makeProceduralTexture(
  drawFn: (ctx: CanvasRenderingContext2D, size: number) => void
): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx || typeof ctx.fillRect !== 'function') return null;
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createSharedBlockTextures(): ProceduralBlockTextures {
  const created: THREE.Texture[] = [];
  const register = (tex: THREE.Texture | null): THREE.Texture | null => {
    if (tex) created.push(tex);
    return tex;
  };

  // Light neutral-white base maps so material.color preserves each building's authentic tint.
  const masonry = register(
    makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#d4cfc7';
      ctx.fillRect(0, 0, s, s);
      // Mortar seams & bevel edge shading for exposed stone/brick faces
      ctx.fillStyle = '#8b847b';
      ctx.fillRect(0, 0, s, 6);
      ctx.fillRect(0, s - 6, s, 6);
      ctx.fillRect(0, 0, 6, s);
      ctx.fillRect(s - 6, 0, 6, s);
      ctx.fillRect(0, s * 0.5 - 3, s, 6);
      ctx.fillRect(s * 0.5 - 3, 0, 6, s * 0.5);
      // Subtle chipped stone speckle
      for (let i = 0; i < 42; i += 1) {
        const u = ((deterministicUnit(`m_x_${i}`) + 1) * 0.5) * (s - 12) + 6;
        const v = ((deterministicUnit(`m_y_${i}`) + 1) * 0.5) * (s - 12) + 6;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(62,56,48,0.22)';
        ctx.fillRect(u, v, 5 + (i % 4), 4 + (i % 3));
      }
    })
  );

  const plaster = register(
    makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#eee8de';
      ctx.fillRect(0, 0, s, s);
      // Exposed chipped edges & inner lime grit
      ctx.fillStyle = '#c8bfb0';
      ctx.fillRect(0, 0, s, 4);
      ctx.fillRect(0, s - 4, s, 4);
      ctx.fillRect(0, 0, 4, s);
      ctx.fillRect(s - 4, 0, 4, s);
      ctx.strokeStyle = 'rgba(110, 96, 82, 0.35)';
      ctx.lineWidth = 2;
      if (typeof ctx.beginPath === 'function') {
        ctx.beginPath();
        ctx.moveTo(18, 22);
        ctx.lineTo(54, 48);
        ctx.lineTo(86, 40);
        ctx.lineTo(108, 76);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(54, 48);
        ctx.lineTo(44, 96);
        ctx.stroke();
      }
      for (let i = 0; i < 36; i += 1) {
        const u = ((deterministicUnit(`p_x_${i}`) + 1) * 0.5) * s;
        const v = ((deterministicUnit(`p_y_${i}`) + 1) * 0.5) * s;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(155,140,122,0.24)' : 'rgba(255,252,246,0.25)';
        ctx.fillRect(u, v, 3 + (i % 3), 3);
      }
    })
  );

  const beam = register(
    makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#d6c6b2';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 8) {
        const shade = y % 16 === 0 ? 'rgba(84, 56, 36, 0.24)' : 'rgba(255, 240, 220, 0.14)';
        ctx.fillStyle = shade;
        ctx.fillRect(0, y, s, 4);
      }
      // Split grain end bevel
      ctx.fillStyle = 'rgba(60, 38, 22, 0.3)';
      ctx.fillRect(0, 0, 6, s);
      ctx.fillRect(s - 6, 0, 6, s);
    })
  );

  const roofTile = register(
    makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#ded4cc';
      ctx.fillRect(0, 0, s, s);
      for (let row = 0; row < 4; row += 1) {
        const y = row * (s / 4);
        ctx.fillStyle = 'rgba(72, 40, 30, 0.28)';
        ctx.fillRect(0, y, s, 5);
        const offset = row % 2 === 0 ? 0 : s / 4;
        for (let col = 0; col < 3; col += 1) {
          ctx.fillRect((col * s) / 2 + offset, y, 3, s / 4);
        }
      }
    })
  );

  const chimneyBrick = register(
    makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#d7cac2';
      ctx.fillRect(0, 0, s, s);
      // Smaller running-bond hearth bricks + ash mortar
      for (let row = 0; row < 4; row += 1) {
        const y = row * (s / 4);
        ctx.fillStyle = '#7e6c63';
        ctx.fillRect(0, y, s, 5);
        const offset = row % 2 === 1 ? s / 4 : 0;
        for (let col = 0; col < 3; col += 1) {
          ctx.fillRect((col * s) / 2 + offset, y, 4, s / 4);
        }
      }
      // Soot smudge
      ctx.fillStyle = 'rgba(42, 34, 30, 0.24)';
      ctx.fillRect(0, 0, s, s * 0.32);
    })
  );

  const cavity = register(
    makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#251c17';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 40; i += 1) {
        const u = ((deterministicUnit(`c_x_${i}`) + 1) * 0.5) * s;
        const v = ((deterministicUnit(`c_y_${i}`) + 1) * 0.5) * s;
        ctx.fillStyle = i % 5 === 0 ? 'rgba(130, 74, 42, 0.28)' : 'rgba(16, 12, 10, 0.45)';
        ctx.fillRect(u, v, 8 + (i % 6), 6 + (i % 4));
      }
    })
  );

  return {
    byKind: {
      masonry,
      plaster,
      beam,
      roof_tile: roofTile,
      chimney_brick: chimneyBrick,
    },
    cavity,
    dispose: () => {
      for (const tex of created) tex.dispose();
    },
  };
}

function getTargetBlockCellSize(kind: BlockKind): [number, number, number] {
  switch (kind) {
    case 'masonry':
      return [0.92, 0.62, 0.56];
    case 'plaster':
      return [0.95, 0.72, 0.38];
    case 'beam':
      return [0.9, 0.44, 0.44];
    case 'roof_tile':
      return [0.94, 0.3, 0.94];
    case 'chimney_brick':
      return [0.46, 0.34, 0.46];
  }
}

function computeSectionGridCounts(
  size: THREE.Vector3,
  kind: BlockKind
): [number, number, number] {
  const [cellX, cellY, cellZ] = getTargetBlockCellSize(kind);
  const rawX = Math.max(1, Math.round(size.x / cellX));
  const rawY = Math.max(1, Math.round(size.y / cellY));
  const rawZ = Math.max(1, Math.round(size.z / cellZ));

  // Keep per-section block count compact and deterministic for RTX 2050 targets
  const maxAxis = kind === 'chimney_brick' ? 3 : 4;
  const maxY = kind === 'roof_tile' ? 2 : kind === 'chimney_brick' ? 5 : 4;
  const nx = Math.min(maxAxis, rawX);
  const ny = Math.min(maxY, rawY);
  const nz = Math.min(maxAxis, rawZ);

  // Enforce at most 30 blocks per section by compressing the largest axis
  let cx = nx;
  let cy = ny;
  let cz = nz;
  while (cx * cy * cz > 30) {
    if (cx >= cz && cx >= cy && cx > 1) cx -= 1;
    else if (cz >= cy && cz > 1) cz -= 1;
    else if (cy > 1) cy -= 1;
    else break;
  }
  return [cx, cy, cz];
}

function makeBlockId(
  buildingId: string,
  sectionKey: string,
  ix: number,
  iy: number,
  iz: number
): string {
  return `${buildingId}:${sectionKey}:${ix}_${iy}_${iz}`;
}

/**
 * Generates a deterministic structural block manifest for a single BuildingStructure
 * without replacing its original authored GLB mesh or altering building health/registries.
 */
export function buildBuildingBlockState(
  building: BuildingStructure,
  sharedTextures?: Partial<Record<BlockKind, THREE.Texture | null>>
): BuildingBlockState {
  building.group.updateWorldMatrix(true, true);

  const blocks: StructuralBlockNode[] = [];
  const blockById = new Map<string, StructuralBlockNode>();
  const blocksBySection = new Map<string, StructuralBlockNode[]>();
  const sampledColors: Record<BlockKind, number> = { ...DEFAULT_KIND_COLORS };
  const sampledMaterials = new Map<BlockKind, THREE.MeshStandardMaterial>();
  const buildingRotY = building.group.rotation.y;

  const ensureSampledMaterial = (
    kind: BlockKind,
    sample: { colorHex: number; map: THREE.Texture | null; roughness: number; metalness: number }
  ) => {
    if (sampledMaterials.has(kind)) return;
    const profile = BLOCK_MATERIAL_PROFILES[kind];
    sampledColors[kind] = sample.colorHex;
    const proceduralMap = sharedTextures?.[kind] ?? null;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(sample.colorHex),
      map: proceduralMap ?? sample.map,
      roughness: Math.min(0.96, Math.max(profile.roughness - 0.06, sample.roughness)),
      metalness: Math.min(0.18, Math.max(0.01, Math.min(profile.metalness, sample.metalness))),
    });
    sampledMaterials.set(kind, mat);
  };

  const sectionGroundThresholdY = 0.65;

  for (const section of building.sections) {
    const kind = classifySectionKind(section);
    const sample = samplePrimaryMaterial(section);
    ensureSampledMaterial(kind, sample);

    section.mesh.updateWorldMatrix(true, true);
    _tmpBox.setFromObject(section.mesh);
    if (_tmpBox.isEmpty()) {
      section.mesh.getWorldPosition(_tmpCenter);
      _tmpHalf.copy(section.halfExtents);
      if (_tmpHalf.lengthSq() < 0.01) _tmpHalf.set(0.75, 0.75, 0.75);
      _tmpBox.setFromCenterAndSize(_tmpCenter, _tmpHalf.multiplyScalar(2));
    }

    _tmpBox.getSize(_tmpSize);
    _tmpSize.x = Math.max(0.45, _tmpSize.x);
    _tmpSize.y = Math.max(0.35, _tmpSize.y);
    _tmpSize.z = Math.max(0.45, _tmpSize.z);

    const [nx, ny, nz] = computeSectionGridCounts(_tmpSize, kind);
    const stepX = _tmpSize.x / nx;
    const stepY = _tmpSize.y / ny;
    const stepZ = _tmpSize.z / nz;
    const staggerAlongX = _tmpSize.x >= _tmpSize.z;

    const sectionNodes: StructuralBlockNode[] = [];
    const coordLookup = new Map<string, StructuralBlockNode>();

    for (let iy = 0; iy < ny; iy += 1) {
      for (let ix = 0; ix < nx; ix += 1) {
        for (let iz = 0; iz < nz; iz += 1) {
          const isCorner =
            (ix === 0 || ix === nx - 1) &&
            (iz === 0 || iz === nz - 1) &&
            nx >= 2 &&
            ny >= 2;
          const nodeKind: BlockKind = kind === 'plaster' && isCorner ? 'beam' : kind;
          const blockId = makeBlockId(building.id, section.key, ix, iy, iz);
          const profile = BLOCK_MATERIAL_PROFILES[nodeKind];

          // Deterministic running-bond stagger on odd masonry & chimney courses
          let staggerX = 0;
          let staggerZ = 0;
          if ((nodeKind === 'masonry' || nodeKind === 'chimney_brick') && iy % 2 === 1) {
            if (staggerAlongX && nx >= 2) {
              staggerX = Math.max(-stepX * 0.16, Math.min(stepX * 0.16, stepX * 0.18));
            } else if (!staggerAlongX && nz >= 2) {
              staggerZ = Math.max(-stepZ * 0.16, Math.min(stepZ * 0.16, stepZ * 0.18));
            }
          }

          // Subtle hand-laid medieval block dimension variation without altering intact silhouette
          const jx = 1 + deterministicUnit(`${blockId}:sx`) * 0.08;
          const jy = 1 + deterministicUnit(`${blockId}:sy`) * 0.06;
          const jz = 1 + deterministicUnit(`${blockId}:sz`) * 0.08;

          const baseWx = _tmpBox.min.x + (ix + 0.5) * stepX + staggerX;
          const baseWy = _tmpBox.min.y + (iy + 0.5) * stepY;
          const baseWz = _tmpBox.min.z + (iz + 0.5) * stepZ + staggerZ;

          let halfX: number;
          let halfY: number;
          let halfZ: number;
          if (nodeKind === 'plaster') {
            // Thin fractured plaster slab along the wall's narrower horizontal axis
            const thinX = _tmpSize.x < _tmpSize.z;
            halfX = thinX
              ? Math.min(0.14, Math.max(0.08, stepX * 0.22 * jx))
              : Math.max(0.16, stepX * 0.49 * jx);
            halfY = Math.max(0.14, stepY * 0.47 * jy);
            halfZ = thinX
              ? Math.max(0.16, stepZ * 0.49 * jz)
              : Math.min(0.14, Math.max(0.08, stepZ * 0.22 * jz));
          } else if (nodeKind === 'beam') {
            halfX = Math.max(0.12, stepX * 0.42 * jx);
            halfY = Math.max(0.1, stepY * 0.36 * jy);
            halfZ = Math.max(0.12, stepZ * 0.42 * jz);
          } else if (nodeKind === 'roof_tile') {
            halfX = Math.max(0.16, stepX * 0.48 * jx);
            halfY = Math.max(0.07, stepY * 0.28 * jy);
            halfZ = Math.max(0.16, stepZ * 0.48 * jz);
          } else if (nodeKind === 'chimney_brick') {
            halfX = Math.max(0.11, stepX * 0.44 * jx);
            halfY = Math.max(0.09, stepY * 0.42 * jy);
            halfZ = Math.max(0.11, stepZ * 0.44 * jz);
          } else {
            // Heavy rectangular masonry block
            halfX = Math.max(0.15, stepX * 0.47 * jx);
            halfY = Math.max(0.13, stepY * 0.46 * jy);
            halfZ = Math.max(0.15, stepZ * 0.47 * jz);
          }

          const wx = THREE.MathUtils.clamp(baseWx, _tmpBox.min.x + halfX, _tmpBox.max.x - halfX);
          const wy = THREE.MathUtils.clamp(baseWy, _tmpBox.min.y + halfY, _tmpBox.max.y - halfY);
          const wz = THREE.MathUtils.clamp(baseWz, _tmpBox.min.z + halfZ, _tmpBox.max.z - halfZ);

          const bottomY = wy - halfY;
          const groundAnchored =
            iy === 0 && nodeKind !== 'roof_tile' && bottomY <= sectionGroundThresholdY;

          const baseHp = profile.maxHealth;
          const node: StructuralBlockNode = {
            blockId,
            buildingId: building.id,
            sectionKey: section.key,
            kind: nodeKind,
            gridCoord: [ix, iy, iz],
            worldCenter: new THREE.Vector3(wx, wy, wz),
            halfExtents: new THREE.Vector3(halfX, halfY, halfZ),
            rotationY: buildingRotY,
            supportIds: [],
            neighborIds: [],
            health: baseHp,
            maxHealth: baseHp,
            detached: section.detached,
            groundAnchored,
            surfaceMaterial: profile.surfaceMaterial,
            colorHex: sampledColors[nodeKind] ?? sample.colorHex,
          };

          sectionNodes.push(node);
          blocks.push(node);
          blockById.set(blockId, node);
          coordLookup.set(`${ix}:${iy}:${iz}`, node);
        }
      }
    }

    // Wire intra-section neighbor & vertical support graph
    const dirs: ReadonlyArray<[number, number, number]> = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    for (const node of sectionNodes) {
      const [ix, iy, iz] = node.gridCoord;
      for (const [dx, dy, dz] of dirs) {
        const nbr = coordLookup.get(`${ix + dx}:${iy + dy}:${iz + dz}`);
        if (!nbr) continue;
        node.neighborIds.push(nbr.blockId);
        // Primary load path: block directly underneath
        if (dy === -1) {
          node.supportIds.push(nbr.blockId);
        }
      }
      // Roof tiles and upper beams accept lateral support from adjacent same-layer nodes
      if (node.supportIds.length === 0 && !node.groundAnchored && node.kind !== 'chimney_brick') {
        for (const nbrId of node.neighborIds) {
          const nbr = blockById.get(nbrId);
          if (nbr && nbr.gridCoord[1] <= node.gridCoord[1]) {
            node.supportIds.push(nbr.blockId);
          }
        }
      }
    }

    blocksBySection.set(section.key, sectionNodes);
  }

  // Ensure every BlockKind has a material ready for debris spawning
  for (const k of ALL_BLOCK_KINDS) {
    if (!sampledMaterials.has(k)) {
      const profile = BLOCK_MATERIAL_PROFILES[k];
      sampledMaterials.set(
        k,
        new THREE.MeshStandardMaterial({
          color: sampledColors[k],
          map: sharedTextures?.[k] ?? null,
          roughness: profile.roughness,
          metalness: profile.metalness,
        })
      );
    }
  }

  // Wire elevated sections (roofs, upper walls, gables, chimneys) to up to 2 nearest lower supports
  // so partial damage stays standing until supporting walls/beams actually fail, while chimney courses
  // collapse progressively bottom-up.
  const lowerWallAndBeamSections = building.sections.filter(
    (s) => s.key.startsWith('wall_') || s.key.includes('beam') || s.key.includes('post')
  );
  const roofAndUpperSections = building.sections.filter(
    (s) => s.key.startsWith('roof_') || s.key.startsWith('upper_') || s.key.startsWith('wall_')
  );

  for (const node of blocks) {
    if (node.groundAnchored) continue;
    const isChimneyBase = node.kind === 'chimney_brick' && node.gridCoord[1] === 0;
    const isElevated =
      node.kind === 'roof_tile' ||
      isChimneyBase ||
      node.sectionKey.startsWith('upper_') ||
      node.sectionKey.startsWith('gable_');
    if (!isElevated) continue;

    const supportPool = isChimneyBase ? roofAndUpperSections : lowerWallAndBeamSections;
    if (supportPool.length === 0) continue;

    const candidates: Array<{ node: StructuralBlockNode; distSq: number }> = [];
    for (const ls of supportPool) {
      if (ls.key === node.sectionKey) continue;
      const list = blocksBySection.get(ls.key);
      if (!list) continue;
      for (const c of list) {
        if (c.worldCenter.y >= node.worldCenter.y - 0.12) continue;
        const dx = c.worldCenter.x - node.worldCenter.x;
        const dz = c.worldCenter.z - node.worldCenter.z;
        const dy = node.worldCenter.y - c.worldCenter.y;
        const dSq = dx * dx + dz * dz + dy * dy * 0.45;
        if (dSq < 42) {
          candidates.push({ node: c, distSq: dSq });
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => a.distSq - b.distSq);
      const maxLinks = isChimneyBase ? 2 : 2;
      for (let i = 0; i < Math.min(maxLinks, candidates.length); i += 1) {
        const supId = candidates[i].node.blockId;
        if (!node.supportIds.includes(supId)) {
          node.supportIds.push(supId);
        }
      }
    } else if (node.supportIds.length === 0) {
      // Keep standalone decorative trim anchored until its parent section detaches
      node.groundAnchored = true;
    }
  }

  const cavityGroup = new THREE.Group();
  cavityGroup.name = `BlockCavities_${building.id}`;
  building.group.add(cavityGroup);

  return {
    buildingId: building.id,
    buildingName: building.name,
    modelName: building.modelName ?? building.id,
    maxHealth: building.maxHealth,
    sectionCount: building.sections.length,
    blocks,
    blockById,
    blocksBySection,
    detachedCount: blocks.reduce((acc, b) => acc + (b.detached ? 1 : 0), 0),
    sampledColors,
    sampledMaterials,
    cavityGroup,
    cavityMeshes: [],
  };
}

/**
 * Pure localized blast damage against blocks within `blastRadius` of `impactPoint`.
 * Respects per-material blastResistance and detaches only struck blocks up to
 * `maxDetachedPerHit`, leaving surrounding supported sections intact.
 */
export function damageBlocksAtPoint(
  state: BuildingBlockState,
  impactPoint: THREE.Vector3,
  blastRadius: number,
  maxDamage: number,
  maxDetachedPerHit = MAX_BLOCKS_PER_BLAST
): BlockDamageHitResult {
  const candidates: Array<{ node: StructuralBlockNode; dist: number }> = [];
  const effectiveRadius = Math.max(1.2, blastRadius);

  for (const node of state.blocks) {
    if (node.detached) continue;
    const dist = node.worldCenter.distanceTo(impactPoint);
    if (
      dist <=
      effectiveRadius + Math.max(node.halfExtents.x, node.halfExtents.y, node.halfExtents.z)
    ) {
      candidates.push({ node, dist });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);

  const hitBlocks: StructuralBlockNode[] = [];
  const detachedBlocks: StructuralBlockNode[] = [];
  let damagedOnlyCount = 0;

  for (const { node, dist } of candidates) {
    const profile = BLOCK_MATERIAL_PROFILES[node.kind];
    const falloff = THREE.MathUtils.clamp(1 - dist / (effectiveRadius + 0.85), 0.2, 1.0);
    const dmg = Math.max(1, (maxDamage * falloff) / profile.blastResistance);
    node.health = Math.max(0, node.health - dmg);
    hitBlocks.push(node);

    if (node.health <= 0 && detachedBlocks.length < maxDetachedPerHit) {
      node.detached = true;
      state.detachedCount += 1;
      detachedBlocks.push(node);
    } else if (!node.detached) {
      damagedOnlyCount += 1;
    }
  }

  return { hitBlocks, detachedBlocks, damagedOnlyCount };
}

/**
 * Runs a fast graph connectivity pass from all intact ground-anchored blocks to find
 * unsupported blocks left floating after a localized breach, queuing staggered gravity drops.
 * Upper chimney bricks and roof tiles cascade progressively after their lower supports fail.
 */
export function evaluateUnsupportedBlocks(
  state: BuildingBlockState,
  impactOrigin: THREE.Vector3,
  alreadyQueuedIds: Set<string>,
  maxCascade = MAX_CASCADE_PER_HIT
): PendingBlockCollapse[] {
  const supported = new Set<string>();
  const queue: StructuralBlockNode[] = [];

  for (const node of state.blocks) {
    if (node.detached) continue;
    if (node.groundAnchored) {
      supported.add(node.blockId);
      queue.push(node);
    }
  }

  const dependents = new Map<string, StructuralBlockNode[]>();
  for (const node of state.blocks) {
    if (node.detached) continue;
    for (const supId of node.supportIds) {
      const list = dependents.get(supId);
      if (list) list.push(node);
      else dependents.set(supId, [node]);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const deps = dependents.get(curr.blockId);
    if (!deps) continue;
    for (const dep of deps) {
      if (dep.detached || supported.has(dep.blockId)) continue;
      supported.add(dep.blockId);
      queue.push(dep);
    }
  }

  const unsupported: PendingBlockCollapse[] = [];
  for (const node of state.blocks) {
    if (node.detached || supported.has(node.blockId)) continue;
    if (alreadyQueuedIds.has(node.blockId)) continue;
    const dist = node.worldCenter.distanceTo(impactOrigin);
    const tier =
      node.kind === 'chimney_brick' ? 3 : node.kind === 'roof_tile' ? 2 : 1;
    const courseDelay = node.kind === 'chimney_brick' ? node.gridCoord[1] * 0.085 : 0;
    unsupported.push({
      buildingId: state.buildingId,
      blockId: node.blockId,
      delaySec:
        0.08 + Math.min(0.42, dist * 0.045) + (tier - 1) * 0.08 + courseDelay,
      impactOrigin: impactOrigin.clone(),
      tier,
    });
  }

  unsupported.sort((a, b) => a.delaySec - b.delaySec);
  return unsupported.slice(0, maxCascade);
}

/**
 * Marks all blocks belonging to a detached BuildingSection as detached so the
 * block support graph stays 100% synchronized with full section detachments.
 */
export function syncDetachedSectionBlocks(
  state: BuildingBlockState,
  sectionKey: string
): StructuralBlockNode[] {
  const sectionNodes = state.blocksBySection.get(sectionKey);
  if (!sectionNodes) return [];
  const newlyDetached: StructuralBlockNode[] = [];
  for (const node of sectionNodes) {
    if (!node.detached) {
      node.detached = true;
      node.health = 0;
      state.detachedCount += 1;
      newlyDetached.push(node);
    }
  }
  return newlyDetached;
}

export function resetBuildingBlockState(state: BuildingBlockState): void {
  for (const node of state.blocks) {
    node.health = node.maxHealth;
    node.detached = false;
  }
  state.detachedCount = 0;
  for (const m of state.cavityMeshes) {
    m.removeFromParent();
  }
  state.cavityMeshes = [];
}

/**
 * Runtime manager coordinating localized Minecraft/TNT-style block breaches,
 * cascading block collapses, shared procedural masonry textures, geometry/mesh pooling,
 * strict Rapier active-body caps, recessed breach cavities, and distance-based cleanup
 * across all 6 destructible houses.
 */
export class BlockFractureSystem {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private debris: DebrisManager;

  private states = new Map<string, BuildingBlockState>();
  private pendingCascades: PendingBlockCollapse[] = [];
  private activeBlockMeshes: THREE.Mesh[] = [];
  private blockMeshPool: THREE.Mesh[] = [];

  // Shared procedural exposed-surface textures (5 compact 128x128 maps + cavity soot)
  private sharedTextures = createSharedBlockTextures();

  // Shared material-specific block geometries (scaled per block halfExtents)
  private masonryGeo = new THREE.BoxGeometry(2, 2, 2);
  private plasterGeo = new THREE.BoxGeometry(2, 2, 1.15);
  private beamGeo = new THREE.BoxGeometry(2, 1.45, 1.45);
  private roofTileGeo = new THREE.BoxGeometry(2, 0.78, 2);
  private chimneyBrickGeo = new THREE.BoxGeometry(2, 1.38, 1.62);
  private cavityGeo = new THREE.BoxGeometry(1, 1, 1);

  private cavityMat: THREE.MeshStandardMaterial;

  private playerPosition = new THREE.Vector3(0, 0, 18.5);
  private cleanupTimer = 0;

  constructor(scene: THREE.Scene, physics: PhysicsWorld, debris: DebrisManager) {
    this.scene = scene;
    this.physics = physics;
    this.debris = debris;
    this.cavityMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.sharedTextures.cavity,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  public ensureBuildingRegistered(building: BuildingStructure): BuildingBlockState {
    let state = this.states.get(building.id);
    if (!state) {
      state = buildBuildingBlockState(building, this.sharedTextures.byKind);
      this.states.set(building.id, state);
    }
    return state;
  }

  public registerAllBuildings(buildings: BuildingStructure[]): void {
    for (const b of buildings) {
      this.ensureBuildingRegistered(b);
    }
  }

  public getBuildingState(buildingId: string): BuildingBlockState | undefined {
    return this.states.get(buildingId);
  }

  public applyLocalizedImpact(
    building: BuildingStructure,
    impactPoint: THREE.Vector3,
    blastRadius: number,
    damage: number,
    impulseForce: number,
    normal: THREE.Vector3 = _tmpNormal,
    maxDetachedPerHit = MAX_BLOCKS_PER_BLAST
  ): {
    detachedCount: number;
    cascadesQueued: number;
    visualsSpawned: number;
  } {
    const state = this.ensureBuildingRegistered(building);

    // Sync any sections already detached externally (e.g., Stage 2..5 coarse collapses)
    for (const sec of building.sections) {
      if (sec.detached) syncDetachedSectionBlocks(state, sec.key);
    }

    // Update progressive charring tint on per-building block materials
    const charFactor =
      building.damageStage === 0
        ? 1.0
        : building.damageStage === 1
          ? 0.86
          : building.damageStage === 2
            ? 0.74
            : building.damageStage === 3
              ? 0.56
              : building.damageStage === 4
                ? 0.38
                : 0.26;
    for (const [kind, mat] of state.sampledMaterials.entries()) {
      mat.color.setHex(state.sampledColors[kind]).multiplyScalar(charFactor);
    }

    const hit = damageBlocksAtPoint(
      state,
      impactPoint,
      blastRadius,
      damage,
      maxDetachedPerHit
    );

    let visualsSpawned = 0;
    for (const block of hit.detachedBlocks) {
      if (
        this.spawnBlockDebris(state, block, impactPoint, blastRadius, impulseForce, normal, false)
      ) {
        visualsSpawned += 1;
      }
      this.stampBreachCavity(state, building, block, normal);
    }

    // Queue staggered gravity-driven cascading collapse of unsupported blocks
    const queuedSet = new Set<string>();
    for (const pc of this.pendingCascades) {
      if (pc.buildingId === building.id) queuedSet.add(pc.blockId);
    }
    const unsupported = evaluateUnsupportedBlocks(state, impactPoint, queuedSet);
    for (const pc of unsupported) {
      this.pendingCascades.push(pc);
    }

    return {
      detachedCount: hit.detachedBlocks.length,
      cascadesQueued: unsupported.length,
      visualsSpawned,
    };
  }

  private pickGeometry(kind: BlockKind): THREE.BufferGeometry {
    switch (kind) {
      case 'plaster':
        return this.plasterGeo;
      case 'beam':
        return this.beamGeo;
      case 'roof_tile':
        return this.roofTileGeo;
      case 'chimney_brick':
        return this.chimneyBrickGeo;
      case 'masonry':
      default:
        return this.masonryGeo;
    }
  }

  private acquireBlockMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.MeshStandardMaterial
  ): THREE.Mesh {
    const recycled = this.blockMeshPool.pop();
    if (recycled) {
      recycled.geometry = geo;
      recycled.material = mat;
      recycled.visible = true;
      recycled.quaternion.identity();
      return recycled;
    }
    return new THREE.Mesh(geo, mat);
  }

  private releaseBlockMesh(mesh: THREE.Mesh): void {
    mesh.removeFromParent();
    mesh.userData.blockId = undefined;
    mesh.userData.buildingId = undefined;
    mesh.userData.blockKind = undefined;
    if (this.blockMeshPool.length < MAX_POOLED_BLOCK_VISUALS) {
      this.blockMeshPool.push(mesh);
    }
  }

  private stampBreachCavity(
    state: BuildingBlockState,
    building: BuildingStructure,
    block: StructuralBlockNode,
    normal: THREE.Vector3 = _tmpNormal
  ): void {
    const sec = building.sections.find((s) => s.key === block.sectionKey);
    if (!sec || sec.detached) return;
    if (state.cavityMeshes.length >= MAX_CAVITY_MARKS_PER_BUILDING) {
      const oldest = state.cavityMeshes.shift();
      oldest?.removeFromParent();
    }

    const mesh = new THREE.Mesh(this.cavityGeo, this.cavityMat);
    mesh.scale.set(
      Math.max(0.24, block.halfExtents.x * 1.82),
      Math.max(0.22, block.halfExtents.y * 1.82),
      Math.max(0.24, block.halfExtents.z * 1.82)
    );
    const localPos = building.group.worldToLocal(block.worldCenter.clone());
    mesh.position.copy(localPos);
    // Slightly recess into the struck surface in building-local space so rotated buildings align accurately
    if (normal.lengthSq() > 0.001) {
      const invWorldQuat = building.group.getWorldQuaternion(new THREE.Quaternion()).invert();
      const localNormal = normal.clone().applyQuaternion(invWorldQuat).normalize();
      mesh.position.addScaledVector(localNormal, -0.05);
    }
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    state.cavityGroup.add(mesh);
    state.cavityMeshes.push(mesh);
  }

  private evictOldestBlockVisual(): void {
    const oldest = this.activeBlockMeshes.shift();
    if (oldest) this.releaseBlockMesh(oldest);
  }

  private spawnBlockDebris(
    state: BuildingBlockState,
    block: StructuralBlockNode,
    impactOrigin: THREE.Vector3,
    blastRadius: number,
    impulseForce: number,
    normal: THREE.Vector3,
    gravityDropOnly: boolean
  ): boolean {
    const budgetLimit = Math.min(
      GAME_CONFIG.destruction.maxActiveDebris - 1,
      MAX_DYNAMIC_BLOCK_BUDGET + 14
    );
    if (this.debris.activeDebrisCount >= budgetLimit) {
      return false;
    }

    while (this.activeBlockMeshes.length >= MAX_ACTIVE_BLOCK_VISUALS) {
      this.evictOldestBlockVisual();
    }

    const profile = BLOCK_MATERIAL_PROFILES[block.kind];
    const geo = this.pickGeometry(block.kind);
    const mat =
      state.sampledMaterials.get(block.kind) ?? state.sampledMaterials.get('masonry')!;
    const mesh = this.acquireBlockMesh(geo, mat);
    mesh.position.copy(block.worldCenter);
    mesh.rotation.set(0, block.rotationY, 0);
    // Normalize box scale against geometry base extents so visual matches Rapier halfExtents
    const geoParams = (geo as THREE.BoxGeometry).parameters;
    mesh.scale.set(
      block.halfExtents.x / (geoParams.width * 0.5),
      block.halfExtents.y / (geoParams.height * 0.5),
      block.halfExtents.z / (geoParams.depth * 0.5)
    );
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.blockId = block.blockId;
    mesh.userData.buildingId = block.buildingId;
    mesh.userData.blockKind = block.kind;
    this.scene.add(mesh);

    // Blend actual outward impact direction with surface normal so blocks scatter believably
    _tmpOutDir.subVectors(block.worldCenter, impactOrigin);
    if (_tmpOutDir.lengthSq() > 0.0001) {
      _tmpOutDir.normalize();
      _tmpBlastDir.copy(_tmpOutDir).multiplyScalar(0.68).addScaledVector(normal, 0.32);
      if (_tmpBlastDir.lengthSq() > 0.0001) _tmpBlastDir.normalize();
      else _tmpBlastDir.copy(normal);
    } else {
      _tmpBlastDir.copy(normal);
    }

    const clampedImpulse = Math.min(MAX_BLOCK_IMPULSE_FORCE, Math.max(0, impulseForce));
    const materialImpulse = clampedImpulse * profile.impulseScale;

    const spawned = this.debris.spawnDynamicDebris(
      mesh,
      block.halfExtents,
      impactOrigin,
      gravityDropOnly ? 1.4 : 3.8 + Math.min(5.5, materialImpulse * 0.25),
      block.surfaceMaterial,
      gravityDropOnly ? _tmpNormal : _tmpBlastDir,
      {
        blastRadius,
        impulseForce: gravityDropOnly ? 1.5 : materialImpulse * 0.72,
        gravityDropOnly,
        persistAsRubble: true,
        noSelfCollision: true,
      }
    );

    if (!spawned) {
      this.releaseBlockMesh(mesh);
      return false;
    }

    this.activeBlockMeshes.push(mesh);
    return true;
  }

  public setPlayerPosition(pos: THREE.Vector3): void {
    this.playerPosition.copy(pos);
  }

  public update(delta: number, buildings: BuildingStructure[]): void {
    // 1. Advance staggered gravity-driven cascading block collapses (budgeted)
    let triggered = 0;
    for (let i = this.pendingCascades.length - 1; i >= 0; i -= 1) {
      const pc = this.pendingCascades[i];
      pc.delaySec -= delta;
      if (pc.delaySec > 0 || triggered >= 2) continue;

      this.pendingCascades.splice(i, 1);
      const state = this.states.get(pc.buildingId);
      const building = buildings.find((b) => b.id === pc.buildingId);
      const node = state?.blockById.get(pc.blockId);
      if (!state || !building || !node || node.detached) continue;

      triggered += 1;
      node.detached = true;
      node.health = 0;
      state.detachedCount += 1;

      this.spawnBlockDebris(state, node, pc.impactOrigin, 4.0, 2.0, _tmpNormal, true);
      this.stampBreachCavity(state, building, node, _tmpNormal);
    }

    // 2. Periodic distance-based cleanup of orphaned/far block visuals (returns meshes to pool)
    this.cleanupTimer += delta;
    if (this.cleanupTimer >= 1.5) {
      this.cleanupTimer = 0;
      const maxDistSq = BLOCK_CLEANUP_DISTANCE * BLOCK_CLEANUP_DISTANCE;
      for (let i = this.activeBlockMeshes.length - 1; i >= 0; i -= 1) {
        const mesh = this.activeBlockMeshes[i];
        if (!mesh.parent) {
          this.activeBlockMeshes.splice(i, 1);
          this.releaseBlockMesh(mesh);
          continue;
        }
        if (mesh.position.distanceToSquared(this.playerPosition) > maxDistSq) {
          this.activeBlockMeshes.splice(i, 1);
          this.releaseBlockMesh(mesh);
        }
      }
    }
  }

  public getStats(): BlockSystemStats {
    let totalBlocks = 0;
    let detachedBlocks = 0;
    for (const st of this.states.values()) {
      totalBlocks += st.blocks.length;
      detachedBlocks += st.detachedCount;
    }
    const physStats = this.physics.getStats();
    return {
      trackedBuildings: this.states.size,
      totalBlocks,
      detachedBlocks,
      pendingCascades: this.pendingCascades.length,
      activeBlockVisuals: this.activeBlockMeshes.length,
      maxBlockVisuals: MAX_ACTIVE_BLOCK_VISUALS,
      pooledBlockVisuals: this.blockMeshPool.length,
      rigidBodies: physStats.rigidBodies,
    };
  }

  public reset(): void {
    this.pendingCascades = [];
    for (const mesh of this.activeBlockMeshes) {
      this.releaseBlockMesh(mesh);
    }
    this.activeBlockMeshes = [];
    for (const state of this.states.values()) {
      resetBuildingBlockState(state);
    }
  }

  public dispose(): void {
    this.pendingCascades = [];
    for (const mesh of this.activeBlockMeshes) {
      mesh.removeFromParent();
    }
    this.activeBlockMeshes = [];
    this.blockMeshPool = [];
    for (const state of this.states.values()) {
      state.cavityGroup.removeFromParent();
      for (const mat of state.sampledMaterials.values()) {
        mat.dispose();
      }
      state.sampledMaterials.clear();
    }
    this.states.clear();
    this.masonryGeo.dispose();
    this.plasterGeo.dispose();
    this.beamGeo.dispose();
    this.roofTileGeo.dispose();
    this.chimneyBrickGeo.dispose();
    this.cavityGeo.dispose();
    this.cavityMat.dispose();
    this.sharedTextures.dispose();
  }
}
