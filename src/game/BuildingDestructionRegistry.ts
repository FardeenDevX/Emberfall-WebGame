import { LANDMARK_PLACEMENTS } from './VillageLayout';
import type { BuildingDamageStage, BuildingStructure } from './VillageBuildings';

export interface BuildingStageThresholds {
  stage1: number;
  stage2: number;
  stage3: number;
  stage4: number;
  stage5: number;
}

export interface BuildingDestructionSpec {
  id: string;
  modelName: string;
  label: string;
  destructible: boolean;
  classification: 'destructible_modular_house' | 'static_landmark';
  structureType: string;
  materialProfile: string;
  maxHealth: number;
  thresholds: BuildingStageThresholds;
  notes: string;
}

export interface DestructionSectionSnapshot {
  key: string;
  material: string;
  priority: number;
  health: number;
  maxHealth: number;
  detached: boolean;
  activeColliderCount: number;
}

export interface DestructionRegistryEntrySnapshot {
  buildingId: string;
  modelName: string;
  label: string;
  destructible: boolean;
  classification: 'destructible_modular_house' | 'static_landmark';
  structureType: string;
  materialProfile: string;
  health: number;
  maxHealth: number;
  healthRatio: number;
  stage: BuildingDamageStage;
  thresholds: BuildingStageThresholds;
  totalSections: number;
  detachedSections: number;
  activeColliders: number;
  sections: DestructionSectionSnapshot[];
}

export const DEFAULT_STAGE_THRESHOLDS: BuildingStageThresholds = {
  stage1: 0.85,
  stage2: 0.65,
  stage3: 0.45,
  stage4: 0.25,
  stage5: 0,
};

/**
 * Single source of truth for building-specific structural health and progressive
 * destruction rules (Stage 0 intact + 5 progressive damage states: 1..5).
 * Calibrated against Fireball damage (34 ordinary / 62 max-charge):
 * - Standard houses: 7 ordinary / 4 charged impacts
 * - Small hut: 6 ordinary / 3 charged impacts
 * - Reinforced forge / large manor / Inn: 8–11 ordinary / 5–6 charged impacts
 */
export const BUILDING_DESTRUCTION_SPECS: Record<string, BuildingDestructionSpec> = {
  'house-1': {
    id: 'house-1',
    modelName: 'House_1',
    label: 'Bakery Cottage',
    destructible: true,
    classification: 'destructible_modular_house',
    structureType: 'Tall 2-story cottage',
    materialProfile: 'Timber frame & plaster',
    maxHealth: 235,
    thresholds: DEFAULT_STAGE_THRESHOLDS,
    notes: '14 pre-split modular sections (7 ordinary / 4 charged Fireballs).',
  },
  'house-2': {
    id: 'house-2',
    modelName: 'Blacksmith',
    label: 'Blacksmith Forge',
    destructible: true,
    classification: 'destructible_modular_house',
    structureType: 'Reinforced workshop forge',
    materialProfile: 'Heavy stone & timber',
    maxHealth: 260,
    thresholds: DEFAULT_STAGE_THRESHOLDS,
    notes: '10 pre-split modular sections (8 ordinary / 5 charged Fireballs).',
  },
  'house-3': {
    id: 'house-3',
    modelName: 'House_2',
    label: 'Alderman Manor',
    destructible: true,
    classification: 'destructible_modular_house',
    structureType: 'Large 2-story manor',
    materialProfile: 'Masonry base & slate roof',
    maxHealth: 295,
    thresholds: DEFAULT_STAGE_THRESHOLDS,
    notes: '14 pre-split modular sections (9 ordinary / 5 charged Fireballs).',
  },
  'house-4': {
    id: 'house-4',
    modelName: 'House_3',
    label: 'Weaver House',
    destructible: true,
    classification: 'destructible_modular_house',
    structureType: 'Standard 1-story cottage',
    materialProfile: 'Plaster walls & clay tiles',
    maxHealth: 210,
    thresholds: DEFAULT_STAGE_THRESHOLDS,
    notes: '9 pre-split modular sections (7 ordinary / 4 charged Fireballs).',
  },
  'house-5': {
    id: 'house-5',
    modelName: 'Inn',
    label: 'Tavern Hall',
    destructible: true,
    classification: 'destructible_modular_house',
    structureType: 'Grand multi-story tavern hall',
    materialProfile: 'Reinforced stone & oak beams',
    maxHealth: 360,
    thresholds: DEFAULT_STAGE_THRESHOLDS,
    notes: '13 pre-split modular sections (11 ordinary / 6 charged Fireballs).',
  },
  'house-6': {
    id: 'house-6',
    modelName: 'House_4',
    label: 'Herbalist Hut',
    destructible: true,
    classification: 'destructible_modular_house',
    structureType: 'Compact 1-story hut',
    materialProfile: 'Light timber & slate shingles',
    maxHealth: 175,
    thresholds: DEFAULT_STAGE_THRESHOLDS,
    notes: '9 pre-split modular sections (6 ordinary / 3 charged Fireballs).',
  },
  ...Object.fromEntries(
    LANDMARK_PLACEMENTS.map((lm) => [
      lm.id,
      {
        id: lm.id,
        modelName: lm.modelName,
        label: lm.label,
        destructible: false,
        classification: 'static_landmark' as const,
        structureType: 'Monolithic landmark',
        materialProfile: 'Unsplit GLB masonry/timber',
        maxHealth: 0,
        thresholds: DEFAULT_STAGE_THRESHOLDS,
        notes: 'Intentionally indestructible static landmark (single unsplit GLB mesh without pre-split fracture sections).',
      },
    ])
  ),
};

