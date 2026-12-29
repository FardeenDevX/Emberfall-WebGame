import * as THREE from 'three';
import { GAME_CONFIG } from './GameConfig';
import { DebrisManager } from './DebrisManager';
import { ImpactAudioManager, SurfaceMaterial } from './ImpactAudio';
import { InteractivePropsSystem } from './InteractiveProps';
import { ParticleTextureLibrary } from './ParticleTextureLibrary';
import { PhysicsWorld } from './PhysicsWorld';
import {
  applyBuildingImpact,
  applyFloorboardImpact,
  BuildingDamageResult,
  BuildingStructure,
  DestructibleTag,
  detachBuildingSectionByKey,
} from './VillageBuildings';
import {
  evaluateUnsupportedSections,
  isStructuralDestructionBuilding,
  PendingStructuralCollapse,
} from './StructuralSupportGraph';
import {
  BlockFractureSystem,
  type BlockSystemStats,
} from './BlockFractureSystem';
import { perfMonitor } from './PerfMonitor';

export interface ExplosionSpec {
  origin: THREE.Vector3;
  normal?: THREE.Vector3;
  radius: number;
  maxDamage: number;
  impulseForce?: number;
  torqueScale?: number;
  powerScale?: number;
  material?: SurfaceMaterial;
  spawnDebrisChunks?: number;
  losCheck?: boolean;
  allowChainReaction?: boolean;
  chainDepth?: number;
  directTag?: DestructibleTag;
  allowScorch?: boolean;
  source?: 'fireball' | 'keg' | 'rune' | 'generic';
}

export interface ExplosionResult {
  origin: THREE.Vector3;
  affectedBuildings: Array<{
    buildingId: string;
    result: BuildingDamageResult;
    damageApplied: number;
    distance: number;
    obstruction: number;
  }>;
  floorboardsBroken: number;
  dynamicPropsPushed: number;
  chunksSpawned: number;
  chainExplosionsTriggered: number;
  playerDistance: number;
  playerHitStrength: number;
}

export interface ExplosionContext {
  buildings: BuildingStructure[];
  interactiveProps?: InteractivePropsSystem | null;
  playerPosition?: THREE.Vector3;
  onPlayerBlastImpulse?: (strength: number, directionFromBlast: THREE.Vector3) => void;
}

interface PendingChainBlast {
  delaySec: number;
  origin: THREE.Vector3;
  chainDepth: number;
  kegId: string;
}

interface FlipbookOverlaySlot {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  tex: THREE.Texture;
  frameCount: number;
  baseOpacity: number;
  age: number;
  duration: number;
}

const _dir = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _closest = new THREE.Vector3();
const _box = new THREE.Box3();
const _cascadeOrigin = new THREE.Vector3();
const _cascadeBox = new THREE.Box3();
const _cascadeCenter = new THREE.Vector3();
const _masonryChunkHalf = new THREE.Vector3(0.19, 0.18, 0.19);
const _timberChunkHalf = new THREE.Vector3(0.23, 0.07, 0.09);
const _tileChunkHalf = new THREE.Vector3(0.16, 0.04, 0.17);
const _scaledChunkHalf = new THREE.Vector3();

/**
 * Pure distance-based explosion damage falloff in [0, 1].
 * Full damage near epicenter, smooth decay toward radius boundary.
 */
export function computeExplosionFalloff(distance: number, radius: number): number {
  if (radius <= 0.001) return 0;
  if (distance <= 0) return 1;
  if (distance >= radius) return 0;
  const normalized = distance / radius;
  return THREE.MathUtils.clamp(Math.pow(1 - normalized, 1.35), 0, 1);
}

/**
 * Pure radial + upward impulse vector calculator for blast physics.
 */
