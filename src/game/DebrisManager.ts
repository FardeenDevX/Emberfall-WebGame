import * as THREE from 'three';
import { GAME_CONFIG } from './GameConfig';
import { ImpactAudioManager, SurfaceMaterial } from './ImpactAudio';
import { DynamicDebrisBody, PhysicsWorld } from './PhysicsWorld';
import type { ParticleTextureLibrary } from './ParticleTextureLibrary';

export interface MaterialPhysicsProfile {
  density: number;
  friction: number;
  restitution: number;
  linearDamping: number;
  angularDamping: number;
  torqueFactor: number;
  minBounceDustSpeed: number;
}

export const MATERIAL_PHYSICS_PROFILES: Readonly<Record<SurfaceMaterial, MaterialPhysicsProfile>> = {
  stone: {
    density: 2.35,
    friction: 0.92,
    restitution: 0.1,
    linearDamping: 0.34,
    angularDamping: 0.48,
    torqueFactor: 0.42,
    minBounceDustSpeed: 2.4,
  },
  wood: {
    density: 0.95,
    friction: 0.72,
    restitution: 0.22,
    linearDamping: 0.22,
    angularDamping: 0.28,
    torqueFactor: 0.85,
    minBounceDustSpeed: 3.1,
  },
  roof_tile: {
    density: 1.35,
    friction: 0.68,
    restitution: 0.16,
    linearDamping: 0.26,
    angularDamping: 0.3,
    torqueFactor: 0.78,
    minBounceDustSpeed: 2.8,
  },
  metal: {
    density: 3.1,
    friction: 0.62,
    restitution: 0.26,
    linearDamping: 0.2,
    angularDamping: 0.26,
    torqueFactor: 0.6,
    minBounceDustSpeed: 2.6,
  },
  ground: {
    density: 1.9,
    friction: 0.88,
    restitution: 0.12,
    linearDamping: 0.3,
    angularDamping: 0.42,
    torqueFactor: 0.48,
    minBounceDustSpeed: 2.6,
  },
  foliage: {
    density: 0.45,
    friction: 0.65,
    restitution: 0.2,
    linearDamping: 0.45,
    angularDamping: 0.42,
    torqueFactor: 0.9,
    minBounceDustSpeed: 99,
  },
};

export interface DebrisSpawnOptions {
  /** Explosion radius used for true radial distance falloff. */
  blastRadius?: number;
  /** Peak impulse speed scale before falloff & mass scaling. */
  impulseForce?: number;
  /** When true, piece converts into persistent static rubble after settling instead of shrinking away. */
  persistAsRubble?: boolean;
  /** When true, piece tips and falls primarily under gravity (for unsupported structural cascades). */
  gravityDropOnly?: boolean;
  /** When true, marks a major building section so small chunks cannot evict it and it topples weightily. */
  isStructuralSection?: boolean;
  /** When true, collides against terrain/static world without self-depenetration explosions against overlapping sibling sections. */
  noSelfCollision?: boolean;
  /** Optional deterministic seed offset for torque asymmetry (tests / reproducible cascades). */
  jitterSeed?: number;
}

interface ActiveDebris {
  mesh: THREE.Object3D;
  body: DynamicDebrisBody;
  age: number;
  maxAge: number;
  halfY: number;
  material: SurfaceMaterial;
  persistAsRubble: boolean;
  isStructuralSection: boolean;
  settledTimer: number;
  lastVelY: number;
  impactDustEmitted: boolean;
}

interface StaticRubbleItem {
  mesh: THREE.Object3D;
  age: number;
  isStructuralSection: boolean;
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
  active: boolean;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
}

interface GroundFirePocket {
  group: THREE.Group;
  flameMesh: THREE.Mesh;
  flameMat: THREE.MeshBasicMaterial;
  glowMesh: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  baseScale: number;
  flickerPhase: number;
  puffTimer: number;
}

