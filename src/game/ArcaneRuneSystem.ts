import * as THREE from 'three';
import { DebrisManager } from './DebrisManager';
import { GAME_CONFIG, logSpellDiagnostic } from './GameConfig';
import { ImpactAudioManager, SurfaceMaterial } from './ImpactAudio';
import { PhysicsWorld } from './PhysicsWorld';
import { buildRuneGeometry, BuiltRuneGeometry, RunePoint2D } from './RuneGeometry';
import { applyRuneGlyphBlast, DestructibleTag, resolveDestructibleTag, RuneBlastOutcome } from './VillageBuildings';
import { getGroundSurfaceMaterial, VillageWorldHandles } from './VillageWorld';
import { raycastCollidableTargets } from './SpatialRaycast';

interface BurstPerimeterParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  baseScale: number;
}

interface ActiveGlyphBurst {
  group: THREE.Group;
  glyphPivot: THREE.Group;
  fillMesh: THREE.Mesh | null;
  fillMat: THREE.MeshBasicMaterial | null;
  outlineMesh: THREE.Mesh;
  outlineMat: THREE.MeshBasicMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  shockMesh: THREE.Mesh;
  shockMat: THREE.MeshBasicMaterial;
  shockMesh2: THREE.Mesh;
  shockMat2: THREE.MeshBasicMaterial;
  particleMat: THREE.MeshBasicMaterial;
  particles: BurstPerimeterParticle[];
  lightIntensity: number;
  geometry: BuiltRuneGeometry;
  worldScale: number;
  world: VillageWorldHandles;
  anchorPos: THREE.Vector3;
  hitPoint: THREE.Vector3;
  normal: THREE.Vector3;
  tangentRight: THREE.Vector3;
  tangentUp: THREE.Vector3;
  directHitTag?: DestructibleTag;
  hasSurfaceTarget: boolean;
  damageApplied: boolean;
  age: number;
  materializeSec: number;
  maxAge: number;
  burstTriggered: boolean;
}

export interface RuneCommitResult {
  committed: boolean;
  message?: string;
  usedOutlineFallback?: boolean;
}

const MAX_RIBBON_POINTS = 480;
const PREVIEW_DIST = 2.8;

const _centerNDC = new THREE.Vector2(0, 0);
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _tangentRight = new THREE.Vector3();
const _tangentUp = new THREE.Vector3();
const _anchorPos = new THREE.Vector3();
const _basisMatrix = new THREE.Matrix4();
const _normalMatrix = new THREE.Matrix3();
const _instMatrix = new THREE.Matrix4();
const _instWorldMatrix = new THREE.Matrix4();

const BROAD_BUILDING_SECTION_RE = /^(wall_|upper_|roof_front|roof_back|gable|interior_floor|plinth)/;

