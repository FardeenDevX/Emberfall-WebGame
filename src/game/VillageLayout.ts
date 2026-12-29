export interface HouseLayoutSpec {
  id: string;
  name: string;
  modelName: string;
  style: 'cottage_porch' | 'two_story_manor' | 'workshop_leanto';
  x: number;
  z: number;
  rotY: number;
  slateRoof?: boolean;
  hasForge?: boolean;
  keepoutRadius: number;
}

export interface LandmarkLayoutSpec {
  id: string;
  modelName: 'Bell_Tower' | 'Mill' | 'Sawmill' | 'Stable' | 'Gazebo';
  label: string;
  x: number;
  z: number;
  rotY: number;
  keepoutRadius: number;
  shadowScale: number;
}

export interface StaticMegaColliderSpec {
  localPos: readonly [number, number, number];
  halfExtents: readonly [number, number, number];
}

export interface StaticMegaBuildingSpec {
  id: string;
  label: string;
  district: string;
  prototypePath: string;
  status: 'active' | 'blocked_missing_asset';
  x: number;
  z: number;
  rotY: number;
  keepoutRadius: number;
  shadowScale: number;
  destructible: false;
  colliders: ReadonlyArray<StaticMegaColliderSpec>;
  missingAssets?: ReadonlyArray<string>;
}

export interface GateLayoutSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  rotY: number;
  clearWidth: number;
  clearHeight: number;
  initiallyOpen: boolean;
}

/**
 * Single source of truth for K3.5 expanded world geometry & district placements.
 * Ground plane: 220 x 220m (+/-110m). Playable walled perimeter: +/-92m (184 x 184m = 33,856 m^2,
 * ~2.7x larger than the original K2/K3 112 x 112m playable area).
 */
export const WORLD_LAYOUT = {
  groundSize: 220,
  groundHalfSize: 110,
  flatPlateauRadius: 58,
  playableHalfBound: 92,
  plazaCenter: { x: 0, z: 0 },
  plazaRadius: 14.0,
  spawnPosition: { x: 0, y: 0.95, z: 18.5 },
  wellPosition: { x: 0, z: 0 },
  plazaBonfire: { x: 5.2, z: 2.2 },
  tavernBonfire: { x: -14.8, z: -7.8 },
  tavernCauldron: { x: -16.2, z: -6.4 },
  herbalistCauldron: { x: 31.8, z: -2.2 },
  sawmillSaw: { x: 39.0, z: -13.0, rotY: 0.35 },
  merchantCart: { x: 6.2, z: 21.5, rotY: -0.42 },
  stableCart: { x: 36.2, z: 28.0, rotY: 0.38 },
  millCart: { x: 8.6, z: -34.2, rotY: 0.45 },
} as const;

/**
 * Six destructible medieval houses spread across Zone A (Tavern on Plaza),
 * Zone B (Residential District), and Zone C (Blacksmith in Industrial District).
 * Minimum center-to-center spacing between any two major structures is >= 18 m.
 */
export const HOUSE_BLUEPRINTS: ReadonlyArray<HouseLayoutSpec> = [
  {
    id: 'house-1',
    name: 'Bakery Cottage',
    modelName: 'House_1',
    style: 'cottage_porch',
    x: -22.0,
    z: 18.0,
    rotY: 0.35,
    keepoutRadius: 6.4,
  },
  {
    id: 'house-2',
    name: 'Blacksmith Forge',
    modelName: 'Blacksmith',
    style: 'workshop_leanto',
    x: 22.0,
    z: -22.0,
    rotY: -0.25,
    slateRoof: true,
    hasForge: true,
    keepoutRadius: 6.6,
  },
  {
    id: 'house-3',
    name: 'Alderman Manor',
    modelName: 'House_2',
    style: 'two_story_manor',
    x: -40.0,
    z: 22.0,
    rotY: 0.45,
    slateRoof: true,
    keepoutRadius: 7.2,
  },
  {
    id: 'house-4',
    name: 'Weaver House',
    modelName: 'House_3',
    style: 'cottage_porch',
    x: 24.0,
    z: 14.0,
    rotY: -0.35,
    keepoutRadius: 6.4,
  },
  {
    id: 'house-5',
    name: 'Tavern Hall',
    modelName: 'Inn',
    style: 'two_story_manor',
    x: -20.5,
    z: -4.0,
    rotY: Math.PI * 0.5,
    keepoutRadius: 7.4,
  },
  {
    id: 'house-6',
    name: 'Herbalist Hut',
    modelName: 'House_4',
    style: 'workshop_leanto',
    x: 38.0,
    z: -2.0,
    rotY: -Math.PI * 0.5,
    slateRoof: true,
    hasForge: false,
    keepoutRadius: 5.8,
  },
];

