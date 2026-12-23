import * as THREE from 'three';
import { GAME_CONFIG, logSpellDiagnostic } from './GameConfig';
import { DebrisManager } from './DebrisManager';
import { ImpactAudioManager, SurfaceMaterial } from './ImpactAudio';
import { PhysicsWorld } from './PhysicsWorld';
import {
  applyBuildingImpact,
  applyFloorboardImpact,
  BuildingDamageResult,
  DestructibleTag,
  resolveDestructibleTag,
} from './VillageBuildings';
import {
  getGroundSurfaceMaterial,
  groundHeightAt,
  VillageWorldHandles,
} from './VillageWorld';
import { PlayableWizardRig } from './Wizard';
import type { ExplosionContext, ExplosionSystem } from './ExplosionSystem';
import { raycastCollidableTargets } from './SpatialRaycast';

interface FireballSlot {
  active: boolean;
  group: THREE.Group;
  core: THREE.Mesh;
  corona: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  power: number;
  chargeRatio: number;
  radius: number;
  targetScale: number;
  age: number;
  maxAge: number;
  trailTimer: number;
}

interface TrailEmber {
  active: boolean;
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

export interface FireballHitEvent {
  point: THREE.Vector3;
  surfaceMaterial: SurfaceMaterial;
  buildingResult?: BuildingDamageResult;
}

const _centerNDC = new THREE.Vector2(0, 0);
const _staffPos = new THREE.Vector3();
const _aimTarget = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _normalMatrix = new THREE.Matrix3();
const _instMatrix = new THREE.Matrix4();
const _instWorldMatrix = new THREE.Matrix4();

const BROAD_BUILDING_SECTION_RE = /^(wall_|upper_|roof_front|roof_back|gable|interior_floor|plinth)/;

function isBroadScorchSurface(tag: DestructibleTag): boolean {
  if (tag.kind === 'ground') return true;
  if (tag.kind === 'building') {
    return !tag.sectionKey || BROAD_BUILDING_SECTION_RE.test(tag.sectionKey);
  }
  return false;
}

function isEffectivelyVisible(obj: THREE.Object3D | null): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

export class FireballSystem {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private debris: DebrisManager;
  private audio: ImpactAudioManager;
  private explosions: ExplosionSystem | null = null;
  private getExplosionContext: (() => ExplosionContext) | null = null;

  private aimRaycaster = new THREE.Raycaster();
  private sweepRaycaster = new THREE.Raycaster();

  private pool: FireballSlot[] = [];
  private trailPool: TrailEmber[] = [];

  private charging = false;
  private chargeMs = 0;
  private lastLaunchMs = -9999;
  private upperBodyAimTimer = 0;
  private firstPersonMode = false;

  // Charging orb attached in world space at staff tip.
  // Always-visible fixed light pool keeps NUM_POINT_LIGHTS constant (prevents shader recompiles).
  private chargeGroup = new THREE.Group();
  private chargeCore: THREE.Mesh;
  private chargeCorona: THREE.Mesh;
  private chargeLight: THREE.PointLight;
  private activeLights: THREE.PointLight[] = [];

  // Shared geometries & materials
  private coreGeo = new THREE.SphereGeometry(0.22, 14, 12);
  private coronaGeo = new THREE.IcosahedronGeometry(0.32, 1);
  private trailGeo = new THREE.OctahedronGeometry(0.08, 0);

