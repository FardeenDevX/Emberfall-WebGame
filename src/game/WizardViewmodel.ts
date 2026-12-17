import * as THREE from 'three';
import { type GLTF } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_VIEW_SCALE = 0.56;
const RIG_ROTATION_X = -1.18;
const RIG_ROTATION_Y = Math.PI + 0.16;
const RIG_ROTATION_Z = 0.12;

const TARGET_FIST_CAMERA_POS = new THREE.Vector3(0.26, -0.175, -0.47);
const TARGET_STAFF_CAMERA_DIR = new THREE.Vector3(-0.11, 0.28, -0.95).normalize();

const RIGHT_ARM_CORE_BONES = new Set([
  'upperarmr',
  'lowerarmr',
  'fistr',
  'fist1r',
  'fist2r',
  'weaponr',
  'thumb1r',
  'thumb2r',
]);

const RIGHT_ARM_SEAM_BONES = new Set(['shoulderr', ...RIGHT_ARM_CORE_BONES]);

const IDLE_CLIP_TRACK_BONES = new Set([
  'upperarmr',
  'lowerarmr',
  'fistr',
  'fist1r',
  'fist2r',
  'weaponr',
  'thumb1r',
  'thumb2r',
]);

const ACTION_FINGER_TRACK_BONES = new Set([
  'fistr',
  'fist1r',
  'fist2r',
  'thumb1r',
  'thumb2r',
]);

export function normalizeWizardNodeName(name: string): string {
  return name.replace(/[^a-z\d]/gi, '').toLowerCase();
}

function getDominantJointIndex(
  jointsAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  weightsAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  vertexIndex: number
): number {
  let bestJoint = Math.round(jointsAttr.getX(vertexIndex));
  let bestWeight = weightsAttr.getX(vertexIndex);

  const yWeight = weightsAttr.getY(vertexIndex);
  if (yWeight > bestWeight) {
    bestWeight = yWeight;
    bestJoint = Math.round(jointsAttr.getY(vertexIndex));
  }

  const zWeight = weightsAttr.getZ(vertexIndex);
  if (zWeight > bestWeight) {
    bestWeight = zWeight;
    bestJoint = Math.round(jointsAttr.getZ(vertexIndex));
  }

  const wWeight = weightsAttr.getW(vertexIndex);
  if (wWeight > bestWeight) {
    bestJoint = Math.round(jointsAttr.getW(vertexIndex));
  }

  return bestJoint;
}

/**
 * Extracts only the triangles belonging to the right sleeve, wrist, fist, and fingers
 * while preserving the complete glTF Skeleton so bone inverse matrices remain valid.
 */
export function extractRightArmSkinIndices(
  geometry: THREE.BufferGeometry,
  allowedCoreJoints: ReadonlySet<number>,
  seamAllowedJoints?: ReadonlySet<number>
): number[] {
  const indexAttr = geometry.getIndex();
  const jointsAttr = geometry.getAttribute('skinIndex');
  const weightsAttr = geometry.getAttribute('skinWeight');
  if (!indexAttr || !jointsAttr || !weightsAttr) {
    return [];
  }

  const seamSet = seamAllowedJoints ?? allowedCoreJoints;
  const kept: number[] = [];

  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);

    const ja = getDominantJointIndex(jointsAttr, weightsAttr, a);
    const jb = getDominantJointIndex(jointsAttr, weightsAttr, b);
    const jc = getDominantJointIndex(jointsAttr, weightsAttr, c);

    const touchesCore =
      allowedCoreJoints.has(ja) ||
      allowedCoreJoints.has(jb) ||
      allowedCoreJoints.has(jc);
    if (!touchesCore) continue;

    if (seamSet.has(ja) && seamSet.has(jb) && seamSet.has(jc)) {
      kept.push(a, b, c);
    }
  }

  return kept;
}

/**
 * Compacts the long bottom pole of the imported Wizard_Staff mesh behind the grip
 * so it sits naturally in first-person camera space without poking behind camera.near.
 */