export const LANDMARK_PLACEMENTS: ReadonlyArray<LandmarkLayoutSpec> = [
  {
    id: 'landmark-bell-tower',
    modelName: 'Bell_Tower',
    label: 'Bell Tower',
    x: -14.0,
    z: -28.0,
    rotY: 0.28,
    keepoutRadius: 5.2,
    shadowScale: 9.8,
  },
  {
    id: 'landmark-mill',
    modelName: 'Mill',
    label: 'Windmill',
    x: 12.0,
    z: -42.0,
    rotY: -0.22,
    keepoutRadius: 5.8,
    shadowScale: 10.8,
  },
  {
    id: 'landmark-sawmill',
    modelName: 'Sawmill',
    label: 'Sawmill',
    x: 44.0,
    z: -22.0,
    rotY: -Math.PI * 0.35,
    keepoutRadius: 6.8,
    shadowScale: 12.8,
  },
  {
    id: 'landmark-stable',
    modelName: 'Stable',
    label: 'Village Stable',
    x: 46.0,
    z: 28.0,
    rotY: -Math.PI * 0.45,
    keepoutRadius: 7.6,
    shadowScale: 13.8,
  },
  {
    id: 'landmark-gazebo',
    modelName: 'Gazebo',
    label: 'Village Gazebo',
    x: 12.0,
    z: 22.0,
    rotY: -0.45,
    keepoutRadius: 3.4,
    shadowScale: 6.2,
  },
];

/**
 * Phase A modular MegaKit static buildings (non-destructible, separate from the
 * 6 destructible core houses and 5 legacy monolithic landmarks).
 * Southway Cottage is registered as metadata only because Roof_RoundTiles_6x6.gltf
 * (+ .bin) is missing from the uploaded asset pack and must not be fabricated.
 */
export const STATIC_MEGA_BUILDINGS: ReadonlyArray<StaticMegaBuildingSpec> = [
  {
    id: 'static-merchant-01',
    label: 'Merchant Guild House',
    district: 'Northwest Trade Quarter',
    prototypePath: 'dev-assets/medieval-village-megakit-standard/_audit/merchant-prototype/index.html',
    status: 'active',
    x: -38.0,
    z: -22.0,
    rotY: 0.35,
    keepoutRadius: 7.4,
    shadowScale: 14.5,
    destructible: false,
    colliders: [
      // Main two-storey hall body
      { localPos: [0.0, 4.5, 0.0], halfExtents: [4.1, 4.5, 4.1] },
      // Projecting south (+Z) balcony deck
      { localPos: [1.0, 3.05, 5.0], halfExtents: [4.0, 0.15, 1.0] },
      // Exterior east (+X) wooden staircase
      { localPos: [5.0, 1.8, 0.0], halfExtents: [1.0, 1.8, 3.1] },
    ],
  },
  {
    id: 'static-cottage-01',
    label: 'Southway Cottage',
    district: 'Grand South Avenue',
    prototypePath: 'dev-assets/medieval-village-megakit-standard/_audit/prototype/index.html',
    status: 'blocked_missing_asset',
    x: -12.0,
    z: 36.0,
    rotY: -Math.PI / 2,
    keepoutRadius: 5.6,
    shadowScale: 10.2,
    destructible: false,
    colliders: [{ localPos: [0.0, 2.2, 0.0], halfExtents: [3.2, 2.2, 3.2] }],
    missingAssets: ['Roof_RoundTiles_6x6.gltf', 'Roof_RoundTiles_6x6.bin'],
  },
];

