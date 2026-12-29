import {assetUrl} from './AssetPaths';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { createPlayableWizard, type PlayableWizardRig } from './Wizard';
import { WizardViewmodelController } from './WizardViewmodel';

const WIZARD_MODEL_URL = assetUrl('/assets/characters/wizard/Wizard.gltf');
const MODEL_SCALE = 0.72;
const CROSS_FADE_SECONDS = 0.2;

let sharedGltfPromise: Promise<GLTF> | null = null;
let sharedGltf: GLTF | null = null;
let sharedGltfReferences = 0;

function findAvailableClip(
  clipNames: ReadonlySet<string>,
  ...candidates: string[]
): string | null {
  return candidates.find((candidate) => clipNames.has(candidate)) ?? null;
}

function normalizeBoneName(name: string): string {
  return name.replace(/[^a-z\d]/gi, '').toLowerCase();
}

export function selectWizardLocomotionClip(
  clipNames: ReadonlySet<string>,
  speedRatio: number,
  isAirborne: boolean
): string | null {
  if (isAirborne && clipNames.has('Jump')) return 'Jump';
  if (speedRatio <= 0.06) {
    return findAvailableClip(clipNames, 'Idle_Weapon', 'Idle');
  }

  if (speedRatio < 1.2) {
    return findAvailableClip(clipNames, 'Walk', 'Run_Weapon', 'Run', 'Idle_Weapon', 'Idle');
  }

  return findAvailableClip(clipNames, 'Run_Weapon', 'Run', 'Walk', 'Idle_Weapon', 'Idle');
}

export function selectWizardChargeClip(
  clipNames: ReadonlySet<string>,
  isLightning: boolean
): string | null {
  return isLightning
    ? findAvailableClip(clipNames, 'Spell2', 'Spell1', 'Staff_Attack', 'Idle_Weapon', 'Idle')
    : findAvailableClip(clipNames, 'Spell1', 'Spell2', 'Staff_Attack', 'Idle_Weapon', 'Idle');
}

export function selectWizardReleaseClip(clipNames: ReadonlySet<string>): string | null {
  return findAvailableClip(clipNames, 'Staff_Attack', 'Spell2', 'Spell1', 'Idle_Weapon', 'Idle');
}

const LOWER_BODY_BONE_KEYS = new Set([
  'root',
  'body',
  'hips',
  'upperlegl',
  'lowerlegl',
  'footl',
  'poletargetl',
  'upperlegr',
  'lowerlegr',
  'footr',
  'poletargetr',
  'pouch',
]);

function isLowerBodyTrack(trackName: string): boolean {
  const lastDot = trackName.lastIndexOf('.');
  const bonePart = lastDot >= 0 ? trackName.slice(0, lastDot) : trackName;
  return LOWER_BODY_BONE_KEYS.has(normalizeBoneName(bonePart));
}

export function createRootMotionFreeWizardClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const result = clip.clone();
  result.tracks = result.tracks.filter(
    (track) => !/(^|[.:])Root\.(position|quaternion|rotation)$/.test(track.name)
  );
  return result;
}

/**
 * Extracts strictly upper-body tracks (abdomen, torso, neck, head, shoulders, arms,
 * hands, weapon attachment, and staff) so spell casting can play at full amplitude
 * over live leg locomotion with zero weight fighting.
 */
export function createUpperBodyWizardClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const result = createRootMotionFreeWizardClip(clip);
  result.name = `${clip.name}__upper`;
  result.tracks = result.tracks.filter((track) => !isLowerBodyTrack(track.name));
  return result;
}

/**
 * Extracts strictly lower-body tracks (root scale, body, hips, legs, feet, pole targets, pouch)
 * disjoint from createUpperBodyWizardClip so locomotion drives the legs cleanly during casts.
 */
