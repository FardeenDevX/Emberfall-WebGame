import * as THREE from 'three';

const RIGHT_ARM_JOINTS = new Set([
  'shoulderr',
  'upperarmr',
  'lowerarmr',
  'fistr',
  'fist1r',
  'fist2r',
  'thumb1r',
  'thumb2r',
  'weaponr',
]);
const ARM_TRIANGLE_WEIGHT = 0.8;
const VIEWMODEL_DEPTH = 0.82;
const VIEWMODEL_BASE_SCALE = 0.3;
const RECOIL_SECONDS = 0.36;
const CROSS_FADE_SECONDS = 0.16;
const BASE_FOV = 58;

export interface WizardViewmodelState {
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

export interface WizardViewmodelLayout {
  depth: number;
  scale: number;
  anchorX: number;
  anchorY: number;
}

export function calculateWizardViewmodelLayout(
  fov: number,
  aspect: number,
  near: number
): WizardViewmodelLayout {
  const safeFov = THREE.MathUtils.clamp(fov, 1, 150);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const depth = Math.max(VIEWMODEL_DEPTH, near + 0.5);
  const halfHeight = depth * Math.tan(THREE.MathUtils.degToRad(safeFov * 0.5));
  const halfWidth = halfHeight * safeAspect;
  const fovScale = Math.tan(THREE.MathUtils.degToRad(safeFov * 0.5)) /
    Math.tan(THREE.MathUtils.degToRad(BASE_FOV * 0.5));

  return {
    depth,
    scale: VIEWMODEL_BASE_SCALE * fovScale * (depth / VIEWMODEL_DEPTH),
    anchorX: halfWidth * 0.2,
    anchorY: halfHeight * 0.14,
  };
}

function normalizeBoneName(name: string): string {
  return name.replace(/[^a-z\d]/gi, '').toLowerCase();
}

export function extractWizardRightArmGeometry(
  source: THREE.BufferGeometry,
  bones: readonly THREE.Bone[],
  minimumTriangleWeight = ARM_TRIANGLE_WEIGHT
): THREE.BufferGeometry {
  const skinIndex = source.getAttribute('skinIndex');
  const skinWeight = source.getAttribute('skinWeight');
  const position = source.getAttribute('position');
  if (!skinIndex || !skinWeight || !position) {
    throw new Error('Wizard body mesh is missing position or skinning attributes.');
  }
  if (skinIndex.count !== position.count || skinWeight.count !== position.count) {
    throw new Error('Wizard body mesh skinning attributes do not match its vertex count.');
  }

  const armBoneIndices = new Set<number>();
  bones.forEach((bone, index) => {
    if (RIGHT_ARM_JOINTS.has(normalizeBoneName(bone.name))) armBoneIndices.add(index);
  });
  if (armBoneIndices.size === 0) {
    throw new Error('Wizard skeleton has no right-arm skinning joints.');
  }

  const vertexArmWeights = new Float32Array(position.count);
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    let armWeight = 0;
    for (let influence = 0; influence < skinIndex.itemSize; influence += 1) {
      if (armBoneIndices.has(skinIndex.getComponent(vertex, influence))) {
        armWeight += skinWeight.getComponent(vertex, influence);
      }
    }
    vertexArmWeights[vertex] = armWeight;
  }

  const sourceIndex = source.getIndex();
  const elementCount = sourceIndex?.count ?? position.count;
  const indices: number[] = [];
  for (let element = 0; element + 2 < elementCount; element += 3) {
    const a = sourceIndex ? sourceIndex.getX(element) : element;
    const b = sourceIndex ? sourceIndex.getX(element + 1) : element + 1;
    const c = sourceIndex ? sourceIndex.getX(element + 2) : element + 2;
    const averageArmWeight =
      (vertexArmWeights[a] + vertexArmWeights[b] + vertexArmWeights[c]) / 3;
    if (averageArmWeight < minimumTriangleWeight) continue;
    indices.push(a, b, c);
  }