export function createCompactFirstPersonStaffGeometry(
  source: THREE.BufferGeometry
): THREE.BufferGeometry {
  const compact = source.clone();
  const posAttr = compact.getAttribute('position');
  if (posAttr) {
    const cutoffZ = -0.12;
    const poleCompression = 0.25;
    for (let i = 0; i < posAttr.count; i++) {
      const z = posAttr.getZ(i);
      if (z < cutoffZ) {
        posAttr.setZ(i, cutoffZ + (z - cutoffZ) * poleCompression);
      }
    }
    posAttr.needsUpdate = true;
  }
  compact.computeBoundingBox();
  compact.computeBoundingSphere();
  return compact;
}

function extractTrackBoneName(trackName: string): string {
  const dotIdx = trackName.lastIndexOf('.');
  const nodePath = dotIdx >= 0 ? trackName.slice(0, dotIdx) : trackName;
  const colonIdx = nodePath.lastIndexOf(':');
  const slashIdx = nodePath.lastIndexOf('/');
  const splitIdx = Math.max(colonIdx, slashIdx);
  return normalizeWizardNodeName(splitIdx >= 0 ? nodePath.slice(splitIdx + 1) : nodePath);
}

/**
 * Filters skeletal animation clips to right-arm bones only so torso/head/leg tracks never
 * displace the first-person arm inside camera space.
 */
export function createFirstPersonRightArmClips(
  clips: readonly THREE.AnimationClip[],
  allowedBonesForIdle: ReadonlySet<string> = IDLE_CLIP_TRACK_BONES,
  allowedBonesForAction: ReadonlySet<string> = ACTION_FINGER_TRACK_BONES
): THREE.AnimationClip[] {
  return clips.map((clip) => {
    const cloned = clip.clone();
    const isIdleBaseline = clip.name === 'Idle_Weapon' || clip.name === 'Idle';
    const boneSet = isIdleBaseline ? allowedBonesForIdle : allowedBonesForAction;
    cloned.tracks = cloned.tracks.filter((track) => boneSet.has(extractTrackBoneName(track.name)));
    return cloned;
  });
}

export interface FirstPersonViewmodelState {
  speedRatio: number;
  airborne: boolean;
  spellCharging: boolean;
  spellChargeRatio: number;
  lightningCharging: boolean;
  lightningChargeRatio: number;
  runeDrawing: boolean;
  dashActive: boolean;
  dashProgress: number;
  dashLocalRight: number;
}

export class WizardViewmodelController {
  public readonly fpViewmodelRoot = new THREE.Group();

  private readonly motionPivot = new THREE.Group();
  private readonly anchor = new THREE.Group();
  private readonly rigRot = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly staffMesh: THREE.Mesh;
  private readonly compactStaffGeo: THREE.BufferGeometry;
  private readonly filteredArmGeo: THREE.BufferGeometry;
  private readonly staffTip = new THREE.Object3D();
  private readonly staffLight: THREE.PointLight;

  private readonly baseMotionPos = new THREE.Vector3();
  private readonly baseMotionRot = new THREE.Euler(0, 0, 0, 'YXZ');

  private currentAction: THREE.AnimationAction | null = null;
  private currentActionName: string | null = null;
  private fpBobPhase = 0;
  private recoilRemaining = 0;
  private recoilDuration = 0.28;
  private recoilKind: 'fireball' | 'lightning' | 'rune' = 'fireball';
  private isFirstPerson = false;
  private disposed = false;