export const VILLAGE_GATE_SPECS: ReadonlyArray<GateLayoutSpec> = [
  {
    id: 'gate-south',
    label: 'South Village Gate',
    x: 0,
    z: 14.5,
    rotY: 0,
    clearWidth: 3.0,
    clearHeight: 3.0,
    initiallyOpen: true,
  },
  {
    id: 'gate-north',
    label: 'North Millward Gate',
    x: 0,
    z: -14.5,
    rotY: 0,
    clearWidth: 3.0,
    clearHeight: 3.0,
    initiallyOpen: false,
  },
  {
    id: 'gate-west',
    label: 'West Tavern Gate',
    x: -14.5,
    z: 0,
    rotY: Math.PI / 2,
    clearWidth: 3.0,
    clearHeight: 3.0,
    initiallyOpen: false,
  },
  {
    id: 'gate-east',
    label: 'East Stable Gate',
    x: 14.5,
    z: 0,
    rotY: Math.PI / 2,
    clearWidth: 3.0,
    clearHeight: 3.0,
    initiallyOpen: false,
  },
];

export const STALL_LOCATIONS: ReadonlyArray<[number, number, number, boolean]> = [
  [-6.8, -8.2, 0.52, false],
  [6.8, -8.2, -0.52, true],
  [-6.8, 8.2, -0.52, true],
  [6.8, 8.2, 0.52, false],
];

export const BANNER_PLACEMENTS: ReadonlyArray<{ x: number; z: number; rotY: number; color: number }> = [
  { x: -3.2, z: 14.5, rotY: 0, color: 0x991b1b },
  { x: 3.2, z: 14.5, rotY: 0, color: 0xb45309 },
  { x: -3.2, z: -14.5, rotY: Math.PI, color: 0x1e3a8a },
  { x: 3.2, z: -14.5, rotY: Math.PI, color: 0x991b1b },
  { x: 18.0, z: -16.5, rotY: -0.4, color: 0xb45309 },
  { x: 37.5, z: 22.0, rotY: -0.9, color: 0x166534 },
  { x: -33.5, z: 18.0, rotY: 0.5, color: 0x7e22ce },
];

export function getWorldZoneName(x: number, z: number): string {
  const distPlaza = Math.hypot(x, z);
  if (distPlaza <= 15.5) return 'Village Plaza';
  if (z < -46 || Math.hypot(x, z) > 68) return 'Forest Outskirts';
  if (x > 26 && z > 10) return 'Stable & Farmland';
  if (x > 6 && z < -12) return 'Industrial District';
  if (x < -12 && z > 6) return 'Residential District';
  if (x > 12 && z > 4 && z <= 26) return 'Residential District';
  if (x < -28 || z > 30) return 'Open Countryside';
  return 'Ashen Village Roads';
}

export function isPointNearAnyStructure(x: number, z: number, extraPadding = 2.5): boolean {
  for (const h of HOUSE_BLUEPRINTS) {
    if (Math.hypot(x - h.x, z - h.z) < h.keepoutRadius + extraPadding) return true;
  }
  for (const l of LANDMARK_PLACEMENTS) {
    if (Math.hypot(x - l.x, z - l.z) < l.keepoutRadius + extraPadding) return true;
  }
  for (const s of STATIC_MEGA_BUILDINGS) {
    if (s.status !== 'active') continue;
    if (Math.hypot(x - s.x, z - s.z) < s.keepoutRadius + extraPadding) return true;
  }
  return false;
}

export type FantasyPropModelName =
  | 'Anvil'
  | 'Anvil_Log'
  | 'Workbench'
  | 'Workbench_Drawers'
  | 'Bucket_Metal'
  | 'Bucket_Wooden_1'
  | 'BookStand'
  | 'BookGroup_Medium_1'
  | 'BookGroup_Medium_2'
  | 'FarmCrate_Apple'
  | 'FarmCrate_Carrot'
  | 'Chest_Wood'
  | 'Table_Large'
  | 'Chair_1'
  | 'Potion_1'
  | 'Potion_2'
  | 'Potion_4'
  | 'Book_Stack_1';

export type FantasyBannerModelName = 'Banner_1' | 'Banner_2';

export interface FantasyPropChildSpec {
  model: FantasyPropModelName;
  label: string;
  surfaceMaterial: 'wood' | 'stone' | 'metal' | 'foliage';
  localX: number;
  localY: number;
  localZ: number;
  localRotY?: number;
  colliderHalfExtents?: readonly [number, number, number];
  colliderCenterY?: number;
}

export interface FantasyPropPlacementSpec {
  id: string;
  vignette: 'blacksmith-yard' | 'plaza-market' | 'tavern-courtyard' | 'herbalist-apothecary' | 'workyard-support';
  model: FantasyPropModelName;
  label: string;
  surfaceMaterial: 'wood' | 'stone' | 'metal' | 'foliage';
  x: number;
  z: number;
  rotY: number;
  scale?: number;
  shadowScale?: number;
  colliderHalfExtents?: readonly [number, number, number];
  colliderCenterY?: number;
  children?: ReadonlyArray<FantasyPropChildSpec>;
}