export function computeBlastImpulse(
  origin: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  radius: number,
  maxForce: number,
  obstructionFactor = 1.0
): { x: number; y: number; z: number } {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const dist = Math.hypot(dx, dy, dz);
  const falloff = computeExplosionFalloff(dist, radius) * THREE.MathUtils.clamp(obstructionFactor, 0.15, 1);
  if (falloff <= 0.001) return { x: 0, y: 0, z: 0 };
  const horiz = Math.hypot(dx, dz) || 1;
  return {
    x: (dx / horiz) * maxForce * falloff,
    y: (1.6 + falloff * 3.8) * Math.min(1.8, maxForce / 8.5) * obstructionFactor,
    z: (dz / horiz) * maxForce * falloff,
  };
}

/**
 * Pure LOS obstruction attenuation factor.
 * Unobstructed blast transmits 100%; intervening solid cover shields 55%.
 */
export function estimateObstructionFactor(
  hasInterveningHit: boolean,
  hitDistance?: number,
  targetDistance?: number
): number {
  if (!hasInterveningHit) return 1.0;
  if (
    hitDistance !== undefined &&
    targetDistance !== undefined &&
    hitDistance >= targetDistance - 0.65
  ) {
    return 1.0;
  }
  return 0.45;
}

/**
 * Reusable K4 Minecraft TNT-style explosion system backed by Rapier physics,
 * existing building damage stages, explosive keg chain reactions, bounded rubble chunks,
 * Kenney particle textures, optional Spellspark flipbook overlays, and layered audio.
 */
export class ExplosionSystem {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private debris: DebrisManager;
  private audio: ImpactAudioManager;
  private particleTextures: ParticleTextureLibrary | null;
  public readonly blockFracture: BlockFractureSystem;

  private pendingChains: PendingChainBlast[] = [];
  private pendingCollapses: PendingStructuralCollapse[] = [];
  private flipbooks: FlipbookOverlaySlot[] = [];

  private masonryChunkGeo = new THREE.DodecahedronGeometry(0.22, 0);
  private timberChunkGeo = new THREE.BoxGeometry(0.46, 0.14, 0.18);
  private tileChunkGeo = new THREE.BoxGeometry(0.32, 0.07, 0.34);