  if (indices.length === 0) {
    throw new Error('Wizard body mesh has no triangles weighted to the right arm.');
  }

  const result = source.clone();
  const IndexArray = position.count > 65535 ? Uint32Array : Uint16Array;
  result.setIndex(new THREE.BufferAttribute(new IndexArray(indices), 1));
  result.clearGroups();
  result.addGroup(0, indices.length, 0);
  const bounds = new THREE.Box3();
  const vertex = new THREE.Vector3();
  indices.forEach((index) => bounds.expandByPoint(vertex.fromBufferAttribute(position, index)));
  result.boundingBox = bounds;
  result.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  return result;
}

function findClipName(
  clipNames: ReadonlySet<string>,
  ...candidates: string[]
): string | null {
  return candidates.find((candidate) => clipNames.has(candidate)) ?? null;
}

export function selectWizardViewmodelClip(
  clipNames: ReadonlySet<string>,
  state: WizardViewmodelState,
  releasing: boolean
): string | null {
  if (releasing) {
    return findClipName(clipNames, 'Staff_Attack', 'Spell2', 'Spell1', 'Idle_Weapon', 'Idle');
  }
  if (state.lightningCharging) {
    return findClipName(clipNames, 'Spell2', 'Spell1', 'Idle_Weapon', 'Idle');
  }
  if (state.spellCharging) {
    return findClipName(clipNames, 'Spell1', 'Spell2', 'Idle_Weapon', 'Idle');
  }
  if (state.runeDrawing) {
    return findClipName(clipNames, 'Idle_Weapon', 'Idle');
  }
  if (state.speedRatio > 0.06) {
    return state.speedRatio >= 1.2
      ? findClipName(clipNames, 'Run_Weapon', 'Run', 'Walk', 'Idle_Weapon', 'Idle')
      : findClipName(clipNames, 'Walk', 'Run_Weapon', 'Run', 'Idle_Weapon', 'Idle');
  }
  return findClipName(clipNames, 'Idle_Weapon', 'Idle');
}

function withoutRootMotion(clip: THREE.AnimationClip): THREE.AnimationClip {
  const result = clip.clone();
  result.tracks = result.tracks.filter(
    (track) => !/(^|[.:])Root\.(position|quaternion|rotation)$/.test(track.name)
  );
  return result;
}

export class WizardFirstPersonViewmodel {
  public readonly root = new THREE.Group();
  public readonly clipNames: ReadonlySet<string>;
  public currentClipName: string | null = null;
  public readonly armMesh: THREE.SkinnedMesh;
  public readonly staffMesh: THREE.Mesh;

  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly staffTip = new THREE.Object3D();
  private readonly staffLight = new THREE.PointLight(0xf59e0b, 0.45, 2.4, 2);
  private readonly basePosition = new THREE.Vector3();
  private readonly anchorPositionScratch = new THREE.Vector3();
  private readonly poseOffset = new THREE.Vector3();
  private readonly targetPoseOffset = new THREE.Vector3();
  private readonly targetRotation = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly armGeometry: THREE.BufferGeometry;
  private readonly shoulderBone: THREE.Bone;
  private readonly scene: THREE.Object3D;
  private readonly releaseSharedAsset: () => void;
  private fadingAction: THREE.AnimationAction | null = null;
  private fadeRemaining = 0;
  private releaseRemaining = 0;
  private releaseDuration = 0;
  private recoilElapsed = 0;
  private recoilKind: 'fireball' | 'lightning' | 'rune' = 'fireball';
  private gaitPhase = 0;
  private lastFov = Number.NaN;
  private lastAspect = Number.NaN;
  private disposed = false;