  public constructor(
    private readonly clonedScene: THREE.Object3D,
    gltf: GLTF
  ) {
    this.fpViewmodelRoot.name = 'ImportedWizardViewmodelRoot';
    this.fpViewmodelRoot.visible = false;

    this.motionPivot.rotation.order = 'YXZ';
    this.fpViewmodelRoot.add(this.motionPivot);

    this.anchor.scale.setScalar(MODEL_VIEW_SCALE);
    this.motionPivot.add(this.anchor);

    this.rigRot.rotation.set(RIG_ROTATION_X, RIG_ROTATION_Y, RIG_ROTATION_Z, 'YXZ');
    this.anchor.add(this.rigRot);
    this.rigRot.add(this.clonedScene);

    let skinnedMesh: THREE.SkinnedMesh | undefined;
    let staff: THREE.Mesh | undefined;
    const hideableAttachments: THREE.Object3D[] = [];

    this.clonedScene.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh && !skinnedMesh) {
        skinnedMesh = obj;
      } else if (obj instanceof THREE.Mesh) {
        const norm = normalizeWizardNodeName(obj.name);
        if (norm === 'wizardstaff') {
          staff = obj;
        } else {
          hideableAttachments.push(obj);
        }
      }
    });

    if (!skinnedMesh || !staff) {
      throw new Error('Imported Wizard viewmodel requires Wizard.001 SkinnedMesh and Wizard_Staff.');
    }

    for (const attachment of hideableAttachments) {
      attachment.visible = false;
    }

    // Resolve core right-arm & shoulder seam joint indices from the live skeleton
    const coreJointIndices = new Set<number>();
    const seamJointIndices = new Set<number>();
    skinnedMesh.skeleton.bones.forEach((bone, idx) => {
      const norm = normalizeWizardNodeName(bone.name);
      if (RIGHT_ARM_CORE_BONES.has(norm)) coreJointIndices.add(idx);
      if (RIGHT_ARM_SEAM_BONES.has(norm)) seamJointIndices.add(idx);
    });

    const filteredIndices = extractRightArmSkinIndices(
      skinnedMesh.geometry,
      coreJointIndices,
      seamJointIndices
    );
    if (filteredIndices.length === 0) {
      throw new Error('Could not isolate right-arm triangles from imported Wizard mesh.');
    }

    this.filteredArmGeo = skinnedMesh.geometry.clone();
    this.filteredArmGeo.setIndex(filteredIndices);
    this.filteredArmGeo.computeBoundingSphere();
    skinnedMesh.geometry = this.filteredArmGeo;
    skinnedMesh.frustumCulled = false;
    skinnedMesh.castShadow = false;
    skinnedMesh.receiveShadow = false;

    this.compactStaffGeo = createCompactFirstPersonStaffGeometry(staff.geometry);
    staff.geometry = this.compactStaffGeo;
    staff.frustumCulled = false;
    staff.castShadow = false;
    staff.receiveShadow = false;
    this.staffMesh = staff;

    // Locate key bones needed to calibrate exact camera-space framing
    const fistBone = skinnedMesh.skeleton.bones.find(
      (b) => normalizeWizardNodeName(b.name) === 'fistr'
    );
    const weaponBone = skinnedMesh.skeleton.bones.find(
      (b) => normalizeWizardNodeName(b.name) === 'weaponr'
    );
    if (!fistBone || !weaponBone) {
      throw new Error('Imported Wizard viewmodel is missing Fist.R or Weapon.R bone.');
    }

    const clips = createFirstPersonRightArmClips(gltf.animations);
    this.mixer = new THREE.AnimationMixer(this.clonedScene);
    for (const clip of clips) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }

    // Apply Idle_Weapon rest grip immediately at t=0 before solving camera-space anchor
    const idleName = this.actions.has('Idle_Weapon') ? 'Idle_Weapon' : clips[0]?.name;
    if (idleName) {
      const idleAction = this.actions.get(idleName)!;
      idleAction.enabled = true;
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.play();
      this.currentAction = idleAction;
      this.currentActionName = idleName;
      this.mixer.update(0);
    }

    // Solve anchor translation so Fist.R sits cleanly in lower-right foreground
    this.fpViewmodelRoot.updateMatrixWorld(true);
    const fistCamPos = new THREE.Vector3();
    fistBone.getWorldPosition(fistCamPos);
    this.anchor.position.set(
      TARGET_FIST_CAMERA_POS.x - fistCamPos.x,
      TARGET_FIST_CAMERA_POS.y - fistCamPos.y,
      TARGET_FIST_CAMERA_POS.z - fistCamPos.z
    );
    this.fpViewmodelRoot.updateMatrixWorld(true);

    // Orient compacted staff locally on Weapon.R so finial extends forward-upward-left without crosshair overlap
    const invWeaponMat = weaponBone.matrixWorld.clone().invert();
    const localStaffDir = TARGET_STAFF_CAMERA_DIR.clone().transformDirection(invWeaponMat).normalize();
    this.staffMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localStaffDir);
    this.staffMesh.scale.set(0.68, 0.68, 0.60);
    this.staffMesh.position.set(0.01, 0, 0.02);

    const bounds = this.compactStaffGeo.boundingBox;
    const tipZ = bounds ? bounds.max.z : 0.79;
    this.staffTip.position.set(0, 0, tipZ);
    this.staffMesh.add(this.staffTip);

    this.staffLight = new THREE.PointLight(0xf59e0b, 0.25, 3.2, 2);
    this.staffTip.add(this.staffLight);
    this.fpViewmodelRoot.updateMatrixWorld(true);
  }

  public setFirstPersonMode(enabled: boolean): void {
    this.isFirstPerson = enabled;
    this.fpViewmodelRoot.visible = enabled;
    this.staffLight.intensity = enabled ? 0.22 : 0;
  }

  public getStaffTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.fpViewmodelRoot.updateMatrixWorld(true);
    return this.staffTip.getWorldPosition(out);
  }

  public triggerCastRecoil(kind: 'fireball' | 'lightning' | 'rune'): void {
    this.recoilKind = kind;
    this.recoilDuration = kind === 'lightning' ? 0.34 : 0.28;
    this.recoilRemaining = this.recoilDuration;

    const releaseClip = this.actions.has('Staff_Attack')
      ? 'Staff_Attack'
      : this.actions.has('Spell2')
        ? 'Spell2'
        : null;
    if (releaseClip) {
      this.transitionTo(releaseClip, false, 1.35);
    }
  }

  public update(elapsed: number, delta: number, state: FirstPersonViewmodelState): void {
    if (this.disposed || !this.isFirstPerson || !this.fpViewmodelRoot.visible) return;

    // 1. Update skeletal clip blending (finger/wrist articulation on right hand only)
    if (this.recoilRemaining > 0) {
      this.recoilRemaining = Math.max(0, this.recoilRemaining - delta);
      if (this.recoilRemaining === 0) {
        this.transitionTo(this.pickLocomotionClip(state.speedRatio), true, 1);
      }
    } else if (state.lightningCharging && this.actions.has('Spell2')) {
      this.transitionTo('Spell2', false, 1);
    } else if ((state.spellCharging || state.runeDrawing) && this.actions.has('Spell1')) {
      this.transitionTo('Spell1', false, 1);
    } else {
      this.transitionTo(
        this.pickLocomotionClip(state.speedRatio),
        true,
        state.speedRatio > 0.1 ? THREE.MathUtils.clamp(state.speedRatio * 0.9, 0.8, 1.35) : 1
      );
    }

    this.mixer.update(delta);

    // 2. Drive crisp camera-space breathing, step sway, charging pose & recoil on motionPivot
    if (state.speedRatio > 0.05 && !state.airborne) {
      this.fpBobPhase += delta * (6.6 + state.speedRatio * 4.1);
    }

    const idleFloatY = Math.sin(elapsed * 2.0) * 0.005;
    const idleFloatX = Math.cos(elapsed * 1.35) * 0.003;
    const swayAmp = state.airborne ? 0.0025 : Math.min(1.25, state.speedRatio) * 0.01;
    const walkSwayX = Math.cos(this.fpBobPhase * 0.5) * swayAmp;
    const walkSwayY = Math.abs(Math.sin(this.fpBobPhase)) * -swayAmp * 0.82;

    let targetX = this.baseMotionPos.x + idleFloatX + walkSwayX;
    let targetY = this.baseMotionPos.y + idleFloatY + walkSwayY;
    let targetZ = this.baseMotionPos.z;
    let targetRotX = this.baseMotionRot.x + Math.sin(elapsed * 2.0) * 0.01;
    let targetRotY = this.baseMotionRot.y;
    let targetRotZ = this.baseMotionRot.z;

    if (state.airborne) {
      targetY -= 0.014;
      targetRotX -= 0.04;
    }

    if (state.lightningCharging) {
      const c = 0.48 + state.lightningChargeRatio * 0.52;
      const tremor = Math.sin(elapsed * 34) * 0.0026 * state.lightningChargeRatio;
      targetX -= 0.036 * c - tremor;
      targetY += 0.045 * c;
      targetZ -= 0.038 * c;
      targetRotX += 0.14 * c;
      targetRotY += 0.12 * c;
      this.staffLight.color.setHex(0x67e8f9);
      this.staffLight.intensity = 0.85 + state.lightningChargeRatio * 1.45;
    } else if (state.spellCharging) {
      const c = 0.45 + state.spellChargeRatio * 0.55;
      const tremor = Math.sin(elapsed * 28) * 0.002 * state.spellChargeRatio;
      targetX -= 0.028 * c - tremor;
      targetY += 0.032 * c;
      targetZ -= 0.032 * c;
      targetRotX += 0.11 * c;
      targetRotY += 0.09 * c;
      this.staffLight.color.setHex(0xf59e0b);
      this.staffLight.intensity = 0.8 + state.spellChargeRatio * 1.25;
    } else if (state.runeDrawing) {
      targetX += 0.026;
      targetY -= 0.024;
      targetRotX -= 0.1;
      this.staffLight.color.setHex(0x7dd3fc);
      this.staffLight.intensity = 0.65;
    } else {
      this.staffLight.color.setHex(0xf59e0b);
      this.staffLight.intensity = this.recoilRemaining > 0 ? 0.55 : 0.22;
    }

    if (this.recoilRemaining > 0) {
      const u = this.recoilRemaining / this.recoilDuration;
      const kick = Math.sin(u * Math.PI);
      if (this.recoilKind === 'lightning') {
        targetZ += kick * 0.055;
        targetY += kick * 0.025;
        targetRotX += kick * 0.22;
        targetRotZ -= kick * 0.04;
      } else if (this.recoilKind === 'fireball') {
        targetZ += kick * 0.045;
        targetY += kick * 0.02;
        targetRotX += kick * 0.18;
      } else {
        targetZ += kick * 0.025;
        targetY += kick * 0.015;
        targetRotX += kick * 0.1;
      }
    }

    if (
      state.dashActive &&
      !state.spellCharging &&
      !state.lightningCharging &&
      !state.runeDrawing &&
      this.recoilRemaining <= 0
    ) {
      const dashEnv = Math.sin(state.dashProgress * Math.PI);
      targetY -= 0.024 * dashEnv;
      targetZ += 0.025 * dashEnv;
      targetX -= state.dashLocalRight * 0.018 * dashEnv;
      targetRotX -= 0.1 * dashEnv;
      targetRotZ += state.dashLocalRight * 0.08 * dashEnv;
    }

    this.motionPivot.position.x = THREE.MathUtils.damp(this.motionPivot.position.x, targetX, 16, delta);
    this.motionPivot.position.y = THREE.MathUtils.damp(this.motionPivot.position.y, targetY, 16, delta);
    this.motionPivot.position.z = THREE.MathUtils.damp(this.motionPivot.position.z, targetZ, 18, delta);
    this.motionPivot.rotation.x = THREE.MathUtils.damp(this.motionPivot.rotation.x, targetRotX, 15, delta);
    this.motionPivot.rotation.y = THREE.MathUtils.damp(this.motionPivot.rotation.y, targetRotY, 15, delta);
    this.motionPivot.rotation.z = THREE.MathUtils.damp(this.motionPivot.rotation.z, targetRotZ, 15, delta);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.clonedScene);
    this.staffTip.removeFromParent();
    this.staffLight.removeFromParent();
    this.fpViewmodelRoot.removeFromParent();
    this.filteredArmGeo.dispose();
    this.compactStaffGeo.dispose();
  }

  private pickLocomotionClip(speedRatio: number): string | null {
    if (speedRatio > 1.15 && this.actions.has('Run_Weapon')) return 'Run_Weapon';
    if (speedRatio > 0.08 && this.actions.has('Walk')) return 'Walk';
    return this.actions.has('Idle_Weapon') ? 'Idle_Weapon' : null;
  }

  private transitionTo(name: string | null, loop: boolean, timeScale: number): void {
    if (!name) return;
    const next = this.actions.get(name);
    if (!next) return;
    if (name === this.currentActionName) {
      if (loop) next.setEffectiveTimeScale(timeScale);
      return;
    }

    const previous = this.currentAction;
    next.reset();
    next.enabled = true;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();

    if (previous) {
      previous.crossFadeTo(next, 0.16, false);
    } else {
      next.fadeIn(0.16);
    }
    this.currentAction = next;
    this.currentActionName = name;
  }
}