  private coreMat = new THREE.MeshBasicMaterial({ color: 0xfff7cc });
  private coronaMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private trailMat = new THREE.MeshBasicMaterial({
    color: 0xff922b,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  public onHit?: (event: FireballHitEvent) => void;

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

    this.aimRaycaster.far = 90;

    // Charging visual orb (light lives directly on scene so hiding chargeGroup never flips NUM_POINT_LIGHTS)
    this.chargeCore = new THREE.Mesh(this.coreGeo, this.coreMat);
    this.chargeCorona = new THREE.Mesh(this.coronaGeo, this.coronaMat);
    this.chargeLight = new THREE.PointLight(0xff8a2b, 0, 6.5, 2);
    this.chargeLight.visible = true;
    this.chargeGroup.add(this.chargeCore, this.chargeCorona);
    this.chargeGroup.visible = false;
    this.scene.add(this.chargeGroup, this.chargeLight);

    // Fixed pool of 2 always-visible lights shared by active airborne fireballs
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xff7b29, 0, 8.5, 2);
      light.visible = true;
      this.scene.add(light);
      this.activeLights.push(light);
    }

    // Pre-allocate 10 reusable fireball projectiles (no per-slot PointLight)
    for (let i = 0; i < 10; i++) {
      const group = new THREE.Group();
      const core = new THREE.Mesh(this.coreGeo, this.coreMat);
      const corona = new THREE.Mesh(this.coronaGeo, this.coronaMat);
      group.add(core, corona);
      group.visible = false;
      this.scene.add(group);

      this.pool.push({
        active: false,
        group,
        core,
        corona,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        damage: GAME_CONFIG.spells.fireball.damage,
        power: 1,
        chargeRatio: 0,
        radius: GAME_CONFIG.spells.fireball.radius,
        targetScale: 1,
        age: 0,
        maxAge: 3.2,
        trailTimer: 0,
      });
    }

    // Pre-allocate 64 reusable trail ember particles
    for (let i = 0; i < 64; i++) {
      const mesh = new THREE.Mesh(this.trailGeo, this.trailMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.trailPool.push({
        active: false,
        mesh,
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 0.32,
      });
    }
  }

  public get isCharging(): boolean {
    return this.charging;
  }

  public get isAimingUpperBody(): boolean {
    return this.charging || this.upperBodyAimTimer > 0;
  }

  public get chargeRatio(): number {
    if (!this.charging) return 0;
    const { minChargeMs, maxChargeMs } = GAME_CONFIG.spells.fireball;
    return THREE.MathUtils.clamp(
      (this.chargeMs - minChargeMs) / (maxChargeMs - minChargeMs),
      0,
      1
    );
  }

  public getCooldownRemainingRatio(): number {
    const elapsed = performance.now() - this.lastLaunchMs;
    const cd = GAME_CONFIG.spells.fireball.cooldownMs;
    if (elapsed >= cd) return 0;
    return Math.max(0, Math.min(1, (cd - elapsed) / cd));
  }

  public setFirstPersonMode(enabled: boolean): void {
    this.firstPersonMode = enabled;
  }

  public setExplosionSystem(
    explosions: ExplosionSystem,
    getContext: () => ExplosionContext
  ): void {
    this.explosions = explosions;
    this.getExplosionContext = getContext;
  }

  public startCharge(currentMana: number): boolean {
    if (this.charging) return false;
    const now = performance.now();
    if (now - this.lastLaunchMs < GAME_CONFIG.spells.fireball.cooldownMs) return false;
    if (currentMana < GAME_CONFIG.spells.fireball.manaCost) return false;

    this.charging = true;
    this.chargeMs = 0;
    this.chargeGroup.visible = true;
    this.chargeGroup.scale.setScalar(this.firstPersonMode ? 0.14 : 0.35);
    this.audio.startChargeHum();
    return true;
  }

  public cancelCharge(): void {
    if (!this.charging) return;
    this.charging = false;
    this.chargeMs = 0;
    this.chargeGroup.visible = false;
    this.chargeLight.intensity = 0;
    this.audio.stopChargeHum();
  }