export function createLowerBodyWizardClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const result = createRootMotionFreeWizardClip(clip);
  result.name = `${clip.name}__lower`;
  result.tracks = result.tracks.filter((track) => isLowerBodyTrack(track.name));
  return result;
}

export type WizardAnimState =
  | 'idle'
  | 'spell_ready'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'dash'
  | 'charge_fire'
  | 'charge_storm'
  | 'rune_prep'
  | 'release'
  | 'hit_react';

export interface WizardAnimStateInput {
  speedRatio: number;
  airborne: boolean;
  spellCharging: boolean;
  lightningCharging: boolean;
  runeDrawing: boolean;
  dashActive: boolean;
  recoilRemaining: number;
  hitReactRemaining: number;
  spellReadyTimer: number;
}

/**
 * Pure K5 state machine mapping gameplay flags to a semantic animation state.
 * Keeps priority deterministic: hit_react > release > dash > charging/rune > locomotion > spell_ready > idle.
 */
export function resolveWizardAnimState(input: WizardAnimStateInput): WizardAnimState {
  if (input.hitReactRemaining > 0) return 'hit_react';
  if (input.recoilRemaining > 0) return 'release';
  if (input.dashActive) return 'dash';
  if (input.lightningCharging) return 'charge_storm';
  if (input.spellCharging) return 'charge_fire';
  if (input.runeDrawing) return 'rune_prep';
  if (input.speedRatio > 1.25) return 'sprint';
  if (input.speedRatio >= 0.85) return 'run';
  if (input.speedRatio > 0.06) return 'walk';
  if (input.spellReadyTimer > 0) return 'spell_ready';
  return 'idle';
}

/**
 * Lower-body base state used by the split-rig layer so casting/recoil never
 * freezes the wizard's legs into a standing pose while moving.
 */
export function resolveWizardLocomotionState(input: WizardAnimStateInput): WizardAnimState {
  if (input.hitReactRemaining > 0) return 'hit_react';
  if (input.dashActive) return 'dash';
  if (input.speedRatio > 1.25) return 'sprint';
  if (input.speedRatio >= 0.85) return 'run';
  if (input.speedRatio > 0.06) return 'walk';
  if (input.spellReadyTimer > 0) return 'spell_ready';
  return 'idle';
}

export type WizardUpperOverlayState = 'release' | 'charge_storm' | 'charge_fire' | 'rune_prep' | null;

/**
 * Upper-body spell overlay state layered disjointly above live locomotion.
 * Returns null when full-body reactions (hit_react / dash) own the rig.
 */
export function resolveWizardUpperBodyState(input: WizardAnimStateInput): WizardUpperOverlayState {
  if (input.hitReactRemaining > 0 || input.dashActive) return null;
  if (input.recoilRemaining > 0) return 'release';
  if (input.lightningCharging) return 'charge_storm';
  if (input.spellCharging) return 'charge_fire';
  if (input.runeDrawing) return 'rune_prep';
  return null;
}

