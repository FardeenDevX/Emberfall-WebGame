import * as THREE from 'three';
import { GAME_CONFIG } from './GameConfig';
import { SurfaceMaterial } from './ImpactAudio';
import { DynamicDebrisBody, PhysicsWorld } from './PhysicsWorld';
import type { ParticleTextureLibrary } from './ParticleTextureLibrary';

interface ActiveDebris {
  mesh: THREE.Object3D;
  body: DynamicDebrisBody;
  age: number;
  maxAge: number;
}

interface ParticlePiece {
  mesh: THREE.Mesh;
  mat?: THREE.MeshBasicMaterial;
  initialOpacity: number;
  fadeIn: boolean;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
  gravity: number;
  baseScale: number;
  shrink: boolean;
}

interface ExpandingRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  initialOpacity: number;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface ExplosionPlume {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  baseScale: number;
}

interface ExplosionBurst {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  shellMesh: THREE.Mesh;
  shellMat: THREE.MeshBasicMaterial;
  flameMat: THREE.MeshBasicMaterial;
  plumes: ExplosionPlume[];
  powerScale: number;
  age: number;
  maxAge: number;
}

interface FlashLightSlot {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
}

const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 0, 1);
const _flashOffset = new THREE.Vector3();
const _scorchNormal = new THREE.Vector3();
const _smokeOrigin = new THREE.Vector3();
const _normalPush = new THREE.Vector3();
const _debrisBox = new THREE.Box3();
const _boxCenter = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _localOffset = new THREE.Vector3();
const _aetherOrigin = new THREE.Vector3();
const _aetherNormal = new THREE.Vector3();
const SCORCH_MARK_LIFETIME_SEC = 6;
const SCORCH_MARK_FADE_START_SEC = 2.5;

function createScorchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 114);
  grad.addColorStop(0, 'rgba(18, 12, 9, 0.78)');
  grad.addColorStop(0.28, 'rgba(34, 20, 12, 0.62)');
  grad.addColorStop(0.58, 'rgba(42, 24, 14, 0.26)');
  grad.addColorStop(0.84, 'rgba(20, 12, 8, 0.06)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle warm ember core glow inside the charred soot
  const ember = ctx.createRadialGradient(128, 128, 2, 128, 128, 48);
  ember.addColorStop(0, 'rgba(251, 146, 60, 0.24)');
  ember.addColorStop(0.55, 'rgba(234, 88, 12, 0.12)');
  ember.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = ember;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DebrisManager {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private debrisGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private scorchGroup = new THREE.Group();

  private activeDebris: ActiveDebris[] = [];
  private particles: ParticlePiece[] = [];
  private rings: ExpandingRing[] = [];
  private bursts: ExplosionBurst[] = [];
  private scorchDecals: ScorchDecal[] = [];
  private flashSlots: FlashLightSlot[] = [];

  private shakeTrauma = 0;

  // Shared Geometries & Materials
  private explosionCoreGeo = new THREE.SphereGeometry(0.36, 16, 12);
  private explosionShellGeo = new THREE.IcosahedronGeometry(0.54, 2);
  private flamePlumeGeo = new THREE.IcosahedronGeometry(0.26, 1);
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private splinterGeo = new THREE.BoxGeometry(0.08, 0.06, 0.42);
  private chunkGeo = new THREE.DodecahedronGeometry(0.14, 0);
  private tileShardGeo = new THREE.BoxGeometry(0.24, 0.04, 0.28);
  private smokeGeo = new THREE.DodecahedronGeometry(0.32, 1);
  private ringGeo = new THREE.RingGeometry(0.28, 0.52, 24);
  private scorchGeo = new THREE.PlaneGeometry(1.35, 1.35);

  private scorchTex = createScorchTexture();
  private scorchMat: THREE.MeshBasicMaterial;
  private sparkMat: THREE.MeshBasicMaterial;
  private metalSparkMat: THREE.MeshBasicMaterial;
  private woodSplinterMat: THREE.MeshStandardMaterial;
  private stoneChunkMat: THREE.MeshStandardMaterial;
  private tileShardMat: THREE.MeshStandardMaterial;
  private smokeMat: THREE.MeshBasicMaterial;
  private dustRingMat: THREE.MeshBasicMaterial;
  private fireRingMat: THREE.MeshBasicMaterial;
  private aetherRingMat: THREE.MeshBasicMaterial;
  private aetherMoteMat: THREE.MeshBasicMaterial;
  private aetherDustMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.scene = scene;
    this.physics = physics;

    this.scorchMat = new THREE.MeshBasicMaterial({
      map: this.scorchTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffa940,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.metalSparkMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.woodSplinterMat = new THREE.MeshStandardMaterial({ color: 0x7c4e2b, roughness: 0.85 });
    this.stoneChunkMat = new THREE.MeshStandardMaterial({ color: 0x6b6f75, roughness: 0.9 });
    this.tileShardMat = new THREE.MeshStandardMaterial({ color: 0x993322, roughness: 0.8 });
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0x8a796c,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.dustRingMat = new THREE.MeshBasicMaterial({
      color: 0xd6b896,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.fireRingMat = new THREE.MeshBasicMaterial({
      color: 0xff7b29,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.aetherRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.aetherMoteMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.aetherDustMat = new THREE.MeshBasicMaterial({
      color: 0xd6c7b2,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });

    // Pool 3 reusable impact flash point lights
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xff8c2b, 0, 14, 1.7);
      light.visible = false;
      this.fxGroup.add(light);
      this.flashSlots.push({ light, age: 0, maxAge: 0.28, peakIntensity: 9.5 });
    }

    this.scene.add(this.debrisGroup, this.fxGroup, this.scorchGroup);
  }

  public get activeDebrisCount(): number {
    return this.activeDebris.length;
  }

  public attachParticleTextures(lib: ParticleTextureLibrary): void {
    const t = lib.textures;
    if (t.scorch) {
      this.scorchMat.map = t.scorch;
      this.scorchMat.opacity = 0.85;
      this.scorchMat.needsUpdate = true;
    }
    if (t.spark) {
      this.sparkMat.map = t.spark;
      this.sparkMat.needsUpdate = true;
      this.metalSparkMat.map = t.spark;
      this.metalSparkMat.needsUpdate = true;
    }
    if (t.smokeLight) {
      this.smokeMat.map = t.smokeLight;
      this.smokeMat.opacity = 0.44;
      this.smokeMat.needsUpdate = true;
    }
    if (t.circle) {
      this.fireRingMat.map = t.circle;
      this.fireRingMat.needsUpdate = true;
      this.dustRingMat.map = t.circle;
      this.dustRingMat.needsUpdate = true;
      this.aetherRingMat.map = t.circle;
      this.aetherRingMat.needsUpdate = true;
    }
  }

  public addCameraShake(amount: number): void {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + amount);
  }

  public sampleCameraShake(delta: number, elapsed: number, outOffset: THREE.Vector3): void {
    if (this.shakeTrauma <= 0.001) {
      outOffset.set(0, 0, 0);
      return;
    }
    const shake = this.shakeTrauma * this.shakeTrauma * 0.24;
    outOffset.set(
      Math.sin(elapsed * 47.0) * shake,
      Math.cos(elapsed * 53.0) * shake * 0.8,
      Math.sin(elapsed * 41.0 + 1.1) * shake
    );
    this.shakeTrauma = Math.max(0, this.shakeTrauma - delta * 2.6);
  }

  public spawnDynamicDebris(
    mesh: THREE.Object3D,
    halfExtents: THREE.Vector3,
    impactOrigin: THREE.Vector3,
    upwardBoost = 4.6,
    material: SurfaceMaterial = 'wood',
    normalImpulseDir?: THREE.Vector3
  ): boolean {
    mesh.updateWorldMatrix(true, true);
    mesh.getWorldPosition(_worldPos);
    mesh.getWorldQuaternion(_worldQuat);
    _debrisBox.setFromObject(mesh);
    if (!_debrisBox.isEmpty()) {
      _debrisBox.getCenter(_boxCenter);
    } else {
      _boxCenter.copy(_worldPos);
    }

    // Detach from static building hierarchy into world debris group
    mesh.removeFromParent();
    mesh.visible = true;

    let trackedObj: THREE.Object3D = mesh;
    if (_boxCenter.distanceToSquared(_worldPos) > 0.04) {
      const pivot = new THREE.Group();
      pivot.position.copy(_boxCenter);
      pivot.quaternion.copy(_worldQuat);
      _invQuat.copy(_worldQuat).invert();
      _localOffset.copy(_worldPos).sub(_boxCenter).applyQuaternion(_invQuat);
      mesh.position.copy(_localOffset);
      mesh.quaternion.identity();
      pivot.add(mesh);
      this.debrisGroup.add(pivot);
      trackedObj = pivot;
    } else {
      mesh.position.copy(_worldPos);
      mesh.quaternion.copy(_worldQuat);
      this.debrisGroup.add(mesh);
    }

    // Enforce strict maxActiveDebris cap (default 32)
    while (this.activeDebris.length >= GAME_CONFIG.destruction.maxActiveDebris) {
      const oldest = this.activeDebris.shift();
      if (oldest) {
        this.physics.removeDynamicBody(oldest.body);
        oldest.mesh.removeFromParent();
      }
    }

    _dir.subVectors(_boxCenter, impactOrigin);
    if (_dir.lengthSq() < 0.001) {
      _dir.set((Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2);
    }
    _dir.normalize();

    const volume = Math.max(0.05, halfExtents.x * halfExtents.y * halfExtents.z * 8);
    const density = material === 'stone' ? 1.8 : 1.0;
    const mass = volume * density;

    const radialSpeed = 3.2 + Math.random() * 3.4;
    const upSpeed = Math.min(5.2, upwardBoost * 0.72 + Math.random() * 1.4);

    let normX = 0;
    let normY = 0;
    let normZ = 0;
    if (normalImpulseDir && normalImpulseDir.lengthSq() > 0.0001) {
      _normalPush.copy(normalImpulseDir).normalize();
      const normalSpeed =
        GAME_CONFIG.spells.arcaneRune.explosionNormalSpeed * (0.8 + Math.random() * 0.4);
      normX = _normalPush.x * normalSpeed;
      normY = Math.max(-0.4, _normalPush.y * normalSpeed * 0.65);
      normZ = _normalPush.z * normalSpeed;
    }

    const impulse = {
      x: (_dir.x * radialSpeed + normX + (Math.random() - 0.5) * 1.6) * mass,
      y: Math.min(5.8, upSpeed + normY) * mass,
      z: (_dir.z * radialSpeed + normZ + (Math.random() - 0.5) * 1.6) * mass,
    };
    const spinScale = Math.min(3.5, Math.max(0.12, mass * 0.65));
    const torqueImpulse = {
      x: (Math.random() - 0.5) * 2.2 * spinScale,
      y: (Math.random() - 0.5) * 2.2 * spinScale,
      z: (Math.random() - 0.5) * 2.2 * spinScale,
    };

    const friction = material === 'stone' ? 0.88 : 0.76;
    const restitution = material === 'wood' ? 0.24 : material === 'roof_tile' ? 0.2 : 0.14;

    const body = this.physics.createDynamicBoxBody(
      { x: _boxCenter.x, y: _boxCenter.y, z: _boxCenter.z },
      { x: _worldQuat.x, y: _worldQuat.y, z: _worldQuat.z, w: _worldQuat.w },
      { x: halfExtents.x, y: halfExtents.y, z: halfExtents.z },
      impulse,
      torqueImpulse,
      { friction, restitution, density }
    );

    this.activeDebris.push({
      mesh: trackedObj,
      body,
      age: 0,
      maxAge: GAME_CONFIG.destruction.debrisLifetimeSec + Math.random() * 3,
    });
    return true;
  }

  public spawnImpactFX(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    material: SurfaceMaterial,
    powerScale = 1,
    allowScorch = true
  ): void {
    // 1. Impact Flash Light
    this.triggerFlash(point, normal, material === 'metal' ? 0xfef08a : 0xff7b29, 6.4 * powerScale);

    // 2. Fiery White-Gold & Orange Explosion Core + Additive Flame Plumes
    this.spawnExplosionBurst(point, normal, powerScale);

    // 3. Scorch Mark Decal aligned to surface normal (broad surfaces only)
    if (allowScorch && material !== 'foliage') {
      this.spawnScorchDecal(point, normal, 0.78 + powerScale * 0.28);
    }

    // 4. Expanding Blast & Dust Rings (per-ring material opacity fade)
    this.spawnRing(point, normal, this.fireRingMat, 0.32, 2.3 * powerScale);
    if (material === 'stone' || material === 'ground' || material === 'wood') {
      this.spawnRing(point, normal, this.dustRingMat, 0.42, 2.9 * powerScale);
    }

    // 5. Fire Sparks (always present, independent fading opacity)
    const sparkCount = Math.round(12 * powerScale);
    const baseSparkMat = material === 'metal' ? this.metalSparkMat : this.sparkMat;
    for (let i = 0; i < sparkCount; i++) {
      this.spawnParticle(
        point,
        normal,
        this.sparkGeo,
        baseSparkMat,
        4.2 + Math.random() * 6.5,
        0.42 + Math.random() * 0.24,
        8.5,
        0.65 + Math.random() * 0.75,
        true,
        true
      );
    }

    // 6. Warm Translucent Rising Smoke Puffs (fade in after flash, then dissolve smoothly)
    _smokeOrigin.copy(point).addScaledVector(normal, 0.16);
    for (let i = 0; i < 4; i++) {
      this.spawnParticle(
        _smokeOrigin,
        normal,
        this.smokeGeo,
        this.smokeMat,
        1.0 + Math.random() * 1.6,
        0.78 + Math.random() * 0.36,
        -1.5, // buoyant drift upward
        0.44 + Math.random() * 0.32,
        false,
        true,
        true
      );
    }

    // 7. Material-specific fragments
    if (material === 'wood') {
      for (let i = 0; i < 8; i++) {
        this.spawnParticle(
          point,
          normal,
          this.splinterGeo,
          this.woodSplinterMat,
          3.5 + Math.random() * 5.0,
          0.65 + Math.random() * 0.3,
          16,
          0.7 + Math.random() * 0.7,
          true
        );
      }
    } else if (material === 'stone' || material === 'ground') {
      for (let i = 0; i < 9; i++) {
        this.spawnParticle(
          point,
          normal,
          this.chunkGeo,
          this.stoneChunkMat,
          3.2 + Math.random() * 4.8,
          0.7 + Math.random() * 0.3,
          18,
          0.6 + Math.random() * 0.65,
          true
        );
      }
    } else if (material === 'roof_tile') {
      for (let i = 0; i < 9; i++) {
        this.spawnParticle(
          point,
          normal,
          this.tileShardGeo,
          this.tileShardMat,
          3.8 + Math.random() * 5.2,
          0.75 + Math.random() * 0.3,
          17,
          0.75 + Math.random() * 0.55,
          true
        );
      }
    } else if (material === 'metal') {
      for (let i = 0; i < 12; i++) {
        this.spawnParticle(
          point,
          normal,
          this.splinterGeo,
          this.metalSparkMat,
          6.0 + Math.random() * 7.5,
          0.32 + Math.random() * 0.2,
          12,
          0.38,
          true,
          true
        );
      }
    }
  }

  public spawnSmokePuff(origin: THREE.Vector3): void {
    const n = new THREE.Vector3((Math.random() - 0.5) * 0.3, 1, (Math.random() - 0.5) * 0.3).normalize();
    this.spawnParticle(
      origin,
      n,
      this.smokeGeo,
      this.smokeMat,
      0.8 + Math.random() * 0.9,
      1.1 + Math.random() * 0.4,
      -1.2,
      0.65 + Math.random() * 0.55,
      false,
      true,
      true
    );
  }

  public spawnAetherstepBurst(
    footPos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    grounded: boolean,
    isFirstPerson: boolean
  ): void {
    _aetherOrigin.set(footPos.x, footPos.y + 0.05, footPos.z);
    _aetherNormal.set(0, 1, 0);
    this.spawnRing(_aetherOrigin, _aetherNormal, this.aetherRingMat, 0.24, isFirstPerson ? 1.1 : 1.45);

    if (grounded && !isFirstPerson) {
      const dustCount = 4;
      for (let i = 0; i < dustCount; i++) {
        _aetherOrigin.set(
          footPos.x - dirX * 0.15 + (Math.random() - 0.5) * 0.38,
          footPos.y + 0.12,
          footPos.z - dirZ * 0.15 + (Math.random() - 0.5) * 0.38
        );
        _aetherNormal.set(-dirX * 0.7, 0.45, -dirZ * 0.7).normalize();
        this.spawnParticle(
          _aetherOrigin,
          _aetherNormal,
          this.smokeGeo,
          this.aetherDustMat,
          0.9 + Math.random() * 0.8,
          0.28 + Math.random() * 0.1,
          -0.4,
          0.32 + Math.random() * 0.16,
          false,
          true,
          false
        );
      }
    }

    const moteCount = isFirstPerson ? 3 : 6;
    const baseHeight = isFirstPerson ? 0.22 : 0.65;
    for (let i = 0; i < moteCount; i++) {
      _aetherOrigin.set(
        footPos.x - dirX * 0.18 + (Math.random() - 0.5) * 0.4,
        footPos.y + baseHeight + Math.random() * (isFirstPerson ? 0.22 : 0.6),
        footPos.z - dirZ * 0.18 + (Math.random() - 0.5) * 0.4
      );
      _aetherNormal.set(-dirX, 0.25, -dirZ).normalize();
      this.spawnParticle(
        _aetherOrigin,
        _aetherNormal,
        this.sparkGeo,
        this.aetherMoteMat,
        1.6 + Math.random() * 1.4,
        0.22 + Math.random() * 0.12,
        0.5,
        0.48 + Math.random() * 0.32,
        true,
        true,
        false
      );
    }
  }

  public spawnAetherstepTrail(
    footPos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    isFirstPerson: boolean
  ): void {
    const count = isFirstPerson ? 1 : 2;
    const minY = isFirstPerson ? 0.18 : 0.42;
    const rangeY = isFirstPerson ? 0.2 : 0.72;
    for (let i = 0; i < count; i++) {
      _aetherOrigin.set(
        footPos.x - dirX * 0.2 + (Math.random() - 0.5) * 0.3,
        footPos.y + minY + Math.random() * rangeY,
        footPos.z - dirZ * 0.2 + (Math.random() - 0.5) * 0.3
      );
      _aetherNormal.set(-dirX, 0.18, -dirZ).normalize();
      this.spawnParticle(
        _aetherOrigin,
        _aetherNormal,
        this.sparkGeo,
        this.aetherMoteMat,
        1.1 + Math.random() * 1.0,
        0.2 + Math.random() * 0.08,
        0.3,
        0.38 + Math.random() * 0.24,
        true,
        true,
        false
      );
    }
  }

  private spawnExplosionBurst(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    powerScale: number
  ): void {
    const group = new THREE.Group();
    const n = _scorchNormal.copy(normal);
    if (n.lengthSq() < 0.0001) n.set(0, 1, 0);
    else n.normalize();
    group.position.copy(point).addScaledVector(n, 0.14);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff8d6,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(this.explosionCoreGeo, coreMat);
    coreMesh.scale.setScalar(0.55 * powerScale);

    const shellMat = new THREE.MeshBasicMaterial({
      color: 0xff6b1a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shellMesh = new THREE.Mesh(this.explosionShellGeo, shellMat);
    shellMesh.scale.setScalar(0.65 * powerScale);

    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff9a2e,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    group.add(coreMesh, shellMesh);

    const plumes: ExplosionPlume[] = [];
    const plumeCount = 7;
    for (let i = 0; i < plumeCount; i++) {
      const mesh = new THREE.Mesh(this.flamePlumeGeo, flameMat);
      const angle = (i / plumeCount) * Math.PI * 2 + Math.random() * 0.5;
      const spread = 1.8 + Math.random() * 2.2;
      const vel = new THREE.Vector3(
        n.x * 2.2 + Math.cos(angle) * spread,
        Math.max(0.6, n.y * 2.4 + 1.1 + Math.random() * 1.8),
        n.z * 2.2 + Math.sin(angle) * spread
      );
      const baseScale = (0.7 + Math.random() * 0.5) * powerScale;
      mesh.scale.setScalar(baseScale * 0.6);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      group.add(mesh);
      plumes.push({
        mesh,
        vel,
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 8
        ),
        baseScale,
      });
    }

    this.fxGroup.add(group);
    this.bursts.push({
      group,
      coreMesh,
      coreMat,
      shellMesh,
      shellMat,
      flameMat,
      plumes,
      powerScale,
      age: 0,
      maxAge: 0.36,
    });
  }

  private triggerFlash(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    colorHex: number,
    intensity: number
  ): void {
    let slot = this.flashSlots.find((s) => !s.light.visible);
    if (!slot) {
      slot = this.flashSlots.reduce((oldest, cur) =>
        cur.age / cur.maxAge > oldest.age / oldest.maxAge ? cur : oldest
      );
    }
    _flashOffset.copy(normal);
    if (_flashOffset.lengthSq() < 0.0001) {
      _flashOffset.set(0, 1, 0);
    } else {
      _flashOffset.normalize();
    }
    slot.light.position.copy(point).addScaledVector(_flashOffset, 0.35);
    slot.light.position.y = Math.max(0.15, slot.light.position.y);
    slot.light.color.setHex(colorHex);
    slot.light.intensity = intensity;
    slot.peakIntensity = intensity;
    slot.light.visible = true;
    slot.age = 0;
  }

  private spawnScorchDecal(point: THREE.Vector3, normal: THREE.Vector3, scale: number): void {
    const material = this.scorchMat.clone();
    const decal = new THREE.Mesh(this.scorchGeo, material);
    decal.name = 'Impact scorch decal';
    const n = _scorchNormal.copy(normal);
    if (n.lengthSq() < 0.0001) n.set(0, 1, 0);
    else n.normalize();
    decal.position.copy(point).addScaledVector(n, 0.025);
    decal.quaternion.setFromUnitVectors(_up, n);
    decal.rotateZ(Math.random() * Math.PI * 2);
    decal.scale.setScalar(scale);

    this.scorchGroup.add(decal);
    this.scorchDecals.push({ mesh: decal, material, age: 0 });

    if (this.scorchDecals.length > 42) {
      const oldest = this.scorchDecals.shift();
      oldest?.mesh.removeFromParent();
      oldest?.material.dispose();
    }
  }

  private spawnRing(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    baseMat: THREE.MeshBasicMaterial,
    maxAge: number,
    maxScale: number
  ): void {
    const mat = baseMat.clone();
    const ring = new THREE.Mesh(this.ringGeo, mat);
    const n = _scorchNormal.copy(normal);
    if (n.lengthSq() < 0.0001) n.set(0, 1, 0);
    else n.normalize();
    ring.position.copy(point).addScaledVector(n, 0.04);
    ring.quaternion.setFromUnitVectors(_up, n);
    this.fxGroup.add(ring);
    this.rings.push({
      mesh: ring,
      mat,
      initialOpacity: baseMat.opacity,
      age: 0,
      maxAge,
      maxScale,
    });
  }

  private spawnParticle(
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    speed: number,
    maxAge: number,
    gravity: number,
    baseScale: number,
    shrink: boolean,
    fadeOpacity = false,
    fadeIn = false
  ): void {
    if (this.particles.length >= 180) {
      const oldest = this.particles.shift();
      oldest?.mesh.removeFromParent();
      oldest?.mat?.dispose();
    }

    let instanceMat: THREE.MeshBasicMaterial | undefined;
    let initialOpacity = 1;
    let appliedMat: THREE.Material = mat;
    if (fadeOpacity && mat instanceof THREE.MeshBasicMaterial) {
      instanceMat = mat.clone();
      initialOpacity = mat.opacity;
      if (fadeIn) {
        instanceMat.opacity = 0;
      }
      appliedMat = instanceMat;
    }

    const mesh = new THREE.Mesh(geo, appliedMat);
    mesh.position.copy(origin);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    mesh.scale.setScalar(baseScale);

    // Bias velocity along hit normal + random spread
    const vel = new THREE.Vector3(
      normal.x * 0.65 + (Math.random() - 0.5) * 1.4,
      Math.max(0.2, normal.y * 0.65 + Math.random() * 1.05),
      normal.z * 0.65 + (Math.random() - 0.5) * 1.4
    )
      .normalize()
      .multiplyScalar(speed);

    const rotVel = new THREE.Vector3(
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 12
    );

    this.fxGroup.add(mesh);
    this.particles.push({
      mesh,
      mat: instanceMat,
      initialOpacity,
      fadeIn,
      vel,
      rotVel,
      age: 0,
      maxAge,
      gravity,
      baseScale,
      shrink,
    });
  }

  public update(delta: number): void {
    // 1. Sync Rapier Dynamic Debris Bodies -> Three.js Meshes
    for (let i = this.activeDebris.length - 1; i >= 0; i--) {
      const item = this.activeDebris[i];
      item.age += delta;
      if (item.age >= item.maxAge) {
        this.physics.removeDynamicBody(item.body);
        item.mesh.removeFromParent();
        this.activeDebris.splice(i, 1);
        continue;
      }

      const t = item.body.body.translation();
      const r = item.body.body.rotation();
      item.mesh.position.set(t.x, t.y, t.z);
      item.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      // Gentle scale-down during final 1.2s before cleanup
      const remaining = item.maxAge - item.age;
      if (remaining < 1.2) {
        item.mesh.scale.setScalar(Math.max(0.05, remaining / 1.2));
      }
    }

    // 2. Update Explosion Fireball Bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += delta;
      const t = b.age / b.maxAge;
      if (t >= 1) {
        b.group.removeFromParent();
        b.coreMat.dispose();
        b.shellMat.dispose();
        b.flameMat.dispose();
        this.bursts.splice(i, 1);
        continue;
      }

      const easeOut = 1 - Math.pow(1 - t, 3);
      b.coreMesh.scale.setScalar((0.45 + easeOut * 1.45) * b.powerScale);
      b.coreMat.opacity = Math.max(0, Math.pow(1 - t, 2.2));

      b.shellMesh.scale.setScalar((0.55 + easeOut * 2.15) * b.powerScale);
      b.shellMesh.rotation.y += delta * 4.5;
      b.shellMesh.rotation.x += delta * 3.1;
      b.shellMat.opacity = Math.max(0, 0.92 * Math.pow(1 - t, 1.35));

      const drag = Math.max(0, 1 - 4.2 * delta);
      const plumeScaleCurve = 0.65 + Math.sin(Math.min(1, t) * Math.PI) * 0.85;
      b.flameMat.opacity = Math.max(0, 0.88 * Math.pow(1 - t, 1.4));
      for (const plume of b.plumes) {
        plume.vel.multiplyScalar(drag);
        plume.mesh.position.addScaledVector(plume.vel, delta);
        plume.mesh.rotation.x += plume.rotSpeed.x * delta;
        plume.mesh.rotation.y += plume.rotSpeed.y * delta;
        plume.mesh.scale.setScalar(Math.max(0.05, plume.baseScale * plumeScaleCurve));
      }
    }

    // 3. Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += delta;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        p.mesh.removeFromParent();
        p.mat?.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * delta;
      p.mesh.position.addScaledVector(p.vel, delta);
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.vel.y = Math.abs(p.vel.y) * 0.25;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
      p.mesh.rotation.x += p.rotVel.x * delta;
      p.mesh.rotation.y += p.rotVel.y * delta;
      if (p.shrink) {
        p.mesh.scale.setScalar(Math.max(0.02, p.baseScale * (1 - t)));
      } else {
        p.mesh.scale.setScalar(p.baseScale * (0.75 + t * 1.15));
      }
      if (p.mat) {
        const fadeInFactor = p.fadeIn ? Math.min(1, t / 0.18) : 1;
        const fadeOutFactor = Math.pow(Math.max(0, 1 - t), 1.5);
        p.mat.opacity = p.initialOpacity * fadeInFactor * fadeOutFactor;
      }
    }

    // 4. Update Expanding Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += delta;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        r.mesh.removeFromParent();
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      r.mesh.scale.setScalar(1 + t * r.maxScale);
      r.mat.opacity = r.initialOpacity * Math.pow(Math.max(0, 1 - t), 1.6);
    }

    // 5. Fade and remove world-fixed scorch marks so they cannot linger after debris moves.
    for (let i = this.scorchDecals.length - 1; i >= 0; i--) {
      const decal = this.scorchDecals[i];
      decal.age += delta;
      if (decal.age >= SCORCH_MARK_LIFETIME_SEC) {
        decal.mesh.removeFromParent();
        decal.material.dispose();
        this.scorchDecals.splice(i, 1);
        continue;
      }

      const fade = THREE.MathUtils.clamp(
        (SCORCH_MARK_LIFETIME_SEC - decal.age) /
          (SCORCH_MARK_LIFETIME_SEC - SCORCH_MARK_FADE_START_SEC),
        0,
        1
      );
      decal.material.opacity = this.scorchMat.opacity * fade;
    }

    // 6. Update Impact Flash Lights
    for (const slot of this.flashSlots) {
      if (!slot.light.visible) continue;
      slot.age += delta;
      const t = slot.age / slot.maxAge;
      if (t >= 1) {
        slot.light.visible = false;
        slot.light.intensity = 0;
      } else {
        slot.light.intensity = (1 - t) * (1 - t) * slot.peakIntensity;
      }
    }
  }

  public dispose(): void {
    for (const d of this.activeDebris) {
      this.physics.removeDynamicBody(d.body);
      d.mesh.removeFromParent();
    }
    for (const p of this.particles) {
      p.mesh.removeFromParent();
      p.mat?.dispose();
    }
    for (const r of this.rings) {
      r.mesh.removeFromParent();
      r.mat.dispose();
    }
    for (const b of this.bursts) {
      b.group.removeFromParent();
      b.coreMat.dispose();
      b.shellMat.dispose();
      b.flameMat.dispose();
    }
    for (const decal of this.scorchDecals) {
      decal.mesh.removeFromParent();
      decal.material.dispose();
    }
    this.activeDebris = [];
    this.particles = [];
    this.rings = [];
    this.bursts = [];
    this.scorchDecals = [];

    this.scene.remove(this.debrisGroup, this.fxGroup, this.scorchGroup);

    this.explosionCoreGeo.dispose();
    this.explosionShellGeo.dispose();
    this.flamePlumeGeo.dispose();
    this.sparkGeo.dispose();
    this.splinterGeo.dispose();
    this.chunkGeo.dispose();
    this.tileShardGeo.dispose();
    this.smokeGeo.dispose();
    this.ringGeo.dispose();
    this.scorchGeo.dispose();
    this.scorchTex.dispose();
    this.scorchMat.dispose();
    this.sparkMat.dispose();
    this.metalSparkMat.dispose();
    this.woodSplinterMat.dispose();
    this.stoneChunkMat.dispose();
    this.tileShardMat.dispose();
    this.smokeMat.dispose();
    this.dustRingMat.dispose();
    this.fireRingMat.dispose();
    this.aetherRingMat.dispose();
    this.aetherMoteMat.dispose();
    this.aetherDustMat.dispose();
  }
}
