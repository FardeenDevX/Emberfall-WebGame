import * as THREE from 'three';

interface BurstEffect {
  group: THREE.Group;
  velocities: THREE.Vector3[];
  meshes: THREE.Mesh[];
  ring?: THREE.Mesh;
  lightPos: THREE.Vector3;
  lightIntensity: number;
  lightColor: number;
  age: number;
  maxAge: number;
}

interface LightningBoltEffect {
  group: THREE.Group;
  materials: Array<THREE.Material & { opacity: number }>;
  lightPos: THREE.Vector3;
  lightIntensity: number;
  lightColor: number;
  age: number;
  maxAge: number;
}

export class EffectsManager {
  private scene: THREE.Scene;
  private bursts: BurstEffect[] = [];
  private bolts: LightningBoltEffect[] = [];

  private particleGeo: THREE.OctahedronGeometry;
  private ringGeo: THREE.RingGeometry;
  // Fixed always-visible pooled lights keep NUM_POINT_LIGHTS constant forever.
  private burstLight: THREE.PointLight;
  private boltLight: THREE.PointLight;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.particleGeo = new THREE.OctahedronGeometry(0.11, 0);
    this.ringGeo = new THREE.RingGeometry(0.25, 0.42, 24);
    this.burstLight = new THREE.PointLight(0x67e8f9, 0, 8, 2);
    this.burstLight.visible = true;
    this.boltLight = new THREE.PointLight(0x67e8f9, 0, 13, 1.6);
    this.boltLight.visible = true;
    this.scene.add(this.burstLight, this.boltLight);
  }

  public warmup(): void {
    // Pooled lights are permanently attached to the scene (visible=true, intensity=0)
    // so renderer.compileAsync compiles their shaders during initial scene setup.
  }

  public spawnImpactBurst(position: THREE.Vector3, colorHex: number, count = 14): void {
    const group = new THREE.Group();
    group.position.copy(position);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const meshes: THREE.Mesh[] = [];
    const velocities: THREE.Vector3[] = [];

    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.3) * Math.PI;
      const speed = 2.8 + Math.random() * 5.2;
      const vel = new THREE.Vector3(
        Math.cos(theta) * Math.cos(phi) * speed,
        Math.abs(Math.sin(phi)) * speed + 1.2,
        Math.sin(theta) * Math.cos(phi) * speed
      );
      m.scale.setScalar(0.6 + Math.random() * 0.9);
      group.add(m);
      meshes.push(m);
      velocities.push(vel);
    }

    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.castShadow = false;
    ring.receiveShadow = false;
    ring.lookAt(0, 1, 5);
    group.add(ring);

    this.scene.add(group);
    this.bursts.push({
      group,
      velocities,
      meshes,
      ring,
      lightPos: position.clone(),
      lightIntensity: 3.6,
      lightColor: colorHex,
      age: 0,
      maxAge: 0.48,
    });
  }

  public spawnLightningArc(
    start: THREE.Vector3,
    end: THREE.Vector3,
    colorHex: number,
    blockedByShield: boolean,
    lifetimeSec = 0.28
  ): void {
    const group = new THREE.Group();

    const mainSegments = 14;
    const mainPoints: THREE.Vector3[] = [];
    const dir = new THREE.Vector3().subVectors(end, start);

    for (let i = 0; i <= mainSegments; i++) {
      const t = i / mainSegments;
      const pt = new THREE.Vector3().copy(start).addScaledVector(dir, t);
      if (i > 0 && i < mainSegments) {
        const jitter = Math.sin(t * Math.PI) * 0.72;
        pt.y += (Math.random() - 0.5) * jitter;
        pt.z += (Math.random() - 0.5) * jitter;
        pt.x += (Math.random() - 0.5) * jitter * 0.35;
      }
      mainPoints.push(pt);
    }

    // Thick glowing core tube along jagged path
    const curve = new THREE.CatmullRomCurve3(mainPoints);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.055, 6, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreTube = new THREE.Mesh(tubeGeo, tubeMat);
    coreTube.castShadow = false;
    coreTube.receiveShadow = false;
    group.add(coreTube);

    // Outer colored aura tube
    const auraGeo = new THREE.TubeGeometry(curve, 24, 0.13, 6, false);
    const auraMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const auraTube = new THREE.Mesh(auraGeo, auraMat);
    auraTube.castShadow = false;
    auraTube.receiveShadow = false;
    group.add(auraTube);

    // 3 secondary jagged branches
    const branchMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    for (let b = 0; b < 3; b++) {
      const idx = 3 + b * 3;
      const origin = mainPoints[Math.min(idx, mainPoints.length - 2)];
      const branchPts = [origin.clone()];
      for (let s = 1; s <= 4; s++) {
        const prev = branchPts[s - 1];
        branchPts.push(
          new THREE.Vector3(
            prev.x + (dir.x > 0 ? 0.35 : -0.35) + (Math.random() - 0.5) * 0.35,
            prev.y + (Math.random() - 0.45) * 0.55,
            prev.z + (Math.random() - 0.5) * 0.55
          )
        );
      }
      const bGeo = new THREE.BufferGeometry().setFromPoints(branchPts);
      group.add(new THREE.Line(bGeo, branchMat));
    }

    const mid = new THREE.Vector3().lerpVectors(start, end, 0.5);
    this.scene.add(group);
    this.bolts.push({
      group,
      materials: [tubeMat, auraMat, branchMat],
      lightPos: mid,
      lightIntensity: 5.2,
      lightColor: colorHex,
      age: 0,
      maxAge: lifetimeSec,
    });

    // Impact sparks at endpoint
    this.spawnImpactBurst(end, blockedByShield ? 0xfef08a : colorHex, 16);
  }

  public get activeLightningCount(): number {
    return this.bolts.length;
  }

  public get activeEffectCount(): number {
    return this.bolts.length + this.bursts.length;
  }

  public update(delta: number): void {
    // Update burst particles
    let strongestBurst: BurstEffect | null = null;
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += delta;
      const t = b.age / b.maxAge;

      if (t >= 1) {
        this.disposeGroup(b.group);
        this.scene.remove(b.group);
        this.bursts.splice(i, 1);
        continue;
      }

      for (let j = 0; j < b.meshes.length; j++) {
        const m = b.meshes[j];
        const v = b.velocities[j];
        m.position.addScaledVector(v, delta);
        v.y -= 9.5 * delta;
        m.scale.setScalar(Math.max(0.01, 1 - t));
      }

      if (b.meshes[0]) {
        (b.meshes[0].material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }
      if (b.ring) {
        b.ring.scale.setScalar(1 + t * 3.8);
        (b.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
      b.lightIntensity = 3.6 * (1 - t);
      if (!strongestBurst || b.lightIntensity > strongestBurst.lightIntensity) {
        strongestBurst = b;
      }
    }

    if (strongestBurst) {
      this.burstLight.position.copy(strongestBurst.lightPos);
      this.burstLight.color.setHex(strongestBurst.lightColor);
      this.burstLight.intensity = strongestBurst.lightIntensity;
    } else if (this.burstLight.intensity !== 0) {
      this.burstLight.intensity = 0;
    }

    // Update lightning bolts
    let strongestBolt: LightningBoltEffect | null = null;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      bolt.age += delta;
      const t = bolt.age / bolt.maxAge;

      if (t >= 1) {
        this.disposeGroup(bolt.group);
        this.scene.remove(bolt.group);
        this.bolts.splice(i, 1);
        continue;
      }

      const flicker = Math.random() > 0.25 ? 1 - t : (1 - t) * 0.35;
      bolt.lightIntensity = 5.2 * flicker;
      const opacity = Math.max(0, flicker);
      for (let m = 0; m < bolt.materials.length; m++) {
        bolt.materials[m].opacity = opacity;
      }
      if (!strongestBolt || bolt.lightIntensity > strongestBolt.lightIntensity) {
        strongestBolt = bolt;
      }
    }

    if (strongestBolt) {
      this.boltLight.position.copy(strongestBolt.lightPos);
      this.boltLight.color.setHex(strongestBolt.lightColor);
      this.boltLight.intensity = strongestBolt.lightIntensity;
    } else if (this.boltLight.intensity !== 0) {
      this.boltLight.intensity = 0;
    }
  }

  private disposeGroup(group: THREE.Group): void {
    const disposedMats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if ('geometry' in obj && obj.geometry && obj.geometry !== this.particleGeo && obj.geometry !== this.ringGeo) {
        (obj.geometry as THREE.BufferGeometry).dispose();
      }
      if ('material' in obj && obj.material) {
        const mat = obj.material as THREE.Material;
        if (!disposedMats.has(mat)) {
          disposedMats.add(mat);
          mat.dispose();
        }
      }
    });
  }

  public clearAll(): void {
    for (const b of this.bursts) {
      this.disposeGroup(b.group);
      this.scene.remove(b.group);
    }
    for (const bolt of this.bolts) {
      this.disposeGroup(bolt.group);
      this.scene.remove(bolt.group);
    }
    this.bursts = [];
    this.bolts = [];
    this.burstLight.intensity = 0;
    this.boltLight.intensity = 0;
  }

  public dispose(): void {
    this.clearAll();
    this.scene.remove(this.burstLight, this.boltLight);
    this.particleGeo.dispose();
    this.ringGeo.dispose();
  }
}
