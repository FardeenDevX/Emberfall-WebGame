import * as THREE from 'three';
import { BuildingStructure } from './VillageBuildings';
import { VillageGatesAndDoors } from './VillageGatesAndDoors';

import { LANDMARK_PLACEMENTS, STALL_LOCATIONS, STATIC_MEGA_BUILDINGS, WORLD_LAYOUT } from './VillageLayout';

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
  buildingId?: string;
}

// Static landmark / plaza obstacle keep-out circles (shared across villager & guard steering)
const LANDMARK_OBSTACLES: ReadonlyArray<ObstacleCircle> = [
  { x: WORLD_LAYOUT.wellPosition.x, z: WORLD_LAYOUT.wellPosition.z, radius: 2.2 }, // Village Well
  ...LANDMARK_PLACEMENTS.filter((l) => l.modelName !== 'Gazebo').map((l) => ({
    x: l.x,
    z: l.z,
    radius: l.keepoutRadius,
  })),
  ...STATIC_MEGA_BUILDINGS.filter((s) => s.status === 'active').map((s) => ({
    x: s.x,
    z: s.z,
    radius: s.keepoutRadius,
  })),
  { x: WORLD_LAYOUT.tavernBonfire.x, z: WORLD_LAYOUT.tavernBonfire.z, radius: 1.5 }, // Tavern Bonfire
  { x: WORLD_LAYOUT.plazaBonfire.x, z: WORLD_LAYOUT.plazaBonfire.z, radius: 1.5 }, // Plaza Bonfire
  ...STALL_LOCATIONS.map(([x, z]) => ({ x, z, radius: 2.0 })),
  { x: WORLD_LAYOUT.herbalistCauldron.x, z: WORLD_LAYOUT.herbalistCauldron.z, radius: 1.3 },
  { x: WORLD_LAYOUT.tavernCauldron.x, z: WORLD_LAYOUT.tavernCauldron.z, radius: 1.3 },
];

export function clampInsideVillage(pos: THREE.Vector3, maxRadius = 86): void {
  const r = Math.hypot(pos.x, pos.z);
  if (r > maxRadius && r > 0.001) {
    const scale = maxRadius / r;
    pos.x *= scale;
    pos.z *= scale;
  }
}

/**
 * Computes obstacle-avoiding horizontal steering direction (normalized in outDir).
 * Zero allocations during per-frame NPC ticks.
 */
export function computeAvoidanceSteering(
  posX: number,
  posZ: number,
  goalX: number,
  goalZ: number,
  buildings: BuildingStructure[],
  gates: VillageGatesAndDoors | null,
  outDir: THREE.Vector3
): number {
  let dx = goalX - posX;
  let dz = goalZ - posZ;
  const distToGoal = Math.hypot(dx, dz);
  if (distToGoal < 0.001) {
    outDir.set(0, 0, 0);
    return 0;
  }
  dx /= distToGoal;
  dz /= distToGoal;

  let steerX = dx;
  let steerZ = dz;

  // Avoid intact cottages + Stage 1/2 standing footprint (allow freer scatter once collapsed)
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const radius =
      b.damageStage === 5
        ? 3.0
        : b.modelName === 'Inn'
          ? 6.6
          : b.modelName === 'House_4'
            ? 5.3
            : 5.8;
    const ox = posX - b.center.x;
    const oz = posZ - b.center.z;
    const dist = Math.hypot(ox, oz);
    const avoidRange = radius + 1.1;
    if (dist < avoidRange && dist > 0.001) {
      const weight = ((avoidRange - dist) / avoidRange) * 2.8;
      steerX += (ox / dist) * weight;
      steerZ += (oz / dist) * weight;
    }
  }

  for (let i = 0; i < LANDMARK_OBSTACLES.length; i++) {
    const obs = LANDMARK_OBSTACLES[i];
    const ox = posX - obs.x;
    const oz = posZ - obs.z;
    const dist = Math.hypot(ox, oz);
    const avoidRange = obs.radius + 0.85;
    if (dist < avoidRange && dist > 0.001) {
      const weight = ((avoidRange - dist) / avoidRange) * 2.5;
      steerX += (ox / dist) * weight;
      steerZ += (oz / dist) * weight;
    }
  }

  // Gently deflect away from closed village gates
  if (gates) {
    const nextX = posX + steerX * 0.9;
    const nextZ = posZ + steerZ * 0.9;
    if (gates.isBlockedLine(nextX, nextZ)) {
      // Tangential slide around closed gatepost
      const tx = -dz;
      const tz = dx;
      steerX = tx * 1.4 - dx * 0.25;
      steerZ = tz * 1.4 - dz * 0.25;
    }
  }

  const len = Math.hypot(steerX, steerZ);
  if (len > 0.001) {
    outDir.set(steerX / len, 0, steerZ / len);
  } else {
    outDir.set(dx, 0, dz);
  }
  return distToGoal;
}

export function resolveBuildingPushout(
  pos: THREE.Vector3,
  buildings: BuildingStructure[]
): void {
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const minRadius =
      b.damageStage === 5
        ? 2.2
        : b.modelName === 'Inn'
          ? 5.6
          : b.modelName === 'House_4'
            ? 4.4
            : 4.85;
    const ox = pos.x - b.center.x;
    const oz = pos.z - b.center.z;
    const dist = Math.hypot(ox, oz);
    if (dist < minRadius && dist > 0.001) {
      const s = minRadius / dist;
      pos.x = b.center.x + ox * s;
      pos.z = b.center.z + oz * s;
    }
  }
  for (let i = 0; i < LANDMARK_OBSTACLES.length; i++) {
    const obs = LANDMARK_OBSTACLES[i];
    const ox = pos.x - obs.x;
    const oz = pos.z - obs.z;
    const dist = Math.hypot(ox, oz);
    if (dist < obs.radius && dist > 0.001) {
      const s = obs.radius / dist;
      pos.x = obs.x + ox * s;
      pos.z = obs.z + oz * s;
    }
  }
}