export function getBuildingDestructionSpec(
  buildingId: string,
  modelName?: string
): BuildingDestructionSpec {
  const byId = BUILDING_DESTRUCTION_SPECS[buildingId];
  if (byId) return byId;
  if (modelName) {
    const byModel = Object.values(BUILDING_DESTRUCTION_SPECS).find(
      (s) => s.modelName === modelName
    );
    if (byModel) return byModel;
  }
  return {
    id: buildingId,
    modelName: modelName ?? 'Unknown',
    label: buildingId,
    destructible: true,
    classification: 'destructible_modular_house',
    structureType: 'Standard house',
    materialProfile: 'Timber & plaster',
    maxHealth: 210,
    thresholds: DEFAULT_STAGE_THRESHOLDS,
    notes: 'Fallback destructible building spec.',
  };
}

export function computeBuildingStageFromRatio(
  healthRatio: number,
  previousStage: BuildingDamageStage,
  thresholds: BuildingStageThresholds = DEFAULT_STAGE_THRESHOLDS
): BuildingDamageStage {
  const clamped = Math.max(0, Math.min(1, healthRatio));
  let computed: BuildingDamageStage = 0;
  if (clamped <= thresholds.stage5) {
    computed = 5;
  } else if (clamped <= thresholds.stage4) {
    computed = 4;
  } else if (clamped <= thresholds.stage3) {
    computed = 3;
  } else if (clamped <= thresholds.stage2) {
    computed = 2;
  } else if (clamped <= thresholds.stage1) {
    computed = 1;
  }
  return Math.max(previousStage, computed) as BuildingDamageStage;
}

export function buildDestructionRegistrySnapshot(
  buildings: readonly BuildingStructure[]
): DestructionRegistryEntrySnapshot[] {
  const entries: DestructionRegistryEntrySnapshot[] = [];

  for (const b of buildings) {
    const spec = getBuildingDestructionSpec(b.id, b.modelName);
    const activeColliders = b.sections.reduce(
      (acc, s) => acc + s.colliderHandles.length,
      0
    );
    entries.push({
      buildingId: b.id,
      modelName: b.modelName ?? spec.modelName,
      label: b.name,
      destructible: spec.destructible,
      classification: spec.classification,
      structureType: spec.structureType,
      materialProfile: spec.materialProfile,
      health: Math.round(b.health),
      maxHealth: Math.round(b.maxHealth),
      healthRatio: Number((b.health / Math.max(1, b.maxHealth)).toFixed(3)),
      stage: b.damageStage,
      thresholds: spec.thresholds,
      totalSections: b.sections.length,
      detachedSections: b.sections.filter((s) => s.detached).length,
      activeColliders,
      sections: b.sections.map((s) => ({
        key: s.key,
        material: s.material,
        priority: s.priority,
        health: Math.round(s.health),
        maxHealth: Math.round(s.maxHealth),
        detached: s.detached,
        activeColliderCount: s.colliderHandles.length,
      })),
    });
  }

  for (const lm of LANDMARK_PLACEMENTS) {
    const spec = BUILDING_DESTRUCTION_SPECS[lm.id];
    entries.push({
      buildingId: lm.id,
      modelName: lm.modelName,
      label: lm.label,
      destructible: false,
      classification: 'static_landmark',
      structureType: spec?.structureType ?? 'Monolithic landmark',
      materialProfile: spec?.materialProfile ?? 'Unsplit GLB masonry/timber',
      health: 0,
      maxHealth: 0,
      healthRatio: 1,
      stage: 0,
      thresholds: spec?.thresholds ?? DEFAULT_STAGE_THRESHOLDS,
      totalSections: 0,
      detachedSections: 0,
      activeColliders: 0,
      sections: [],
    });
  }

  return entries;
}