export function selectWizardStateClip(
  clipNames: ReadonlySet<string>,
  animState: WizardAnimState,
  speedRatio: number,
  airborne: boolean,
  hitVariant = 0
): { clip: string | null; loop: boolean; timeScale: number } {
  switch (animState) {
    case 'hit_react': {
      const clip =
        hitVariant % 2 === 1
          ? findAvailableClip(clipNames, 'RecieveHit_2', 'RecieveHit', 'Idle_Attacking', 'Idle')
          : findAvailableClip(clipNames, 'RecieveHit', 'RecieveHit_2', 'Idle_Attacking', 'Idle');
      return { clip, loop: false, timeScale: 1.2 };
    }
    case 'release':
      return { clip: selectWizardReleaseClip(clipNames), loop: false, timeScale: 1.05 };
    case 'dash':
      return {
        clip: findAvailableClip(clipNames, 'Roll', 'Run_Weapon', 'Run', 'Idle_Weapon', 'Idle'),
        loop: false,
        timeScale: 1.85,
      };
    case 'charge_storm':
      return { clip: selectWizardChargeClip(clipNames, true), loop: false, timeScale: 1 };
    case 'charge_fire':
    case 'rune_prep':
      return { clip: selectWizardChargeClip(clipNames, false), loop: false, timeScale: 1 };
    case 'spell_ready':
      return {
        clip: findAvailableClip(clipNames, 'Idle_Attacking', 'Idle_Weapon', 'Idle'),
        loop: true,
        timeScale: 1,
      };
    case 'sprint':
      return {
        clip: selectWizardLocomotionClip(clipNames, Math.max(speedRatio, 1.35), airborne),
        loop: true,
        timeScale: THREE.MathUtils.clamp(speedRatio * 0.88, 1.08, 1.48),
      };
    case 'run':
      return {
        clip: findAvailableClip(clipNames, 'Run_Weapon', 'Run', 'Walk', 'Idle_Weapon', 'Idle'),
        loop: true,
        timeScale: THREE.MathUtils.clamp(speedRatio * 0.96, 0.92, 1.22),
      };
    case 'walk':
      return {
        clip: selectWizardLocomotionClip(clipNames, speedRatio, airborne),
        loop: true,
        timeScale: THREE.MathUtils.clamp(speedRatio, 0.82, 1.12),
      };
    case 'idle':
    default:
      return {
        clip: selectWizardLocomotionClip(clipNames, 0, airborne),
        loop: true,
        timeScale: 1,
      };
  }
}

function disposeSharedGltf(gltf: GLTF): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
    objectMaterials.forEach((material) => {
      materials.add(material);
      Object.values(material).forEach((value) => {
        if (value instanceof THREE.Texture) textures.add(value);
      });
    });
  });

  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
}

function releaseSharedGltf(): void {
  sharedGltfReferences -= 1;
  if (sharedGltfReferences > 0 || !sharedGltf) return;

  disposeSharedGltf(sharedGltf);
  sharedGltf = null;
  sharedGltfPromise = null;
}

async function acquireWizardScene(): Promise<{
  gltf: GLTF;
  scene: THREE.Object3D;
  release: () => void;
}> {
  sharedGltfReferences += 1;
  if (!sharedGltfPromise) {
    sharedGltfPromise = new GLTFLoader().loadAsync(WIZARD_MODEL_URL).then(
      (gltf) => {
        sharedGltf = gltf;
        return gltf;
      },
      (error: unknown) => {
        sharedGltfPromise = null;
        throw error;
      }
    );
  }

  try {
    const gltf = await sharedGltfPromise;
    return {
      gltf,
      scene: cloneSkeleton(gltf.scene),
      release: releaseSharedGltf,
    };
  } catch (error) {
    releaseSharedGltf();
    throw error;
  }
}

interface WizardModelState {
  speedRatio: number;
  airborne: boolean;
  spellCharging: boolean;
  spellChargeRatio: number;
  lightningCharging: boolean;
  lightningChargeRatio: number;
  runeDrawing: boolean;
  dashActive: boolean;
  dashProgress: number;
  dashLocalForward: number;
  dashLocalRight: number;
}

class WizardModelVisual {
  public readonly visualRoot = new THREE.Group();

