import * as THREE from 'three';
import { type GLTF } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_VIEW_SCALE = 0.56;
const RIG_ROTATION_X = -1.12;
const RIG_ROTATION_Y = Math.PI + 0.14;
const RIG_ROTATION_Z = 0.10;

const TARGET_FIST_CAMERA_POS = new THREE.Vector3(0.305, -0.092, -0.545);
// Slightly inward & lifted forward casting vector so the crystal finial reads clearly ahead of the grip
const TARGET_STAFF_CAMERA_DIR = new THREE.Vector3(-0.072, 0.285, -0.956).normalize();
const TARGET_STAFF_UP_HINT = new THREE.Vector3(0, 1, 0);
const FP_STAFF_UNIFORM_SCALE = 0.56;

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

// Keep UpperArm.R, LowerArm.R, and Weapon.R locked at the calibrated Idle_Weapon rest grip pose
// baked during setup; runtime skeletal clips only articulate the wrist & fingers so idle/cast loops
// never drag the arm or wand downward behind the bottom HUD spell dock.
const RIGHT_HAND_FINGER_BONES = new Set([
  'fistr',
  'fist1r',
  'fist2r',
  'thumb1r',
  'thumb2r',
]);

export interface SpellDockNdcBounds {
  minX: number;
  maxX: number;
  minY: number;
  topY: number;
}

/**
 * Mirrors GameHUD + src/index.css layout rules for `#spell-hotbar` so the first-person viewmodel
 * keeps a guaranteed safe-area margin above and to the right of the spell dock across viewports.
 */
export function computeSpellDockNdcBounds(
  viewportWidth: number,
  viewportHeight: number
): SpellDockNdcBounds {
  const w = Math.max(320, viewportWidth);
  const h = Math.max(240, viewportHeight);

  const isCompactMobile = w <= 600;
  const slotSize = isCompactMobile
    ? 54
    : Math.min(72, Math.max(58, w * 0.05));
  const slotGap = isCompactMobile
    ? 2
    : Math.min(8, Math.max(4, w * 0.006));
  const bottomContainerPad = w >= 768 ? 24 : w >= 640 ? 16 : 10;
  // .rpg-panel-inset (13px border each side = 26px) + p-1.5 (6px padding each side = 12px)
  const chromeSize = 38;

  const dockWidth = slotSize * 4 + slotGap * 3 + chromeSize;
  const dockHeight = slotSize + chromeSize;

  const halfW = dockWidth * 0.5;
  const dockLeftPx = w * 0.5 - halfW;
  const dockRightPx = w * 0.5 + halfW;
  const dockBottomPx = h - bottomContainerPad;
  const dockTopPx = dockBottomPx - dockHeight;

  return {
    minX: (dockLeftPx / w) * 2 - 1,
    maxX: (dockRightPx / w) * 2 - 1,
    minY: 1 - (dockBottomPx / h) * 2,
    topY: 1 - (dockTopPx / h) * 2,
  };
}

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
    const poleCompression = 0.2;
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
 * Filters skeletal animation clips to wrist & finger bones only so torso/shoulder/elbow tracks
 * cannot overwrite the calibrated camera-space anchor or drag the wand behind the spell dock.
 */
