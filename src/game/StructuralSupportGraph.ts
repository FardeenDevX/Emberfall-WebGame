import type { BuildingStructure, BuildingSection } from './VillageBuildings';

export const PROTOTYPE_DESTRUCTION_BUILDING_ID = 'house-1';

export interface SupportDependencyRule {
  /** Section key that depends on supporting sections below/adjacent to it. */
  sectionKey: string;
  /** Parent section keys that provide structural support. */
  supportedBy: readonly string[];
  /**
   * Minimum number of intact parents required to remain upright.
   * Defaults to 1 (collapses once all parents detach).
   */
  minRequiredSupports?: number;
  /** Base stagger delay (seconds) before gravity-driven detachment triggers. */
  collapseDelaySec: number;
  /** Vertical tier for ordering cascades and tuning tip impulse (1=upper wall, 2=roof, 3=tile/chimney). */
  tier: 1 | 2 | 3;
}

export interface PendingStructuralCollapse {
  buildingId: string;
  sectionKey: string;
  delaySec: number;
  tier: 1 | 2 | 3;
  sourceImpactPoint: { x: number; y: number; z: number };
  creakDustEmitted: boolean;
}

/**
 * Authored structural support graph for House_1 (Bakery Cottage, 13 destructible GLB sections + plinth).
 *
 * Load path:
 *   plinth (permanent)
 *     ├─ wall_front ──► upper_front ──┐
 *     ├─ wall_left  ──► upper_left  ──┼─► roof_front ──► roof_tile_front
 *     ├─ wall_right ──► upper_right ──┤
 *     └─ wall_back  ──► upper_back  ──┴─► roof_back  ──► roof_tile_back
 *                                     └─► chimney (rear-left, braced by wall_back, upper_back, roof_back)
 */
