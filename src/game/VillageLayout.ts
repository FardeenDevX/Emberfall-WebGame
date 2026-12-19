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
  return false;
}