  private readonly mixer: THREE.AnimationMixer;
  private readonly lowerActions = new Map<string, THREE.AnimationAction>();
  private readonly upperActions = new Map<string, THREE.AnimationAction>();
  private readonly clipDurations = new Map<string, number>();
  private readonly clipNames: ReadonlySet<string>;
  private readonly torso: THREE.Bone;
  private readonly staffMesh: THREE.Mesh;
  private readonly staffTip = new THREE.Object3D();
  private readonly staffLight: THREE.PointLight;
  private readonly aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly aimQuaternion = new THREE.Quaternion();
  private readonly animatedTorsoQuaternion = new THREE.Quaternion();
  private currentLowerAction: THREE.AnimationAction | null = null;
  private currentLowerActionName: string | null = null;
  private fadingLowerAction: THREE.AnimationAction | null = null;
  private lowerFadeRemaining = 0;
  private currentUpperAction: THREE.AnimationAction | null = null;
  private currentUpperActionName: string | null = null;
  private fadingUpperAction: THREE.AnimationAction | null = null;
  private upperFadeRemaining = 0;
  private activeUpperSpellClip: string | null = null;
  private recoilRemaining = 0;
  private hitReactRemaining = 0;
  private hitReactVariant = 0;
  private spellReadyTimer = 0;
  private landBounceTimer = 0;
  private landBounceStrength = 0;
  private verticalVelocity = 0;
  private turnRate = 0;
  private smoothTurnBank = 0;
  private targetAimYaw = 0;
  private targetAimPitch = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private dashActive = false;
  private dashProgress = 0;
  private dashLocalForward = 1;
  private dashLocalRight = 0;
  private disposed = false;
  private readonly releaseSharedAsset: () => void;

  public constructor(
    private readonly scene: THREE.Object3D,
    gltf: GLTF,
    releaseSharedAsset: () => void,
    isSoftwareGl: boolean
  ) {
    this.releaseSharedAsset = releaseSharedAsset;
    this.scene.scale.setScalar(MODEL_SCALE);
    this.visualRoot.add(this.scene);

    let skinnedMesh: THREE.SkinnedMesh | undefined;
    let staff: THREE.Object3D | undefined;
    this.scene.traverse((object) => {
      if (!skinnedMesh && object instanceof THREE.SkinnedMesh) skinnedMesh = object;
      if (normalizeBoneName(object.name) === 'wizardstaff') staff = object;
      if (object instanceof THREE.Mesh) {
        object.castShadow = !isSoftwareGl;
        object.receiveShadow = !isSoftwareGl;
      }
    });

    const torso = skinnedMesh?.skeleton.bones.find(
      (bone) => normalizeBoneName(bone.name) === 'torso'
    );
    const weaponBone = skinnedMesh?.skeleton.bones.find(
      (bone) => normalizeBoneName(bone.name) === 'weaponr'
    );
    if (!torso) {
      throw new Error('Wizard model is missing the Torso bone.');
    }
    if (!weaponBone) {
      const joints = skinnedMesh?.skeleton.bones.map((bone) => bone.name).join(', ') ?? 'none';
      throw new Error(`Wizard model is missing the Weapon.R hand attachment bone. Loaded joints: ${joints}`);
    }
    if (!(staff instanceof THREE.Mesh) || staff.parent !== weaponBone) {
      throw new Error('Wizard staff is not attached to the Weapon.R bone.');
    }

    this.torso = torso;
    this.animatedTorsoQuaternion.copy(torso.quaternion);
    this.staffMesh = staff;
    this.staffMesh.updateWorldMatrix(true, false);
    const staffBounds = this.staffMesh.geometry.boundingBox;
    if (!staffBounds) this.staffMesh.geometry.computeBoundingBox();
    const bounds = this.staffMesh.geometry.boundingBox;
    if (!bounds) throw new Error('Wizard staff geometry has no bounds.');

    const extents = bounds.getSize(new THREE.Vector3());
    const axisIndex = extents.x > extents.y && extents.x > extents.z ? 0 : extents.z > extents.y ? 2 : 1;
    const localAxis = new THREE.Vector3();
    localAxis.setComponent(axisIndex, 1);
    const worldAxis = localAxis.clone().transformDirection(this.staffMesh.matrixWorld);
    const sign = worldAxis.y >= 0 ? 1 : -1;
    const localTip = bounds
      .getCenter(new THREE.Vector3())
      .addScaledVector(localAxis, sign * extents.getComponent(axisIndex) * 0.5);
    this.staffTip.position.copy(localTip);
    this.staffMesh.add(this.staffTip);

    this.staffLight = new THREE.PointLight(0xf59e0b, 0.45, 4.2, 2);
    this.staffTip.add(this.staffLight);

    const lowerClips = gltf.animations.map(createLowerBodyWizardClip);
    const upperClips = gltf.animations.map(createUpperBodyWizardClip);
    this.clipNames = new Set(gltf.animations.map((clip) => clip.name));
    gltf.animations.forEach((clip) => this.clipDurations.set(clip.name, clip.duration));
    this.mixer = new THREE.AnimationMixer(this.scene);
    lowerClips.forEach((clip, idx) => {
      const name = gltf.animations[idx].name;
      this.lowerActions.set(name, this.mixer.clipAction(clip));
    });
    upperClips.forEach((clip, idx) => {
      const name = gltf.animations[idx].name;
      this.upperActions.set(name, this.mixer.clipAction(clip));
    });
    const initialClip = selectWizardLocomotionClip(this.clipNames, 0, false);
    this.transitionLowerTo(initialClip, true, 1);
    this.transitionUpperTo(initialClip, true, 1);
  }

