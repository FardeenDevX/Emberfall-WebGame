export type GestureType =
  | 'none'
  | 'pinch'
  | 'swipe'
  | 'open_palm'
  | 'index_point'
  | 'closed_fist'
  | 'thumbs_up'
  | 'thumbs_down';

export const GAME_CONFIG = {
  world: {
    size: 220,
    villageRadius: 56,
    forestStartZ: -46,
    playableHalfBound: 92,
    spawnPosition: { x: 0, y: 0.95, z: 18.5 },
    gravity: -22.0,
  },
  npc: {
    /**
     * K3.5 milestone switch: disable villager/guard spawning by default while
     * preserving VillagerSystem and GuardSystem intact for future reactivation.
     */
    spawnEnabled: false,
  },
  player: {
    maxHealth: 100,
    maxMana: 100,
    manaRegenPerSec: 9,
    walkSpeed: 6.2,
    sprintSpeed: 10.2,
    jumpVelocity: 8.6,
    capsuleHalfHeight: 0.45,
    capsuleRadius: 0.36,
    turnSmoothing: 12,
    aetherstep: {
      durationSec: 0.5,
      distanceMeters: 6.0,
      cooldownSec: 0.5,
      manaCost: 0,
      fovBoostDeg: 4.5,
      fpCameraImpulse: 0.032,
      tpCameraLagOffset: 0.38,
    },
  },
  camera: {
    followDistance: 5.4,
    followHeight: 2.35,
    shoulderOffset: 0.55,
    minPitch: -0.45,
    maxPitch: 0.85,
    followSmoothing: 14,
    defaultSensitivity: 1.0,
  },
  gestures: {
    pinchRatioEnter: 0.34,
    pinchRatioExit: 0.48,
    pinchConfirmMs: 55,
    swipeVelocityBase: 1.25,
    swipeRefractoryMs: 550,
    openPalmMinExtended: 4,
    openPalmMaxSpeed: 0.65,
    landmarkSmoothingAlpha: 0.45,
  },
  spells: {
    fireball: {
      damage: 34,
      manaCost: 16,
      minChargeMs: 120,
      maxChargeMs: 1100,
      cooldownMs: 420,
      speed: 28,
      radius: 0.28,
      blastRadius: 3.6,
    },
    lightning: {
      damage: 34,
      manaCost: 28,
      cooldownMs: 420,
      chargeDurationMs: 520,
      maxRange: 60,
      visualLifetimeSec: 0.28,
    },
    shield: {
      manaDrainPerSec: 12,
      activationDelayMs: 150,
      minManaToActivate: 6,
    },
    arcaneRune: {
      manaCost: 22,
      cooldownMs: 900,
      maxPoints: 440,
      worldScale: 2.35,
      maxRange: 42,
      poseHoldMs: 90,
      fistConfirmMs: 85,
      openCancelMs: 240,
      lostGraceMs: 350,
      postCastCooldownMs: 340,
      baseDamage: 32,
      minScaleDamageFactor: 0.72,
      maxScaleDamageFactor: 1.5,
      maxBlastRadius: 4.8,
      sectionReachPadding: 0.75,
      floorboardReachPadding: 0.85,
      explosionNormalSpeed: 2.6,
      maxBuildingsPerBurst: 2,
    },
  },
  destruction: {
    buildingMaxHealth: 200,
    stage1Threshold: 0.85,
    stage2Threshold: 0.65,
    stage3Threshold: 0.45,
    stage4Threshold: 0.25,
    stage5Threshold: 0,
    floorboardMaxHealth: 40,
    maxActiveDebris: 32,
    debrisLifetimeSec: 14,
  },
  explosion: {
    baseFireballRadius: 4.4,
    chargedFireballRadius: 7.4,
    baseFireballDamage: 34,
    chargedFireballDamage: 62,
    kegBlastRadius: 6.8,
    kegBlastDamage: 56,
    defaultImpulse: 11.5,
    chargedImpulse: 18.5,
    torqueScale: 0.28,
    maxChunksPerBlast: 7,
    maxChainDepth: 2,
    debrisLifetimeSec: 14,
    playerCloseWarningRadius: 6.5,
  },
  mediapipe: {
    wasmUrl: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm',
    modelUrl:
      'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
    numHands: 1,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.55,
    minTrackingConfidence: 0.55,
  },
  debug: {
    spellDiagnostics: false,
  },
} as const;

export interface SpellImpactDiagnostic {
  spell: 'fireball' | 'stormcall' | 'arcane_rune';
  hitObjectName?: string;
  parentChain?: string;
  buildingId?: string;
  sectionKey?: string;
  kind?: string;
  distance: number;
  impactPoint: [number, number, number];
  destructible: boolean;
  damageApplied: number;
  prevStage?: number;
  nextStage?: number;
  note?: string;
}

export function isSpellDiagnosticsEnabled(): boolean {
  if (GAME_CONFIG.debug.spellDiagnostics) return true;
  const g = globalThis as { __EMBERFALL_SPELL_DEBUG__?: boolean; location?: { search?: string } };
  if (g.__EMBERFALL_SPELL_DEBUG__) return true;
  if (typeof g.location?.search === 'string' && g.location.search.includes('spellDebug=1')) {
    return true;
  }
  return false;
}

export function logSpellDiagnostic(entry: SpellImpactDiagnostic): void {
  if (!isSpellDiagnosticsEnabled()) return;
  console.info('[SpellDiag]', entry);
}

export type RenderQuality = 'low' | 'medium' | 'high';

export interface EmberfallSettings {
  cameraSensitivity: number; // 0.4 .. 2.0
  invertY: boolean;
  renderQuality: RenderQuality;
  masterVolume: number; // 0 .. 1
  musicVolume: number; // 0 .. 1
  ambienceVolume: number; // 0 .. 1
  sfxVolume: number; // 0 .. 1
  muted: boolean;
  mirrorCamera: boolean;
  gestureSensitivity: number; // 0.7 .. 1.4
  handSensitivity: number; // 0.5 .. 2.0
  drawingSmoothness: number; // 0 .. 1
  runeTrackingCalibration: RuneTrackingCalibration | null;
}

export interface RuneTrackingCalibration {
  anchorX: number;
  anchorY: number;
  rangeX: number;
  rangeY: number;
  mirrored?: boolean;
}

export const DEFAULT_SETTINGS: EmberfallSettings = {
  cameraSensitivity: 1.0,
  invertY: false,
  renderQuality: 'high',
  masterVolume: 1.0,
  musicVolume: 0.65,
  ambienceVolume: 0.7,
  sfxVolume: 0.8,
  muted: false,
  mirrorCamera: true,
  gestureSensitivity: 1.0,
  handSensitivity: 1.0,
  drawingSmoothness: 0.55,
  runeTrackingCalibration: null,
};