  private masonryMat = new THREE.MeshStandardMaterial({ color: 0x676a70, roughness: 0.92 });
  private timberMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.86 });
  private tileMat = new THREE.MeshStandardMaterial({ color: 0x8d3524, roughness: 0.82 });
  // Cached static building world bounds invalidated whenever sections detach
  private buildingBoundsCache = new WeakMap<BuildingStructure, { box: THREE.Box3; dirty: boolean }>();
  private readonly maxChainBlastsPerFrame = 1;
  private readonly maxCollapsesPerFrame = 2;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    debris: DebrisManager,
    audio: ImpactAudioManager,
    particleTextures: ParticleTextureLibrary | null = null
  ) {
    this.scene = scene;
    this.physics = physics;
    this.debris = debris;
    this.audio = audio;
    this.particleTextures = particleTextures;
    this.blockFracture = new BlockFractureSystem(scene, physics, debris);
    this.debris.attachAudio(audio);
  }

  public getBlockFractureStats(): BlockSystemStats {
    return this.blockFracture.getStats();
  }

  public applyExternalBlockImpact(
    building: BuildingStructure,
    impactPoint: THREE.Vector3,
    blastRadius: number,
    damage: number,
    impulseForce: number,
    normal?: THREE.Vector3,
    maxDetachedPerHit?: number
  ) {
    return this.blockFracture.applyLocalizedImpact(
      building,
      impactPoint,
      blastRadius,
      damage,
      impulseForce,
      normal,
      maxDetachedPerHit
    );
  }

  public get pendingChainCount(): number {
    return this.pendingChains.length;
  }

  public get pendingCollapseCount(): number {
    return this.pendingCollapses.length;
  }

  private sampleObstruction(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    losCheck: boolean
  ): number {
    if (!losCheck) return 1.0;
    _rayDir.subVectors(target, origin);
    const dist = _rayDir.length();
    if (dist < 0.85) return 1.0;
    _rayDir.divideScalar(dist);
    const hit = this.physics.castStaticRay(
      { x: origin.x + _rayDir.x * 0.25, y: Math.max(0.2, origin.y + _rayDir.y * 0.25), z: origin.z + _rayDir.z * 0.25 },
      { x: _rayDir.x, y: _rayDir.y, z: _rayDir.z },
      dist - 0.55
    );
    return estimateObstructionFactor(Boolean(hit), hit?.distance, dist - 0.55);
  }

  private getBuildingWorldBox(b: BuildingStructure): THREE.Box3 {
    let entry = this.buildingBoundsCache.get(b);
    if (!entry) {
      entry = { box: new THREE.Box3(), dirty: true };
      this.buildingBoundsCache.set(b, entry);
    }
    if (entry.dirty) {
      entry.box.setFromObject(b.group);
      entry.dirty = false;
    }
    return entry.box;
  }

  private invalidateBuildingBox(b: BuildingStructure): void {
    const entry = this.buildingBoundsCache.get(b);
    if (entry) entry.dirty = true;
  }

  private spawnStripFlipbook(
    baseTex: THREE.Texture,
    origin: THREE.Vector3,
    powerScale: number,
    frameCount: number,
    duration: number,
    baseOpacity: number,
    yOffsetScale: number,
    baseSpriteScale: number
  ): void {
    // Ensure baseTex uses ClampToEdgeWrapping once so cloned handles share the exact GPU cacheKey.
    if (
      baseTex.wrapS !== THREE.ClampToEdgeWrapping ||
      baseTex.wrapT !== THREE.ClampToEdgeWrapping
    ) {
      baseTex.wrapS = THREE.ClampToEdgeWrapping;
      baseTex.wrapT = THREE.ClampToEdgeWrapping;
    }

    // Clone only the lightweight UV/transform wrapper sharing `baseTex.source`.
    // CRITICAL: In Three.js r187, `Texture.prototype.clone()` calls `copy()` which internally
    // sets `this.needsUpdate = true`, bumping the SHARED `baseTex.source.version` and forcing
    // a full `gl.texImage2D` GPU re-upload on every single burst! Restore `source.version`
    // when the base image is already uploaded so Three.js binds the cached GPU texture handle.
    const prevSourceVersion = baseTex.source.version;
    const tex = baseTex.clone();
    if (prevSourceVersion > 0) {
      tex.source.version = prevSourceVersion;
    }
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(1 / frameCount, 1);
    tex.offset.set(0, 0);
    if (tex.version === 0 && baseTex.version > 0) {
      tex.version = baseTex.version;
    }

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: baseOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(origin.x, origin.y + yOffsetScale * powerScale, origin.z);
    const scale = baseSpriteScale * powerScale;
    sprite.scale.set(scale, scale, 1);
    this.scene.add(sprite);

    this.flipbooks.push({
      sprite,
      mat,
      tex,
      frameCount,
      baseOpacity,
      age: 0,
      duration,
    });
  }

  private spawnFlipbookOverlay(origin: THREE.Vector3, powerScale: number): void {
    const baseTex = this.particleTextures?.textures.spellsparkExplosionStrip;
    if (!baseTex) return;
    this.spawnStripFlipbook(baseTex, origin, powerScale, 10, 0.42, 0.72, 0.55, 2.6);
  }

  private spawnFireballBurstOverlay(origin: THREE.Vector3, powerScale: number): boolean {
    const baseTex = this.particleTextures?.textures.fireballBurstStrip;
    if (!baseTex) return false;
    this.spawnStripFlipbook(baseTex, origin, powerScale, 8, 8 / 13, 0.76, 0.25, 2.6);
    return true;
  }

  private spawnProceduralRubbleChunks(
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    count: number,
    material: SurfaceMaterial,
    powerScale: number,
    blastRadius: number,
    impulseForce: number,
    persistChunks: boolean
  ): number {
    const maxChunks = Math.min(count, GAME_CONFIG.explosion.maxChunksPerBlast);
    let spawned = 0;

    for (let i = 0; i < maxChunks; i++) {
      if (this.debris.activeDebrisCount >= GAME_CONFIG.destruction.maxActiveDebris - 1) {
        break;
      }
      const isWood = material === 'wood' || (material === 'ground' && i % 3 === 1);
      const isTile = material === 'roof_tile' || i % 4 === 2;
      const geo = isTile ? this.tileChunkGeo : isWood ? this.timberChunkGeo : this.masonryChunkGeo;
      const mat = isTile ? this.tileMat : isWood ? this.timberMat : this.masonryMat;
      const baseHalf = isTile ? _tileChunkHalf : isWood ? _timberChunkHalf : _masonryChunkHalf;

      const mesh = new THREE.Mesh(geo, mat);
      const angle = (i / Math.max(1, maxChunks)) * Math.PI * 2 + Math.random() * 0.6;
      const rOff = 0.25 + Math.random() * 0.52;
      mesh.position.set(
        origin.x + Math.cos(angle) * rOff + normal.x * 0.22,
        Math.max(0.32, origin.y + 0.25 + Math.random() * 0.35),
        origin.z + Math.sin(angle) * rOff + normal.z * 0.22
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const sc = isWood ? 0.85 + Math.random() * 0.62 : 0.78 + Math.random() * 0.52;
      mesh.scale.setScalar(sc);
      this.scene.add(mesh);

      // Match Rapier collision box half-extents precisely to rendered chunk geometry * scale
      _scaledChunkHalf.copy(baseHalf).multiplyScalar(sc);

      const ok = this.debris.spawnDynamicDebris(
        mesh,
        _scaledChunkHalf,
        origin,
        4.4 + powerScale * 2.2,
        isTile ? 'roof_tile' : isWood ? 'wood' : 'stone',
        normal,
        {
          blastRadius,
          impulseForce,
          persistAsRubble: persistChunks && (isWood || !isTile || i % 2 === 0),
        }
      );
      if (ok) spawned += 1;
    }
    return spawned;
  }

  public triggerExplosion(spec: ExplosionSpec, ctx: ExplosionContext): ExplosionResult {
    const startMs = perfMonitor.startTimer();
    const origin = spec.origin.clone();
    const normal = spec.normal ? spec.normal.clone().normalize() : _up.clone();
    const powerScale = spec.powerScale ?? 1.0;
    const material: SurfaceMaterial = spec.material ?? 'stone';
    const impulseForce = spec.impulseForce ?? GAME_CONFIG.explosion.defaultImpulse;
    const torqueScale = spec.torqueScale ?? GAME_CONFIG.explosion.torqueScale;
    const losCheck = spec.losCheck ?? true;
    const chainDepth = spec.chainDepth ?? 0;

    if (ctx.playerPosition) {
      this.debris.setListenerPosition(ctx.playerPosition);
    }

    const isChargedOrHeavy =
      powerScale >= 1.25 || spec.source === 'keg' || spec.radius >= 5.8;

    // 1. Multi-layer visual burst + shockwave + dedicated Fireball Burst / Spellspark flipbook overlay + camera shake
    this.debris.spawnImpactFX(
      origin,
      normal,
      material,
      powerScale,
      spec.allowScorch ?? true,
      {
        blastRadius: spec.radius,
        isCharged: isChargedOrHeavy,
        spawnGroundFire: isChargedOrHeavy && origin.y <= 3.6,
      }
    );
    const overlayScale = Math.min(1.8, powerScale * 0.92);
    if (spec.source === 'fireball') {
      const spawnedFireballBurst = this.spawnFireballBurstOverlay(origin, overlayScale);
      if (!spawnedFireballBurst && powerScale >= 1.15) {
        this.spawnFlipbookOverlay(origin, overlayScale);
      }
    } else if (powerScale >= 1.15) {
      this.spawnFlipbookOverlay(origin, overlayScale);
    }

    const playerDistance = ctx.playerPosition
      ? origin.distanceTo(ctx.playerPosition)
      : 14;
    const shakeFactor = THREE.MathUtils.clamp(1.2 - playerDistance / 34, 0.12, 1.0);
    this.debris.addCameraShake((0.28 + powerScale * 0.18) * shakeFactor);

    // 2. Layered explosion audio (sub-bass shockwave + roar + crackle + material impact)
    if (spec.source === 'keg') {
      this.audio.playChainBlast(playerDistance);
    } else if (powerScale >= 1.12 || spec.radius >= 5.0) {
      this.audio.playExplosionBlast(powerScale, playerDistance);
    }
    this.audio.playImpact(material, playerDistance);

    // 3. Direct floorboard damage (isolated per Rune destruction rules: do NOT propagate to building health)
    let floorboardsBroken = 0;
    if (spec.directTag?.kind === 'floorboard' && spec.directTag.plankId) {
      const broke = applyFloorboardImpact(
        ctx.buildings,
        spec.directTag.plankId,
        spec.maxDamage,
        origin,
        this.physics,
        this.debris,
        normal
      );
      if (broke) {
        floorboardsBroken += 1;
        this.debris.addCameraShake(0.2);
      }
    }

    // 4. Radial damage across destructible buildings with distance falloff + LOS attenuation
    const affectedBuildings: ExplosionResult['affectedBuildings'] = [];
    const directBuildingId =
      spec.directTag?.kind === 'building' ? spec.directTag.buildingId : undefined;

    for (const b of ctx.buildings) {
      if (b.damageStage === 5) continue;
      // Preserve floorboard isolation when an explosion explicitly targets a floorboard plank
      if (spec.directTag?.kind === 'floorboard' && b.id === spec.directTag.buildingId) {
        continue;
      }

      _box.copy(this.getBuildingWorldBox(b));
      const dist = _box.isEmpty()
        ? b.center.distanceTo(origin)
        : _box.distanceToPoint(origin);

      const isDirect = b.id === directBuildingId;
      if (!isDirect && dist > spec.radius) continue;

      if (!_box.isEmpty()) {
        _box.clampPoint(origin, _closest);
      } else {
        _closest.copy(b.center);
      }

      const falloff = isDirect ? 1.0 : computeExplosionFalloff(dist, spec.radius);
      const obstruction = isDirect ? 1.0 : this.sampleObstruction(origin, _closest, losCheck);
      const damageApplied = Math.round(spec.maxDamage * falloff * obstruction);
      if (damageApplied <= 0) continue;

      const result = applyBuildingImpact(
        ctx.buildings,
        b.id,
        damageApplied,
        origin,
        this.physics,
        this.debris,
        normal,
        {
          blastRadius: spec.radius,
          impulseForce,
          obstruction,
        }
      );
      if (result.hitBuilding) {
        this.blockFracture.applyLocalizedImpact(
          b,
          origin,
          spec.radius,
          damageApplied,
          impulseForce,
          normal
        );
      }
      if (result.stageChanged || result.collapsedNow) {
        this.invalidateBuildingBox(b);
      }
      affectedBuildings.push({
        buildingId: b.id,
        result,
        damageApplied,
        distance: Number(dist.toFixed(2)),
        obstruction,
      });

      if (result.collapsedNow) {
        this.audio.playBuildingCollapse();
        this.debris.addCameraShake(0.55);
        this.debris.spawnGroundDustRing(b.center, 5.4);
        this.debris.spawnRadialGroundDustWave(b.center.x, b.center.z, Math.max(1.2, powerScale), 6);
        this.debris.spawnGroundFire(b.center, Math.max(1.15, powerScale * 0.95));
        // Clear any pending staggered collapses since Stage 5 already detached all remaining pieces
        for (let ci = this.pendingCollapses.length - 1; ci >= 0; ci--) {
          if (this.pendingCollapses[ci].buildingId === b.id) {
            this.pendingCollapses.splice(ci, 1);
          }
        }
      } else if (result.stageChanged) {
        this.debris.addCameraShake(0.32);
        this.debris.spawnGroundDustRing(origin, 2.9);
      }

      // V2 Unified: queue staggered, gravity-driven structural support cascades for all 6 modular houses
      if (
        !result.collapsedNow &&
        isStructuralDestructionBuilding(b.id)
      ) {
        const queuedKeys = new Set<string>();
        for (const pc of this.pendingCollapses) {
          if (pc.buildingId === b.id) queuedKeys.add(pc.sectionKey);
        }
        const newlyUnsupported = evaluateUnsupportedSections(b, origin, queuedKeys);
        for (const item of newlyUnsupported) {
          this.pendingCollapses.push(item);
        }
      }
    }

    // 5. Dynamic prop radial + rotational blast impulses
    let dynamicPropsPushed = 0;
    let chainExplosionsTriggered = 0;
    if (ctx.interactiveProps) {
      dynamicPropsPushed = ctx.interactiveProps.applySpellBlastImpulse(
        origin,
        spec.radius * 1.15,
        impulseForce,
        torqueScale
      );

      // 6. Bounded TNT-style chain reactions on explosive powder kegs
      if (
        (spec.allowChainReaction ?? true) &&
        chainDepth < GAME_CONFIG.explosion.maxChainDepth
      ) {
        const nearbyKegs = ctx.interactiveProps.findExplosivePropsInRadius(
          origin,
          spec.radius * 0.95
        );
        for (const keg of nearbyKegs) {
          const alreadyQueued = this.pendingChains.some((c) => c.kegId === keg.id);
          if (alreadyQueued) continue;
          const detonatedPos = ctx.interactiveProps.detonatePropById(keg.id);
          if (!detonatedPos) continue;
          const delay = 0.14 + Math.min(0.28, (keg.distance / Math.max(1, spec.radius)) * 0.24);
          this.pendingChains.push({
            delaySec: delay,
            origin: detonatedPos,
            chainDepth: chainDepth + 1,
            kegId: keg.id,
          });
          chainExplosionsTriggered += 1;
        }
      }
    }

    // 7. Spawn bounded physical masonry/wood/tile rubble chunks matching rendered geometry
    const chunksRequested =
      spec.spawnDebrisChunks ??
      Math.round(THREE.MathUtils.clamp(powerScale * 4, 2, GAME_CONFIG.explosion.maxChunksPerBlast));
    const chunksSpawned = this.spawnProceduralRubbleChunks(
      origin,
      normal,
      chunksRequested,
      material,
      powerScale,
      spec.radius,
      impulseForce,
      affectedBuildings.length > 0
    );

    // 8. Optional player close-range blast recoil & hit-reaction callback
    let playerHitStrength = 0;
    if (ctx.playerPosition && playerDistance < GAME_CONFIG.explosion.playerCloseWarningRadius) {
      playerHitStrength = computeExplosionFalloff(
        playerDistance,
        GAME_CONFIG.explosion.playerCloseWarningRadius
      );
      if (playerHitStrength > 0.12 && ctx.onPlayerBlastImpulse) {
        _dir.subVectors(ctx.playerPosition, origin);
        if (_dir.lengthSq() < 0.0001) _dir.set(0, 0, 1);
        _dir.y = 0;
        _dir.normalize();
        ctx.onPlayerBlastImpulse(playerHitStrength, _dir.clone());
      }
    }

    perfMonitor.endTimer('explosionMs', startMs);
    return {
      origin,
      affectedBuildings,
      floorboardsBroken,
      dynamicPropsPushed,
      chunksSpawned,
      chainExplosionsTriggered,
      playerDistance,
      playerHitStrength,
    };
  }

  public update(delta: number, ctx: ExplosionContext): void {
    // Advance pending TNT chain-reaction blasts (frame-budgeted to prevent multi-blast stalls)
    let chainsTriggeredThisFrame = 0;
    for (let i = this.pendingChains.length - 1; i >= 0; i--) {
      const item = this.pendingChains[i];
      item.delaySec -= delta;
      if (item.delaySec <= 0 && chainsTriggeredThisFrame < this.maxChainBlastsPerFrame) {
        this.pendingChains.splice(i, 1);
        chainsTriggeredThisFrame += 1;
        this.triggerExplosion(
          {
            origin: item.origin,
            normal: _up,
            radius: GAME_CONFIG.explosion.kegBlastRadius,
            maxDamage: GAME_CONFIG.explosion.kegBlastDamage,
            impulseForce: GAME_CONFIG.explosion.chargedImpulse * 1.15,
            powerScale: 1.55,
            material: 'wood',
            spawnDebrisChunks: 6,
            losCheck: true,
            allowChainReaction: true,
            chainDepth: item.chainDepth,
            source: 'keg',
          },
          ctx
        );
      }
    }

    if (ctx.playerPosition) {
      this.debris.setListenerPosition(ctx.playerPosition);
      this.blockFracture.setPlayerPosition(ctx.playerPosition);
    }

    this.blockFracture.update(delta, ctx.buildings);

    // Advance staggered structural support-graph collapse cascades (frame-budgeted)
    let collapsesThisFrame = 0;
    for (let i = this.pendingCollapses.length - 1; i >= 0; i--) {
      const pc = this.pendingCollapses[i];
      pc.delaySec -= delta;
      const b = ctx.buildings.find((item) => item.id === pc.buildingId);
      const sec = b?.sections.find((s) => s.key === pc.sectionKey);
      if (!b || !sec || sec.detached) {
        this.pendingCollapses.splice(i, 1);
        continue;
      }

      if (!pc.creakDustEmitted && pc.delaySec <= 0.12) {
        pc.creakDustEmitted = true;
        _cascadeBox.setFromObject(sec.mesh);
        if (!_cascadeBox.isEmpty()) {
          _cascadeBox.getCenter(_cascadeCenter);
          this.debris.spawnSmokePuff(_cascadeCenter);
          const dist = ctx.playerPosition
            ? _cascadeCenter.distanceTo(ctx.playerPosition)
            : 14;
          this.audio.playStructuralCreak(sec.material, dist);
        }
      }

      if (pc.delaySec <= 0 && collapsesThisFrame < this.maxCollapsesPerFrame) {
        this.pendingCollapses.splice(i, 1);
        collapsesThisFrame += 1;
        _cascadeOrigin.set(pc.sourceImpactPoint.x, pc.sourceImpactPoint.y, pc.sourceImpactPoint.z);
        const detached = detachBuildingSectionByKey(
          ctx.buildings,
          pc.buildingId,
          pc.sectionKey,
          _cascadeOrigin,
          this.physics,
          this.debris,
          {
            gravityDropOnly: true,
            persistAsRubble: true,
            parkInsteadOfHide: true,
          }
        );
        if (detached) {
          this.invalidateBuildingBox(b);
          this.debris.addCameraShake(pc.tier === 2 ? 0.18 : 0.1);
        }
      }
    }

    // Advance Fireball Burst / Spellspark flipbook overlays
    for (let i = this.flipbooks.length - 1; i >= 0; i--) {
      const fb = this.flipbooks[i];
      fb.age += delta;
      const t = fb.age / fb.duration;
      if (t >= 1) {
        this.scene.remove(fb.sprite);
        fb.mat.dispose();
        fb.tex.dispose();
        this.flipbooks.splice(i, 1);
        continue;
      }
      const frame = Math.min(fb.frameCount - 1, Math.floor(t * fb.frameCount));
      fb.tex.offset.set(frame / fb.frameCount, 0);
      fb.mat.opacity = fb.baseOpacity * Math.pow(1 - t, 0.85);
    }
  }

  /**
   * Flushes all pending chain blasts, support-graph collapse queues, and active
   * flipbook overlays without disposing shared chunk geometries/materials.
   */
  public reset(): void {
    this.pendingChains = [];
    this.pendingCollapses = [];
    this.blockFracture.reset();
    for (const fb of this.flipbooks) {
      this.scene.remove(fb.sprite);
      fb.mat.dispose();
      fb.tex.dispose();
    }
    this.flipbooks = [];
  }

  public dispose(): void {
    this.reset();
    this.blockFracture.dispose();
    this.masonryChunkGeo.dispose();
    this.timberChunkGeo.dispose();
    this.tileChunkGeo.dispose();
    this.masonryMat.dispose();
    this.timberMat.dispose();
    this.tileMat.dispose();
  }
}