function isBroadScorchSurface(tag?: DestructibleTag): boolean {
  if (!tag) return false;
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

export class ArcaneRuneSystem {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private debris: DebrisManager;
  private audio: ImpactAudioManager;
  private aimRaycaster = new THREE.Raycaster();
  public onBurstImpact?: (outcome: RuneBlastOutcome) => void;

  private drawing = false;
  private drawSource: 'keyboard' | 'webcam' | 'pointer' | null = null;
  private rawPoints: RunePoint2D[] = [];
  private tipNorm = new THREE.Vector2(0.5, 0.5);
  private lastCommitMs = -9999;
  private firstPersonMode = false;

  private statusMessage: string | null = null;
  private statusTimer = 0;
  private cancelFadeTimer = 0;

  // Camera-anchored live drawing preview
  private previewGroup = new THREE.Group();
  private previewTipGroup = new THREE.Group();
  private previewTipCore: THREE.Mesh;
  private previewTipHalo: THREE.Mesh;
  // Always-visible scene-level lights keep NUM_POINT_LIGHTS constant (prevents shader recompiles).
  private previewTipLight: THREE.PointLight;
  private burstLight: THREE.PointLight;

  private trailCoreGeo: THREE.BufferGeometry;
  private trailHaloGeo: THREE.BufferGeometry;
  private trailCoreMat: THREE.MeshBasicMaterial;
  private trailHaloMat: THREE.MeshBasicMaterial;
  private trailCoreMesh: THREE.Mesh;
  private trailHaloMesh: THREE.Mesh;

  // Shared particle geometry for perimeter burst embers
  private emberGeo = new THREE.OctahedronGeometry(0.085, 0);
  private activeBursts: ActiveGlyphBurst[] = [];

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
    this.aimRaycaster.far = GAME_CONFIG.spells.arcaneRune.maxRange;

    // Glowing fingertip / cursor orb
    const tipCoreGeo = new THREE.SphereGeometry(0.028, 12, 10);
    const tipHaloGeo = new THREE.SphereGeometry(0.068, 12, 10);
    const tipCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff8d6,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const tipHaloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });

    this.previewTipCore = new THREE.Mesh(tipCoreGeo, tipCoreMat);
    this.previewTipHalo = new THREE.Mesh(tipHaloGeo, tipHaloMat);
    this.previewTipCore.renderOrder = 22;
    this.previewTipHalo.renderOrder = 21;
    this.previewTipLight = new THREE.PointLight(0x38bdf8, 0, 4.0, 2);
    this.previewTipLight.visible = true;
    this.burstLight = new THREE.PointLight(0x38bdf8, 0, 16, 1.6);
    this.burstLight.visible = true;
    this.previewTipGroup.add(this.previewTipCore, this.previewTipHalo);
    this.scene.add(this.previewTipLight, this.burstLight);

    // Pre-allocated ribbon geometries for smooth zero-GC drawing trails
    this.trailCoreGeo = this.createRibbonGeometry();
    this.trailHaloGeo = this.createRibbonGeometry();
    this.trailCoreMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.trailHaloMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });

    this.trailCoreMesh = new THREE.Mesh(this.trailCoreGeo, this.trailCoreMat);
    this.trailHaloMesh = new THREE.Mesh(this.trailHaloGeo, this.trailHaloMat);
    this.trailCoreMesh.frustumCulled = false;
    this.trailHaloMesh.frustumCulled = false;
    this.trailCoreMesh.renderOrder = 21;
    this.trailHaloMesh.renderOrder = 20;

    this.previewGroup.add(this.trailHaloMesh, this.trailCoreMesh, this.previewTipGroup);
    this.previewGroup.visible = false;
    this.scene.add(this.previewGroup);
  }

  private createRibbonGeometry(): THREE.BufferGeometry {
    const vertCount = MAX_RIBBON_POINTS * 2;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let i = 0; i < MAX_RIBBON_POINTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.setDrawRange(0, 0);
    return geo;
  }

  public setFirstPersonMode(enabled: boolean): void {
    this.firstPersonMode = enabled;
  }

  public get isDrawing(): boolean {
    return this.drawing;
  }

  public get activeDrawSource(): 'keyboard' | 'webcam' | 'pointer' | null {
    return this.drawSource;
  }

  public get pointCount(): number {
    return this.rawPoints.length;
  }

  public get feedbackMessage(): string | null {
    return this.statusMessage;
  }

  public get activeBurstCount(): number {
    return this.activeBursts.length;
  }

  public getCooldownRemainingRatio(): number {
    const elapsed = performance.now() - this.lastCommitMs;
    const cd = GAME_CONFIG.spells.arcaneRune.cooldownMs;
    if (elapsed >= cd) return 0;
    return Math.max(0, Math.min(1, (cd - elapsed) / cd));
  }

  public startDrawing(
    source: 'keyboard' | 'webcam' | 'pointer',
    initialNormX: number,
    initialNormY: number,
    currentMana: number
  ): boolean {
    if (this.drawing) return false;
    const now = performance.now();
    if (now - this.lastCommitMs < GAME_CONFIG.spells.arcaneRune.cooldownMs) {
      this.setFeedback('Arcane Rune is recharging');
      return false;
    }
    if (currentMana < GAME_CONFIG.spells.arcaneRune.manaCost) {
      this.setFeedback('Not enough mana for Arcane Rune');
      this.audio.playRuneReject();
      return false;
    }

    const x = THREE.MathUtils.clamp(initialNormX, 0.04, 0.96);
    const y = THREE.MathUtils.clamp(initialNormY, 0.04, 0.96);

    this.drawing = true;
    this.drawSource = source;
    this.cancelFadeTimer = 0;
    this.tipNorm.set(x, y);
    this.rawPoints = [{ x, y }];
    this.trailCoreMat.opacity = 0.95;
    this.trailHaloMat.opacity = 0.36;
    this.previewTipGroup.visible = true;
    this.previewGroup.visible = true;
    this.statusMessage = null;
    this.statusTimer = 0;
    this.audio.playRuneDrawStart();
    return true;
  }

  public addDrawPoint(normX: number, normY: number): void {
    if (!this.drawing) return;
    const x = THREE.MathUtils.clamp(normX, 0.04, 0.96);
    const y = THREE.MathUtils.clamp(normY, 0.04, 0.96);
    this.tipNorm.set(x, y);

    const last = this.rawPoints[this.rawPoints.length - 1];
    const dist = Math.hypot(x - last.x, y - last.y);
    if (dist >= 0.0075 && this.rawPoints.length < GAME_CONFIG.spells.arcaneRune.maxPoints) {
      this.rawPoints.push({ x, y });
    }
  }

  public cancelDrawing(immediate = false, feedbackMsg?: string): void {
    if (!this.drawing) {
      if (immediate) {
        this.cancelFadeTimer = 0;
        this.previewGroup.visible = false;
        this.trailCoreGeo.setDrawRange(0, 0);
        this.trailHaloGeo.setDrawRange(0, 0);
      }
      return;
    }
    const hadTrail = this.rawPoints.length >= 2;
    this.drawing = false;
    this.drawSource = null;
    this.rawPoints = [];
    this.previewTipGroup.visible = false;

    if (feedbackMsg) {
      this.setFeedback(feedbackMsg, 1.8);
    }

    if (immediate || !hadTrail) {
      this.cancelFadeTimer = 0;
      this.previewGroup.visible = false;
      this.trailCoreGeo.setDrawRange(0, 0);
      this.trailHaloGeo.setDrawRange(0, 0);
    } else {
      this.cancelFadeTimer = 0.16;
    }
  }

  private setFeedback(msg: string, durationSec = 2.2): void {
    this.statusMessage = msg;
    this.statusTimer = durationSec;
  }

  public commitDrawing(
    camera: THREE.PerspectiveCamera,
    world: VillageWorldHandles,
    consumeMana: (amount: number) => boolean
  ): RuneCommitResult {
    if (!this.drawing) return { committed: false };

    // Include final tip position if distinct
    const last = this.rawPoints[this.rawPoints.length - 1];
    if (last && Math.hypot(this.tipNorm.x - last.x, this.tipNorm.y - last.y) >= 0.004) {
      this.rawPoints.push({ x: this.tipNorm.x, y: this.tipNorm.y });
    }

    const stroke = this.rawPoints.slice();
    this.drawing = false;
    this.drawSource = null;
    this.rawPoints = [];
    this.cancelFadeTimer = 0;
    this.previewTipGroup.visible = true;
    this.previewGroup.visible = false;
    this.trailCoreGeo.setDrawRange(0, 0);
    this.trailHaloGeo.setDrawRange(0, 0);

    const built = buildRuneGeometry(stroke, {
      aspectRatio: camera.aspect,
      extrudeDepth: 0.055,
      tubeRadius: 0.025,
      perimeterSampleCount: 56,
    });

    if (!built.ok) {
      this.setFeedback(built.message);
      this.audio.playRuneReject();
      return { committed: false, message: built.message };
    }

    if (!consumeMana(GAME_CONFIG.spells.arcaneRune.manaCost)) {
      built.geometry.outlineGeometry.dispose();
      built.geometry.fillGeometry?.dispose();
      this.setFeedback('Not enough mana for Arcane Rune');
      this.audio.playRuneReject();
      return { committed: false, message: 'Not enough mana for Arcane Rune' };
    }

    this.lastCommitMs = performance.now();
    this.spawnWorldGlyph(camera, world, built.geometry);
    this.audio.playRuneCommit();
    this.setFeedback('RUNE RELEASED.', 1.6);

    return {
      committed: true,
      usedOutlineFallback: built.geometry.usedOutlineFallback,
    };
  }

  private spawnWorldGlyph(
    camera: THREE.PerspectiveCamera,
    world: VillageWorldHandles,
    geometry: BuiltRuneGeometry
  ): void {
    camera.getWorldDirection(_camForward);
    _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    this.aimRaycaster.far =
      GAME_CONFIG.spells.arcaneRune.maxRange +
      (this.firstPersonMode ? 0.5 : GAME_CONFIG.camera.followDistance + 0.5);
    this.aimRaycaster.setFromCamera(_centerNDC, camera);
    const hits = raycastCollidableTargets(this.aimRaycaster, world.collidableTargets, true);
    const minAimDist = this.firstPersonMode ? 0.35 : 4.2;
    let chosenHit: THREE.Intersection | null = null;
    for (const h of hits) {
      if (h.distance >= minAimDist && isEffectivelyVisible(h.object)) {
        chosenHit = h;
        break;
      }
    }

    const worldScale = GAME_CONFIG.spells.arcaneRune.worldScale * geometry.worldExtentScale;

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
          _hitNormal.copy(_camForward).negate();
        }
      } else {
        _hitNormal.copy(_camForward).negate();
      }

      // Ensure surface normal faces toward the player so glyph faces forward & never inverts
      if (_hitNormal.dot(_camForward) > 0) {
        _hitNormal.negate();
      }

      // Lift safely off the hit surface to prevent z-fighting with walls, roofs, or ground
      const minClearance = Math.abs(_hitNormal.y) > 0.75 ? 0.24 : 0.28;
      _anchorPos.copy(chosenHit.point).addScaledVector(_hitNormal, minClearance);

      // Project camera-right onto hit tangent plane to preserve screen orientation & 1:1 aspect ratio
      _tangentRight
        .copy(_camRight)
        .addScaledVector(_hitNormal, -_camRight.dot(_hitNormal));
      if (_tangentRight.lengthSq() < 0.0001) {
        _tangentRight.crossVectors(_camUp, _hitNormal);
      }
      _tangentRight.normalize();
      _tangentUp.crossVectors(_hitNormal, _tangentRight).normalize();
    } else {
      // Sky fallback: place 16m ahead facing the camera
      _anchorPos.copy(camera.position).addScaledVector(_camForward, 16);
      _hitNormal.copy(_camForward).negate();
      _tangentRight.copy(_camRight);
      _tangentUp.copy(_camUp);
    }

    const group = new THREE.Group();
    group.position.copy(_anchorPos);
    _basisMatrix.makeBasis(_tangentRight, _tangentUp, _hitNormal);
    group.quaternion.setFromRotationMatrix(_basisMatrix);

    const glyphPivot = new THREE.Group();
    glyphPivot.scale.setScalar(0.35 * worldScale);
    group.add(glyphPivot);

    let fillMesh: THREE.Mesh | null = null;
    let fillMat: THREE.MeshBasicMaterial | null = null;
    if (geometry.fillGeometry) {
      fillMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      fillMesh = new THREE.Mesh(geometry.fillGeometry, fillMat);
      fillMesh.castShadow = false;
      fillMesh.receiveShadow = false;
      glyphPivot.add(fillMesh);
    }

    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outlineMesh = new THREE.Mesh(geometry.outlineGeometry, outlineMat);
    outlineMesh.castShadow = false;
    outlineMesh.receiveShadow = false;
    glyphPivot.add(outlineMesh);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(geometry.outlineGeometry, haloMat);
    haloMesh.castShadow = false;
    haloMesh.receiveShadow = false;
    haloMesh.scale.set(1.03, 1.03, 1.35);
    glyphPivot.add(haloMesh);

    // Two expanding silhouette shockwaves (hidden until burst phase)
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockMesh = new THREE.Mesh(geometry.outlineGeometry, shockMat);
    shockMesh.castShadow = false;
    shockMesh.receiveShadow = false;
    shockMesh.visible = false;
    shockMesh.scale.setScalar(worldScale);
    group.add(shockMesh);

    const shockMat2 = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockMesh2 = new THREE.Mesh(geometry.outlineGeometry, shockMat2);
    shockMesh2.castShadow = false;
    shockMesh2.receiveShadow = false;
    shockMesh2.visible = false;
    shockMesh2.scale.setScalar(worldScale);
    group.add(shockMesh2);

    // Perimeter embers positioned along exact drawn contour with outward edge normals
    const particleMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles: BurstPerimeterParticle[] = [];
    for (const sample of geometry.perimeterSamples) {
      const mesh = new THREE.Mesh(this.emberGeo, particleMat);
      mesh.position.set(sample.pos.x * worldScale, sample.pos.y * worldScale, 0);
      const baseScale = 0.75 + Math.random() * 0.65;
      mesh.scale.setScalar(baseScale);
      mesh.visible = false;
      group.add(mesh);

      const outwardSpeed = 3.2 + Math.random() * 1.6;
      const forwardSpeed = 0.4 + Math.random() * 0.85;
      const vel = new THREE.Vector3(
        sample.outwardNormal.x * outwardSpeed,
        sample.outwardNormal.y * outwardSpeed,
        forwardSpeed
      );
      particles.push({ mesh, vel, baseScale });
    }

    const directHitTag = chosenHit
      ? (resolveDestructibleTag(chosenHit.object) ?? {
          kind: 'ground',
          surfaceMaterial: 'ground',
        })
      : undefined;
    const hitPoint = chosenHit ? chosenHit.point.clone() : _anchorPos.clone();

    this.scene.add(group);
    this.activeBursts.push({
      group,
      glyphPivot,
      fillMesh,
      fillMat,
      outlineMesh,
      outlineMat,
      haloMesh,
      haloMat,
      shockMesh,
      shockMat,
      shockMesh2,
      shockMat2,
      particleMat,
      particles,
      lightIntensity: 5.2,
      geometry,
      worldScale,
      world,
      anchorPos: _anchorPos.clone(),
      hitPoint,
      normal: _hitNormal.clone(),
      tangentRight: _tangentRight.clone(),
      tangentUp: _tangentUp.clone(),
      directHitTag,
      hasSurfaceTarget: Boolean(chosenHit),
      damageApplied: false,
      age: 0,
      materializeSec: 0.28,
      maxAge: 1.18,
      burstTriggered: false,
    });
  }

  private applyBurstWorldImpact(b: ActiveGlyphBurst, camera: THREE.PerspectiveCamera): void {
    if (b.damageApplied) return;
    b.damageApplied = true;

    const outcome = applyRuneGlyphBlast(
      {
        anchorPos: b.anchorPos,
        hitPoint: b.hitPoint,
        normal: b.normal,
        tangentRight: b.tangentRight,
        tangentUp: b.tangentUp,
        worldScale: b.worldScale,
        points2D: b.geometry.points2D,
        usedOutlineFallback: b.geometry.usedOutlineFallback,
        directHitTag: b.directHitTag,
      },
      b.world.buildings,
      this.physics,
      this.debris
    );

    if (b.hasSurfaceTarget || outcome.hitAny) {
      let fxMaterial: SurfaceMaterial = outcome.primaryMaterial;
      const fxPoint = outcome.hitAny ? outcome.impactPoint : b.hitPoint;
      let allowScorch = true;

      if (!outcome.hitAny && b.directHitTag) {
        fxMaterial =
          b.directHitTag.kind === 'ground'
            ? getGroundSurfaceMaterial(b.hitPoint.x, b.hitPoint.z)
            : b.directHitTag.surfaceMaterial;
        allowScorch = isBroadScorchSurface(b.directHitTag);
      } else if (outcome.hitAny && b.directHitTag) {
        allowScorch =
          b.directHitTag.kind === 'building' ||
          b.directHitTag.kind === 'ground';
      }

      const powerScale = THREE.MathUtils.clamp(
        outcome.damageApplied / Math.max(1, GAME_CONFIG.spells.arcaneRune.baseDamage),
        0.85,
        1.35
      );
      this.debris.spawnImpactFX(fxPoint, b.normal, fxMaterial, powerScale, allowScorch);
      const dist = Math.max(2.5, fxPoint.distanceTo(camera.position) - 4.0);
      this.audio.playImpact(fxMaterial, dist);
    }

    const collapsedAny = outcome.buildingsHit.some((h) => h.collapsedNow);
    const stageChangedAny = outcome.buildingsHit.some((h) => h.stageChanged);
    if (collapsedAny) {
      this.audio.playBuildingCollapse();
      this.debris.addCameraShake(0.58);
    } else if (stageChangedAny || outcome.floorboardsBroken.length > 0) {
      this.debris.addCameraShake(0.32);
    }

    const firstBuildingHit = outcome.buildingsHit[0];
    logSpellDiagnostic({
      spell: 'arcane_rune',
      buildingId: firstBuildingHit?.buildingId ?? b.directHitTag?.buildingId,
      sectionKey: b.directHitTag?.sectionKey ?? b.directHitTag?.plankId,
      kind: b.directHitTag?.kind,
      distance: Number(b.hitPoint.distanceTo(camera.position).toFixed(2)),
      impactPoint: [
        Number(b.hitPoint.x.toFixed(2)),
        Number(b.hitPoint.y.toFixed(2)),
        Number(b.hitPoint.z.toFixed(2)),
      ],
      destructible: outcome.hitAny,
      damageApplied: outcome.hitAny ? outcome.damageApplied : 0,
      prevStage: firstBuildingHit?.previousStage,
      nextStage: firstBuildingHit?.newStage,
    });

    this.onBurstImpact?.(outcome);
  }

  private updatePreviewTrails(camera: THREE.PerspectiveCamera, elapsed: number): void {
    if (!this.drawing) return;

    camera.getWorldDirection(_camForward);
    this.previewGroup.position.copy(camera.position).addScaledVector(_camForward, PREVIEW_DIST);
    this.previewGroup.quaternion.copy(camera.quaternion);

    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5) * PREVIEW_DIST;
    const halfW = halfH * camera.aspect;

    const tipLocalX = (this.tipNorm.x - 0.5) * 2 * halfW;
    const tipLocalY = -(this.tipNorm.y - 0.5) * 2 * halfH;
    this.previewTipGroup.position.set(tipLocalX, tipLocalY, 0);
    const pulse = 1 + Math.sin(elapsed * 18) * 0.14;
    this.previewTipGroup.scale.setScalar(pulse);
    this.previewTipLight.position
      .set(tipLocalX, tipLocalY, 0)
      .applyQuaternion(camera.quaternion)
      .add(this.previewGroup.position);
    this.previewTipLight.intensity = 1.4;

    const pts: Array<{ x: number; y: number }> = this.rawPoints.map((p) => ({
      x: (p.x - 0.5) * 2 * halfW,
      y: -(p.y - 0.5) * 2 * halfH,
    }));
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(tipLocalX - last.x, tipLocalY - last.y) > 0.003) {
      pts.push({ x: tipLocalX, y: tipLocalY });
    }

    const count = Math.min(pts.length, MAX_RIBBON_POINTS);
    if (count < 2) {
      this.trailCoreGeo.setDrawRange(0, 0);
      this.trailHaloGeo.setDrawRange(0, 0);
      return;
    }

    this.fillRibbonBuffer(this.trailCoreGeo, pts, count, 0.018);
    this.fillRibbonBuffer(this.trailHaloGeo, pts, count, 0.044);
  }

  private fillRibbonBuffer(
    geo: THREE.BufferGeometry,
    pts: Array<{ x: number; y: number }>,
    count: number,
    halfWidth: number
  ): void {
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = geo.getAttribute('color') as THREE.BufferAttribute;

    for (let i = 0; i < count; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(count - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty);
      if (len < 1e-6) {
        tx = 1;
        ty = 0;
      } else {
        tx /= len;
        ty /= len;
      }
      const nx = -ty;
      const ny = tx;

      const t = i / (count - 1);
      const widthScale = 0.55 + t * 0.55;
      const w = halfWidth * widthScale;

      const vIdx = i * 2;
      posAttr.setXYZ(vIdx, pts[i].x + nx * w, pts[i].y + ny * w, 0);
      posAttr.setXYZ(vIdx + 1, pts[i].x - nx * w, pts[i].y - ny * w, 0);

      // Gradient from arcane cyan (#38bdf8) -> luminous white-gold (#fef08a) at fingertip
      const r = THREE.MathUtils.lerp(0.22, 1.0, t * t);
      const g = THREE.MathUtils.lerp(0.76, 0.94, t);
      const b = THREE.MathUtils.lerp(0.98, 0.62, t * 0.7);
      colAttr.setXYZ(vIdx, r, g, b);
      colAttr.setXYZ(vIdx + 1, r, g, b);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geo.setDrawRange(0, (count - 1) * 6);
  }

  public update(delta: number, elapsed: number, camera: THREE.PerspectiveCamera): void {
    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - delta);
      if (this.statusTimer <= 0) {
        this.statusMessage = null;
      }
    }

    if (this.drawing) {
      this.updatePreviewTrails(camera, elapsed);
    } else {
      if (this.previewTipLight.intensity !== 0) {
        this.previewTipLight.intensity = 0;
      }
      if (this.cancelFadeTimer > 0) {
        this.cancelFadeTimer = Math.max(0, this.cancelFadeTimer - delta);
        const t = this.cancelFadeTimer / 0.16;
        camera.getWorldDirection(_camForward);
        this.previewGroup.position.copy(camera.position).addScaledVector(_camForward, PREVIEW_DIST);
        this.previewGroup.quaternion.copy(camera.quaternion);
        this.trailCoreMat.opacity = 0.95 * t;
        this.trailHaloMat.opacity = 0.36 * t;
        if (this.cancelFadeTimer <= 0) {
          this.previewGroup.visible = false;
          this.trailCoreGeo.setDrawRange(0, 0);
          this.trailHaloGeo.setDrawRange(0, 0);
          this.trailCoreMat.opacity = 0.95;
          this.trailHaloMat.opacity = 0.36;
        }
      }
    }

    let strongestBurst: ActiveGlyphBurst | null = null;
    for (let i = this.activeBursts.length - 1; i >= 0; i--) {
      const b = this.activeBursts[i];
      b.age += delta;

      if (b.age < b.materializeSec) {
        // Phase 1: Materialize and pulse glowing 3D glyph cleanly at world target
        const t = b.age / b.materializeSec;
        const easeOut = 1 - Math.pow(1 - t, 3);
        const s = THREE.MathUtils.lerp(0.32, 1.12, easeOut) * b.worldScale;
        b.glyphPivot.scale.setScalar(s);
        if (b.fillMat) b.fillMat.opacity = 0.28 + t * 0.34;
        b.outlineMat.opacity = 0.78 + t * 0.22;
        b.haloMat.opacity = 0.52 + t * 0.34;
        b.lightIntensity = 3.8 + t * 4.5;
        if (!strongestBurst || b.lightIntensity > strongestBurst.lightIntensity) {
          strongestBurst = b;
        }
        continue;
      }

      // Trigger detonation & physical world destruction once on transition to Phase 2
      if (!b.burstTriggered) {
        b.burstTriggered = true;
        this.debris.addCameraShake(0.42);
        this.audio.playRuneBurst();
        b.shockMesh.visible = true;
        b.shockMesh2.visible = true;
        b.particleMat.color.setHex(0xfef08a);
        for (const p of b.particles) {
          p.mesh.visible = true;
        }
        this.applyBurstWorldImpact(b, camera);
      }

      if (b.age >= b.maxAge) {
        this.disposeBurst(b);
        this.activeBursts.splice(i, 1);
        continue;
      }

      // Phase 2: Silhouette-preserving expansion + perimeter-normal ember burst
      const burstDuration = b.maxAge - b.materializeSec;
      const tBurst = (b.age - b.materializeSec) / burstDuration;
      const easeBurst = 1 - Math.pow(1 - tBurst, 2.4);

      const glyphExpand = (1.12 + easeBurst * 1.55) * b.worldScale;
      b.glyphPivot.scale.set(glyphExpand, glyphExpand, (1.05 - tBurst * 0.42) * b.worldScale);
      if (b.fillMat) {
        b.fillMat.opacity = Math.max(0, 0.56 * Math.pow(1 - tBurst, 2.0));
      }
      b.outlineMat.opacity = Math.max(0, 0.99 * Math.pow(1 - tBurst, 1.38));
      b.haloMat.opacity = Math.max(0, 0.78 * Math.pow(1 - tBurst, 1.25));

      const shockScale = (1.06 + easeBurst * 2.25) * b.worldScale;
      b.shockMesh.scale.set(shockScale, shockScale, b.worldScale);
      b.shockMat.opacity = Math.max(0, 0.92 * Math.pow(1 - tBurst, 1.55));

      const shockScale2 = (1.12 + easeBurst * 3.05) * b.worldScale;
      b.shockMesh2.scale.set(shockScale2, shockScale2, b.worldScale * 0.9);
      b.shockMat2.opacity = Math.max(0, 0.8 * Math.pow(1 - tBurst, 1.75));

      const drag = Math.max(0, 1 - 2.2 * delta);
      b.particleMat.opacity = Math.max(0, 0.98 * Math.pow(1 - tBurst, 1.25));
      for (const p of b.particles) {
        p.vel.multiplyScalar(drag);
        p.mesh.position.addScaledVector(p.vel, delta);
        p.mesh.rotation.x += delta * 6.0;
        p.mesh.rotation.y += delta * 5.0;
        p.mesh.scale.setScalar(Math.max(0.06, p.baseScale * (1 - tBurst * 0.72)));
      }

      b.lightIntensity = Math.max(0, 8.2 * Math.pow(1 - tBurst, 1.6));
      if (!strongestBurst || b.lightIntensity > strongestBurst.lightIntensity) {
        strongestBurst = b;
      }
    }

    if (strongestBurst) {
      this.burstLight.position
        .copy(strongestBurst.anchorPos)
        .addScaledVector(strongestBurst.normal, 0.45);
      this.burstLight.intensity = strongestBurst.lightIntensity;
    } else if (this.burstLight.intensity !== 0) {
      this.burstLight.intensity = 0;
    }
  }

  private disposeBurst(b: ActiveGlyphBurst): void {
    b.group.removeFromParent();
    b.geometry.outlineGeometry.dispose();
    b.geometry.fillGeometry?.dispose();
    b.fillMat?.dispose();
    b.outlineMat.dispose();
    b.haloMat.dispose();
    b.shockMat.dispose();
    b.shockMat2.dispose();
    b.particleMat.dispose();
  }

  public dispose(): void {
    this.cancelDrawing(true);
    for (const b of this.activeBursts) {
      this.disposeBurst(b);
    }
    this.activeBursts = [];
    this.scene.remove(this.previewGroup, this.previewTipLight, this.burstLight);
    this.previewTipCore.geometry.dispose();
    (this.previewTipCore.material as THREE.Material).dispose();
    this.previewTipHalo.geometry.dispose();
    (this.previewTipHalo.material as THREE.Material).dispose();
    this.trailCoreGeo.dispose();
    this.trailHaloGeo.dispose();
    this.trailCoreMat.dispose();
    this.trailHaloMat.dispose();
    this.emberGeo.dispose();
  }
}
