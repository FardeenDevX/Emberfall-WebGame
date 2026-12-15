import * as THREE from 'three';
import { GAME_CONFIG } from './GameConfig';
import { SurfaceMaterial } from './ImpactAudio';
import { DynamicDebrisBody, PhysicsWorld } from './PhysicsWorld';

interface ActiveDebris {
  mesh: THREE.Object3D;
  body: DynamicDebrisBody;
  age: number;
  maxAge: number;
}

interface ParticlePiece {
  mesh: THREE.Mesh;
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
  age: number;
  maxAge: number;
  maxScale: number;
}

interface FlashLightSlot {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
}

const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 0, 1);

function createScorchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
  grad.addColorStop(0, 'rgba(12, 9, 7, 0.92)');
  grad.addColorStop(0.35, 'rgba(26, 16, 10, 0.78)');
  grad.addColorStop(0.68, 'rgba(20, 15, 12, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle glowing ember cracks radiating outward
  ctx.strokeStyle = 'rgba(234, 88, 12, 0.55)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(angle) * 10, 128 + Math.sin(angle) * 10);
    const midR = 46 + (i % 3) * 14;
    ctx.lineTo(
      128 + Math.cos(angle + 0.14) * midR,
      128 + Math.sin(angle + 0.14) * midR
    );
    ctx.lineTo(
      128 + Math.cos(angle - 0.08) * (midR + 34),
      128 + Math.sin(angle - 0.08) * (midR + 34)
    );
    ctx.stroke();
  }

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
  private scorchDecals: THREE.Mesh[] = [];
  private flashSlots: FlashLightSlot[] = [];

  private shakeTrauma = 0;

  // Shared Geometries & Materials (zero per-impact GPU allocations)
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private splinterGeo = new THREE.BoxGeometry(0.08, 0.06, 0.42);
  private chunkGeo = new THREE.DodecahedronGeometry(0.14, 0);
  private tileShardGeo = new THREE.BoxGeometry(0.24, 0.04, 0.28);
  private smokeGeo = new THREE.DodecahedronGeometry(0.32, 1);
  private ringGeo = new THREE.RingGeometry(0.28, 0.52, 24);
  private scorchGeo = new THREE.PlaneGeometry(2.1, 2.1);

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
      color: 0x26211e,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.dustRingMat = new THREE.MeshBasicMaterial({
      color: 0xd6b896,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.fireRingMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Pool 3 reusable impact flash point lights
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xff8c2b, 0, 14, 1.7);
      light.visible = false;
      this.fxGroup.add(light);
      this.flashSlots.push({ light, age: 0, maxAge: 0.28 });
    }

    this.scene.add(this.debrisGroup, this.fxGroup, this.scorchGroup);
  }

  public get activeDebrisCount(): number {
    return this.activeDebris.length;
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
    material: SurfaceMaterial = 'wood'
  ): boolean {
    mesh.updateWorldMatrix(true, false);
    mesh.getWorldPosition(_worldPos);
    mesh.getWorldQuaternion(_worldQuat);

    // Detach from static building hierarchy into world debris group
    mesh.removeFromParent();
    mesh.position.copy(_worldPos);
    mesh.quaternion.copy(_worldQuat);
    mesh.visible = true;
    this.debrisGroup.add(mesh);

    // Enforce strict maxActiveDebris cap (default 32)
    while (this.activeDebris.length >= GAME_CONFIG.destruction.maxActiveDebris) {
      const oldest = this.activeDebris.shift();
      if (oldest) {
        this.physics.removeDynamicBody(oldest.body);
        oldest.mesh.removeFromParent();
      }
    }

    _dir.subVectors(_worldPos, impactOrigin);
    if (_dir.lengthSq() < 0.001) {
      _dir.set((Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2);
    }
    _dir.normalize();

    const volume = Math.max(0.05, halfExtents.x * halfExtents.y * halfExtents.z * 8);
    const density = material === 'stone' ? 1.8 : 1.0;
    const mass = volume * density;

    const radialSpeed = 3.2 + Math.random() * 3.4;
    const upSpeed = Math.min(5.2, upwardBoost * 0.72 + Math.random() * 1.4);

    const impulse = {
      x: (_dir.x * radialSpeed + (Math.random() - 0.5) * 1.6) * mass,
      y: upSpeed * mass,
      z: (_dir.z * radialSpeed + (Math.random() - 0.5) * 1.6) * mass,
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
      { x: _worldPos.x, y: _worldPos.y, z: _worldPos.z },
      { x: _worldQuat.x, y: _worldQuat.y, z: _worldQuat.z, w: _worldQuat.w },
      { x: halfExtents.x, y: halfExtents.y, z: halfExtents.z },
      impulse,
      torqueImpulse,
      { friction, restitution, density }
    );

    this.activeDebris.push({
      mesh,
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
    powerScale = 1
  ): void {
    // 1. Impact Flash Light
    this.triggerFlash(point, material === 'metal' ? 0xfef08a : 0xff7b29, 9.5 * powerScale);

    // 2. Scorch Mark Decal aligned to surface normal
    if (material !== 'foliage') {
      this.spawnScorchDecal(point, normal, 0.9 + powerScale * 0.45);
    }

    // 3. Expanding Blast & Dust Rings
    this.spawnRing(point, normal, this.fireRingMat, 0.3, 2.4 * powerScale);
    if (material === 'stone' || material === 'ground' || material === 'wood') {
      this.spawnRing(point, normal, this.dustRingMat, 0.42, 3.2 * powerScale);
    }

    // 4. Fire Sparks (always present)
    const sparkCount = Math.round(12 * powerScale);
    for (let i = 0; i < sparkCount; i++) {
      this.spawnParticle(
        point,
        normal,
        this.sparkGeo,
        material === 'metal' ? this.metalSparkMat : this.sparkMat,
        4.2 + Math.random() * 6.5,
        0.45 + Math.random() * 0.25,
        8.5,
        0.65 + Math.random() * 0.75,
        true
      );
    }

    // 5. Rising Smoke Puffs
    for (let i = 0; i < 5; i++) {
      this.spawnParticle(
        point,
        normal,
        this.smokeGeo,
        this.smokeMat,
        1.2 + Math.random() * 2.1,
        0.75 + Math.random() * 0.45,
        -1.6, // buoyant drift upward
        0.7 + Math.random() * 0.7,
        false
      );
    }

    // 6. Material-specific fragments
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
      0.75 + Math.random() * 0.65,
      false
    );
  }

  private triggerFlash(point: THREE.Vector3, colorHex: number, intensity: number): void {
    let slot = this.flashSlots.find((s) => !s.light.visible);
    if (!slot) {
      slot = this.flashSlots[0];
    }
    slot.light.position.copy(point).addScaledVector(new THREE.Vector3(0, 0.35, 0), 1);
    slot.light.color.setHex(colorHex);
    slot.light.intensity = intensity;
    slot.light.visible = true;
    slot.age = 0;
  }

  private spawnScorchDecal(point: THREE.Vector3, normal: THREE.Vector3, scale: number): void {
    const decal = new THREE.Mesh(this.scorchGeo, this.scorchMat);
    const n = normal.clone().normalize();
    decal.position.copy(point).addScaledVector(n, 0.025);
    decal.quaternion.setFromUnitVectors(_up, n);
    decal.rotateZ(Math.random() * Math.PI * 2);
    decal.scale.setScalar(scale);

    this.scorchGroup.add(decal);
    this.scorchDecals.push(decal);

    if (this.scorchDecals.length > 42) {
      const oldest = this.scorchDecals.shift();
      oldest?.removeFromParent();
    }
  }

  private spawnRing(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    mat: THREE.MeshBasicMaterial,
    maxAge: number,
    maxScale: number
  ): void {
    const ring = new THREE.Mesh(this.ringGeo, mat);
    const n = normal.clone().normalize();
    ring.position.copy(point).addScaledVector(n, 0.04);
    ring.quaternion.setFromUnitVectors(_up, n);
    this.fxGroup.add(ring);
    this.rings.push({ mesh: ring, age: 0, maxAge, maxScale });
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
    shrink: boolean
  ): void {
    if (this.particles.length >= 180) {
      const oldest = this.particles.shift();
      oldest?.mesh.removeFromParent();
    }
    const mesh = new THREE.Mesh(geo, mat);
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
    this.particles.push({ mesh, vel, rotVel, age: 0, maxAge, gravity, baseScale, shrink });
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

    // 2. Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += delta;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        p.mesh.removeFromParent();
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
        p.mesh.scale.setScalar(p.baseScale * (0.8 + t * 1.15));
      }
    }

    // 3. Update Expanding Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += delta;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        r.mesh.removeFromParent();
        this.rings.splice(i, 1);
        continue;
      }
      r.mesh.scale.setScalar(1 + t * r.maxScale);
    }

    // 4. Update Impact Flash Lights
    for (const slot of this.flashSlots) {
      if (!slot.light.visible) continue;
      slot.age += delta;
      const t = slot.age / slot.maxAge;
      if (t >= 1) {
        slot.light.visible = false;
        slot.light.intensity = 0;
      } else {
        slot.light.intensity = (1 - t) * (1 - t) * 9.5;
      }
    }
  }

  public dispose(): void {
    for (const d of this.activeDebris) {
      this.physics.removeDynamicBody(d.body);
      d.mesh.removeFromParent();
    }
    this.activeDebris = [];
    this.particles = [];
    this.rings = [];
    this.scorchDecals = [];

    this.scene.remove(this.debrisGroup, this.fxGroup, this.scorchGroup);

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
  }
}