export const HOUSE_1_SUPPORT_GRAPH: readonly SupportDependencyRule[] = [
  { sectionKey: 'upper_front', supportedBy: ['wall_front'], minRequiredSupports: 1, collapseDelaySec: 0.14, tier: 1 },
  { sectionKey: 'upper_back', supportedBy: ['wall_back'], minRequiredSupports: 1, collapseDelaySec: 0.16, tier: 1 },
  { sectionKey: 'upper_left', supportedBy: ['wall_left'], minRequiredSupports: 1, collapseDelaySec: 0.15, tier: 1 },
  { sectionKey: 'upper_right', supportedBy: ['wall_right'], minRequiredSupports: 1, collapseDelaySec: 0.15, tier: 1 },

  {
    sectionKey: 'roof_front',
    supportedBy: ['upper_front', 'upper_left', 'upper_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.28,
    tier: 2,
  },
  {
    sectionKey: 'roof_back',
    supportedBy: ['upper_back', 'upper_left', 'upper_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.30,
    tier: 2,
  },

  { sectionKey: 'roof_tile_front', supportedBy: ['roof_front'], minRequiredSupports: 1, collapseDelaySec: 0.08, tier: 3 },
  { sectionKey: 'roof_tile_back', supportedBy: ['roof_back'], minRequiredSupports: 1, collapseDelaySec: 0.08, tier: 3 },

  // Chimney sits at local (-0.73, 12.33, -3.02), braced by rear wall/upper/roof
  {
    sectionKey: 'chimney',
    supportedBy: ['wall_back', 'upper_back', 'roof_back'],
    minRequiredSupports: 1,
    collapseDelaySec: 0.24,
    tier: 3,
  },
];

/**
 * Authored structural support graph for Blacksmith Forge (house-2, Blacksmith.glb,
 * 9 destructible GLB sections + plinth). Single-story reinforced workshop (no upper_* panels).
 *
 * Load path (verified from Blacksmith.glb bounding boxes):
 *   plinth (permanent)
 *     ├─ wall_front, wall_left, wall_right ──► roof_front ──► roof_tile_front (front-left awning)
 *     └─ wall_back,  wall_left, wall_right ──► roof_back  ──► roof_tile_back  (rear-right pitch)
 *                                          └─► chimney (loc (1.08, 7.51, -2.58): wall_back, wall_right, roof_back)
 */
export const BLACKSMITH_SUPPORT_GRAPH: readonly SupportDependencyRule[] = [
  {
    sectionKey: 'roof_front',
    supportedBy: ['wall_front', 'wall_left', 'wall_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.26,
    tier: 2,
  },
  {
    sectionKey: 'roof_back',
    supportedBy: ['wall_back', 'wall_left', 'wall_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.29,
    tier: 2,
  },

  { sectionKey: 'roof_tile_front', supportedBy: ['roof_front'], minRequiredSupports: 1, collapseDelaySec: 0.09, tier: 3 },
  { sectionKey: 'roof_tile_back', supportedBy: ['roof_back'], minRequiredSupports: 1, collapseDelaySec: 0.09, tier: 3 },

  // Forge masonry chimney is offset toward rear-right (+1.08, 7.51, -2.58)
  {
    sectionKey: 'chimney',
    supportedBy: ['wall_back', 'wall_right', 'roof_back'],
    minRequiredSupports: 1,
    collapseDelaySec: 0.28,
    tier: 3,
  },
];

/**
 * Authored structural support graph for Alderman Manor (house-3, House_2.glb,
 * 13 destructible GLB sections + plinth). Two-story stone-base manor with right-wing chimney.
 *
 * Load path (verified from House_2.glb bounding boxes):
 *   plinth (permanent)
 *     ├─ wall_front (stone) ──► upper_front ──┐
 *     ├─ wall_left  (stone) ──► upper_left  ──┼─► roof_front ──► roof_tile_front
 *     ├─ wall_right (stone, full height) ──► upper_right ──┤
 *     └─ wall_back  (stone) ──► upper_back  ──┴─► roof_back  ──► roof_tile_back
 *                                             └─► chimney (loc (+3.22, 10.02, 0.00): right wing!)
 */
export const HOUSE_2_SUPPORT_GRAPH: readonly SupportDependencyRule[] = [
  { sectionKey: 'upper_front', supportedBy: ['wall_front'], minRequiredSupports: 1, collapseDelaySec: 0.17, tier: 1 },
  { sectionKey: 'upper_back', supportedBy: ['wall_back'], minRequiredSupports: 1, collapseDelaySec: 0.18, tier: 1 },
  { sectionKey: 'upper_left', supportedBy: ['wall_left'], minRequiredSupports: 1, collapseDelaySec: 0.16, tier: 1 },
  { sectionKey: 'upper_right', supportedBy: ['wall_right'], minRequiredSupports: 1, collapseDelaySec: 0.20, tier: 1 },

  {
    sectionKey: 'roof_front',
    supportedBy: ['upper_front', 'upper_left', 'upper_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.32,
    tier: 2,
  },
  {
    sectionKey: 'roof_back',
    supportedBy: ['upper_back', 'upper_left', 'upper_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.34,
    tier: 2,
  },

  { sectionKey: 'roof_tile_front', supportedBy: ['roof_front'], minRequiredSupports: 1, collapseDelaySec: 0.08, tier: 3 },
  { sectionKey: 'roof_tile_back', supportedBy: ['roof_back'], minRequiredSupports: 1, collapseDelaySec: 0.08, tier: 3 },

  // Alderman Manor chimney sits flush on the right gable (+3.22, 10.02, 0.00), not the rear wall
  {
    sectionKey: 'chimney',
    supportedBy: ['wall_right', 'upper_right', 'roof_front', 'roof_back'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.26,
    tier: 3,
  },
];

/**
 * Authored structural support graph for Weaver House (house-4, House_3.glb,
 * 8 destructible GLB sections + plinth). Tall-gable single-story cottage (no upper_*, no chimney).
 *
 * Load path (verified from House_3.glb bounding boxes):
 *   plinth (permanent)
 *     ├─ wall_front, wall_left, wall_right ──► roof_front ──► roof_tile_front (z=+3.14)
 *     └─ wall_back,  wall_left, wall_right ──► roof_back  ──► roof_tile_back  (z=-3.18)
 */
export const HOUSE_3_SUPPORT_GRAPH: readonly SupportDependencyRule[] = [
  {
    sectionKey: 'roof_front',
    supportedBy: ['wall_front', 'wall_left', 'wall_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.24,
    tier: 2,
  },
  {
    sectionKey: 'roof_back',
    supportedBy: ['wall_back', 'wall_left', 'wall_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.26,
    tier: 2,
  },

  { sectionKey: 'roof_tile_front', supportedBy: ['roof_front'], minRequiredSupports: 1, collapseDelaySec: 0.07, tier: 3 },
  { sectionKey: 'roof_tile_back', supportedBy: ['roof_back'], minRequiredSupports: 1, collapseDelaySec: 0.07, tier: 3 },
];

/**
 * Authored structural support graph for Tavern Hall (house-5, Inn.glb,
 * 12 destructible GLB sections + plinth). Grand two-story stone & oak hall (no chimney).
 *
 * Load path (verified from Inn.glb bounding boxes):
 *   plinth (permanent)
 *     ├─ wall_front (stone) ──► upper_front (oak) ──┐
 *     ├─ wall_left  (stone) ──► upper_left  (oak) ──┼─► roof_front ──► roof_tile_front
 *     ├─ wall_right (stone) ──► upper_right (oak) ──┤
 *     └─ wall_back  (stone) ──► upper_back  (oak) ──┴─► roof_back  ──► roof_tile_back
 */
export const INN_SUPPORT_GRAPH: readonly SupportDependencyRule[] = [
  { sectionKey: 'upper_front', supportedBy: ['wall_front'], minRequiredSupports: 1, collapseDelaySec: 0.19, tier: 1 },
  { sectionKey: 'upper_back', supportedBy: ['wall_back'], minRequiredSupports: 1, collapseDelaySec: 0.20, tier: 1 },
  { sectionKey: 'upper_left', supportedBy: ['wall_left'], minRequiredSupports: 1, collapseDelaySec: 0.18, tier: 1 },
  { sectionKey: 'upper_right', supportedBy: ['wall_right'], minRequiredSupports: 1, collapseDelaySec: 0.18, tier: 1 },

  // Heavy wide timber hall slopes require at least two intact upper framing supports
  {
    sectionKey: 'roof_front',
    supportedBy: ['upper_front', 'upper_left', 'upper_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.36,
    tier: 2,
  },
  {
    sectionKey: 'roof_back',
    supportedBy: ['upper_back', 'upper_left', 'upper_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.38,
    tier: 2,
  },

  { sectionKey: 'roof_tile_front', supportedBy: ['roof_front'], minRequiredSupports: 1, collapseDelaySec: 0.09, tier: 3 },
  { sectionKey: 'roof_tile_back', supportedBy: ['roof_back'], minRequiredSupports: 1, collapseDelaySec: 0.09, tier: 3 },
];

/**
 * Authored structural support graph for Herbalist Hut (house-6, House_4.glb,
 * 8 destructible GLB sections + plinth). Compact lightweight 1-story timber hut (no upper_*, no chimney).
 *
 * Load path (verified from House_4.glb bounding boxes):
 *   plinth (permanent)
 *     ├─ wall_front, wall_left, wall_right ──► roof_front ──► roof_tile_front (eave trim)
 *     └─ wall_back,  wall_left, wall_right ──► roof_back  ──► roof_tile_back  (eave trim)
 */
export const HOUSE_4_SUPPORT_GRAPH: readonly SupportDependencyRule[] = [
  {
    sectionKey: 'roof_front',
    supportedBy: ['wall_front', 'wall_left', 'wall_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.18,
    tier: 2,
  },
  {
    sectionKey: 'roof_back',
    supportedBy: ['wall_back', 'wall_left', 'wall_right'],
    minRequiredSupports: 2,
    collapseDelaySec: 0.20,
    tier: 2,
  },

  { sectionKey: 'roof_tile_front', supportedBy: ['roof_front'], minRequiredSupports: 1, collapseDelaySec: 0.06, tier: 3 },
  { sectionKey: 'roof_tile_back', supportedBy: ['roof_back'], minRequiredSupports: 1, collapseDelaySec: 0.06, tier: 3 },
];

const SUPPORT_GRAPHS_BY_BUILDING_ID: Readonly<Record<string, readonly SupportDependencyRule[]>> = {
  'house-1': HOUSE_1_SUPPORT_GRAPH,
  'house-2': BLACKSMITH_SUPPORT_GRAPH,
  'house-3': HOUSE_2_SUPPORT_GRAPH,
  'house-4': HOUSE_3_SUPPORT_GRAPH,
  'house-5': INN_SUPPORT_GRAPH,
  'house-6': HOUSE_4_SUPPORT_GRAPH,
};

export function getStructuralSupportGraphBuildingIds(): string[] {
  return Object.keys(SUPPORT_GRAPHS_BY_BUILDING_ID);
}

export function getStructuralSupportGraph(
  buildingId: string
): readonly SupportDependencyRule[] | null {
  return SUPPORT_GRAPHS_BY_BUILDING_ID[buildingId] ?? null;
}

export function isStructuralDestructionBuilding(buildingId: string): boolean {
  return buildingId in SUPPORT_GRAPHS_BY_BUILDING_ID;
}

/** Backwards-compatible alias kept for existing V2 prototype tests. */
export function isPrototypeStructuralDestructionBuilding(buildingId: string): boolean {
  return isStructuralDestructionBuilding(buildingId);
}

/**
 * Evaluates a building's structural support graph and returns newly unsupported
 * sections that should detach in a staggered, gravity-driven collapse cascade.
 * Excludes sections already detached or already queued.
 */
export function evaluateUnsupportedSections(
  building: BuildingStructure,
  impactPoint: { x: number; y: number; z: number },
  alreadyQueuedKeys: ReadonlySet<string>
): PendingStructuralCollapse[] {
  const graph = getStructuralSupportGraph(building.id);
  if (!graph) return [];

  const sectionByKey = new Map<string, BuildingSection>();
  for (const s of building.sections) {
    sectionByKey.set(s.key, s);
  }

  const triggered: PendingStructuralCollapse[] = [];
  const willDetach = new Set<string>(alreadyQueuedKeys);

  // Iterate until fixed point so cascading dependencies (e.g. wall -> upper -> roof -> tile)
  // queue cleanly with progressively longer delays.
  let changed = true;
  let pass = 0;
  while (changed && pass < 4) {
    changed = false;
    pass += 1;

    for (const rule of graph) {
      const target = sectionByKey.get(rule.sectionKey);
      if (!target || target.detached || willDetach.has(rule.sectionKey)) continue;

      let presentParents = 0;
      let intactParents = 0;
      for (const parentKey of rule.supportedBy) {
        const parent = sectionByKey.get(parentKey);
        if (!parent) continue;
        presentParents += 1;
        if (!parent.detached && !willDetach.has(parentKey)) {
          intactParents += 1;
        }
      }

      if (presentParents === 0) continue;

      const minRequired = Math.min(presentParents, rule.minRequiredSupports ?? 1);
      if (intactParents < minRequired) {
        const cascadeOffset = (pass - 1) * 0.14;
        const delaySec = Number((rule.collapseDelaySec + cascadeOffset).toFixed(3));
        triggered.push({
          buildingId: building.id,
          sectionKey: rule.sectionKey,
          delaySec,
          tier: rule.tier,
          sourceImpactPoint: { x: impactPoint.x, y: impactPoint.y, z: impactPoint.z },
          creakDustEmitted: false,
        });
        willDetach.add(rule.sectionKey);
        changed = true;
      }
    }
  }

  return triggered;
}
