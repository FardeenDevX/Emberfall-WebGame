import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { createPlayableWizard, type PlayableWizardRig } from './Wizard';
import { WizardFirstPersonViewmodel, type WizardViewmodelState } from './WizardViewmodel';

const WIZARD_MODEL_URL = '/assets/characters/wizard/Wizard.gltf';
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

export function createRootMotionFreeWizardClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const result = clip.clone();
  result.tracks = result.tracks.filter(
    (track) => !/(^|[.:])Root\.(position|quaternion|rotation)$/.test(track.name)
  );
  return result;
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

type WizardModelState = WizardViewmodelState;

class WizardModelVisual {
  public readonly visualRoot = new THREE.Group();

  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly clipNames: ReadonlySet<string>;
  private readonly torso: THREE.Bone;
  private readonly staffMesh: THREE.Mesh;
  private readonly staffTip = new THREE.Object3D();
  private readonly staffLight: THREE.PointLight;
  private readonly aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly aimQuaternion = new THREE.Quaternion();
  private readonly animatedTorsoQuaternion = new THREE.Quaternion();
  private currentAction: THREE.AnimationAction | null = null;
  private currentActionName: string | null = null;
  private fadingAction: THREE.AnimationAction | null = null;
  private fadeRemaining = 0;
  private activeChargeClip: string | null = null;
  private recoilRemaining = 0;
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

    this.staffLight = new THREE.PointLight(0xf59e0b, 0.7, 4.5, 2);
    this.staffTip.add(this.staffLight);

    const clips = gltf.animations.map(createRootMotionFreeWizardClip);
    this.clipNames = new Set(clips.map((clip) => clip.name));
    this.mixer = new THREE.AnimationMixer(this.scene);
    clips.forEach((clip) => this.actions.set(clip.name, this.mixer.clipAction(clip)));
    this.transitionTo(
      selectWizardLocomotionClip(this.clipNames, 0, false),
      true,
      1
    );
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

  public triggerCastRecoil(): void {
    const releaseClip = selectWizardReleaseClip(this.clipNames);
    if (!releaseClip) return;

    this.activeChargeClip = null;
    this.recoilRemaining = this.actions.get(releaseClip)?.getClip().duration ?? 0.35;
    this.transitionTo(releaseClip, false, 1);
  }

