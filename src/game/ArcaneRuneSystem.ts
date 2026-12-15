import * as THREE from 'three';
import { DebrisManager } from './DebrisManager';
import { GAME_CONFIG } from './GameConfig';
import { ImpactAudioManager } from './ImpactAudio';
import { buildRuneGeometry, BuiltRuneGeometry, RunePoint2D } from './RuneGeometry';
import { VillageWorldHandles } from './VillageWorld';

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
  particleMat: THREE.MeshBasicMaterial;
  particles: BurstPerimeterParticle[];
  light: THREE.PointLight;
  geometry: BuiltRuneGeometry;
  worldScale: number;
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

const MAX_RIBBON_POINTS = 240;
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
  private debris: DebrisManager;
  private audio: ImpactAudioManager;
  private aimRaycaster = new THREE.Raycaster();

  private drawing = false;
  private drawSource: 'keyboard' | 'webcam' | null = null;
  private rawPoints: RunePoint2D[] = [];
  private tipNorm = new THREE.Vector2(0.5, 0.5);
  private lastCommitMs = -9999;

  private statusMessage: string | null = null;
  private statusTimer = 0;

  // Camera-anchored live drawing preview
  private previewGroup = new THREE.Group();
  private previewTipGroup = new THREE.Group();
  private previewTipCore: THREE.Mesh;
  private previewTipHalo: THREE.Mesh;
  private previewTipLight: THREE.PointLight;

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
    debris: DebrisManager,
    audio: ImpactAudioManager
  ) {
    this.scene = scene;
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
    this.previewTipLight = new THREE.PointLight(0x38bdf8, 2.4, 4.5, 2);
    this.previewTipGroup.add(this.previewTipCore, this.previewTipHalo, this.previewTipLight);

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

  public get isDrawing(): boolean {
    return this.drawing;
  }

  public get activeDrawSource(): 'keyboard' | 'webcam' | null {
    return this.drawSource;
  }

  public get pointCount(): number {
    return this.rawPoints.length;
  }

  public get feedbackMessage(): string | null {
    return this.statusMessage;
  }

  public getCooldownRemainingRatio(): number {
    const elapsed = performance.now() - this.lastCommitMs;
    const cd = GAME_CONFIG.spells.arcaneRune.cooldownMs;
    if (elapsed >= cd) return 0;
    return Math.max(0, Math.min(1, (cd - elapsed) / cd));
  }

  public startDrawing(
    source: 'keyboard' | 'webcam',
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
    this.tipNorm.set(x, y);
    this.rawPoints = [{ x, y }];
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

  public cancelDrawing(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.drawSource = null;
    this.rawPoints = [];
    this.previewGroup.visible = false;
    this.trailCoreGeo.setDrawRange(0, 0);
    this.trailHaloGeo.setDrawRange(0, 0);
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
    this.statusMessage = built.geometry.usedOutlineFallback
      ? 'Arcane Rune unleashed (outline mode)'
      : null;
    this.statusTimer = built.geometry.usedOutlineFallback ? 1.5 : 0;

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

    this.aimRaycaster.setFromCamera(_centerNDC, camera);
    const hits = this.aimRaycaster.intersectObjects(world.collidableTargets, true);
    let chosenHit: THREE.Intersection | null = null;
    for (const h of hits) {
      if (h.distance >= 4.2 && isEffectivelyVisible(h.object)) {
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
    glyphPivot.add(outlineMesh);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(geometry.outlineGeometry, haloMat);
    haloMesh.scale.set(1.03, 1.03, 1.35);
    glyphPivot.add(haloMesh);

    // Expanding silhouette shockwave (hidden until burst phase)
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockMesh = new THREE.Mesh(geometry.outlineGeometry, shockMat);
    shockMesh.visible = false;
    shockMesh.scale.setScalar(worldScale);
    group.add(shockMesh);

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

    const light = new THREE.PointLight(0x38bdf8, 6.5, 15, 1.6);
    light.position.set(0, 0, 0.35);
    group.add(light);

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
      particleMat,
      particles,
      light,
      geometry,
      worldScale,
      age: 0,
      materializeSec: 0.22,
      maxAge: 0.96,
      burstTriggered: false,
    });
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

    this.updatePreviewTrails(camera, elapsed);

    for (let i = this.activeBursts.length - 1; i >= 0; i--) {
      const b = this.activeBursts[i];
      b.age += delta;

      if (b.age >= b.maxAge) {
        this.disposeBurst(b);
        this.activeBursts.splice(i, 1);
        continue;
      }

      if (b.age < b.materializeSec) {
        // Phase 1: Materialize and pulse glowing 3D glyph
        const t = b.age / b.materializeSec;
        const easeOut = 1 - Math.pow(1 - t, 3);
        const s = THREE.MathUtils.lerp(0.35, 1.05, easeOut) * b.worldScale;
        b.glyphPivot.scale.setScalar(s);
        if (b.fillMat) b.fillMat.opacity = 0.25 + t * 0.25;
        b.outlineMat.opacity = 0.7 + t * 0.3;
        b.haloMat.opacity = 0.45 + t * 0.25;
        b.light.intensity = 4.5 + t * 5.0;
        continue;
      }

      // Trigger detonation once on transition to Phase 2
      if (!b.burstTriggered) {
        b.burstTriggered = true;
        this.debris.addCameraShake(0.36);
        this.audio.playRuneBurst();
        b.shockMesh.visible = true;
        b.particleMat.color.setHex(0xfef08a);
        for (const p of b.particles) {
          p.mesh.visible = true;
        }
      }

      // Phase 2: Silhouette-preserving expansion + perimeter-normal ember burst
      const burstDuration = b.maxAge - b.materializeSec;
      const tBurst = (b.age - b.materializeSec) / burstDuration;
      const easeBurst = 1 - Math.pow(1 - tBurst, 2.4);

      const glyphExpand = (1.05 + easeBurst * 1.45) * b.worldScale;
      b.glyphPivot.scale.set(glyphExpand, glyphExpand, (1.0 - tBurst * 0.4) * b.worldScale);
      if (b.fillMat) {
        b.fillMat.opacity = Math.max(0, 0.48 * Math.pow(1 - tBurst, 2.1));
      }
      b.outlineMat.opacity = Math.max(0, 0.98 * Math.pow(1 - tBurst, 1.45));
      b.haloMat.opacity = Math.max(0, 0.65 * Math.pow(1 - tBurst, 1.3));

      const shockScale = (1.02 + easeBurst * 2.1) * b.worldScale;
      b.shockMesh.scale.set(shockScale, shockScale, b.worldScale);
      b.shockMat.opacity = Math.max(0, 0.85 * Math.pow(1 - tBurst, 1.65));

      const drag = Math.max(0, 1 - 2.3 * delta);
      b.particleMat.opacity = Math.max(0, 0.96 * Math.pow(1 - tBurst, 1.3));
      for (const p of b.particles) {
        p.vel.multiplyScalar(drag);
        p.mesh.position.addScaledVector(p.vel, delta);
        p.mesh.rotation.x += delta * 6.0;
        p.mesh.rotation.y += delta * 5.0;
        p.mesh.scale.setScalar(Math.max(0.05, p.baseScale * (1 - tBurst * 0.78)));
      }

      b.light.intensity = Math.max(0, 11.5 * Math.pow(1 - tBurst, 1.7));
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
    b.particleMat.dispose();
  }

  public dispose(): void {
    this.cancelDrawing();
    for (const b of this.activeBursts) {
      this.disposeBurst(b);
    }
    this.activeBursts = [];
    this.scene.remove(this.previewGroup);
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