  public computeCrosshairAimTarget(
    camera: THREE.PerspectiveCamera,
    world: VillageWorldHandles,
    outTarget: THREE.Vector3
  ): THREE.Vector3 {
    this.aimRaycaster.setFromCamera(_centerNDC, camera);
    const hits = raycastCollidableTargets(this.aimRaycaster, world.collidableTargets, true);

    // Third-person camera sits ~5.4m behind wizard; first-person camera sits at eyes (0.35m clears wand tip)
    const minAimDist = this.firstPersonMode ? 0.35 : 4.2;
    for (const h of hits) {
      if (h.distance >= minAimDist && isEffectivelyVisible(h.object)) {
        outTarget.copy(h.point);
        return outTarget;
      }
    }

    camera.getWorldDirection(_camForward);
    outTarget.copy(camera.position).addScaledVector(_camForward, 72);
    return outTarget;
  }

  public releaseAndLaunch(
    camera: THREE.PerspectiveCamera,
    wizard: PlayableWizardRig,
    world: VillageWorldHandles,
    consumeMana: (amount: number) => boolean
  ): boolean {
    if (!this.charging) return false;

    const ratio = this.chargeRatio;
    this.charging = false;
    this.chargeGroup.visible = false;
    this.chargeLight.intensity = 0;
    this.chargeMs = 0;

    if (!consumeMana(GAME_CONFIG.spells.fireball.manaCost)) {
      this.audio.stopChargeHum();
      return false;
    }

    this.lastLaunchMs = performance.now();
    this.upperBodyAimTimer = 0.45;
    this.audio.playFireballLaunch(ratio);

    const slot =
      this.pool.find((s) => !s.active) ??
      this.pool.reduce((oldest, cur) => (cur.age > oldest.age ? cur : oldest));
    wizard.getStaffTipWorldPosition(_staffPos);
    this.computeCrosshairAimTarget(camera, world, _aimTarget);

    _moveDir.subVectors(_aimTarget, _staffPos);
    if (_moveDir.lengthSq() < 0.01) {
      camera.getWorldDirection(_moveDir);
    }
    _moveDir.normalize();

    const power = 1 + ratio * 0.45;
    const speed = GAME_CONFIG.spells.fireball.speed * (0.95 + ratio * 0.22);

    slot.active = true;
    slot.age = 0;
    slot.trailTimer = 0;
    slot.power = power;
    slot.chargeRatio = ratio;
    slot.damage = Math.round(GAME_CONFIG.spells.fireball.damage * power);
    slot.radius = GAME_CONFIG.spells.fireball.radius * (0.9 + ratio * 0.35);
    slot.targetScale = 0.85 + ratio * 0.45;
    slot.pos.copy(_staffPos);
    slot.vel.copy(_moveDir).multiplyScalar(speed);
    slot.group.position.copy(_staffPos);
    slot.group.scale.setScalar(slot.targetScale * (this.firstPersonMode ? 0.34 : 1.0));
    slot.group.visible = true;

    return true;
  }

  private spawnTrailEmber(origin: THREE.Vector3, scale: number): void {
    const slot = this.trailPool.find((e) => !e.active);
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.24 + Math.random() * 0.14;
    slot.mesh.position.copy(origin);
    slot.mesh.scale.setScalar(scale);
    slot.mesh.visible = true;
    slot.vel.set(
      (Math.random() - 0.5) * 1.8,
      0.7 + Math.random() * 1.4,
      (Math.random() - 0.5) * 1.8
    );
  }