  public getStaffTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.staffTip.updateWorldMatrix(true, false);
    return this.staffTip.getWorldPosition(out);
  }

  public setAim(yaw: number, pitch: number): void {
    this.targetAimYaw = yaw;
    this.targetAimPitch = pitch;
  }

  public setDash(active: boolean, progress: number, localForward: number, localRight: number): void {
    this.dashActive = active;
    this.dashProgress = progress;
    this.dashLocalForward = localForward;
    this.dashLocalRight = localRight;
  }

  public setMotionDetails(verticalVelocity: number, justLanded: boolean, turnRate: number): void {
    this.verticalVelocity = verticalVelocity;
    this.turnRate = THREE.MathUtils.clamp(turnRate, -8, 8);
    if (justLanded && verticalVelocity < -3.2) {
      this.landBounceTimer = 0.24;
      this.landBounceStrength = THREE.MathUtils.clamp((-verticalVelocity - 3.2) / 9.5, 0.25, 1.0);
    }
  }

  public get spellReadyActive(): boolean {
    return this.spellReadyTimer > 0;
  }

  public get landBounceAmount(): number {
    if (this.landBounceTimer <= 0) return 0;
    const t = 1 - this.landBounceTimer / 0.24;
    return Math.sin(t * Math.PI) * this.landBounceStrength;
  }

  public triggerHitReaction(strength: number): void {
    if (strength < 0.14) return;
    this.hitReactVariant = (this.hitReactVariant + 1) % 2;
    const clip =
      this.hitReactVariant % 2 === 1
        ? findAvailableClip(this.clipNames, 'RecieveHit_2', 'RecieveHit', 'Idle_Attacking', 'Idle')
        : findAvailableClip(this.clipNames, 'RecieveHit', 'RecieveHit_2', 'Idle_Attacking', 'Idle');
    const clipDur = clip ? (this.clipDurations.get(clip) ?? 0.42) : 0.38;
    this.hitReactRemaining = Math.min(0.5, clipDur * (0.65 + 0.25 * Math.min(1, strength)));
    this.activeUpperSpellClip = null;
    if (clip) {
      this.transitionLowerTo(clip, false, 1.2);
      this.transitionUpperTo(clip, false, 1.2);
    }
  }

  public triggerCastRecoil(): void {
    const releaseClip = selectWizardReleaseClip(this.clipNames);
    if (!releaseClip) return;

    this.activeUpperSpellClip = releaseClip;
    this.spellReadyTimer = 2.4;
    this.recoilRemaining = Math.min(this.clipDurations.get(releaseClip) ?? 0.35, 0.55);
    this.transitionUpperTo(releaseClip, false, 1.15, 0.08);
  }

  public update(
    delta: number,
    state: WizardModelState
  ): void {
    if (this.disposed) return;

    if (this.hitReactRemaining > 0) {
      this.hitReactRemaining = Math.max(0, this.hitReactRemaining - delta);
    }
    if (this.recoilRemaining > 0) {
      this.recoilRemaining = Math.max(0, this.recoilRemaining - delta);
    }
    if (state.spellCharging || state.lightningCharging || state.runeDrawing) {
      this.spellReadyTimer = 2.4;
    } else if (this.spellReadyTimer > 0) {
      this.spellReadyTimer = Math.max(0, this.spellReadyTimer - delta);
    }
    if (this.landBounceTimer > 0) {
      this.landBounceTimer = Math.max(0, this.landBounceTimer - delta);
    }

    const animInput: WizardAnimStateInput = {
      speedRatio: state.speedRatio,
      airborne: state.airborne,
      spellCharging: state.spellCharging,
      lightningCharging: state.lightningCharging,
      runeDrawing: state.runeDrawing,
      dashActive: this.dashActive,
      recoilRemaining: this.recoilRemaining,
      hitReactRemaining: this.hitReactRemaining,
      spellReadyTimer: this.spellReadyTimer,
    };

    // Lower body ALWAYS drives continuous locomotion (except full-body hit_react / dash).
    const locoState = resolveWizardLocomotionState(animInput);
    const locoClip = selectWizardStateClip(
      this.clipNames,
      locoState,
      state.speedRatio,
      state.airborne,
      this.hitReactVariant
    );
    if (locoClip.clip) {
      this.transitionLowerTo(locoClip.clip, locoClip.loop, locoClip.timeScale);
    }

    // Upper body overlays spell charge / rune / release cleanly above live legs.
    const upperSpellState = resolveWizardUpperBodyState(animInput);
    if (upperSpellState) {
      const spellClip = selectWizardStateClip(
        this.clipNames,
        upperSpellState,
        state.speedRatio,
        state.airborne,
        this.hitReactVariant
      );
      if (spellClip.clip && spellClip.clip !== this.activeUpperSpellClip) {
        this.activeUpperSpellClip = spellClip.clip;
        this.transitionUpperTo(spellClip.clip, false, spellClip.timeScale, 0.12);
      }
    } else {
      this.activeUpperSpellClip = null;
      if (locoClip.clip) {
        this.transitionUpperTo(locoClip.clip, locoClip.loop, locoClip.timeScale, 0.16);
      }
    }

    if (this.fadingLowerAction) {
      this.lowerFadeRemaining -= delta;
      if (this.lowerFadeRemaining <= 0) {
        this.fadingLowerAction.stop();
        this.fadingLowerAction = null;
      }
    }
    if (this.fadingUpperAction) {
      this.upperFadeRemaining -= delta;
      if (this.upperFadeRemaining <= 0) {
        this.fadingUpperAction.stop();
        this.fadingUpperAction = null;
      }
    }

    this.torso.quaternion.copy(this.animatedTorsoQuaternion);
    this.mixer.update(delta);

    this.aimYaw = THREE.MathUtils.damp(this.aimYaw, this.targetAimYaw, 14, delta);
    this.aimPitch = THREE.MathUtils.damp(this.aimPitch, this.targetAimPitch, 14, delta);
    const targetBank =
      state.speedRatio > 0.2 && !this.dashActive
        ? THREE.MathUtils.clamp(-this.turnRate * 0.032, -0.14, 0.14)
        : 0;
    this.smoothTurnBank = THREE.MathUtils.damp(this.smoothTurnBank, targetBank, 10, delta);
    const dashEnvelope = this.dashActive ? Math.sin(this.dashProgress * Math.PI) : 0;
    const facing = this.dashLocalForward >= -0.1 ? 1 : -1;
    const fallLean = state.airborne
      ? THREE.MathUtils.clamp(-this.verticalVelocity * 0.015, -0.12, 0.12)
      : 0;
    this.aimEuler.set(
      this.aimPitch + 0.2 * facing * dashEnvelope + fallLean,
      this.aimYaw,
      -this.dashLocalRight * 0.16 * dashEnvelope + this.smoothTurnBank,
      'YXZ'
    );
    this.aimQuaternion.setFromEuler(this.aimEuler);
    this.animatedTorsoQuaternion.copy(this.torso.quaternion);
    this.torso.quaternion.multiply(this.aimQuaternion);

    // Subtle landing squash/bounce purely on visualRoot (does not touch Rapier capsule or root motion)
    const bounce = this.landBounceAmount;
    const squash = bounce * 0.095;
    this.visualRoot.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    this.visualRoot.position.y = -bounce * 0.08;

    const chargeRatio = state.lightningCharging
      ? state.lightningChargeRatio
      : state.spellCharging
        ? state.spellChargeRatio
        : 0;
    this.staffLight.color.setHex(state.lightningCharging ? 0x67e8f9 : 0xf59e0b);
    this.staffLight.intensity =
      chargeRatio > 0
        ? 0.8 + (state.lightningCharging ? 1.5 : 1.15) * chargeRatio
        : state.runeDrawing
          ? 0.95
          : 0.45;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.scene);
    this.staffTip.removeFromParent();
    this.staffLight.removeFromParent();
    this.visualRoot.removeFromParent();
    this.releaseSharedAsset();
  }

  private transitionLowerTo(
    name: string | null,
    loop: boolean,
    timeScale: number,
    fadeSec = CROSS_FADE_SECONDS
  ): void {
    if (!name) return;
    const next = this.lowerActions.get(name);
    if (!next) return;
    if (name === this.currentLowerActionName) {
      if (loop) next.setEffectiveTimeScale(timeScale);
      return;
    }

    if (this.fadingLowerAction) {
      this.fadingLowerAction.stop();
      this.fadingLowerAction = null;
    }

    const previous = this.currentLowerAction;
    next.reset();
    next.enabled = true;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();

    if (previous) {
      previous.crossFadeTo(next, fadeSec, false);
      this.fadingLowerAction = previous;
      this.lowerFadeRemaining = fadeSec;
    } else {
      next.fadeIn(fadeSec);
    }

    this.currentLowerAction = next;
    this.currentLowerActionName = name;
  }

  private transitionUpperTo(
    name: string | null,
    loop: boolean,
    timeScale: number,
    fadeSec = CROSS_FADE_SECONDS
  ): void {
    if (!name) return;
    const next = this.upperActions.get(name);
    if (!next) return;
    if (name === this.currentUpperActionName) {
      if (loop) next.setEffectiveTimeScale(timeScale);
      return;
    }

    if (this.fadingUpperAction) {
      this.fadingUpperAction.stop();
      this.fadingUpperAction = null;
    }

    const previous = this.currentUpperAction;
    next.reset();
    next.enabled = true;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();

    if (previous) {
      previous.crossFadeTo(next, fadeSec, false);
      this.fadingUpperAction = previous;
      this.upperFadeRemaining = fadeSec;
    } else {
      next.fadeIn(fadeSec);
    }

    this.currentUpperAction = next;
    this.currentUpperActionName = name;
  }
}