/**
 * Curated Fantasy Props MegaKit Batch 01 outdoor vignettes.
 * Every placement clears building footprints, doorway corridors, main roads, existing props,
 * fences, and the player spawn point. Small tabletop items and chairs are attached locally
 * to their parent furniture so rotation and terrain height remain exact.
 */
export const FANTASY_PROP_VIGNETTES: ReadonlyArray<FantasyPropPlacementSpec> = [
  // 1. Blacksmith Outdoor Workshop Yard (west of Blacksmith Forge, clear of doorway & barrel)
  {
    id: 'bs-workbench',
    vignette: 'blacksmith-yard',
    model: 'Workbench',
    label: 'Blacksmith Workbench',
    surfaceMaterial: 'wood',
    x: 13.4,
    z: -23.6,
    rotY: 0.45,
    shadowScale: 2.3,
    colliderHalfExtents: [1.01, 0.45, 0.51],
    colliderCenterY: 0.45,
    children: [
      {
        // Authored with minY=0.884 and local origin matched to Workbench
        model: 'Workbench_Drawers',
        label: 'Tool Drawers',
        surfaceMaterial: 'wood',
        localX: 0,
        localY: 0,
        localZ: 0,
      },
    ],
  },
  {
    id: 'bs-anvil-log',
    vignette: 'blacksmith-yard',
    model: 'Anvil_Log',
    label: 'Smithing Anvil',
    surfaceMaterial: 'metal',
    x: 14.4,
    z: -25.4,
    rotY: 0.25,
    shadowScale: 1.3,
    colliderHalfExtents: [0.47, 0.54, 0.41],
    colliderCenterY: 0.54,
  },
  {
    id: 'bs-bucket',
    vignette: 'blacksmith-yard',
    model: 'Bucket_Metal',
    label: 'Quench Bucket',
    surfaceMaterial: 'metal',
    x: 15.1,
    z: -24.1,
    rotY: 0.8,
  },
  {
    id: 'bs-chest',
    vignette: 'blacksmith-yard',
    model: 'Chest_Wood',
    label: 'Supply Chest',
    surfaceMaterial: 'wood',
    x: 13.2,
    z: -21.2,
    rotY: 1.35,
    shadowScale: 1.5,
    colliderHalfExtents: [0.64, 0.36, 0.38],
    colliderCenterY: 0.36,
  },

  // 2. Village Plaza Market Produce Clusters (hugging the 4 diagonal stalls)
  {
    id: 'mkt-nw-apples',
    vignette: 'plaza-market',
    model: 'FarmCrate_Apple',
    label: 'Apple Crate',
    surfaceMaterial: 'wood',
    x: -8.6,
    z: -9.2,
    rotY: 0.52,
  },
  {
    id: 'mkt-nw-carrots',
    vignette: 'plaza-market',
    model: 'FarmCrate_Carrot',
    label: 'Carrot Crate',
    surfaceMaterial: 'wood',
    x: -9.0,
    z: -8.3,
    rotY: 0.36,
  },
  {
    id: 'mkt-ne-carrots',
    vignette: 'plaza-market',
    model: 'FarmCrate_Carrot',
    label: 'Carrot Crate',
    surfaceMaterial: 'wood',
    x: 8.6,
    z: -9.2,
    rotY: -0.52,
  },
  {
    id: 'mkt-ne-apples',
    vignette: 'plaza-market',
    model: 'FarmCrate_Apple',
    label: 'Apple Crate',
    surfaceMaterial: 'wood',
    x: 9.0,
    z: -8.3,
    rotY: -0.4,
  },
  {
    id: 'mkt-sw-apples',
    vignette: 'plaza-market',
    model: 'FarmCrate_Apple',
    label: 'Apple Crate',
    surfaceMaterial: 'wood',
    x: -8.6,
    z: 9.2,
    rotY: -0.52,
  },
  {
    id: 'mkt-sw-chest',
    vignette: 'plaza-market',
    model: 'Chest_Wood',
    label: 'Merchant Chest',
    surfaceMaterial: 'wood',
    x: -4.8,
    z: 9.4,
    rotY: -0.35,
    shadowScale: 1.5,
    colliderHalfExtents: [0.64, 0.36, 0.38],
    colliderCenterY: 0.36,
  },
  {
    id: 'mkt-se-carrots',
    vignette: 'plaza-market',
    model: 'FarmCrate_Carrot',
    label: 'Carrot Crate',
    surfaceMaterial: 'wood',
    x: 8.6,
    z: 9.2,
    rotY: 0.52,
  },
  {
    id: 'mkt-se-apples',
    vignette: 'plaza-market',
    model: 'FarmCrate_Apple',
    label: 'Apple Crate',
    surfaceMaterial: 'wood',
    x: 4.9,
    z: 9.2,
    rotY: 0.28,
  },

  // 3. Tavern Courtyard Outdoor Seating (north-east of Tavern Hall, clear of east doorway & bonfire)
  {
    id: 'tavern-table',
    vignette: 'tavern-courtyard',
    model: 'Table_Large',
    label: 'Courtyard Table',
    surfaceMaterial: 'wood',
    x: -13.4,
    z: -11.8,
    rotY: 0.15,
    shadowScale: 3.0,
    colliderHalfExtents: [1.42, 0.41, 0.55],
    colliderCenterY: 0.41,
    children: [
      {
        model: 'Chair_1',
        label: 'Wooden Chair',
        surfaceMaterial: 'wood',
        localX: -0.62,
        localY: 0,
        localZ: -0.92,
        localRotY: 0,
        colliderHalfExtents: [0.29, 0.56, 0.27],
        colliderCenterY: 0.56,
      },
      {
        model: 'Chair_1',
        label: 'Wooden Chair',
        surfaceMaterial: 'wood',
        localX: 0.62,
        localY: 0,
        localZ: 0.92,
        localRotY: Math.PI,
        colliderHalfExtents: [0.29, 0.56, 0.27],
        colliderCenterY: 0.56,
      },
      {
        model: 'Book_Stack_1',
        label: 'Tavern Ledger',
        surfaceMaterial: 'wood',
        localX: 0.85,
        localY: 0.815,
        localZ: -0.05,
        localRotY: 0.4,
      },
      {
        model: 'BookGroup_Medium_1',
        label: 'Merchant Records',
        surfaceMaterial: 'wood',
        localX: -0.58,
        localY: 0.815,
        localZ: -0.10,
        localRotY: 0.08,
      },
    ],
  },
  {
    id: 'tavern-chest',
    vignette: 'tavern-courtyard',
    model: 'Chest_Wood',
    label: 'Tavern Storage Chest',
    surfaceMaterial: 'wood',
    x: -16.2,
    z: -12.6,
    rotY: 0.6,
    shadowScale: 1.5,
    colliderHalfExtents: [0.64, 0.36, 0.38],
    colliderCenterY: 0.36,
  },

  // 4. Herbalist Outdoor Apothecary Table (north-west of Herbalist Hut, clear of E-W avenue & doorway)
  {
    id: 'herbalist-table',
    vignette: 'herbalist-apothecary',
    model: 'Table_Large',
    label: 'Apothecary Table',
    surfaceMaterial: 'wood',
    x: 30.8,
    z: -6.2,
    rotY: -0.25,
    shadowScale: 3.0,
    colliderHalfExtents: [1.42, 0.41, 0.55],
    colliderCenterY: 0.41,
    children: [
      {
        model: 'Chair_1',
        label: 'Wooden Chair',
        surfaceMaterial: 'wood',
        localX: 0,
        localY: 0,
        localZ: -0.92,
        localRotY: 0,
        colliderHalfExtents: [0.29, 0.56, 0.27],
        colliderCenterY: 0.56,
      },
      {
        model: 'Potion_1',
        label: 'Herbal Vial',
        surfaceMaterial: 'stone',
        localX: -0.78,
        localY: 0.815,
        localZ: 0.14,
      },
      {
        model: 'Potion_2',
        label: 'Apothecary Flask',
        surfaceMaterial: 'stone',
        localX: -0.58,
        localY: 0.815,
        localZ: -0.06,
      },
      {
        model: 'Potion_4',
        label: 'Elixir Bottle',
        surfaceMaterial: 'stone',
        localX: -0.96,
        localY: 0.815,
        localZ: -0.12,
      },
      {
        model: 'BookGroup_Medium_2',
        label: 'Apothecary Volumes',
        surfaceMaterial: 'wood',
        localX: 0.10,
        localY: 0.815,
        localZ: -0.18,
        localRotY: 0.05,
      },
      {
        model: 'Book_Stack_1',
        label: 'Herbology Tomes',
        surfaceMaterial: 'wood',
        localX: 0.72,
        localY: 0.815,
        localZ: 0.08,
        localRotY: -0.35,
      },
    ],
  },
  {
    id: 'herbalist-bucket',
    vignette: 'herbalist-apothecary',
    model: 'Bucket_Metal',
    label: 'Water Bucket',
    surfaceMaterial: 'metal',
    x: 31.8,
    z: -4.6,
    rotY: 1.1,
  },

  // 5. Workyard Support Props (reusing loaded templates — zero extra network requests)
  {
    id: 'sawmill-workbench',
    vignette: 'workyard-support',
    model: 'Workbench',
    label: 'Carpentry Bench',
    surfaceMaterial: 'wood',
    x: 34.4,
    z: -14.6,
    rotY: 0.35,
    shadowScale: 2.3,
    colliderHalfExtents: [1.01, 0.45, 0.51],
    colliderCenterY: 0.45,
  },
  {
    id: 'stable-bucket',
    vignette: 'workyard-support',
    model: 'Bucket_Metal',
    label: 'Watering Bucket',
    surfaceMaterial: 'metal',
    x: 38.0,
    z: 25.0,
    rotY: -0.7,
  },

  // 6. Phase 2 District Dressing (spare anvil, lecterns, and instanced wooden buckets)
  {
    id: 'bs-spare-anvil',
    vignette: 'blacksmith-yard',
    model: 'Anvil',
    label: 'Forging Anvil',
    surfaceMaterial: 'metal',
    x: 15.8,
    z: -26.2,
    rotY: -0.55,
    shadowScale: 1.25,
    colliderHalfExtents: [0.54, 0.28, 0.2],
    colliderCenterY: 0.28,
  },
  {
    id: 'bell-bookstand',
    vignette: 'workyard-support',
    model: 'BookStand',
    label: 'Town Notice Lectern',
    surfaceMaterial: 'wood',
    x: -8.6,
    z: -25.4,
    rotY: 0.45,
    shadowScale: 0.9,
    colliderHalfExtents: [0.26, 0.72, 0.26],
    colliderCenterY: 0.72,
  },
  {
    id: 'herbalist-bookstand',
    vignette: 'herbalist-apothecary',
    model: 'BookStand',
    label: 'Herbalist Lectern',
    surfaceMaterial: 'wood',
    x: 31.8,
    z: -8.0,
    rotY: -0.65,
    shadowScale: 0.9,
    colliderHalfExtents: [0.26, 0.72, 0.26],
    colliderCenterY: 0.72,
  },
  {
    id: 'well-bucket',
    vignette: 'plaza-market',
    model: 'Bucket_Wooden_1',
    label: 'Well Bucket',
    surfaceMaterial: 'wood',
    x: -1.85,
    z: 1.05,
    rotY: 0.4,
  },
  {
    id: 'bakery-bucket',
    vignette: 'workyard-support',
    model: 'Bucket_Wooden_1',
    label: 'Bakery Water Bucket',
    surfaceMaterial: 'wood',
    x: -14.4,
    z: 17.2,
    rotY: 1.2,
  },
  {
    id: 'alderman-bucket',
    vignette: 'workyard-support',
    model: 'Bucket_Wooden_1',
    label: 'Courtyard Bucket',
    surfaceMaterial: 'wood',
    x: -32.2,
    z: 22.6,
    rotY: -0.5,
  },
  {
    id: 'weaver-bucket',
    vignette: 'workyard-support',
    model: 'Bucket_Wooden_1',
    label: 'Dye Bucket',
    surfaceMaterial: 'wood',
    x: 17.6,
    z: 17.4,
    rotY: 0.85,
  },
  {
    id: 'mill-bucket',
    vignette: 'workyard-support',
    model: 'Bucket_Wooden_1',
    label: 'Grain Bucket',
    surfaceMaterial: 'wood',
    x: 5.8,
    z: -40.8,
    rotY: -1.1,
  },
  {
    id: 'tavern-bucket',
    vignette: 'tavern-courtyard',
    model: 'Bucket_Wooden_1',
    label: 'Wash Bucket',
    surfaceMaterial: 'wood',
    x: -15.6,
    z: -11.4,
    rotY: 0.25,
  },
];