  public update(
    delta: number,
    elapsed: number,
    wizard: PlayableWizardRig,
    world: VillageWorldHandles
  ): void {
    if (this.upperBodyAimTimer > 0) {
      this.upperBodyAimTimer = Math.max(0, this.upperBodyAimTimer - delta);
    }

    // 1. Update Charging Orb on Wizard's Staff or First-Person Wand
    if (this.charging) {
      this.chargeMs += delta * 1000;
      const r = this.chargeRatio;
      wizard.getStaffTipWorldPosition(_staffPos);
      this.chargeGroup.position.copy(_staffPos);
      const pulse = 1 + Math.sin(elapsed * 22) * 0.08;
      const fpChargeScale = this.firstPersonMode ? 0.19 : 1.0;
      this.chargeGroup.scale.setScalar((0.42 + r * 0.72) * pulse * fpChargeScale);
      this.chargeCorona.rotation.y += delta * 5.2;
      this.chargeCorona.rotation.x += delta * 3.1;
      this.chargeLight.position.copy(_staffPos);
      this.chargeLight.intensity = (1.4 + r * 2.0) * (this.firstPersonMode ? 0.5 : 1.0);
      this.audio.updateChargeHum(r);

      if (!this.firstPersonMode && Math.random() < 0.45) {
        this.spawnTrailEmber(_staffPos, 0.55 + r * 0.5);
      }
    } else if (this.chargeLight.intensity !== 0) {
      this.chargeLight.intensity = 0;
    }

    // 2. Advance Active Projectiles with Swept Collision Detection
    let activeLightIdx = 0;
    for (const fb of this.pool) {
      if (!fb.active) continue;

      fb.age += delta;
      if (fb.age >= fb.maxAge) {
        fb.active = false;
        fb.group.visible = false;
        continue;
      }

      if (fb.age < 0.14) {
        const ramp = this.firstPersonMode ? THREE.MathUtils.clamp(fb.age / 0.1, 0.34, 1.0) : 1.0;
        fb.group.scale.setScalar(fb.targetScale * ramp);
      } else {
        fb.group.scale.setScalar(fb.targetScale);
      }

      // Subtle gravity arc for distant shots while keeping crosshair pinpoint accurate
      fb.vel.y -= 1.4 * delta;
      _nextPos.copy(fb.pos).addScaledVector(fb.vel, delta);

      _moveDir.subVectors(_nextPos, fb.pos);
      const stepDist = _moveDir.length();
      if (stepDist > 0.0001) {
        _moveDir.divideScalar(stepDist);

        // Swept Three.js raycast along projectile path
        this.sweepRaycaster.set(fb.pos, _moveDir);
        this.sweepRaycaster.near = 0;
        this.sweepRaycaster.far = stepDist + fb.radius;

        const meshHits = raycastCollidableTargets(
          this.sweepRaycaster,
          world.collidableTargets,
          true
        );
        let chosenHit: THREE.Intersection | null = null;
        for (const h of meshHits) {
          if (isEffectivelyVisible(h.object)) {
            chosenHit = h;
            break;
          }
        }

        if (chosenHit) {
          if (chosenHit.face) {
            if (
              chosenHit.object instanceof THREE.InstancedMesh &&
              chosenHit.instanceId !== undefined
            ) {
              chosenHit.object.getMatrixAt(chosenHit.instanceId, _instMatrix);
              _instWorldMatrix.multiplyMatrices(chosenHit.object.matrixWorld, _instMatrix);
              _normalMatrix.getNormalMatrix(_instWorldMatrix);
            } else {
              _normalMatrix.getNormalMatrix(chosenHit.object.matrixWorld);
            }
            _hitNormal.copy(chosenHit.face.normal).applyMatrix3(_normalMatrix).normalize();
            if (_hitNormal.lengthSq() < 0.0001) {
              _hitNormal.copy(_moveDir).negate();
            }
          } else {
            _hitNormal.copy(_moveDir).negate();
          }
          const tag = resolveDestructibleTag(chosenHit.object) ?? {
            kind: 'ground',
            surfaceMaterial: 'ground' as SurfaceMaterial,
          };
          this.handleImpact(fb, chosenHit.point, _hitNormal, tag, wizard, world);
          continue;
        }

        // Rapier static raycast fail-safe (catches thin collider faces)
        const rapierHit = this.physics.castStaticRay(fb.pos, _moveDir, stepDist + fb.radius);
        if (rapierHit) {
          const hitPt = new THREE.Vector3(rapierHit.point.x, rapierHit.point.y, rapierHit.point.z);
          const hitN = new THREE.Vector3(rapierHit.normal.x, rapierHit.normal.y, rapierHit.normal.z);
          const physTag = this.physics.getColliderTag(rapierHit.colliderHandle);
          const mat: SurfaceMaterial =
            physTag?.kind === 'floorboard'
              ? 'wood'
              : hitPt.y < 0.15
                ? getGroundSurfaceMaterial(hitPt.x, hitPt.z)
                : 'stone';
          const tag: DestructibleTag = physTag?.buildingId
            ? {
                kind: physTag.kind === 'floorboard' ? 'floorboard' : 'building',
                buildingId: physTag.buildingId,
                sectionKey: physTag.sectionKey,
                plankId: physTag.plankId,
                surfaceMaterial: mat,
              }
            : { kind: hitPt.y < 0.15 ? 'ground' : 'prop', surfaceMaterial: mat };
          this.handleImpact(fb, hitPt, hitN, tag, wizard, world, 'physics_failsafe');
          continue;
        }
      }

      // Terrain floor fail-safe
      const gh = groundHeightAt(_nextPos.x, _nextPos.z);
      if (_nextPos.y <= gh + fb.radius * 0.5) {
        _nextPos.y = gh + 0.05;
        _hitNormal.set(0, 1, 0);
        const gMat = getGroundSurfaceMaterial(_nextPos.x, _nextPos.z);
        this.handleImpact(
          fb,
          _nextPos,
          _hitNormal,
          { kind: 'ground', surfaceMaterial: gMat },
          wizard,
          world
        );
        continue;
      }

      fb.pos.copy(_nextPos);
      fb.group.position.copy(fb.pos);
      fb.corona.rotation.y += delta * 9.0;
      fb.corona.rotation.z += delta * 6.5;

      if (activeLightIdx < this.activeLights.length) {
        const light = this.activeLights[activeLightIdx++];
        light.position.copy(fb.pos);
        light.intensity = 2.1 + fb.chargeRatio * 1.1;
      }

      fb.trailTimer += delta;
      if (fb.trailTimer >= 0.018) {
        fb.trailTimer = 0;
        if (!this.firstPersonMode || fb.age >= 0.08) {
          this.spawnTrailEmber(fb.pos, 0.85 * fb.power);
        }
      }
    }

    for (let i = activeLightIdx; i < this.activeLights.length; i++) {
      this.activeLights[i].intensity = 0;
    }

    // 3. Update Trail Ember Particles
    for (const ember of this.trailPool) {
      if (!ember.active) continue;
      ember.age += delta;
      const t = ember.age / ember.maxAge;
      if (t >= 1) {
        ember.active = false;
        ember.mesh.visible = false;
        continue;
      }
      ember.mesh.position.addScaledVector(ember.vel, delta);
      ember.mesh.scale.setScalar(Math.max(0.05, 1 - t));
    }
  }