  public update(
    delta: number,
    state: WizardModelState
  ): void {
    if (this.disposed) return;

    const chargeClip = state.lightningCharging
      ? selectWizardChargeClip(this.clipNames, true)
      : state.spellCharging || state.runeDrawing
        ? selectWizardChargeClip(this.clipNames, false)
        : null;

    if (this.recoilRemaining > 0) {
      this.recoilRemaining = Math.max(0, this.recoilRemaining - delta);
      if (this.recoilRemaining === 0) {
        this.transitionTo(
          selectWizardLocomotionClip(this.clipNames, state.speedRatio, state.airborne),
          true,
          this.getLocomotionSpeed(state.speedRatio)
        );
      }
    } else {
      if (chargeClip !== this.activeChargeClip) {
        this.activeChargeClip = chargeClip;
        if (chargeClip) {
          this.transitionTo(chargeClip, false, 1);
        } else {
          this.transitionTo(
            selectWizardLocomotionClip(this.clipNames, state.speedRatio, state.airborne),
            true,
            this.getLocomotionSpeed(state.speedRatio)
          );
        }
      } else if (!chargeClip && this.currentActionName !== 'Staff_Attack') {
        this.transitionTo(
          selectWizardLocomotionClip(this.clipNames, state.speedRatio, state.airborne),
          true,
          this.getLocomotionSpeed(state.speedRatio)
        );
      }
    }

    if (this.fadingAction) {
      this.fadeRemaining -= delta;
      if (this.fadeRemaining <= 0) {
        this.fadingAction.stop();
        this.fadingAction = null;
      }
    }

    this.torso.quaternion.copy(this.animatedTorsoQuaternion);
    this.mixer.update(delta);

    this.aimYaw = THREE.MathUtils.damp(this.aimYaw, this.targetAimYaw, 14, delta);
    this.aimPitch = THREE.MathUtils.damp(this.aimPitch, this.targetAimPitch, 14, delta);
    const dashEnvelope = this.dashActive ? Math.sin(this.dashProgress * Math.PI) : 0;
    const facing = this.dashLocalForward >= -0.1 ? 1 : -1;
    this.aimEuler.set(
      this.aimPitch + 0.2 * facing * dashEnvelope,
      this.aimYaw,
      -this.dashLocalRight * 0.16 * dashEnvelope,
      'YXZ'
    );
    this.aimQuaternion.setFromEuler(this.aimEuler);
    this.animatedTorsoQuaternion.copy(this.torso.quaternion);
    this.torso.quaternion.multiply(this.aimQuaternion);

    const chargeRatio = state.lightningCharging
      ? state.lightningChargeRatio
      : state.spellCharging
        ? state.spellChargeRatio
        : 0;
    this.staffLight.color.setHex(state.lightningCharging ? 0x67e8f9 : 0xf59e0b);
    this.staffLight.intensity =
      chargeRatio > 0
        ? 1.25 + (state.lightningCharging ? 2.2 : 1.7)
        : state.runeDrawing
          ? 1.5
          : 0.7;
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

  private getLocomotionSpeed(speedRatio: number): number {
    if (speedRatio <= 0.06) return 1;
    return speedRatio >= 1.2
      ? THREE.MathUtils.clamp(speedRatio * 0.88, 1.05, 1.45)
      : THREE.MathUtils.clamp(speedRatio, 0.82, 1.12);
  }

  private transitionTo(
    name: string | null,
    loop: boolean,
    timeScale: number
  ): void {
    if (!name) return;
    const next = this.actions.get(name);
    if (!next) return;
    if (name === this.currentActionName) {
      if (loop) next.setEffectiveTimeScale(timeScale);
      return;
    }

    if (this.fadingAction) {
      this.fadingAction.stop();
      this.fadingAction = null;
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
      previous.crossFadeTo(next, CROSS_FADE_SECONDS, false);
      this.fadingAction = previous;
      this.fadeRemaining = CROSS_FADE_SECONDS;
    } else {
      next.fadeIn(CROSS_FADE_SECONDS);
    }

    this.currentAction = next;
    this.currentActionName = name;
  }
}

export async function createImportedPlayableWizard(
  isSoftwareGl: boolean
): Promise<PlayableWizardRig> {
  const fallbackOptions = { externalAnimation: true };
  const fallback = createPlayableWizard(isSoftwareGl, fallbackOptions);
  let model: WizardModelVisual | null = null;
  let viewmodel: WizardFirstPersonViewmodel | null = null;

  try {
    const { gltf, scene, release } = await acquireWizardScene();
    try {
      model = new WizardModelVisual(scene, gltf, release, isSoftwareGl);
    } catch (error) {
      scene.removeFromParent();
      release();
      throw error;
    }

    const viewmodelAsset = await acquireWizardScene();
    try {
      viewmodel = new WizardFirstPersonViewmodel(
        viewmodelAsset.scene,
        viewmodelAsset.gltf.animations,
        viewmodelAsset.release
      );
    } catch (error) {
      viewmodelAsset.scene.removeFromParent();
      viewmodelAsset.release();
      throw error;
    }

    const importedModel = model;
    const firstPersonViewmodel = viewmodel;
    if (!importedModel || !firstPersonViewmodel) {
      throw new Error('Wizard model and first-person viewmodel were not initialized.');
    }
    if (!fallback.replaceThirdPersonVisual) {
      throw new Error('Wizard rig does not expose a third-person visual replacement point.');
    }
    if (!fallback.fpViewmodelRoot) {
      throw new Error('Wizard rig does not expose a first-person viewmodel attachment point.');
    }

    fallback.replaceThirdPersonVisual(importedModel.visualRoot);
    fallback.fpViewmodelRoot.clear();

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
      fpViewmodelRoot: firstPersonViewmodel.root,
      getStaffTipWorldPosition: (out) =>
        isFirstPerson
          ? firstPersonViewmodel.getStaffTipWorldPosition(out)
          : importedModel.getStaffTipWorldPosition(out),
      setFirstPersonMode: (enabled) => {
        isFirstPerson = enabled;
        fallback.setFirstPersonMode?.(enabled);
        firstPersonViewmodel.setVisible(enabled);
      },
      setMovementState: (speedRatio, isAirborne) => {
        fallback.setMovementState(speedRatio, isAirborne);
        state.speedRatio = speedRatio;
        state.airborne = isAirborne;
      },
      setUpperBodyAimYawOffset: (yawOffset, pitch) => {
        fallback.setUpperBodyAimYawOffset(yawOffset, pitch);
        importedModel.setAim(yawOffset, pitch);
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
        importedModel.setDash(active, progress, localForward, localRight);
      },
      triggerCastRecoil: (kind) => {
        fallback.triggerCastRecoil?.(kind);
        importedModel.triggerCastRecoil();
        firstPersonViewmodel.triggerCastRecoil(kind);
      },
      update: (elapsed, delta) => {
        fallback.update(elapsed, delta);
        importedModel.update(delta, state);
        firstPersonViewmodel.update(elapsed, delta, state);
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        firstPersonViewmodel.dispose();
        importedModel.dispose();
        fallback.dispose();
      },
    };
  } catch (error) {
    viewmodel?.dispose();
    model?.dispose();
    fallbackOptions.externalAnimation = false;
    console.error('Could not load the imported Wizard model; using the procedural character.', error);
    return fallback;
  }
}