export interface ImpactFXOptions {
  blastRadius?: number;
  spawnGroundFire?: boolean;
  isCharged?: boolean;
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
const _dustOrigin = new THREE.Vector3();
const _dustNormal = new THREE.Vector3(0, 1, 0);
const _emberNormal = new THREE.Vector3();
const SCORCH_MARK_LIFETIME_SEC = 6;
const SCORCH_MARK_FADE_START_SEC = 2.5;
const MAX_STATIC_RUBBLE = 48;
const MAX_RINGS = 24;
const MAX_GROUND_FIRES = 10;
const SETTLE_MIN_AGE_SEC = 1.25;
const SETTLE_HOLD_SEC = 0.65;
const SETTLE_LINVEL_SQ = 0.28 * 0.28;
const SETTLE_ANGVEL_SQ = 0.34 * 0.34;
const SETTLE_MAX_BOTTOM_Y = 0.95;
const MAX_IMPACT_DUST_PARTICLES = 64;

function seededUnit(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2 - 1;
}

/**
 * Computes material-aware linear & angular blast impulses using true distance
 * falloff and a physical lever-arm cross product (r x F) across the piece extent.
 */
export function computeDebrisBlastResponse(params: {
  pieceCenter: { x: number; y: number; z: number };
  impactOrigin: { x: number; y: number; z: number };
  halfExtents: { x: number; y: number; z: number };
  upwardBoost: number;
  material: SurfaceMaterial;
  normalImpulseDir?: { x: number; y: number; z: number };
  blastRadius?: number;
  impulseForce?: number;
  gravityDropOnly?: boolean;
  isStructuralSection?: boolean;
  jitterValues?: [number, number, number];
}): {
  mass: number;
  falloff: number;
  impulse: { x: number; y: number; z: number };
  torqueImpulse: { x: number; y: number; z: number };
  profile: MaterialPhysicsProfile;
} {
  const profile = MATERIAL_PHYSICS_PROFILES[params.material] ?? MATERIAL_PHYSICS_PROFILES.wood;
  const volume = Math.max(0.05, params.halfExtents.x * params.halfExtents.y * params.halfExtents.z * 8);
  const mass = volume * profile.density;

  let dx = params.pieceCenter.x - params.impactOrigin.x;
  let dy = params.pieceCenter.y - params.impactOrigin.y;
  let dz = params.pieceCenter.z - params.impactOrigin.z;
  const rawDist = Math.hypot(dx, dy, dz);
  if (rawDist < 0.001) {
    dx = params.jitterValues ? params.jitterValues[0] : (Math.random() - 0.5) * 2;
    dy = 0.5;
    dz = params.jitterValues ? params.jitterValues[2] : (Math.random() - 0.5) * 2;
  }
  const len = Math.hypot(dx, dy, dz) || 1;
  const dirX = dx / len;
  const dirY = dy / len;
  const dirZ = dz / len;

  const jx = params.jitterValues ? params.jitterValues[0] : (Math.random() - 0.5) * 2;
  const jy = params.jitterValues ? params.jitterValues[1] : (Math.random() - 0.5) * 2;
  const jz = params.jitterValues ? params.jitterValues[2] : (Math.random() - 0.5) * 2;

  // Distance falloff: closer fragments fly strongly; distant fragments still react but gentler
  let falloff = 1.0;
  if (params.blastRadius && params.blastRadius > 0.01) {
    const normDist = Math.min(1, rawDist / params.blastRadius);
    falloff = Math.max(0.16, Math.pow(1 - normDist, 1.35));
  }

  let vx: number;
  let vy: number;
  let vz: number;

  if (params.gravityDropOnly) {
    // Structural collapse: tip slightly outward away from the breach and drop under gravity
    const tipSpeed = 1.15 + Math.abs(jx) * 0.65;
    vx = dirX * tipSpeed + jx * 0.25;
    vy = Math.min(0.45, 0.08 + Math.abs(jy) * 0.18);
    vz = dirZ * tipSpeed + jz * 0.25;
  } else if (params.isStructuralSection) {
    // Large architectural sections (walls, roofs, chimney): weighty outward heave & topple
    // rather than flying high into the sky like tiny rubble shards.
    const baseSpeed = params.impulseForce
      ? THREE.MathUtils.clamp(params.impulseForce * 0.26, 2.2, 4.2)
      : 3.1;
    const radialSpeed = baseSpeed * (0.55 + falloff * 0.45) * (0.88 + Math.abs(jx) * 0.2);
    const upSpeed = THREE.MathUtils.clamp(
      params.upwardBoost * (0.36 + falloff * 0.24) + Math.abs(jy) * 0.45,
      2.1,
      3.8
    );

    let normX = 0;
    let normY = 0;
    let normZ = 0;
    if (params.normalImpulseDir) {
      const nLen = Math.hypot(
        params.normalImpulseDir.x,
        params.normalImpulseDir.y,
        params.normalImpulseDir.z
      );
      if (nLen > 0.0001) {
        const normalSpeed =
          GAME_CONFIG.spells.arcaneRune.explosionNormalSpeed * 0.45 * (0.65 + falloff * 0.35);
        normX = (params.normalImpulseDir.x / nLen) * normalSpeed;
        normY = Math.max(-0.25, (params.normalImpulseDir.y / nLen) * normalSpeed * 0.35);
        normZ = (params.normalImpulseDir.z / nLen) * normalSpeed;
      }
    }

    vx = dirX * radialSpeed + normX + jx * 0.35 * falloff;
    vy = Math.min(4.0, upSpeed + normY);
    vz = dirZ * radialSpeed + normZ + jz * 0.35 * falloff;
  } else {
    const baseSpeed = params.impulseForce
      ? THREE.MathUtils.clamp(params.impulseForce * 0.48, 2.8, 8.8)
      : 4.8;
    const radialSpeed = baseSpeed * falloff * (0.86 + Math.abs(jx) * 0.26);
    const upSpeed = Math.min(5.2, params.upwardBoost * (0.45 + falloff * 0.42) + Math.abs(jy) * 0.85);

    let normX = 0;
    let normY = 0;
    let normZ = 0;
    if (params.normalImpulseDir) {
      const nLen = Math.hypot(
        params.normalImpulseDir.x,
        params.normalImpulseDir.y,
        params.normalImpulseDir.z
      );
      if (nLen > 0.0001) {
        const normalSpeed =
          GAME_CONFIG.spells.arcaneRune.explosionNormalSpeed * falloff * (0.78 + Math.abs(jz) * 0.35);
        normX = (params.normalImpulseDir.x / nLen) * normalSpeed;
        normY = Math.max(-0.4, (params.normalImpulseDir.y / nLen) * normalSpeed * 0.6);
        normZ = (params.normalImpulseDir.z / nLen) * normalSpeed;
      }
    }

    vx = dirX * radialSpeed + normX + jx * 0.75 * falloff;
    vy = Math.min(5.8, upSpeed + normY);
    vz = dirZ * radialSpeed + normZ + jz * 0.75 * falloff;
  }

  const impulse = { x: vx * mass, y: vy * mass, z: vz * mass };

  // Lever-arm torque r x F where contact offset biases toward the blast-facing bottom/edge
  // so walls topple outward and elongated beams tumble naturally end-over-end.
  const leverX = THREE.MathUtils.clamp(-dirX * params.halfExtents.x * 0.65, -1.6, 1.6);
  const leverY = THREE.MathUtils.clamp(
    (-Math.max(0.25, dirY) * 0.5 + jy * 0.22) * params.halfExtents.y,
    -1.2,
    1.2
  );
  const leverZ = THREE.MathUtils.clamp(-dirZ * params.halfExtents.z * 0.65, -1.6, 1.6);

  const crossX = leverY * impulse.z - leverZ * impulse.y;
  const crossY = leverZ * impulse.x - leverX * impulse.z;
  const crossZ = leverX * impulse.y - leverY * impulse.x;

  // Outward pitching torque for large architectural sections scaled by extent
  // (rotational inertia I ~ m * L^2, so torque must scale with L^2 to overcome flat-base stability).
  const hLen = Math.hypot(dirX, dirZ) || 1;
  const horizSpan = Math.max(params.halfExtents.x, params.halfExtents.z);
  const inertiaScale = Math.max(1, horizSpan * Math.min(2.6, params.halfExtents.y + 0.5));
  const pitchMag = params.isStructuralSection
    ? mass * (params.gravityDropOnly ? 1.15 : 1.75) * inertiaScale * profile.torqueFactor
    : 0;
  const pitchX = (dirZ / hLen) * pitchMag;
  const pitchZ = (-dirX / hLen) * pitchMag;

  const spinScale = Math.min(3.4, Math.max(0.08, mass * 0.42)) * profile.torqueFactor;
  const torqueClamp = params.isStructuralSection
    ? Math.max(1.5, mass * 2.4 * inertiaScale * profile.torqueFactor)
    : Math.max(0.35, spinScale * 4.5);

  const torqueImpulse = {
    x: THREE.MathUtils.clamp(crossX * 0.35 * profile.torqueFactor + pitchX + jx * 0.65 * spinScale, -torqueClamp, torqueClamp),
    y: THREE.MathUtils.clamp(crossY * 0.28 * profile.torqueFactor + jy * 0.55 * spinScale, -torqueClamp, torqueClamp),
    z: THREE.MathUtils.clamp(crossZ * 0.35 * profile.torqueFactor + pitchZ + jz * 0.65 * spinScale, -torqueClamp, torqueClamp),
  };

  return { mass, falloff, impulse, torqueImpulse, profile };
}

function createScorchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 118);
  grad.addColorStop(0, 'rgba(48, 32, 24, 0.56)');
  grad.addColorStop(0.28, 'rgba(58, 38, 26, 0.36)');
  grad.addColorStop(0.58, 'rgba(52, 34, 24, 0.14)');
  grad.addColorStop(0.84, 'rgba(40, 26, 18, 0.03)');
  grad.addColorStop(1, 'rgba(40, 26, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle warm ember core glow inside the feathered ash soot
  const ember = ctx.createRadialGradient(128, 128, 2, 128, 128, 52);
  ember.addColorStop(0, 'rgba(251, 146, 60, 0.30)');
  ember.addColorStop(0.55, 'rgba(234, 88, 12, 0.14)');
  ember.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = ember;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 244, 214, 1)');
  grad.addColorStop(0.42, 'rgba(255, 196, 120, 0.65)');
  grad.addColorStop(0.75, 'rgba(255, 122, 26, 0.18)');
  grad.addColorStop(1, 'rgba(255, 122, 26, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DebrisManager {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private groundHeightFn: (x: number, z: number) => number;
  private debrisGroup = new THREE.Group();
  private staticRubbleGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private scorchGroup = new THREE.Group();

  private activeDebris: ActiveDebris[] = [];
  private staticRubble: StaticRubbleItem[] = [];
  private particles: ParticlePiece[] = [];
  private rings: ExpandingRing[] = [];
  private bursts: ExplosionBurst[] = [];
  private scorchDecals: ScorchDecal[] = [];
  private groundFires: GroundFirePocket[] = [];
  private flashSlots: FlashLightSlot[] = [];
  private particleMatPool: THREE.MeshBasicMaterial[] = [];
  private ringMatPool: THREE.MeshBasicMaterial[] = [];
  private audio: ImpactAudioManager | null = null;
  private listenerPos = new THREE.Vector3(0, 1, 18.5);
  private lastLandingShakeMs = 0;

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
  private shockwaveGeo = new THREE.RingGeometry(0.42, 0.56, 32);
  private scorchGeo = new THREE.PlaneGeometry(1.35, 1.35);
  private groundFireGeo = new THREE.ConeGeometry(0.36, 0.92, 6, 1, true);
  private groundFireGlowGeo = new THREE.PlaneGeometry(1.15, 1.15);

  private scorchTex = createScorchTexture();
  private softGlowTex = createSoftGlowTexture();
  private scorchMat: THREE.MeshBasicMaterial;
  private sparkMat: THREE.MeshBasicMaterial;
  private metalSparkMat: THREE.MeshBasicMaterial;
  private woodSplinterMat: THREE.MeshStandardMaterial;
  private stoneChunkMat: THREE.MeshStandardMaterial;
  private tileShardMat: THREE.MeshStandardMaterial;
  private smokeMat: THREE.MeshBasicMaterial;
  private heavyDustMat: THREE.MeshBasicMaterial;
  private dustRingMat: THREE.MeshBasicMaterial;
  private shockwaveRingMat: THREE.MeshBasicMaterial;
  private fireRingMat: THREE.MeshBasicMaterial;
  private flareMat: THREE.MeshBasicMaterial;
  private groundFireMat: THREE.MeshBasicMaterial;
  private groundFireGlowMat: THREE.MeshBasicMaterial;
  private aetherRingMat: THREE.MeshBasicMaterial;
  private aetherMoteMat: THREE.MeshBasicMaterial;
  private aetherDustMat: THREE.MeshBasicMaterial;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    groundHeightFn: (x: number, z: number) => number = () => 0
  ) {
    this.scene = scene;
    this.physics = physics;
    this.groundHeightFn = groundHeightFn;

    this.scorchMat = new THREE.MeshBasicMaterial({
      map: this.scorchTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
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
    this.heavyDustMat = new THREE.MeshBasicMaterial({
      color: 0xbda184,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.dustRingMat = new THREE.MeshBasicMaterial({
      color: 0xd6b896,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shockwaveRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde6c4,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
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
    this.flareMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.groundFireMat = new THREE.MeshBasicMaterial({
      color: 0xff7a1a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.groundFireGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff5a12,
      map: this.softGlowTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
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

    // Pool 3 reusable impact flash point lights (always visible so NUM_POINT_LIGHTS stays constant)
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xff8c2b, 0, 14, 1.7);
      light.visible = true;
      this.fxGroup.add(light);
      this.flashSlots.push({ light, active: false, age: 0, maxAge: 0.28, peakIntensity: 9.5 });
    }

    this.scene.add(this.debrisGroup, this.staticRubbleGroup, this.fxGroup, this.scorchGroup);
  }

  public get activeDebrisCount(): number {
    return this.activeDebris.length;
  }

  public get staticRubbleCount(): number {
    return this.staticRubble.length;
  }

  public get groundFireCount(): number {
    return this.groundFires.length;
  }

  public get ringCount(): number {
    return this.rings.length;
  }

  public get scorchDecalCount(): number {
    return this.scorchDecals.length;
  }

  public get activeParticleCount(): number {
    return this.particles.length;
  }

  public attachAudio(audio: ImpactAudioManager): void {
    this.audio = audio;
  }

  public setListenerPosition(pos: THREE.Vector3): void {
    this.listenerPos.copy(pos);
  }

  /**
   * Wakes sleeping dynamic debris near a removed wall/floor collider so pieces
   * resting temporarily on upper supports immediately resume falling under gravity.
   */
  public wakeNearbyDebris(point: THREE.Vector3, radius = 9.0): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.activeDebris.length; i++) {
      const item = this.activeDebris[i];
      const t = item.body.body.translation();
      const dx = t.x - point.x;
      const dz = t.z - point.z;
      if (dx * dx + dz * dz <= rSq) {
        item.settledTimer = 0;
        item.body.body.wakeUp();
      }
    }
  }

  public attachParticleTextures(lib: ParticleTextureLibrary): void {
    const t = lib.textures;
    // Keep the soft feathered procedural ash soot texture on scorch decals rather than swapping
    // in high-contrast dark circular textures that appear as stark black discs on stone/grass.
    if (t.spark) {
      this.sparkMat.map = t.spark;
      this.sparkMat.needsUpdate = true;
      this.metalSparkMat.map = t.spark;
      this.metalSparkMat.needsUpdate = true;
    }
    if (t.flare) {
      this.flareMat.map = t.flare;
      this.flareMat.needsUpdate = true;
    }
    if (t.flame ?? t.fire) {
      this.groundFireMat.map = t.flame ?? t.fire;
      this.groundFireMat.needsUpdate = true;
    }
    // Note: fireRingMat, dustRingMat, shockwaveRingMat, and aetherRingMat render on hollow
    // RingGeometry meshes; never map full-quad circle_05.png onto them or planar UVs create
    // clipped dark circular halos. Likewise keep smokeMat/heavyDustMat untextured on 3D polyhedra.
    // groundFireGlowMat uses the clean procedural straight-alpha softGlowTex.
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

  private enqueueStaticRubble(mesh: THREE.Object3D, isStructuralSection = false): void {
    // Enforce strict bounded static rubble cap, preferring to evict small chunks
    // before ever removing major detached architectural sections.
    while (this.staticRubble.length >= MAX_STATIC_RUBBLE) {
      let evictIdx = this.staticRubble.findIndex((item) => !item.isStructuralSection);
      if (evictIdx === -1) evictIdx = 0;
      const [evicted] = this.staticRubble.splice(evictIdx, 1);
      if (evicted) evicted.mesh.removeFromParent();
    }
    if (isStructuralSection) {
      mesh.scale.setScalar(1);
    }
    mesh.visible = true;
    this.staticRubbleGroup.add(mesh);
    this.staticRubble.push({ mesh, age: 0, isStructuralSection });
  }

  /**
   * Parks a detached structural piece directly as settled static rubble around
   * the building plinth when the dynamic body budget is saturated.
   */
  public parkStaticRubble(
    mesh: THREE.Object3D,
    impactOrigin: THREE.Vector3,
    targetGroundY = 0.22
  ): void {
    mesh.updateWorldMatrix(true, true);
    mesh.getWorldPosition(_worldPos);
    mesh.getWorldQuaternion(_worldQuat);
    _debrisBox.setFromObject(mesh);
    if (!_debrisBox.isEmpty()) {
      _debrisBox.getCenter(_boxCenter);
    } else {
      _boxCenter.copy(_worldPos);
    }

    mesh.removeFromParent();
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
      trackedObj = pivot;
    } else {
      mesh.position.copy(_worldPos);
      mesh.quaternion.copy(_worldQuat);
    }

    // Drop gently outward onto the ground/plinth plane with resting tilt
    _dir.subVectors(_boxCenter, impactOrigin);
    _dir.y = 0;
    if (_dir.lengthSq() < 0.001) _dir.set(1, 0, 0);
    _dir.normalize();
    trackedObj.position.x += _dir.x * (0.45 + Math.random() * 0.55);
    trackedObj.position.z += _dir.z * (0.45 + Math.random() * 0.55);
    trackedObj.position.y = Math.max(targetGroundY, Math.min(trackedObj.position.y, 0.72));
    trackedObj.rotateX((Math.random() - 0.5) * 0.55);
    trackedObj.rotateZ((Math.random() - 0.5) * 0.55);
    this.enqueueStaticRubble(trackedObj, true);
  }

  public spawnDynamicDebris(
    mesh: THREE.Object3D,
    halfExtents: THREE.Vector3,
    impactOrigin: THREE.Vector3,
    upwardBoost = 4.6,
    material: SurfaceMaterial = 'wood',
    normalImpulseDir?: THREE.Vector3,
    opts?: DebrisSpawnOptions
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

    // Enforce strict maxActiveDebris cap (default 32).
    // Evict small transient chunks before falling structural sections so walls/roofs finish tumbling naturally.
    while (this.activeDebris.length >= GAME_CONFIG.destruction.maxActiveDebris) {
      let evictIdx = this.activeDebris.findIndex((item) => !item.isStructuralSection);
      if (evictIdx === -1) evictIdx = 0;
      const [oldest] = this.activeDebris.splice(evictIdx, 1);
      if (oldest) {
        const pos = oldest.body.body.translation();
        this.physics.removeDynamicBody(oldest.body);
        const bottomY = pos.y - oldest.halfY;
        if (oldest.persistAsRubble && (bottomY <= 2.8 || oldest.isStructuralSection)) {
          const safeY =
            oldest.isStructuralSection && bottomY > 1.2
              ? Math.max(oldest.halfY * 0.72, oldest.halfY + 0.25)
              : Math.max(oldest.halfY * 0.72, pos.y);
          oldest.mesh.position.set(pos.x, safeY, pos.z);
          this.enqueueStaticRubble(oldest.mesh, oldest.isStructuralSection);
        } else {
          oldest.mesh.removeFromParent();
        }
      }
    }

    const jitterValues: [number, number, number] | undefined =
      opts?.jitterSeed !== undefined
        ? [
            seededUnit(opts.jitterSeed),
            seededUnit(opts.jitterSeed + 1.37),
            seededUnit(opts.jitterSeed + 2.91),
          ]
        : undefined;

    const response = computeDebrisBlastResponse({
      pieceCenter: _boxCenter,
      impactOrigin,
      halfExtents,
      upwardBoost,
      material,
      normalImpulseDir,
      blastRadius: opts?.blastRadius,
      impulseForce: opts?.impulseForce,
      gravityDropOnly: opts?.gravityDropOnly,
      isStructuralSection: opts?.isStructuralSection,
      jitterValues,
    });

    const body = this.physics.createDynamicBoxBody(
      { x: _boxCenter.x, y: _boxCenter.y, z: _boxCenter.z },
      { x: _worldQuat.x, y: _worldQuat.y, z: _worldQuat.z, w: _worldQuat.w },
      { x: halfExtents.x, y: halfExtents.y, z: halfExtents.z },
      response.impulse,
      response.torqueImpulse,
      {
        friction: response.profile.friction,
        restitution: response.profile.restitution,
        density: response.profile.density,
        linearDamping: response.profile.linearDamping,
        angularDamping: response.profile.angularDamping,
        canSleep: true,
        noSelfCollision: opts?.noSelfCollision,
      }
    );

    this.activeDebris.push({
      mesh: trackedObj,
      body,
      age: 0,
      maxAge: GAME_CONFIG.destruction.debrisLifetimeSec + Math.random() * 3,
      halfY: Math.max(0.06, halfExtents.y),
      material,
      persistAsRubble: Boolean(opts?.persistAsRubble),
      isStructuralSection: Boolean(opts?.isStructuralSection),
      settledTimer: 0,
      lastVelY: 0,
      impactDustEmitted: false,
    });
    return true;
  }

  public spawnImpactFX(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    material: SurfaceMaterial,
    powerScale = 1,
    allowScorch = true,
    opts?: ImpactFXOptions
  ): void {
    // Stage 1: Initial Contact Flash & Light
    this.triggerFlash(
      point,
      normal,
      material === 'metal' ? 0xfef08a : 0xff7b29,
      6.4 * powerScale
    );
    this.spawnContactFlare(point, normal, powerScale);

    // Stage 2: Fiery White-Gold & Orange Explosion Core + Additive Flame Plumes
    this.spawnExplosionBurst(point, normal, powerScale);

    // Scorch Mark Decal aligned to surface normal (broad surfaces only)
    if (allowScorch && material !== 'foliage') {
      this.spawnScorchDecal(point, normal, 0.78 + powerScale * 0.28);
    }

    // Expanding Blast Ring + Ground-Hugging Shockwave Pressure Wave
    this.spawnRing(point, normal, this.fireRingMat, 0.32, 2.3 * powerScale);
    if (material === 'stone' || material === 'ground' || material === 'wood') {
      this.spawnRing(point, normal, this.dustRingMat, 0.44, 2.9 * powerScale);
    }

    const blastRadius = opts?.blastRadius ?? (2.8 + powerScale * 2.1);
    const groundYAtImpact = this.groundHeightFn(point.x, point.z);
    const isNearGround = point.y - groundYAtImpact <= 3.8;
    const isStrongBlast = Boolean(opts?.isCharged) || powerScale >= 1.18 || blastRadius >= 5.2;
    if (isNearGround || isStrongBlast) {
      _dustOrigin.set(point.x, groundYAtImpact + 0.06, point.z);
      const shockScale = Math.min(11.5, Math.max(2.6, blastRadius * (isStrongBlast ? 1.5 : 1.1)));
      this.spawnRing(
        _dustOrigin,
        _dustNormal,
        this.shockwaveRingMat,
        isStrongBlast ? 0.5 : 0.34,
        shockScale,
        this.shockwaveGeo
      );
      if (isNearGround) {
        this.spawnRadialGroundDustWave(point.x, point.z, powerScale, isStrongBlast ? 6 : 3);
      }
    }

    // Optional Stage 4: Lingering ground fire strictly for powerful blasts / collapses
    if (opts?.spawnGroundFire) {
      this.spawnGroundFire(point, powerScale);
    }

    // Fire Sparks (always present, independent fading opacity)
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

  public spawnEmberPuff(origin: THREE.Vector3): void {
    if (this.particles.length >= MAX_IMPACT_DUST_PARTICLES) return;
    _emberNormal.set((Math.random() - 0.5) * 0.4, 1, (Math.random() - 0.5) * 0.4).normalize();
    this.spawnParticle(
      origin,
      _emberNormal,
      this.sparkGeo,
      this.sparkMat,
      0.9 + Math.random() * 1.1,
      0.9 + Math.random() * 0.6,
      -1.8,
      0.34 + Math.random() * 0.22,
      true,
      true,
      false
    );
  }

  public spawnGroundDustRing(point: THREE.Vector3, maxScale = 2.6): void {
    _dustOrigin.set(point.x, 0.08, point.z);
    this.spawnRing(_dustOrigin, _dustNormal, this.dustRingMat, 0.46, maxScale);
  }

  public spawnRadialGroundDustWave(
    cx: number,
    cz: number,
    powerScale = 1.0,
    count = 5
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 165) break;
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dirX = Math.cos(angle);
      const dirZ = Math.sin(angle);
      _dustOrigin.set(cx + dirX * (0.45 + Math.random() * 0.45), 0.14, cz + dirZ * (0.45 + Math.random() * 0.45));
      const outDir = new THREE.Vector3(dirX * 1.15, 0.28 + Math.random() * 0.22, dirZ * 1.15).normalize();
      this.spawnParticle(
        _dustOrigin,
        outDir,
        this.smokeGeo,
        this.heavyDustMat,
        2.6 + powerScale * 1.45 + Math.random() * 1.1,
        0.65 + Math.random() * 0.35,
        0.4,
        0.52 + powerScale * 0.22 + Math.random() * 0.2,
        false,
        true,
        true
      );
    }
  }

  private spawnContactFlare(point: THREE.Vector3, normal: THREE.Vector3, powerScale: number): void {
    _dustOrigin.copy(point).addScaledVector(normal, 0.12);
    this.spawnParticle(
      _dustOrigin,
      normal,
      this.sparkGeo,
      this.flareMat,
      0.2,
      0.13,
      0,
      1.15 * Math.min(1.65, powerScale),
      true,
      true,
      false
    );
  }

  /**
   * Spawns a bounded, flickering aftermath ground fire pocket for high-power
   * explosions (charged Fireballs, powder keg blasts, or full structural collapses).
   */
  public spawnGroundFire(origin: THREE.Vector3, powerScale = 1.25): void {
    while (this.groundFires.length >= MAX_GROUND_FIRES) {
      const oldest = this.groundFires.shift();
      if (oldest) {
        oldest.group.removeFromParent();
        oldest.flameMat.dispose();
        oldest.glowMat.dispose();
      }
    }

    const group = new THREE.Group();
    const ox = origin.x + (Math.random() - 0.5) * 0.8;
    const oz = origin.z + (Math.random() - 0.5) * 0.8;
    group.position.set(ox, this.groundHeightFn(ox, oz) + 0.04, oz);

    const flameMat = this.groundFireMat.clone();
    const flameMesh = new THREE.Mesh(this.groundFireGeo, flameMat);
    flameMesh.position.y = 0.42;
    flameMesh.castShadow = false;
    flameMesh.receiveShadow = false;
    group.add(flameMesh);

    const glowMat = this.groundFireGlowMat.clone();
    const glowMesh = new THREE.Mesh(this.groundFireGlowGeo, glowMat);
    glowMesh.rotation.x = -Math.PI / 2;
    glowMesh.position.y = 0.03;
    glowMesh.castShadow = false;
    glowMesh.receiveShadow = false;
    group.add(glowMesh);

    const baseScale = THREE.MathUtils.clamp(0.75 + powerScale * 0.35, 0.8, 1.55);
    group.scale.setScalar(baseScale);
    this.fxGroup.add(group);

    this.groundFires.push({
      group,
      flameMesh,
      flameMat,
      glowMesh,
      glowMat,
      age: 0,
      maxAge: 5.5 + Math.random() * 4.0,
      baseScale,
      flickerPhase: Math.random() * Math.PI * 2,
      puffTimer: 0.35 + Math.random() * 0.4,
    });
  }

  private emitMaterialImpactFeedback(
    x: number,
    y: number,
    z: number,
    material: SurfaceMaterial,
    isStructuralSection: boolean,
    impactSpeed: number
  ): void {
    const dist = Math.hypot(x - this.listenerPos.x, y - this.listenerPos.y, z - this.listenerPos.z);
    this.audio?.playDebrisLanding(material, impactSpeed, dist, isStructuralSection);

    if (isStructuralSection && impactSpeed > 2.2) {
      const tNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (tNow - this.lastLandingShakeMs > 180) {
        this.lastLandingShakeMs = tNow;
        this.addCameraShake(Math.min(0.24, 0.08 + impactSpeed * 0.018));
      }
      _dustOrigin.set(x, this.groundHeightFn(x, z) + 0.07, z);
      this.spawnRing(_dustOrigin, _dustNormal, this.dustRingMat, 0.42, Math.min(4.2, 1.8 + impactSpeed * 0.25));
    }

    if (this.particles.length >= MAX_IMPACT_DUST_PARTICLES) return;
    _dustOrigin.set(x, Math.max(0.08, y), z);
    const puffMat = material === 'stone' || material === 'ground' ? this.heavyDustMat : this.smokeMat;
    const dustCount = isStructuralSection ? 3 : 2;
    for (let i = 0; i < dustCount; i++) {
      this.spawnParticle(
        _dustOrigin,
        _dustNormal,
        this.smokeGeo,
        puffMat,
        1.1 + Math.random() * 1.3,
        0.68 + Math.random() * 0.28,
        -0.75,
        (isStructuralSection ? 0.62 : 0.44) + Math.random() * 0.28,
        false,
        true,
        true
      );
    }

    // Material-specific secondary impact flecks (kept tightly capped)
    if (this.particles.length < MAX_IMPACT_DUST_PARTICLES - 2) {
      if (material === 'wood') {
        this.spawnParticle(_dustOrigin, _dustNormal, this.splinterGeo, this.woodSplinterMat, 2.4 + Math.random() * 1.8, 0.48, 15, 0.55, true);
      } else if (material === 'roof_tile') {
        this.spawnParticle(_dustOrigin, _dustNormal, this.tileShardGeo, this.tileShardMat, 2.8 + Math.random() * 2.0, 0.46, 16, 0.58, true);
      } else if (material === 'metal') {
        this.spawnParticle(_dustOrigin, _dustNormal, this.sparkGeo, this.metalSparkMat, 4.2 + Math.random() * 2.4, 0.28, 12, 0.42, true, true);
      }
    }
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
    let slot = this.flashSlots.find((s) => !s.active);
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
    slot.active = true;
    slot.age = 0;
  }

  private spawnScorchDecal(point: THREE.Vector3, normal: THREE.Vector3, scale: number): void {
    const material = this.scorchMat.clone();
    const decal = new THREE.Mesh(this.scorchGeo, material);
    decal.name = 'Impact scorch decal';
    decal.castShadow = false;
    decal.receiveShadow = false;
    const n = _scorchNormal.copy(normal);
    if (n.lengthSq() < 0.0001) n.set(0, 1, 0);
    else n.normalize();
    decal.position.copy(point).addScaledVector(n, 0.035);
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

  private acquirePooledBasicMat(
    pool: THREE.MeshBasicMaterial[],
    baseMat: THREE.MeshBasicMaterial
  ): THREE.MeshBasicMaterial {
    const recycled = pool.pop();
    if (!recycled) {
      return baseMat.clone();
    }
    recycled.color.copy(baseMat.color);
    recycled.map = baseMat.map;
    recycled.transparent = baseMat.transparent;
    recycled.opacity = baseMat.opacity;
    recycled.blending = baseMat.blending;
    recycled.depthWrite = baseMat.depthWrite;
    recycled.side = baseMat.side;
    return recycled;
  }

  private releasePooledBasicMat(
    pool: THREE.MeshBasicMaterial[],
    mat: THREE.MeshBasicMaterial | undefined,
    maxPoolSize: number
  ): void {
    if (!mat) return;
    if (pool.length < maxPoolSize) {
      pool.push(mat);
    } else {
      mat.dispose();
    }
  }

  private spawnRing(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    baseMat: THREE.MeshBasicMaterial,
    maxAge: number,
    maxScale: number,
    geometry: THREE.BufferGeometry = this.ringGeo
  ): void {
    while (this.rings.length >= MAX_RINGS) {
      const oldest = this.rings.shift();
      oldest?.mesh.removeFromParent();
      this.releasePooledBasicMat(this.ringMatPool, oldest?.mat, MAX_RINGS * 2);
    }
    const mat = this.acquirePooledBasicMat(this.ringMatPool, baseMat);
    const ring = new THREE.Mesh(geometry, mat);
    ring.castShadow = false;
    ring.receiveShadow = false;
    const n = _scorchNormal.copy(normal);
    if (n.lengthSq() < 0.0001) n.set(0, 1, 0);
    else n.normalize();
    ring.position.copy(point).addScaledVector(n, 0.045);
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
      this.releasePooledBasicMat(this.particleMatPool, oldest?.mat, 96);
    }

    let instanceMat: THREE.MeshBasicMaterial | undefined;
    let initialOpacity = 1;
    let appliedMat: THREE.Material = mat;
    if (fadeOpacity && mat instanceof THREE.MeshBasicMaterial) {
      instanceMat = this.acquirePooledBasicMat(this.particleMatPool, mat);
      initialOpacity = mat.opacity;
      if (fadeIn) {
        instanceMat.opacity = 0;
      }
      appliedMat = instanceMat;
    }

    const mesh = new THREE.Mesh(geo, appliedMat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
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
    // 1. Sync Rapier Dynamic Debris Bodies -> Three.js Meshes + Impact Dust + Settled Static Rubble
    for (let i = this.activeDebris.length - 1; i >= 0; i--) {
      const item = this.activeDebris[i];
      item.age += delta;

      const t = item.body.body.translation();
      const r = item.body.body.rotation();
      const lv = item.body.body.linvel();
      const av = item.body.body.angvel();
      item.mesh.position.set(t.x, t.y, t.z);
      item.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      const profile = MATERIAL_PHYSICS_PROFILES[item.material] ?? MATERIAL_PHYSICS_PROFILES.wood;
      // Secondary material-specific ground-impact dust/shards/audio when falling fragment strikes ground/plinth
      if (
        !item.impactDustEmitted &&
        item.lastVelY < -profile.minBounceDustSpeed &&
        lv.y > item.lastVelY * 0.35 &&
        t.y <= item.halfY + 0.65
      ) {
        item.impactDustEmitted = true;
        this.emitMaterialImpactFeedback(
          t.x,
          Math.max(0.1, t.y - item.halfY * 0.6),
          t.z,
          item.material,
          item.isStructuralSection,
          Math.abs(item.lastVelY)
        );
      }
      item.lastVelY = lv.y;

      // Track grounded settled structural debris for cheap static rubble persistence.
      // Never freeze pieces resting high up on still-intact static walls (bottomY > SETTLE_MAX_BOTTOM_Y).
      const bottomY = t.y - item.halfY;
      const linSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z;
      const angSq = av.x * av.x + av.y * av.y + av.z * av.z;
      const isGroundedSettled =
        bottomY <= SETTLE_MAX_BOTTOM_Y &&
        (item.body.body.isSleeping() || (linSq <= SETTLE_LINVEL_SQ && angSq <= SETTLE_ANGVEL_SQ));
      if (isGroundedSettled) {
        item.settledTimer += delta;
      } else {
        item.settledTimer = 0;
      }

      if (
        item.persistAsRubble &&
        item.age >= SETTLE_MIN_AGE_SEC &&
        item.settledTimer >= SETTLE_HOLD_SEC
      ) {
        this.physics.removeDynamicBody(item.body);
        this.enqueueStaticRubble(item.mesh, item.isStructuralSection);
        this.activeDebris.splice(i, 1);
        continue;
      }

      if (item.age >= item.maxAge) {
        // Keep still-elevated structural sections active under Rapier gravity until grounded
        if (item.isStructuralSection && bottomY > SETTLE_MAX_BOTTOM_Y) {
          item.body.body.wakeUp();
          continue;
        }
        this.physics.removeDynamicBody(item.body);
        if (item.persistAsRubble && (bottomY <= 2.8 || item.isStructuralSection)) {
          this.enqueueStaticRubble(item.mesh, item.isStructuralSection);
        } else {
          item.mesh.removeFromParent();
        }
        this.activeDebris.splice(i, 1);
        continue;
      }

      // Gentle scale-down during final 1.2s only for transient non-persistent chunks
      if (!item.persistAsRubble) {
        const remaining = item.maxAge - item.age;
        if (remaining < 1.2) {
          item.mesh.scale.setScalar(Math.max(0.05, remaining / 1.2));
        }
      }
    }

    for (let i = 0; i < this.staticRubble.length; i++) {
      this.staticRubble[i].age += delta;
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
        this.releasePooledBasicMat(this.particleMatPool, p.mat, 96);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * delta;
      p.mesh.position.addScaledVector(p.vel, delta);
      const pGroundY = this.groundHeightFn(p.mesh.position.x, p.mesh.position.z);
      if (p.mesh.position.y < pGroundY + 0.04) {
        p.mesh.position.y = pGroundY + 0.04;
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
        this.releasePooledBasicMat(this.ringMatPool, r.mat, MAX_RINGS * 2);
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

    // 6. Update Lingering Ground Fires (fade out gracefully after powerful blasts)
    for (let i = this.groundFires.length - 1; i >= 0; i--) {
      const gf = this.groundFires[i];
      gf.age += delta;
      const t = gf.age / gf.maxAge;
      if (t >= 1) {
        gf.group.removeFromParent();
        gf.flameMat.dispose();
        gf.glowMat.dispose();
        this.groundFires.splice(i, 1);
        continue;
      }
      const fade = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
      const flicker = 0.88 + Math.sin(gf.age * 16 + gf.flickerPhase) * 0.14;
      gf.flameMesh.rotation.y += delta * 2.4;
      gf.group.scale.set(
        gf.baseScale * (0.94 + flicker * 0.08),
        gf.baseScale * flicker * (0.55 + fade * 0.45),
        gf.baseScale * (0.94 + flicker * 0.08)
      );
      gf.flameMat.opacity = 0.78 * fade * (0.85 + Math.sin(gf.age * 22 + gf.flickerPhase) * 0.15);
      gf.glowMat.opacity = 0.42 * fade;

      gf.puffTimer -= delta;
      if (gf.puffTimer <= 0 && fade > 0.25) {
        gf.puffTimer = 0.65 + Math.random() * 0.55;
        _smokeOrigin.set(gf.group.position.x, gf.group.position.y + 0.51, gf.group.position.z);
        this.spawnEmberPuff(_smokeOrigin);
      }
    }

    // 7. Update Impact Flash Lights
    for (const slot of this.flashSlots) {
      if (!slot.active) continue;
      slot.age += delta;
      const t = slot.age / slot.maxAge;
      if (t >= 1) {
        slot.active = false;
        slot.light.intensity = 0;
      } else {
        slot.light.intensity = (1 - t) * (1 - t) * slot.peakIntensity;
      }
    }
  }

  /**
   * Clears all active debris, rubble, fire, smoke, scorch decals, rings, and flashes
   * without disposing shared geometries/materials (safe for scene resets).
   */
  public clearAllEffects(): void {
    for (const d of this.activeDebris) {
      this.physics.removeDynamicBody(d.body);
      d.mesh.removeFromParent();
    }
    for (const sr of this.staticRubble) {
      sr.mesh.removeFromParent();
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
    for (const gf of this.groundFires) {
      gf.group.removeFromParent();
      gf.flameMat.dispose();
      gf.glowMat.dispose();
    }
    for (const slot of this.flashSlots) {
      slot.active = false;
      slot.light.intensity = 0;
      slot.age = 0;
    }
    this.activeDebris = [];
    this.staticRubble = [];
    this.particles = [];
    this.rings = [];
    this.bursts = [];
    this.scorchDecals = [];
    this.groundFires = [];
    this.shakeTrauma = 0;
  }

  public dispose(): void {
    this.clearAllEffects();
    for (const m of this.particleMatPool) m.dispose();
    for (const m of this.ringMatPool) m.dispose();
    this.particleMatPool = [];
    this.ringMatPool = [];
    this.scene.remove(this.debrisGroup, this.staticRubbleGroup, this.fxGroup, this.scorchGroup);

    this.explosionCoreGeo.dispose();
    this.explosionShellGeo.dispose();
    this.flamePlumeGeo.dispose();
    this.sparkGeo.dispose();
    this.splinterGeo.dispose();
    this.chunkGeo.dispose();
    this.tileShardGeo.dispose();
    this.smokeGeo.dispose();
    this.ringGeo.dispose();
    this.shockwaveGeo.dispose();
    this.scorchGeo.dispose();
    this.groundFireGeo.dispose();
    this.groundFireGlowGeo.dispose();
    this.scorchTex.dispose();
    this.softGlowTex.dispose();
    this.scorchMat.dispose();
    this.sparkMat.dispose();
    this.metalSparkMat.dispose();
    this.woodSplinterMat.dispose();
    this.stoneChunkMat.dispose();
    this.tileShardMat.dispose();
    this.smokeMat.dispose();
    this.heavyDustMat.dispose();
    this.dustRingMat.dispose();
    this.shockwaveRingMat.dispose();
    this.fireRingMat.dispose();
    this.flareMat.dispose();
    this.groundFireMat.dispose();
    this.groundFireGlowMat.dispose();
    this.aetherRingMat.dispose();
    this.aetherMoteMat.dispose();
    this.aetherDustMat.dispose();
  }
}