  public constructor(
    scene: THREE.Object3D,
    animations: readonly THREE.AnimationClip[],
    releaseSharedAsset: () => void
  ) {
    this.scene = scene;
    this.releaseSharedAsset = releaseSharedAsset;
    this.root.name = 'WizardFirstPersonViewmodel';
    this.root.visible = false;
    this.scene.rotation.y = Math.PI;
    this.root.add(this.scene);

    let armMesh: THREE.SkinnedMesh | undefined;
    let staffMesh: THREE.Mesh | undefined;
    const meshesToRemove: THREE.Mesh[] = [];
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object instanceof THREE.SkinnedMesh && !armMesh) {
        armMesh = object;
      } else if (normalizeBoneName(object.name) === 'wizardstaff') {
        staffMesh = object;
      } else {
        meshesToRemove.push(object);
      }
    });

    if (!armMesh) throw new Error('Wizard viewmodel is missing its skinned body mesh.');
    if (!staffMesh) throw new Error('Wizard viewmodel is missing the imported staff mesh.');
    const shoulderBone = armMesh.skeleton.bones.find(
      (bone) => normalizeBoneName(bone.name) === 'shoulderr'
    );
    const weaponBone = armMesh.skeleton.bones.find(
      (bone) => normalizeBoneName(bone.name) === 'weaponr'
    );
    if (!shoulderBone) throw new Error('Wizard skeleton has no right shoulder anchor bone.');
    if (!weaponBone || staffMesh.parent !== weaponBone) {
      throw new Error('Wizard viewmodel staff is not attached to its right-hand bone.');
    }

    this.armGeometry = extractWizardRightArmGeometry(
      armMesh.geometry,
      armMesh.skeleton.bones
    );
    armMesh.geometry = this.armGeometry;
    armMesh.castShadow = false;
    armMesh.receiveShadow = false;
    staffMesh.castShadow = false;
    meshesToRemove.forEach((mesh) => mesh.removeFromParent());

    this.armMesh = armMesh;
    this.staffMesh = staffMesh;
    this.shoulderBone = shoulderBone;

    this.staffMesh.geometry.computeBoundingBox();
    const bounds = this.staffMesh.geometry.boundingBox;
    if (!bounds) throw new Error('Wizard staff geometry has no bounds.');
    const extents = bounds.getSize(new THREE.Vector3());
    const axisIndex =
      extents.x > extents.y && extents.x > extents.z ? 0 : extents.z > extents.y ? 2 : 1;
    const localAxis = new THREE.Vector3().setComponent(axisIndex, 1);
    this.scene.updateMatrixWorld(true);
    const worldAxis = localAxis.clone().transformDirection(this.staffMesh.matrixWorld);
    const sign = worldAxis.y >= 0 ? 1 : -1;
    this.staffTip.position
      .copy(bounds.getCenter(new THREE.Vector3()))
      .addScaledVector(localAxis, sign * extents.getComponent(axisIndex) * 0.5);
    this.staffMesh.add(this.staffTip);
    this.staffTip.add(this.staffLight);

    const clips = animations.map(withoutRootMotion);
    this.clipNames = new Set(clips.map((clip) => clip.name));
    this.mixer = new THREE.AnimationMixer(this.scene);
    clips.forEach((clip) => this.actions.set(clip.name, this.mixer.clipAction(clip)));
    this.transitionTo(selectWizardViewmodelClip(this.clipNames, this.emptyState(), false), true, 1);
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public getStaffTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.staffTip.updateWorldMatrix(true, false);
    return this.staffTip.getWorldPosition(out);
  }

  public triggerCastRecoil(kind: 'fireball' | 'lightning' | 'rune'): void {
    this.recoilKind = kind;
    this.recoilElapsed = 0;
    const releaseClipName = selectWizardViewmodelClip(
      this.clipNames,
      this.emptyState(),
      true
    );
    const releaseClip = releaseClipName ? this.actions.get(releaseClipName)?.getClip() : undefined;
    this.releaseDuration = Math.max(RECOIL_SECONDS, releaseClip?.duration ?? 0);
    this.releaseRemaining = this.releaseDuration;
    this.transitionTo(releaseClipName, false, 1);
  }

  public update(
    elapsed: number,
    delta: number,
    state: WizardViewmodelState
  ): void {
    if (this.disposed) return;
    const safeDelta = Math.max(0, delta);
    const camera = this.root.parent;
    if (camera instanceof THREE.PerspectiveCamera) this.syncCameraPlacement(camera);

    if (this.releaseRemaining > 0) {
      this.releaseRemaining = Math.max(0, this.releaseRemaining - safeDelta);
      this.recoilElapsed += safeDelta;
    }

    const releasing = this.releaseRemaining > 0;
    const desiredClip = selectWizardViewmodelClip(this.clipNames, state, releasing);
    const looping = !releasing && !state.spellCharging && !state.lightningCharging;
    const speed = state.speedRatio >= 1.2 ? THREE.MathUtils.clamp(state.speedRatio * 0.85, 1, 1.4) : 1;
    this.transitionTo(desiredClip, looping, speed);

    if (this.fadingAction) {
      this.fadeRemaining -= safeDelta;
      if (this.fadeRemaining <= 0) {
        this.fadingAction.stop();
        this.fadingAction = null;
      }
    }
    this.mixer.update(safeDelta);
    this.updateSecondaryMotion(elapsed, safeDelta, state);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.scene);
    this.staffTip.removeFromParent();
    this.staffLight.removeFromParent();
    this.root.removeFromParent();
    this.armGeometry.dispose();
    this.releaseSharedAsset();
  }

  private syncCameraPlacement(camera: THREE.PerspectiveCamera): void {
    if (this.lastFov === camera.fov && this.lastAspect === camera.aspect) return;
    this.lastFov = camera.fov;
    this.lastAspect = camera.aspect;

    const layout = calculateWizardViewmodelLayout(camera.fov, camera.aspect, camera.near);
    this.scene.scale.setScalar(layout.scale);
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.updateWorldMatrix(true, true);
    this.shoulderBone.getWorldPosition(this.anchorPositionScratch);
    this.root.worldToLocal(this.anchorPositionScratch);

    this.basePosition.set(
      layout.anchorX - this.anchorPositionScratch.x,
      layout.anchorY - this.anchorPositionScratch.y,
      -layout.depth - this.anchorPositionScratch.z
    );
    this.root.position.copy(this.basePosition);
  }

  private updateSecondaryMotion(
    elapsed: number,
    delta: number,
    state: WizardViewmodelState
  ): void {
    const moving = state.speedRatio > 0.06 && !state.airborne;
    const sprinting = state.speedRatio >= 1.2;
    if (moving) this.gaitPhase += delta * (sprinting ? 11.5 : 8);

    const idleAmount = moving ? 0 : 1;
    const moveAmount = moving ? Math.min(1, state.speedRatio / (sprinting ? 1.5 : 1)) : 0;
    this.targetPoseOffset.set(
      Math.cos(this.gaitPhase * 0.5) * (sprinting ? 0.016 : 0.008) * moveAmount +
        Math.sin(elapsed * 1.1) * 0.003 * idleAmount,
      Math.abs(Math.sin(this.gaitPhase)) * -(sprinting ? 0.014 : 0.007) * moveAmount +
        Math.sin(elapsed * 1.8) * 0.004 * idleAmount,
      0
    );
    this.targetRotation.set(
      Math.sin(elapsed * 1.2) * 0.01 * idleAmount,
      0,
      Math.cos(this.gaitPhase) * (sprinting ? 0.035 : 0.018) * moveAmount,
      'YXZ'
    );

    if (state.lightningCharging) {
      const charge = THREE.MathUtils.clamp(state.lightningChargeRatio, 0, 1);
      this.targetPoseOffset.x -= 0.025 + charge * 0.018;
      this.targetPoseOffset.y += 0.045 + charge * 0.028;
      this.targetPoseOffset.z -= 0.014;
      this.targetRotation.x += 0.16 + charge * 0.08;
      this.targetRotation.z -= 0.09;
    } else if (state.spellCharging) {
      const charge = THREE.MathUtils.clamp(state.spellChargeRatio, 0, 1);
      this.targetPoseOffset.x -= 0.018 + charge * 0.014;
      this.targetPoseOffset.y += 0.03 + charge * 0.02;
      this.targetPoseOffset.z -= 0.01;
      this.targetRotation.x += 0.11 + charge * 0.07;
      this.targetRotation.z -= 0.06;
    } else if (state.runeDrawing) {
      this.targetPoseOffset.y -= 0.012;
      this.targetRotation.x -= 0.06;
    }

    if (state.dashActive) {
      const envelope = Math.sin(THREE.MathUtils.clamp(state.dashProgress, 0, 1) * Math.PI);
      this.targetPoseOffset.x += state.dashLocalRight * 0.025 * envelope;
      this.targetPoseOffset.y -= 0.022 * envelope;
      this.targetPoseOffset.z -= 0.04 * envelope;
      this.targetRotation.z -= state.dashLocalRight * 0.08 * envelope;
      this.targetRotation.x += 0.08 * envelope;
    }

    const recoilEnvelope =
      this.releaseRemaining > 0
        ? Math.sin(Math.PI * THREE.MathUtils.clamp(this.recoilElapsed / RECOIL_SECONDS, 0, 1))
        : 0;
    if (recoilEnvelope > 0) {
      const strength = this.recoilKind === 'lightning' ? 1.18 : this.recoilKind === 'rune' ? 0.72 : 1;
      this.targetPoseOffset.z += 0.065 * recoilEnvelope * strength;
      this.targetPoseOffset.y += 0.024 * recoilEnvelope;
      this.targetRotation.x += 0.2 * recoilEnvelope * strength;
      this.targetRotation.z -= 0.045 * recoilEnvelope;
    }

    const stiffness = moving ? (sprinting ? 20 : 15) : 12;
    this.poseOffset.x = THREE.MathUtils.damp(this.poseOffset.x, this.targetPoseOffset.x, stiffness, delta);
    this.poseOffset.y = THREE.MathUtils.damp(this.poseOffset.y, this.targetPoseOffset.y, stiffness, delta);
    this.poseOffset.z = THREE.MathUtils.damp(this.poseOffset.z, this.targetPoseOffset.z, stiffness, delta);
    this.root.position.copy(this.basePosition).add(this.poseOffset);
    this.root.rotation.x = THREE.MathUtils.damp(this.root.rotation.x, this.targetRotation.x, 14, delta);
    this.root.rotation.y = THREE.MathUtils.damp(this.root.rotation.y, this.targetRotation.y, 14, delta);
    this.root.rotation.z = THREE.MathUtils.damp(this.root.rotation.z, this.targetRotation.z, 14, delta);

    this.staffLight.color.setHex(state.lightningCharging ? 0x67e8f9 : 0xf59e0b);
    this.staffLight.intensity = state.lightningCharging
      ? 0.7 + THREE.MathUtils.clamp(state.lightningChargeRatio, 0, 1) * 1.5
      : state.spellCharging
        ? 0.7 + THREE.MathUtils.clamp(state.spellChargeRatio, 0, 1) * 1.2
        : state.runeDrawing
          ? 0.85
          : 0.45;
  }

  private transitionTo(name: string | null, loop: boolean, timeScale: number): void {
    if (!name) return;
    const next = this.actions.get(name);
    if (!next) return;
    if (name === this.currentClipName) {
      if (loop) next.setEffectiveTimeScale(timeScale);
      return;
    }

    if (this.fadingAction) {
      this.fadingAction.stop();
      this.fadingAction = null;
    }
    const previous = this.currentClipName ? this.actions.get(this.currentClipName) : null;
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
    this.currentClipName = name;
  }

  private emptyState(): WizardViewmodelState {
    return {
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
  }
}