export async function createImportedPlayableWizard(
  isSoftwareGl: boolean
): Promise<PlayableWizardRig> {
  const fallbackOptions = { externalAnimation: true };
  const fallback = createPlayableWizard(isSoftwareGl, fallbackOptions);

  try {
    const { gltf, scene, release } = await acquireWizardScene();
    let model: WizardModelVisual;
    let fpViewmodel: WizardViewmodelController;
    try {
      model = new WizardModelVisual(scene, gltf, release, isSoftwareGl);
      fpViewmodel = new WizardViewmodelController(cloneSkeleton(gltf.scene), gltf);
    } catch (error) {
      scene.removeFromParent();
      release();
      throw error;
    }

    if (!fallback.replaceThirdPersonVisual) {
      fpViewmodel.dispose();
      model.dispose();
      throw new Error('Wizard rig does not expose a third-person visual replacement point.');
    }

    fallback.replaceThirdPersonVisual(model.visualRoot);
    if (fallback.fpViewmodelRoot) {
      fallback.fpViewmodelRoot.visible = false;
    }

    const state: WizardModelState = {
      speedRatio: 0,
      airborne: false,
      spellCharging: false,
      spellChargeRatio: 0,
      lightningCharging: false,
      lightningChargeRatio: 0,
      runeDrawing: false,
      dashActive: false,
      dashProgress: 0,
      dashLocalForward: 1,
      dashLocalRight: 0,
    };
    let isFirstPerson = false;
    let disposed = false;

    return {
      ...fallback,
      fpViewmodelRoot: fpViewmodel.fpViewmodelRoot,
      getStaffTipWorldPosition: (out) =>
        isFirstPerson
          ? fpViewmodel.getStaffTipWorldPosition(out)
          : model.getStaffTipWorldPosition(out),
      setFirstPersonViewport: (width, height, fovDeg) => {
        fallback.setFirstPersonViewport?.(width, height, fovDeg);
        fpViewmodel.setViewport(width, height, fovDeg);
      },
      setFirstPersonMode: (enabled) => {
        isFirstPerson = enabled;
        fallback.setFirstPersonMode?.(enabled);
        if (fallback.fpViewmodelRoot) {
          fallback.fpViewmodelRoot.visible = false;
        }
        fpViewmodel.setFirstPersonMode(enabled);
      },
      setMovementState: (speedRatio, isAirborne) => {
        fallback.setMovementState(speedRatio, isAirborne);
        state.speedRatio = speedRatio;
        state.airborne = isAirborne;
      },
      setUpperBodyAimYawOffset: (yawOffset, pitch) => {
        fallback.setUpperBodyAimYawOffset(yawOffset, pitch);
        model.setAim(yawOffset, pitch);
      },
      setSpellState: (charging, chargeRatio, runeDrawing) => {
        fallback.setSpellState?.(charging, chargeRatio, runeDrawing);
        state.spellCharging = charging;
        state.spellChargeRatio = chargeRatio;
        state.runeDrawing = runeDrawing;
      },
      setLightningState: (charging, chargeRatio) => {
        fallback.setLightningState?.(charging, chargeRatio);
        state.lightningCharging = charging;
        state.lightningChargeRatio = chargeRatio;
      },
      setDashState: (active, progress, localForward, localRight) => {
        fallback.setDashState?.(active, progress, localForward, localRight);
        state.dashActive = active;
        state.dashProgress = progress;
        state.dashLocalForward = localForward;
        state.dashLocalRight = localRight;
        model.setDash(active, progress, localForward, localRight);
      },
      setMotionDetails: (verticalVelocity, justLanded, turnRate) => {
        model.setMotionDetails(verticalVelocity, justLanded, turnRate);
      },
      triggerHitReaction: (strength) => {
        model.triggerHitReaction(strength);
        fpViewmodel.triggerHitReaction(strength);
      },
      triggerCastRecoil: (kind) => {
        fallback.triggerCastRecoil?.(kind);
        model.triggerCastRecoil();
        fpViewmodel.triggerCastRecoil(kind);
      },
      update: (elapsed, delta) => {
        fallback.update(elapsed, delta);
        model.update(delta, state);
        fpViewmodel.update(elapsed, delta, {
          ...state,
          spellReadyActive: model.spellReadyActive,
          landBounce: model.landBounceAmount,
        });
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        fpViewmodel.dispose();
        model.dispose();
        fallback.dispose();
      },
    };
  } catch (error) {
    fallbackOptions.externalAnimation = false;
    console.error('Could not load the imported Wizard model; using the procedural character.', error);
    return fallback;
  }
}