  private handleImpact(
    fb: FireballSlot,
    point: THREE.Vector3,
    normal: THREE.Vector3,
    tag: DestructibleTag,
    wizard: PlayableWizardRig,
    world: VillageWorldHandles,
    note?: string
  ): void {
    if (!fb.active) return;
    fb.active = false;
    fb.group.visible = false;

    let surfaceMaterial: SurfaceMaterial = tag.surfaceMaterial;
    if (tag.kind === 'ground') {
      surfaceMaterial = getGroundSurfaceMaterial(point.x, point.z);
    }

    const prevStage = tag.buildingId
      ? world.buildings.find((b) => b.id === tag.buildingId)?.damageStage
      : undefined;
    const distToPlayer = point.distanceTo(wizard.root.position);
    let buildingResult: BuildingDamageResult | undefined;

    if (this.explosions && this.getExplosionContext) {
      const cRatio = fb.chargeRatio;
      const blastRadius = THREE.MathUtils.lerp(
        GAME_CONFIG.explosion.baseFireballRadius,
        GAME_CONFIG.explosion.chargedFireballRadius,
        cRatio
      );
      const blastDamage = Math.round(
        THREE.MathUtils.lerp(
          GAME_CONFIG.explosion.baseFireballDamage,
          GAME_CONFIG.explosion.chargedFireballDamage,
          cRatio
        )
      );
      const blastImpulse = THREE.MathUtils.lerp(
        GAME_CONFIG.explosion.defaultImpulse,
        GAME_CONFIG.explosion.chargedImpulse,
        cRatio
      );
      const expResult = this.explosions.triggerExplosion(
        {
          origin: point,
          normal,
          radius: blastRadius,
          maxDamage: blastDamage,
          impulseForce: blastImpulse,
          powerScale: fb.power,
          material: surfaceMaterial,
          spawnDebrisChunks: cRatio > 0.35 ? 6 : 3,
          losCheck: true,
          allowChainReaction: true,
          directTag: tag,
          allowScorch: isBroadScorchSurface(tag),
          source: 'fireball',
        },
        this.getExplosionContext()
      );
      const directBuildingHit = tag.buildingId
        ? expResult.affectedBuildings.find((a) => a.buildingId === tag.buildingId)
        : undefined;
      buildingResult = directBuildingHit?.result ?? expResult.affectedBuildings[0]?.result;
    } else {
      // Fallback path when ExplosionSystem is not attached (isolated unit tests)
      this.debris.spawnImpactFX(
        point,
        normal,
        surfaceMaterial,
        fb.power,
        isBroadScorchSurface(tag)
      );
      this.debris.addCameraShake(0.28 * fb.power);
      this.audio.playImpact(surfaceMaterial, distToPlayer);

      if (tag.kind === 'floorboard' && tag.plankId) {
        const broken = applyFloorboardImpact(
          world.buildings,
          tag.plankId,
          fb.damage,
          point,
          this.physics,
          this.debris
        );
        if (broken) {
          this.debris.addCameraShake(0.22);
        }
      } else if (tag.kind === 'building' && tag.buildingId) {
        buildingResult = applyBuildingImpact(
          world.buildings,
          tag.buildingId,
          fb.damage,
          point,
          this.physics,
          this.debris
        );
        if (buildingResult.collapsedNow) {
          this.audio.playBuildingCollapse();
          this.debris.addCameraShake(0.6);
        } else if (buildingResult.stageChanged) {
          this.debris.addCameraShake(0.36);
        }
      }
    }

    const nextStage = tag.buildingId
      ? world.buildings.find((b) => b.id === tag.buildingId)?.damageStage
      : undefined;

    logSpellDiagnostic({
      spell: 'fireball',
      buildingId: tag.buildingId,
      sectionKey: tag.sectionKey ?? tag.plankId ?? tag.propName,
      kind: tag.kind,
      distance: Number(distToPlayer.toFixed(2)),
      impactPoint: [
        Number(point.x.toFixed(2)),
        Number(point.y.toFixed(2)),
        Number(point.z.toFixed(2)),
      ],
      destructible: Boolean(tag.buildingId || tag.kind === 'floorboard'),
      damageApplied: tag.buildingId || tag.kind === 'floorboard' ? fb.damage : 0,
      prevStage,
      nextStage,
      note,
    });

    this.onHit?.({ point: point.clone(), surfaceMaterial, buildingResult });
  }

  public dispose(): void {
    this.audio.stopChargeHum();
    this.scene.remove(this.chargeGroup, this.chargeLight);
    for (const light of this.activeLights) this.scene.remove(light);
    for (const fb of this.pool) this.scene.remove(fb.group);
    for (const e of this.trailPool) this.scene.remove(e.mesh);
    this.coreGeo.dispose();
    this.coronaGeo.dispose();
    this.trailGeo.dispose();
    this.coreMat.dispose();
    this.coronaMat.dispose();
    this.trailMat.dispose();
  }
}