export function createFirstPersonRightArmClips(
  clips: readonly THREE.AnimationClip[],
  allowedBonesForIdle: ReadonlySet<string> = RIGHT_HAND_FINGER_BONES,
  allowedBonesForAction: ReadonlySet<string> = RIGHT_HAND_FINGER_BONES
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
  spellReadyActive?: boolean;
  landBounce?: number;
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
  private readonly fistBone: THREE.Bone;
  private readonly staffTip = new THREE.Object3D();
  private readonly staffLight: THREE.PointLight;

  private readonly baseMotionPos = new THREE.Vector3();
  private readonly baseMotionRot = new THREE.Euler(0, 0, 0, 'YXZ');

  private currentAction: THREE.AnimationAction | null = null;
  private currentActionName: string | null = null;
  private fpIdlePhase = 0;
  private fpBobPhase = 0;
  private recoilRemaining = 0;
  private recoilDuration = 0.28;
  private recoilKind: 'fireball' | 'lightning' | 'rune' = 'fireball';
  private hitReactRemaining = 0;
  private hitReactStrength = 0;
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
    this.fistBone = fistBone;

    // Step 1: Evaluate full Idle_Weapon at t=0, snapshot posed bone transforms, and write them
    // permanently back onto the bones after detaching the setup mixer so UpperArm.R, LowerArm.R,
    // Shoulder.R, and Weapon.R keep the exact natural grip posture forever.
    const fullIdleClip =
      gltf.animations.find((clip) => clip.name === 'Idle_Weapon') ??
      gltf.animations.find((clip) => clip.name === 'Idle');
    if (fullIdleClip) {
      const setupMixer = new THREE.AnimationMixer(this.clonedScene);
      const setupAction = setupMixer.clipAction(fullIdleClip);
      setupAction.enabled = true;
      setupAction.play();
      setupMixer.update(0);

      const bakedPose = skinnedMesh.skeleton.bones.map((bone) => ({
        bone,
        pos: bone.position.clone(),
        quat: bone.quaternion.clone(),
        scale: bone.scale.clone(),
      }));

      setupMixer.stopAllAction();
      setupMixer.uncacheRoot(this.clonedScene);

      for (const entry of bakedPose) {
        entry.bone.position.copy(entry.pos);
        entry.bone.quaternion.copy(entry.quat);
        entry.bone.scale.copy(entry.scale);
      }
    }

    // Step 2: Initialize runtime animation mixer with wrist/finger-only tracks and apply t=0 rest pose
    // BEFORE calibrating anchor & staff direction so runtime matches setup 1:1.
    const clips = createFirstPersonRightArmClips(gltf.animations);
    this.mixer = new THREE.AnimationMixer(this.clonedScene);
    for (const clip of clips) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }

    const bounds = this.compactStaffGeo.boundingBox;
    const tipZ = bounds ? bounds.max.z : 0.79;
    this.staffMesh.scale.setScalar(FP_STAFF_UNIFORM_SCALE);
    this.staffTip.position.set(0, 0, tipZ);
    this.staffMesh.add(this.staffTip);

    // Glow sits directly inside the ornate crystal head rather than floating off the apex
    this.staffLight = new THREE.PointLight(0xf59e0b, 0.28, 3.4, 2);
    this.staffLight.position.set(0, 0, Math.max(0.45, tipZ - 0.1));
    this.staffMesh.add(this.staffLight);

    this.snapToRestPose();

    // Step 3: Solve anchor translation so Fist.R sits cleanly above & right of the spell dock
    this.fpViewmodelRoot.updateMatrixWorld(true);
    const fistCamPos = new THREE.Vector3();
    this.fistBone.getWorldPosition(fistCamPos);
    this.anchor.position.set(
      TARGET_FIST_CAMERA_POS.x - fistCamPos.x,
      TARGET_FIST_CAMERA_POS.y - fistCamPos.y,
      TARGET_FIST_CAMERA_POS.z - fistCamPos.z
    );
    this.fpViewmodelRoot.updateMatrixWorld(true);

    // Step 4: Compute true curled palm grip center from Fist.R / Fist1.R / Thumb2.R so the
    // cylindrical staff handle (local z=0, r=0.022m) passes cleanly through the closed hand.
    const fist1Bone = skinnedMesh.skeleton.bones.find(
      (b) => normalizeWizardNodeName(b.name) === 'fist1r'
    );
    const thumb2Bone = skinnedMesh.skeleton.bones.find(
      (b) => normalizeWizardNodeName(b.name) === 'thumb2r'
    );
    const palmCamPos = new THREE.Vector3();
    this.fistBone.getWorldPosition(palmCamPos);
    if (fist1Bone) {
      const f1 = new THREE.Vector3();
      fist1Bone.getWorldPosition(f1);
      palmCamPos.lerp(f1, 0.52);
    }
    if (thumb2Bone) {
      const t2 = new THREE.Vector3();
      thumb2Bone.getWorldPosition(t2);
      palmCamPos.lerp(t2, 0.22);
    }

    const invWeaponMat = weaponBone.matrixWorld.clone().invert();
    const palmLocal = palmCamPos.clone().applyMatrix4(invWeaponMat);
    this.staffMesh.position.copy(palmLocal);

    // Step 5: Build a deterministic orthonormal grip basis (no unconstrained axial roll!)
    // so the ornate crystal head faces forward toward the casting direction upright.
    const gripForward = TARGET_STAFF_CAMERA_DIR.clone().transformDirection(invWeaponMat).normalize();
    const camUpLocal = TARGET_STAFF_UP_HINT.clone().transformDirection(invWeaponMat).normalize();
    const gripRight = new THREE.Vector3().crossVectors(camUpLocal, gripForward);
    if (gripRight.lengthSq() < 1e-6) {
      gripRight.set(1, 0, 0);
    } else {
      gripRight.normalize();
    }
    const gripUp = new THREE.Vector3().crossVectors(gripForward, gripRight).normalize();
    const basisMat = new THREE.Matrix4().makeBasis(gripRight, gripUp, gripForward);
    this.staffMesh.quaternion.setFromRotationMatrix(basisMat);
    this.fpViewmodelRoot.updateMatrixWorld(true);
  }

  /**
   * Computes a safe-area offset on motionPivot relative to the static anchor whenever viewport
   * aspect or FOV changes so the hand and wand never intersect `#spell-hotbar` at any resolution.
   */
  public setViewport(viewportWidth: number, viewportHeight: number, fovDeg: number): void {
    if (this.disposed || viewportWidth <= 0 || viewportHeight <= 0) return;

    const dockBounds = computeSpellDockNdcBounds(viewportWidth, viewportHeight);
    const aspect = viewportWidth / viewportHeight;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));

    // Temporarily measure staff extrema at zero motionPivot offset relative to camera origin
    const prevPos = this.motionPivot.position.clone();
    const prevRot = this.motionPivot.rotation.clone();
    this.motionPivot.position.set(0, 0, 0);
    this.motionPivot.rotation.set(0, 0, 0, 'YXZ');
    this.fpViewmodelRoot.updateMatrixWorld(true);

    const posAttr = this.compactStaffGeo.getAttribute('position');
    const localToCam = new THREE.Matrix4().multiplyMatrices(
      this.fpViewmodelRoot.matrixWorld.clone().invert(),
      this.staffMesh.matrixWorld
    );
    const v = new THREE.Vector3();
    let minY = Infinity;
    let minXInDockBand = Infinity;

    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(localToCam);
      const camZ = Math.max(0.15, -v.z);
      const ndcY = v.y / (camZ * tanHalfFov);
      const ndcX = v.x / (camZ * tanHalfFov * aspect);

      minY = Math.min(minY, ndcY);
      if (ndcY <= dockBounds.topY + 0.04) {
        minXInDockBand = Math.min(minXInDockBand, ndcX);
      }
    }

    let safeOffsetX = 0;
    let safeOffsetY = 0;
    const dockRightSafeX = dockBounds.maxX + 0.05;
    const dockTopSafeY = dockBounds.topY + 0.045;

    // If the wand lower shaft enters the dock's horizontal band below the top clearance,
    // lift vertically so it stays strictly above the spell dock while keeping right framing.
    if (minY < dockTopSafeY && minXInDockBand < dockRightSafeX) {
      const targetRaiseNdc = Math.max(0, dockTopSafeY - minY);
      safeOffsetY = Math.min(0.065, targetRaiseNdc * 0.28);
      safeOffsetX = Math.min(0.045, Math.max(0, (dockRightSafeX - minXInDockBand) * 0.35));
    }

    // Clamp excess horizontal drift on narrower viewports so Fist.R stays cleanly inside right viewport edge
    const fistCam = new THREE.Vector3();
    this.fistBone.getWorldPosition(fistCam);
    fistCam.applyMatrix4(this.fpViewmodelRoot.matrixWorld.clone().invert());
    const fistNdcX =
      (fistCam.x + safeOffsetX) /
      (Math.max(0.2, -fistCam.z) * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5)) * aspect);
    if (fistNdcX > 0.78) {
      safeOffsetX -= (fistNdcX - 0.78) * 0.22;
    }

    this.baseMotionPos.set(safeOffsetX, safeOffsetY, 0);
    if (this.recoilRemaining <= 0) {
      this.motionPivot.position.copy(this.baseMotionPos);
      this.motionPivot.rotation.copy(this.baseMotionRot);
    } else {
      this.motionPivot.position.copy(prevPos);
      this.motionPivot.rotation.copy(prevRot);
    }
    this.fpViewmodelRoot.updateMatrixWorld(true);
  }

  public setFirstPersonMode(enabled: boolean): void {
    const enteringFirstPerson = enabled && !this.isFirstPerson;
    this.isFirstPerson = enabled;
    this.fpViewmodelRoot.visible = enabled;
    this.staffLight.intensity = enabled ? 0.22 : 0;
    if (enteringFirstPerson || enabled) {
      this.snapToRestPose();
    }
  }

  public getStaffTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.fpViewmodelRoot.updateMatrixWorld(true);
    return this.staffTip.getWorldPosition(out);
  }

  public triggerHitReaction(strength: number): void {
    if (strength < 0.14) return;
    this.hitReactRemaining = 0.28;
    this.hitReactStrength = THREE.MathUtils.clamp(strength, 0.2, 1.0);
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

    // 1. Update skeletal clip blending (wrist & finger grip only; arm anchor remains rock-solid)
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

    // 2. Drive smooth camera-space breathing, step sway, charging pose & recoil on motionPivot
    // using an internal phase starting at 0 so frame 1 never jumps downward relative to baseMotionPos.
    this.fpIdlePhase += delta;
    if (state.speedRatio > 0.05 && !state.airborne) {
      this.fpBobPhase += delta * (6.6 + state.speedRatio * 4.1);
    }

    const idleFloatY = Math.sin(this.fpIdlePhase * 2.0) * 0.0028;
    const idleFloatX = (1 - Math.cos(this.fpIdlePhase * 1.35)) * 0.0018;
    const swayAmp = state.airborne ? 0.0025 : Math.min(1.25, state.speedRatio) * 0.0095;
    const walkSwayX = Math.cos(this.fpBobPhase * 0.5) * swayAmp - (this.fpBobPhase === 0 ? swayAmp : 0);
    const walkSwayY = Math.abs(Math.sin(this.fpBobPhase)) * -swayAmp * 0.72;

    let targetX = this.baseMotionPos.x + idleFloatX + walkSwayX;
    let targetY = this.baseMotionPos.y + idleFloatY + walkSwayY;
    let targetZ = this.baseMotionPos.z;
    let targetRotX = this.baseMotionRot.x + Math.sin(this.fpIdlePhase * 2.0) * 0.005;
    let targetRotY = this.baseMotionRot.y;
    let targetRotZ = this.baseMotionRot.z;

    if (state.airborne) {
      targetY -= 0.012;
      targetRotX -= 0.036;
    }

    if (state.lightningCharging) {
      const c = 0.48 + state.lightningChargeRatio * 0.52;
      const tremor = Math.sin(elapsed * 34) * 0.0024 * state.lightningChargeRatio;
      targetX -= 0.032 * c - tremor;
      targetY += 0.042 * c;
      targetZ -= 0.034 * c;
      targetRotX += 0.14 * c;
      targetRotY += 0.11 * c;
      this.staffLight.color.setHex(0x67e8f9);
      this.staffLight.intensity = 0.85 + state.lightningChargeRatio * 1.45;
    } else if (state.spellCharging) {
      const c = 0.45 + state.spellChargeRatio * 0.55;
      const tremor = Math.sin(elapsed * 28) * 0.0018 * state.spellChargeRatio;
      targetX -= 0.024 * c - tremor;
      targetY += 0.03 * c;
      targetZ -= 0.028 * c;
      targetRotX += 0.11 * c;
      targetRotY += 0.08 * c;
      this.staffLight.color.setHex(0xf59e0b);
      this.staffLight.intensity = 0.8 + state.spellChargeRatio * 1.25;
    } else if (state.runeDrawing) {
      targetX += 0.022;
      targetY -= 0.016;
      targetRotX -= 0.09;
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
      targetY -= 0.018 * dashEnv;
      targetZ += 0.022 * dashEnv;
      targetX -= state.dashLocalRight * 0.016 * dashEnv;
      targetRotX -= 0.09 * dashEnv;
      targetRotZ += state.dashLocalRight * 0.07 * dashEnv;
    }

    if (this.hitReactRemaining > 0) {
      this.hitReactRemaining = Math.max(0, this.hitReactRemaining - delta);
      const u = this.hitReactRemaining / 0.28;
      const kick = Math.sin(u * Math.PI) * this.hitReactStrength;
      targetY -= kick * 0.014;
      targetZ += kick * 0.032;
      targetRotX -= kick * 0.095;
      targetRotZ += kick * 0.08;
    }

    if (state.landBounce && state.landBounce > 0.01) {
      targetY -= state.landBounce * 0.012;
      targetRotX -= state.landBounce * 0.04;
    } else if (
      state.spellReadyActive &&
      !state.spellCharging &&
      !state.lightningCharging &&
      !state.runeDrawing &&
      this.recoilRemaining <= 0 &&
      state.speedRatio <= 0.1
    ) {
      targetY += Math.sin(this.fpIdlePhase * 3.1) * 0.002 + 0.006;
      targetRotX += 0.024;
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

  private snapToRestPose(): void {
    this.fpIdlePhase = 0;
    this.fpBobPhase = 0;
    this.recoilRemaining = 0;
    this.motionPivot.position.copy(this.baseMotionPos);
    this.motionPivot.rotation.copy(this.baseMotionRot);

    this.mixer.stopAllAction();
    this.currentAction = null;
    this.currentActionName = null;

    const idleName = this.actions.has('Idle_Weapon')
      ? 'Idle_Weapon'
      : this.actions.keys().next().value ?? null;
    if (idleName) {
      const idleAction = this.actions.get(idleName)!;
      idleAction.reset();
      idleAction.enabled = true;
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.setEffectiveTimeScale(1);
      idleAction.setEffectiveWeight(1);
      idleAction.play();
      this.currentAction = idleAction;
      this.currentActionName = idleName;
      this.mixer.update(0);
    }

    this.fpViewmodelRoot.updateMatrixWorld(true);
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
