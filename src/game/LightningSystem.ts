import * as THREE from 'three';
import { EffectsManager } from './Effects';
import type { ExplosionSystem } from './ExplosionSystem';
import { DebrisManager } from './DebrisManager';
import { GAME_CONFIG, logSpellDiagnostic } from './GameConfig';
import { ImpactAudioManager } from './ImpactAudio';
import { PhysicsWorld } from './PhysicsWorld';
import {
  applyBuildingImpact,
  applyFloorboardImpact,
  BuildingDamageResult,
  DestructibleTag,
  resolveDestructibleTag,
} from './VillageBuildings';
import { VillageWorldHandles } from './VillageWorld';
import { PlayableWizardRig } from './Wizard';
import { raycastCollidableTargets } from './SpatialRaycast';

const LIGHTNING_COLOR = 0x67e8f9;
const LIGHTNING_WHITE = 0xe0fbff;
const SPARK_COUNT = 5;
const IMPACT_EPSILON = 0.035;
const PHYSICS_BLOCKER_MARGIN = 0.12;

const _centerNdc = new THREE.Vector2(0, 0);
const _origin = new THREE.Vector3();
const _endpoint = new THREE.Vector3();
const _aimDirection = new THREE.Vector3();
const _beamDirection = new THREE.Vector3();
const _surfaceNormal = new THREE.Vector3();
const _normalMatrix = new THREE.Matrix3();
const _instanceMatrix = new THREE.Matrix4();
const _instanceWorldMatrix = new THREE.Matrix4();

export interface LightningCastResult {
  origin: THREE.Vector3;
  endpoint: THREE.Vector3;
  targetTag?: DestructibleTag;
  damaged: boolean;
  buildingResult?: BuildingDamageResult;
}

function isEffectivelyVisible(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function getHitNormal(
  hit: THREE.Intersection,
  direction: THREE.Vector3,
  out: THREE.Vector3
): THREE.Vector3 {
  if (!hit.face) return out.copy(direction).negate();

  if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
    hit.object.getMatrixAt(hit.instanceId, _instanceMatrix);
    _instanceWorldMatrix.multiplyMatrices(hit.object.matrixWorld, _instanceMatrix);
    _normalMatrix.getNormalMatrix(_instanceWorldMatrix);
  } else {
    _normalMatrix.getNormalMatrix(hit.object.matrixWorld);
  }

  out.copy(hit.face.normal).applyMatrix3(_normalMatrix).normalize();
  return out.lengthSq() > 0.0001 ? out : out.copy(direction).negate();
}

export class LightningSystem {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private debris: DebrisManager;
  private audio: ImpactAudioManager;
  private effects: EffectsManager;
  private explosions: ExplosionSystem | null = null;
  private aimRaycaster = new THREE.Raycaster();

  public setExplosionSystem(explosions: ExplosionSystem | null): void {
    this.explosions = explosions;
  }
  private beamRaycaster = new THREE.Raycaster();
  private charging = false;
  private chargeMs = 0;
  private lastCastMs = -Infinity;
  private firstPersonMode = false;
  private statusMessage: string | null = null;
  private statusTimer = 0;

  private chargeGroup = new THREE.Group();
  private chargeCore: THREE.Mesh;
  private chargeHalo: THREE.Mesh;
  private chargeLight: THREE.PointLight;
  private chargeSparks: THREE.Mesh[] = [];
  private chargeCoreMaterial = new THREE.MeshBasicMaterial({
    color: LIGHTNING_WHITE,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private chargeHaloMaterial = new THREE.MeshBasicMaterial({
    color: LIGHTNING_COLOR,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private chargeSparkMaterial = new THREE.MeshBasicMaterial({
    color: LIGHTNING_WHITE,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private chargeCoreGeometry = new THREE.IcosahedronGeometry(0.055, 1);
  private chargeHaloGeometry = new THREE.TorusGeometry(0.105, 0.006, 6, 24);
  private chargeSparkGeometry = new THREE.OctahedronGeometry(0.018, 0);

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    debris: DebrisManager,
    audio: ImpactAudioManager
  ) {
    this.scene = scene;
    this.physics = physics;
    this.debris = debris;
    this.audio = audio;
    this.effects = new EffectsManager(scene);
    this.effects.warmup();
    this.aimRaycaster.near = 0;
    this.beamRaycaster.near = 0;

    this.chargeCore = new THREE.Mesh(this.chargeCoreGeometry, this.chargeCoreMaterial);
    this.chargeHalo = new THREE.Mesh(this.chargeHaloGeometry, this.chargeHaloMaterial);
    this.chargeHalo.rotation.x = Math.PI * 0.5;
    this.chargeLight = new THREE.PointLight(LIGHTNING_COLOR, 0, 2.4, 2);
    this.chargeLight.visible = true;
    this.chargeGroup.add(this.chargeCore, this.chargeHalo);

    for (let i = 0; i < SPARK_COUNT; i++) {
      const spark = new THREE.Mesh(this.chargeSparkGeometry, this.chargeSparkMaterial);
      this.chargeSparks.push(spark);
      this.chargeGroup.add(spark);
    }

    this.chargeGroup.visible = false;
    this.scene.add(this.chargeGroup, this.chargeLight);
  }

  public get isCharging(): boolean {
    return this.charging;
  }

  public get chargeRatio(): number {
    if (!this.charging) return 0;
    return THREE.MathUtils.clamp(
      this.chargeMs / GAME_CONFIG.spells.lightning.chargeDurationMs,
      0,
      1
    );
  }

  public get feedbackMessage(): string | null {
    return this.statusMessage;
  }

  public get activeLightningCount(): number {
    return this.effects.activeLightningCount;
  }

  public get activeEffectCount(): number {
    return this.effects.activeEffectCount;
  }

  public getCooldownRemainingRatio(): number {
    const cooldown = GAME_CONFIG.spells.lightning.cooldownMs;
    const remaining = cooldown - (performance.now() - this.lastCastMs);
    return THREE.MathUtils.clamp(remaining / cooldown, 0, 1);
  }

  public setFirstPersonMode(enabled: boolean): void {
    this.firstPersonMode = enabled;
  }

  public startCharge(currentMana: number): boolean {
    if (this.charging) return false;
    if (this.getCooldownRemainingRatio() > 0) {
      this.setFeedback('Stormcall is recharging');
      return false;
    }
    if (currentMana < GAME_CONFIG.spells.lightning.manaCost) {
      this.setFeedback('Not enough mana for Stormcall');
      this.audio.playLightningReject();
      return false;
    }

    this.charging = true;
    this.chargeMs = 0;
    this.statusMessage = null;
    this.statusTimer = 0;
    this.chargeGroup.visible = true;
    this.audio.startLightningCharge();
    return true;
  }

  public cancelCharge(): void {
    if (!this.charging) return;
    this.charging = false;
    this.chargeMs = 0;
    this.chargeGroup.visible = false;
    this.chargeLight.intensity = 0;
    this.audio.stopLightningCharge();
  }

  public releaseAndCast(
    camera: THREE.PerspectiveCamera,
    wizard: Pick<PlayableWizardRig, 'getStaffTipWorldPosition'>,
    world: VillageWorldHandles,
    consumeMana: (amount: number) => boolean
  ): LightningCastResult | null {
    if (!this.charging) return null;

    const chargeRatio = this.chargeRatio;
    this.cancelCharge();
    const cost = GAME_CONFIG.spells.lightning.manaCost;
    if (!consumeMana(cost)) {
      this.setFeedback('Not enough mana for Stormcall');
      this.audio.playLightningReject();
      return null;
    }

    this.lastCastMs = performance.now();
    wizard.getStaffTipWorldPosition(_origin);
    camera.updateMatrixWorld(true);
    world.group.updateMatrixWorld(true);
    camera.getWorldDirection(_aimDirection).normalize();

    const result = this.resolveBeamTarget(camera, world);
    this.effects.spawnLightningArc(
      _origin,
      _endpoint,
      LIGHTNING_COLOR,
      false,
      GAME_CONFIG.spells.lightning.visualLifetimeSec
    );
    this.audio.playLightningDischarge(chargeRatio);
    this.setFeedback('STORMCALL RELEASED', 1.1);

    let damaged = false;
    let buildingResult: BuildingDamageResult | undefined;
    const tag = result.targetTag;
    let prevStage: number | undefined;
    let nextStage: number | undefined;
    if (tag?.buildingId) {
      prevStage = world.buildings.find((b) => b.id === tag.buildingId)?.damageStage;
    }

    if (tag?.kind === 'floorboard' && tag.plankId) {
      const plank = world.buildings
        .flatMap((building) => building.floorboards)
        .find((floorboard) => floorboard.id === tag.plankId);
      const previousHealth = plank?.health;
      const broke = applyFloorboardImpact(
        world.buildings,
        tag.plankId,
        GAME_CONFIG.spells.lightning.damage,
        _endpoint,
        this.physics,
        this.debris,
        _surfaceNormal
      );
      damaged =
        broke ||
        Boolean(plank && previousHealth !== undefined && plank.health < previousHealth);
    } else if (tag?.kind === 'building' && tag.buildingId) {
      const targetBuilding = world.buildings.find((b) => b.id === tag.buildingId);
      buildingResult = applyBuildingImpact(
        world.buildings,
        tag.buildingId,
        GAME_CONFIG.spells.lightning.damage,
        _endpoint,
        this.physics,
        this.debris
      );
      damaged = buildingResult.hitBuilding;
      if (buildingResult.hitBuilding && targetBuilding && this.explosions) {
        this.explosions.applyExternalBlockImpact(
          targetBuilding,
          _endpoint,
          3.2 + chargeRatio * 1.4,
          GAME_CONFIG.spells.lightning.damage,
          8.5 + chargeRatio * 5.0,
          _surfaceNormal,
          4
        );
      }
      if (buildingResult.collapsedNow) this.audio.playBuildingCollapse();
    }

    if (tag?.buildingId) {
      nextStage = world.buildings.find((b) => b.id === tag.buildingId)?.damageStage;
    }

    logSpellDiagnostic({
      spell: 'stormcall',
      hitObjectName: result.hitObjectName,
      parentChain: result.parentChain,
      buildingId: tag?.buildingId,
      sectionKey: tag?.sectionKey ?? tag?.plankId,
      kind: tag?.kind,
      distance: Number(_origin.distanceTo(_endpoint).toFixed(2)),
      impactPoint: [
        Number(_endpoint.x.toFixed(2)),
        Number(_endpoint.y.toFixed(2)),
        Number(_endpoint.z.toFixed(2)),
      ],
      destructible: Boolean(tag?.buildingId || tag?.kind === 'floorboard'),
      damageApplied: damaged ? GAME_CONFIG.spells.lightning.damage : 0,
      prevStage,
      nextStage,
      note: result.note,
    });

    return {
      origin: _origin.clone(),
      endpoint: _endpoint.clone(),
      targetTag: tag,
      damaged,
      buildingResult,
    };
  }

  private resolveBeamTarget(
    camera: THREE.PerspectiveCamera,
    world: VillageWorldHandles
  ): {
    targetTag?: DestructibleTag;
    hitObjectName?: string;
    parentChain?: string;
    note?: string;
  } {
    const config = GAME_CONFIG.spells.lightning;
    const minAimDist = this.firstPersonMode ? 0.35 : 4.2;
    this.aimRaycaster.far = config.maxRange + camera.position.distanceTo(_origin);
    this.aimRaycaster.setFromCamera(_centerNdc, camera);
    const crosshairHits = raycastCollidableTargets(
      this.aimRaycaster,
      world.collidableTargets,
      true
    );
    const crosshairHit = crosshairHits.find(
      (hit) => hit.distance >= minAimDist && isEffectivelyVisible(hit.object)
    );
    const crosshairHitInRange =
      crosshairHit !== undefined && _origin.distanceTo(crosshairHit.point) <= config.maxRange;

    if (crosshairHitInRange && crosshairHit) {
      _endpoint.copy(crosshairHit.point);
    } else {
      _endpoint.copy(_origin).addScaledVector(_aimDirection, config.maxRange);
    }

    _beamDirection.subVectors(_endpoint, _origin);
    const beamDistance = _beamDirection.length();
    if (beamDistance <= 0.0001) {
      _endpoint.copy(_origin).addScaledVector(_aimDirection, config.maxRange);
      _beamDirection.copy(_aimDirection).multiplyScalar(config.maxRange);
    }
    const boundedBeamDistance = Math.min(config.maxRange, _beamDirection.length());
    _beamDirection.normalize();
    this.beamRaycaster.far = boundedBeamDistance + IMPACT_EPSILON * 2;
    this.beamRaycaster.set(_origin, _beamDirection);

    const beamHits = raycastCollidableTargets(
      this.beamRaycaster,
      world.collidableTargets,
      true
    );
    const beamHit = beamHits.find((hit) => isEffectivelyVisible(hit.object));
    let targetTag =
      crosshairHitInRange && crosshairHit ? resolveDestructibleTag(crosshairHit.object) : undefined;
    let hitObject = crosshairHitInRange ? crosshairHit?.object : undefined;
    let note: string | undefined;

    if (beamHit && beamHit.distance <= boundedBeamDistance + IMPACT_EPSILON * 2) {
      _endpoint.copy(beamHit.point);
      targetTag = resolveDestructibleTag(beamHit.object);
      hitObject = beamHit.object;
      getHitNormal(beamHit, _beamDirection, _surfaceNormal);
    } else {
      _surfaceNormal.copy(_beamDirection).negate();
    }

    const physicsHit = this.physics.castStaticRay(
      _origin,
      _beamDirection,
      Math.min(config.maxRange, _origin.distanceTo(_endpoint))
    );
    if (
      physicsHit &&
      (!beamHit || physicsHit.distance < beamHit.distance - PHYSICS_BLOCKER_MARGIN)
    ) {
      const physTag = this.physics.getColliderTag(physicsHit.colliderHandle);
      // If the physics blocker belongs to the SAME building already targeted by the visual mesh,
      // preserve the visual hit and building tag rather than discarding damage!
      if (
        physTag?.buildingId &&
        targetTag?.buildingId &&
        physTag.buildingId === targetTag.buildingId
      ) {
        note = 'same_building_collider_ignored';
      } else {
        _endpoint.set(physicsHit.point.x, physicsHit.point.y, physicsHit.point.z);
        _surfaceNormal.set(
          physicsHit.normal.x,
          physicsHit.normal.y,
          physicsHit.normal.z
        );
        if (physTag?.buildingId) {
          targetTag = {
            kind: physTag.kind === 'floorboard' ? 'floorboard' : 'building',
            buildingId: physTag.buildingId,
            sectionKey: physTag.sectionKey,
            plankId: physTag.plankId,
            surfaceMaterial: physTag.kind === 'floorboard' ? 'wood' : 'stone',
          };
          note = 'resolved_via_physics_tag';
        } else {
          targetTag = undefined;
          note = 'blocked_by_static_physics';
        }
      }
    }

    let parentChain: string | undefined;
    if (hitObject) {
      const names: string[] = [];
      let cur: THREE.Object3D | null = hitObject;
      for (let i = 0; i < 4 && cur; i++) {
        names.push(cur.name || cur.type);
        cur = cur.parent;
      }
      parentChain = names.join(' <- ');
    }

    return { targetTag, hitObjectName: hitObject?.name, parentChain, note };
  }

  public update(
    delta: number,
    elapsed: number,
    wizard: Pick<PlayableWizardRig, 'getStaffTipWorldPosition'>
  ): void {
    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - delta);
      if (this.statusTimer === 0) this.statusMessage = null;
    }

    if (this.charging) {
      this.chargeMs += delta * 1000;
      wizard.getStaffTipWorldPosition(_origin);
      this.chargeGroup.position.copy(_origin);
      const ratio = this.chargeRatio;
      const pulse = 1 + Math.sin(elapsed * 24) * 0.08;
      const chargeScale = (0.9 + ratio * 0.45) * pulse;
      this.chargeGroup.scale.setScalar(this.firstPersonMode ? 0.78 : 1);
      this.chargeCore.scale.setScalar(chargeScale);
      this.chargeHalo.scale.setScalar(0.85 + ratio * 0.55);
      this.chargeHalo.rotation.z += delta * (2.1 + ratio * 2.6);
      this.chargeCoreMaterial.opacity = 0.78 + ratio * 0.2;
      this.chargeHaloMaterial.opacity = 0.36 + ratio * 0.45;
      this.chargeLight.position.copy(_origin);
      this.chargeLight.intensity = (0.75 + ratio * 2.4) * (this.firstPersonMode ? 0.55 : 1);
      for (let i = 0; i < this.chargeSparks.length; i++) {
        const angle = elapsed * (3.4 + ratio * 2.2) + (i / SPARK_COUNT) * Math.PI * 2;
        const radius = 0.075 + Math.sin(elapsed * 13 + i) * 0.018;
        this.chargeSparks[i].position.set(
          Math.cos(angle) * radius,
          Math.sin(angle * 1.4) * radius,
          Math.sin(angle) * radius
        );
        this.chargeSparks[i].scale.setScalar(0.55 + ratio * 0.8);
      }
      this.audio.updateLightningCharge(ratio);
    } else if (this.chargeLight.intensity !== 0) {
      this.chargeLight.intensity = 0;
    }

    this.effects.update(delta);
  }

  private setFeedback(message: string, duration = 2.2): void {
    this.statusMessage = message;
    this.statusTimer = duration;
  }

  public dispose(): void {
    this.cancelCharge();
    this.effects.dispose();
    this.scene.remove(this.chargeGroup, this.chargeLight);
    this.chargeCoreGeometry.dispose();
    this.chargeHaloGeometry.dispose();
    this.chargeSparkGeometry.dispose();
    this.chargeCoreMaterial.dispose();
    this.chargeHaloMaterial.dispose();
    this.chargeSparkMaterial.dispose();
  }
}
