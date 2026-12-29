import * as THREE from 'three';
import { WORLD_LAYOUT } from './VillageLayout';

export type ValleyQuality = 'low' | 'medium' | 'high';

export interface ValleyEnvironmentConfig {
  lakeCenterX: number;
  lakeCenterZ: number;
  lakeRadiusX: number;
  lakeRadiusZ: number;
  lakeWaterY: number;
  waterfallX: number;
  waterfallZ: number;
  waterfallTopY: number;
  cliffZ: number;
  cliffHalfWidth: number;
}

export const VALLEY_CONFIG: ValleyEnvironmentConfig = {
  lakeCenterX: 2.0,
  lakeCenterZ: -102.0,
  lakeRadiusX: 34.0,
  lakeRadiusZ: 18.0,
  lakeWaterY: -0.25,
  waterfallX: 2.0,
  waterfallZ: -108.5,
  waterfallTopY: 36.0,
  cliffZ: -112.0,
  cliffHalfWidth: 48.0,
};

const SUN_DIR = new THREE.Vector3(-48, 28, -36).normalize();
const HORIZON_FOG_HEX = 0x56372c;
const SKY_ZENITH_HEX = 0x161b2f;
const SKY_MID_HEX = 0x3b2c3f;
const SKY_HORIZON_HEX = 0xc96f3b;
const SUN_GLOW_HEX = 0xffcf87;

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * smoothNoise(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

function ridgedFbm(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(smoothNoise(x * freq, y * freq) * 2.0 - 1.0);
    sum += amp * n * n;
    freq *= 2.12;
    amp *= 0.48;
  }
  return sum;
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isInsideLakeEllipse(x: number, z: number, margin = 0): boolean {
  const rx = VALLEY_CONFIG.lakeRadiusX + margin;
  const rz = VALLEY_CONFIG.lakeRadiusZ + margin;
  const dx = (x - VALLEY_CONFIG.lakeCenterX) / rx;
  const dz = (z - VALLEY_CONFIG.lakeCenterZ) / rz;
  return dx * dx + dz * dz <= 1.0;
}

/**
 * Computes the outer mountain valley amphitheater elevation outside the protected
 * 58m flat village plateau. Strictly returns <= 0 near the village rim for seamless
 * grounding with zero seams or overlap against gameplay colliders.
 */
export function valleyHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const innerStart = WORLD_LAYOUT.flatPlateauRadius + 2.0; // 60m
  if (r <= innerStart) return -0.35;

  // Carve the scenic northern alpine tarn / waterfall plunge basin
  const ldx = (x - VALLEY_CONFIG.lakeCenterX) / (VALLEY_CONFIG.lakeRadiusX + 8.0);
  const ldz = (z - VALLEY_CONFIG.lakeCenterZ) / (VALLEY_CONFIG.lakeRadiusZ + 8.0);
  const lakeDist = Math.hypot(ldx, ldz);
  const lakeBasinMask = THREE.MathUtils.smoothstep(lakeDist, 0.55, 1.35);

  // Smooth ramp from village rim out toward high surrounding peaks
  const t = THREE.MathUtils.clamp((r - innerStart) / 145.0, 0, 1);
  const rimRamp = Math.pow(t, 1.32);

  // Directional amphitheater: towering northern/west/east walls, slightly lower south pass
  const angle = Math.atan2(z, x); // -PI/2 is north (-Z), +PI/2 is south (+Z)
  const northBoost = Math.pow(Math.max(0, -Math.sin(angle)), 1.25) * 0.42;
  const southDip = Math.pow(Math.max(0, Math.sin(angle)), 1.6) * 0.48;
  const sectorGain = THREE.MathUtils.clamp(0.88 + northBoost - southDip, 0.44, 1.32);

  const ridge = ridgedFbm(x * 0.0115 + 3.1, z * 0.0115 - 1.7, 4);
  const macro = fbm2(x * 0.008 - 2.3, z * 0.008 + 5.4, 3);
  const gully = fbm2(x * 0.026 + 9.0, z * 0.026 - 4.0, 3);

  const rawHeight = rimRamp * sectorGain * (34.0 + ridge * 62.0 + macro * 18.0 - (1.0 - gully) * 10.0);

  // Pull down into the tarn basin when inside the northern lake ellipse
  const baseElevation = rawHeight * lakeBasinMask - (1.0 - lakeBasinMask) * 2.8;

  // Keep inner transition skirt gently below ground plane so it never pokes through village edges
  const skirtBlend = THREE.MathUtils.smoothstep(r, innerStart, innerStart + 18.0);
  return THREE.MathUtils.lerp(-0.35, Math.max(-2.6, baseElevation), skirtBlend);
}

/**
 * Generates an alpha-cut spruce branch needle texture on an HTML5 Canvas.
 * Gracefully returns a fallback DataTexture in stubbed Node.js headless tests.
 */
function createSpruceBranchTexture(maxAniso: number): THREE.Texture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;

  if (!ctx || typeof ctx.fillRect !== 'function' || typeof ctx.lineTo !== 'function') {
    const data = new Uint8Array([32, 62, 42, 255, 42, 76, 48, 255, 28, 52, 34, 255, 38, 68, 44, 255]);
    const fallback = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.needsUpdate = true;
    return fallback;
  }

  ctx.clearRect?.(0, 0, size, size);
  const rng = createSeededRng(4419);

  const cx = size * 0.5;
  const cy = size * 0.5;
  // Radiating dark-fantasy alpine spruce boughs with sharp needle clusters
  const boughCount = 11;
  for (let b = 0; b < boughCount; b++) {
    const baseAngle = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const length = size * (0.36 + rng() * 0.11);
    const tipX = cx + Math.cos(baseAngle) * length;
    const tipY = cy + Math.sin(baseAngle) * length;

    // Woody twig spine
    ctx.strokeStyle = '#31231a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Dense layered pine needle fans along each bough
    const steps = 16;
    for (let s = 2; s <= steps; s++) {
      const f = s / steps;
      const px = cx + (tipX - cx) * f;
      const py = cy + (tipY - cy) * f;
      const needleLen = (1 - f * 0.58) * 34 + rng() * 10;
      const shade = 0.72 + f * 0.45;
      const r = Math.round(28 * shade + rng() * 14);
      const g = Math.round(62 * shade + rng() * 24);
      const bl = Math.round(42 * shade + rng() * 14);
      ctx.strokeStyle = `rgb(${r},${g},${bl})`;
      ctx.lineWidth = 3.2;

      for (const side of [-1, 1]) {
        const na = baseAngle + side * (0.68 + rng() * 0.42);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(na) * needleLen, py + Math.sin(na) * needleLen);
        ctx.stroke();
      }
    }
  }

  // Dense core foliage tuft so trunks never show gaps through center
  ctx.fillStyle = '#203e2b';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.13, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft radial mist/spray texture for waterfall plume & lake fog cards.
 */
function createMistTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx || typeof ctx.createRadialGradient !== 'function') {
    const data = new Uint8Array([220, 232, 244, 120]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return fallback;
  }
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(226, 236, 248, 0.58)');
  grad.addColorStop(0.45, 'rgba(210, 224, 240, 0.24)');
  grad.addColorStop(1, 'rgba(180, 200, 224, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an annular mountain valley mesh spanning r = 56.5m..285m around the village plateau
 * with seamless inner skirt contact and vertex normals derived from the heightfield.
 */
function buildValleyAmphitheaterGeometry(radialSegs: number, angularSegs: number): THREE.BufferGeometry {
  const innerR = WORLD_LAYOUT.flatPlateauRadius - 1.5; // 56.5m tucked slightly under village skirt
  const outerR = 285.0;
  const cols = angularSegs + 1;
  const rows = radialSegs + 1;

  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];

  for (let ri = 0; ri < rows; ri++) {
    const v = ri / radialSegs;
    // Nonlinear radial spacing: denser near village rim & cliffs, sparser on distant peaks
    const r = innerR + (outerR - innerR) * Math.pow(v, 1.38);
    for (let ai = 0; ai < cols; ai++) {
      const u = ai / angularSegs;
      const angle = u * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = valleyHeightAt(x, z);

      const idx = ri * cols + ai;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = u * 16;
      uvs[idx * 2 + 1] = v * 12;
    }
  }

  for (let ri = 0; ri < radialSegs; ri++) {
    for (let ai = 0; ai < angularSegs; ai++) {
      const a = ri * cols + ai;
      const b = a + 1;
      const c = (ri + 1) * cols + ai;
      const d = c + 1;
      // Winding order for upward-facing normals
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a vertical stratified granite cliff wall behind the northern village rim
 * featuring a central notch chute where the waterfall emerges.
 */
function buildNorthernCliffGeometry(): THREE.BufferGeometry {
  const segX = 56;
  const segY = 24;
  const width = VALLEY_CONFIG.cliffHalfWidth * 2;
  const height = 56.0;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i); // -48..+48
    const ly = pos.getY(i); // -28..+28
    const tY = (ly + height * 0.5) / height; // 0 bottom .. 1 top

    // Gently arc cliff forward on both flanks like an alpine amphitheater
    const arcZ = (lx * lx) * 0.0085;
    // Stratified horizontal rock ledges & vertical fissure crags
    const strata = Math.sin(tY * 26.0 + fbm2(lx * 0.08, tY * 4.0, 2) * 2.2) * 1.45;
    const crags = (ridgedFbm(lx * 0.075 + 2.0, tY * 2.4, 3) - 0.5) * 8.5;
    const topTaper = tY > 0.78 ? (tY - 0.78) * 22.0 : 0;
    const baseFlare = (1.0 - tY) * (1.0 - tY) * 8.0;

    // Carve vertical waterfall chute notch centered at x = waterfallX - 0
    const chuteDx = Math.abs(lx - VALLEY_CONFIG.waterfallX);
    const chute = Math.exp(-(chuteDx * chuteDx) / 22.0) * (tY > 0.62 ? 5.2 : 3.2);

    const wy = ly + height * 0.5 - 3.0;
    // Slightly irregular ridge crest silhouette
    const crestMod =
      tY > 0.7
        ? (fbm2(lx * 0.06 + 5.1, 1.3, 3) - 0.45) * 14.0 * ((tY - 0.7) / 0.3) -
          Math.exp(-(chuteDx * chuteDx) / 30.0) * 12.5
        : 0;

    const wz = arcZ + strata + crags + baseFlare - topTaper - chute;
    pos.setXYZ(i, lx, wy + crestMod, wz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a multi-tier alpha-cut spruce pine geometry (trunk + stacked drooping bough disks)
 * merging all tiers into one draw call per species when instanced.
 */
function buildHeroSpruceGeometry(tiers = 11): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  // Tapered central trunk (4 sides for crisp low-poly dark-fantasy silhouette)
  const trunkSides = 5;
  const trunkH = 6.2;
  const rBase = 0.24;
  const rTop = 0.06;
  for (let i = 0; i <= trunkSides; i++) {
    const a = (i / trunkSides) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    positions.push(ca * rBase, 0, sa * rBase);
    normals.push(ca, 0.1, sa);
    uvs.push(i / trunkSides, 0);

    positions.push(ca * rTop, trunkH, sa * rTop);
    normals.push(ca, 0.1, sa);
    uvs.push(i / trunkSides, 1);
  }
  for (let i = 0; i < trunkSides; i++) {
    const a = vertOffset + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  vertOffset += (trunkSides + 1) * 2;

  // Stacked drooping radial spruce bough tiers (alpha-cut needle cards)
  const segs = 6;
  for (let t = 0; t < tiers; t++) {
    const f = t / Math.max(1, tiers - 1); // 0 bottom .. 1 crown
    const y = 1.6 + f * 7.8;
    const radius = THREE.MathUtils.lerp(2.75, 0.45, Math.pow(f, 0.85));
    const droop = THREE.MathUtils.lerp(0.85, 0.28, f);
    const twist = t * 1.17;

    // Center vertex
    const cIdx = vertOffset++;
    positions.push(0, y + droop * 0.32, 0);
    normals.push(0, 1, 0);
    uvs.push(0.5, 0.5);

    for (let s = 0; s <= segs; s++) {
      const a = twist + (s / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * radius, y - droop, sa * radius);
      // Upward-and-outward normals for lush backlit spruce shading
      normals.push(ca * 0.55, 0.84, sa * 0.55);
      uvs.push(0.5 + ca * 0.48, 0.5 + sa * 0.48);
    }

    for (let s = 0; s < segs; s++) {
      indices.push(cIdx, vertOffset + s + 1, vertOffset + s);
    }
    vertOffset += segs + 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Lightweight 3-tier conifer silhouette for distant ridge forests (minimal triangle footprint).
 */
function buildFarConiferLodGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const tiers: ReadonlyArray<[number, number, number]> = [
    [1.0, 2.3, 4.4],
    [3.6, 1.8, 3.8],
    [6.0, 1.25, 3.4],
  ];
  const sides = 5;

  for (const [baseY, radius, height] of tiers) {
    const apexIdx = vertOffset++;
    positions.push(0, baseY + height, 0);
    normals.push(0, 1, 0);

    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * radius, baseY, sa * radius);
      normals.push(ca * 0.65, 0.76, sa * 0.65);
    }

    for (let i = 0; i < sides; i++) {
      indices.push(apexIdx, vertOffset + i + 1, vertOffset + i);
    }
    vertOffset += sides + 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

export interface ValleyEnvironmentHandles {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  lakeMesh: THREE.Mesh;
  waterfallMesh: THREE.Mesh;
  cliffMesh: THREE.Mesh;
  heroSpruceInst: THREE.InstancedMesh;
  farSpruceInst: THREE.InstancedMesh;
  talusInst: THREE.InstancedMesh;
  stats: {
    heroSpruceMax: number;
    farSpruceMax: number;
    talusBoulderCount: number;
    valleyVertexCount: number;
  };
  setQuality: (quality: ValleyQuality) => void;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
}

export function createValleyEnvironment(
  maxAniso: number,
  isSoftwareGl: boolean
): ValleyEnvironmentHandles {
  const group = new THREE.Group();
  group.name = 'ValleyEnvironmentGroup';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared time uniform updated with zero allocations per frame
  const timeUniform = { value: 0 };

  // 1. Dark-Fantasy Golden-Hour Procedural Sky Dome
  const skyGeo = track(new THREE.SphereGeometry(310, 32, 20));
  const skyMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: timeUniform,
        uSunDir: { value: SUN_DIR.clone() },
        uZenith: { value: new THREE.Color(SKY_ZENITH_HEX) },
        uMid: { value: new THREE.Color(SKY_MID_HEX) },
        uHorizon: { value: new THREE.Color(SKY_HORIZON_HEX) },
        uSunGlow: { value: new THREE.Color(SUN_GLOW_HEX) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunGlow;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return s;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenith, smoothstep(0.2, 0.85, h));

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float mie = pow(sunDot, 6.0) * 0.42 + pow(sunDot, 48.0) * 0.65;
          float disc = smoothstep(0.9975, 0.9992, sunDot) * 1.4;
          col += uSunGlow * (mie + disc);

          // Softly drifting dark-fantasy dusk clouds lit warm along the sun edge
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.65 + vec2(uTime * 0.008, uTime * 0.003);
            float c = fbm(cloudUv);
            float cloudMask = smoothstep(0.46, 0.78, c) * smoothstep(0.03, 0.22, dir.y) * smoothstep(0.95, 0.42, dir.y);
            vec3 cloudDark = vec3(0.16, 0.13, 0.21);
            vec3 cloudRim = mix(vec3(0.68, 0.34, 0.22), uSunGlow, pow(sunDot, 2.5));
            col = mix(col, mix(cloudDark, cloudRim, 0.25 + 0.68 * pow(sunDot, 1.8)), cloudMask * 0.52);
          }

          // Subtle lower horizon mist blend
          col = mix(uHorizon * 0.62, col, smoothstep(-0.08, 0.05, dir.y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'ValleySkyDome';
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // 2. Outer Mountain Valley Amphitheater Terrain with Multi-Biome PBR Shader
  const valleyGeo = track(buildValleyAmphitheaterGeometry(34, 128));
  const valleyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.03,
    })
  );
  valleyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uLakeWaterY = { value: VALLEY_CONFIG.lakeWaterY };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vValleyWorldPos;
         varying vec3 vValleyWorldNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 _vWp = modelMatrix * vec4(transformed, 1.0);
         vValleyWorldPos = _vWp.xyz;
         vValleyWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uLakeWaterY;
         varying vec3 vValleyWorldPos;
         varying vec3 vValleyWorldNorm;

         float _vh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _vn(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(mix(_vh(i), _vh(i + vec2(1.0, 0.0)), u.x), mix(_vh(i + vec2(0.0, 1.0)), _vh(i + vec2(1.0, 1.0)), u.x), u.y);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float vy = vValleyWorldPos.y;
         float slope = 1.0 - clamp(vValleyWorldNorm.y, 0.0, 1.0);
         float detail = _vn(vValleyWorldPos.xz * 0.09) * 0.65 + _vn(vValleyWorldPos.xz * 0.34) * 0.35;
         float strata = sin(vy * 0.55 + detail * 2.8) * 0.5 + 0.5;

         vec3 meadowGrass = vec3(0.11, 0.16, 0.085);
         vec3 pineMoss = vec3(0.085, 0.12, 0.075);
         vec3 granite = mix(vec3(0.16, 0.14, 0.15), vec3(0.24, 0.21, 0.20), strata);
         vec3 alpineSnow = vec3(0.68, 0.66, 0.71);
         vec3 wetShore = vec3(0.075, 0.065, 0.068);

         vec3 biome = mix(meadowGrass, pineMoss, smoothstep(6.0, 26.0, vy) * 0.75 + detail * 0.25);
         float rockMask = smoothstep(0.24, 0.50, slope + (detail - 0.5) * 0.18);
         biome = mix(biome, granite, rockMask);

         float snowLine = smoothstep(50.0, 74.0, vy + (detail - 0.5) * 9.0) * (1.0 - smoothstep(0.45, 0.72, slope));
         biome = mix(biome, alpineSnow, snowLine * 0.85);

         // Wet stone darkening along the northern tarn shoreline
         float shoreMask = 1.0 - smoothstep(uLakeWaterY - 0.5, uLakeWaterY + 3.2, vy);
         biome = mix(biome, wetShore, shoreMask * 0.75);

         // Slight micro-contrast breakup
         biome *= (0.82 + detail * 0.34);
         diffuseColor.rgb = biome;`
      );
  };
  const valleyMesh = new THREE.Mesh(valleyGeo, valleyMat);
  valleyMesh.name = 'ValleyAmphitheaterTerrain';
  valleyMesh.receiveShadow = !isSoftwareGl;
  valleyMesh.castShadow = false;
  group.add(valleyMesh);

  // 3. Monumental Northern Vertical Cliff Wall
  const cliffGeo = track(buildNorthernCliffGeometry());
  const cliffMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.91,
      metalness: 0.05,
    })
  );
  cliffMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterfallX = { value: VALLEY_CONFIG.waterfallX };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vCliffLocal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCliffLocal = transformed;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterfallX;
         varying vec3 vCliffLocal;
         float _ch(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float _cn(vec2 p) {
           vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(mix(_ch(i), _ch(i + vec2(1.0, 0.0)), u.x), mix(_ch(i + vec2(0.0, 1.0)), _ch(i + vec2(1.0, 1.0)), u.x), u.y);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float n = _cn(vCliffLocal.xy * 0.14) * 0.6 + _cn(vCliffLocal.xy * 0.42) * 0.4;
         float band = sin(vCliffLocal.y * 0.85 + n * 3.0) * 0.5 + 0.5;
         vec3 slateDark = vec3(0.11, 0.105, 0.125);
         vec3 graniteWarm = vec3(0.24, 0.20, 0.18);
         vec3 mossCap = vec3(0.095, 0.14, 0.08);
         vec3 col = mix(slateDark, graniteWarm, band * 0.65 + n * 0.35);
         // Moss clinging near top crest
         col = mix(col, mossCap, smoothstep(30.0, 44.0, vCliffLocal.y + n * 8.0) * 0.72);
         // Dark wet sheen along waterfall chute
         float wfDx = abs(vCliffLocal.x - uWaterfallX);
         float wetStreak = exp(-(wfDx * wfDx) / 36.0);
         col = mix(col, vec3(0.06, 0.065, 0.08), wetStreak * 0.72);
         diffuseColor.rgb = col * (0.85 + n * 0.28);`
      );
  };
  const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
  cliffMesh.name = 'ValleyNorthernCliff';
  cliffMesh.position.set(0, 0, VALLEY_CONFIG.cliffZ);
  cliffMesh.receiveShadow = !isSoftwareGl;
  group.add(cliffMesh);

  // 4. Scenic Alpine Tarn / Lake with 3-Layer Animated Water Normals & Plunge Ripples
  const lakeGeo = track(new THREE.CircleGeometry(1, 48));
  lakeGeo.rotateX(-Math.PI / 2);
  lakeGeo.scale(VALLEY_CONFIG.lakeRadiusX + 4.0, 1, VALLEY_CONFIG.lakeRadiusZ + 4.0);
  const lakeMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: timeUniform,
        uSunDir: { value: SUN_DIR.clone() },
        uPlungePos: { value: new THREE.Vector3(VALLEY_CONFIG.waterfallX, VALLEY_CONFIG.lakeWaterY, VALLEY_CONFIG.waterfallZ + 3.2) },
        uDeepColor: { value: new THREE.Color(0x0b1a26) },
        uShallowColor: { value: new THREE.Color(0x1f3d47) },
        uSkyReflect: { value: new THREE.Color(0x8e5d4c) },
        uFogColor: { value: new THREE.Color(HORIZON_FOG_HEX) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vLocalUv;
        void main() {
          vLocalUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uPlungePos;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyReflect;
        uniform vec3 uFogColor;
        varying vec3 vWorldPos;
        varying vec2 vLocalUv;

        float wave(vec2 p, vec2 dir, float freq, float speed) {
          return sin(dot(p, dir) * freq + uTime * speed);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float dPlunge = length(p - uPlungePos.xz);

          // 3-layer directional wave gradient + concentric plunge-pool ripples
          float w1 = wave(p, vec2(0.85, 0.52), 0.78, 1.35);
          float w2 = wave(p, vec2(-0.42, 0.91), 1.24, -1.75);
          float w3 = wave(p, vec2(0.28, -0.96), 2.15, 2.4);
          float ripple = sin(dPlunge * 2.8 - uTime * 5.2) * exp(-dPlunge * 0.11);

          vec3 n = normalize(vec3(
            (w1 * 0.045 + w2 * 0.035 + ripple * 0.14),
            1.0,
            (w2 * 0.045 + w3 * 0.03 + ripple * 0.14)
          ));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);
          float radial = length(vLocalUv * 2.0 - 1.0);

          vec3 water = mix(uDeepColor, uShallowColor, smoothstep(0.55, 0.98, radial));
          water = mix(water, uSkyReflect, fresnel * 0.65);

          // Golden sun sparkle glint
          vec3 refl = reflect(-uSunDir, n);
          float spec = pow(max(dot(refl, viewDir), 0.0), 96.0);
          water += vec3(1.0, 0.80, 0.55) * spec * 1.15;

          // Plunge pool churn foam + soft shoreline foam ring
          float churnFoam = exp(-dPlunge * 0.24) * (0.55 + 0.45 * sin(uTime * 6.0 + dPlunge * 2.1));
          float shoreFoam = smoothstep(0.86, 0.98, radial) * (0.4 + 0.35 * sin(p.x * 0.9 + uTime * 1.6));
          water = mix(water, vec3(0.76, 0.82, 0.88), clamp(churnFoam * 0.82 + shoreFoam * 0.28, 0.0, 0.85));

          // Soft atmospheric distance fog fade matching scene.fog
          float distCam = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-(distCam * 0.0044) * (distCam * 0.0044));
          water = mix(water, uFogColor, clamp(fogFactor, 0.0, 0.85));

          float edgeAlpha = 1.0 - smoothstep(0.92, 1.0, radial);
          gl_FragColor = vec4(water, 0.90 * edgeAlpha);
        }
      `,
    })
  );
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.name = 'ValleyAlpineLake';
  lakeMesh.position.set(VALLEY_CONFIG.lakeCenterX, VALLEY_CONFIG.lakeWaterY, VALLEY_CONFIG.lakeCenterZ);
  group.add(lakeMesh);

  // 5. Animated Vertical Waterfall Ribbon plunging into the Northern Tarn
  const wfHeight = VALLEY_CONFIG.waterfallTopY - VALLEY_CONFIG.lakeWaterY;
  const wfGeo = track(new THREE.PlaneGeometry(7.2, wfHeight, 10, 24));
  const wfPos = wfGeo.attributes.position;
  for (let i = 0; i < wfPos.count; i++) {
    const wy = wfPos.getY(i); // -wfHeight/2 .. +wfHeight/2
    const t = 1.0 - (wy + wfHeight * 0.5) / wfHeight; // 0 top .. 1 bottom
    // Graceful parabolic arc away from cliff face
    const bowZ = Math.pow(t, 1.45) * 4.4;
    wfPos.setZ(i, bowZ);
  }
  wfGeo.computeVertexNormals();
  const wfMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: timeUniform,
        uWaterColor: { value: new THREE.Color(0x5f8ea8) },
        uFoamColor: { value: new THREE.Color(0xdbe8f4) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uWaterColor;
        uniform vec3 uFoamColor;
        varying vec2 vUv;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }

        void main() {
          vec2 flowA = vec2(vUv.x * 9.0, vUv.y * 4.2 + uTime * 2.4);
          vec2 flowB = vec2(vUv.x * 16.0 + 3.1, vUv.y * 7.8 + uTime * 3.8);
          float streaks = noise(flowA) * 0.62 + noise(flowB) * 0.38;
          float foam = smoothstep(0.42, 0.80, streaks);

          // Soft tapered side edges + frothy base & crest
          float sideMask = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float bottomChurn = smoothstep(0.28, 0.0, vUv.y);
          float crestFoam = smoothstep(0.84, 1.0, vUv.y);

          vec3 col = mix(uWaterColor, uFoamColor, clamp(foam * 0.85 + bottomChurn * 0.72 + crestFoam * 0.65, 0.0, 1.0));
          float alpha = sideMask * (0.58 + foam * 0.34 + bottomChurn * 0.2);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
  );
  const waterfallMesh = new THREE.Mesh(wfGeo, wfMat);
  waterfallMesh.name = 'ValleyWaterfall';
  waterfallMesh.position.set(
    VALLEY_CONFIG.waterfallX,
    VALLEY_CONFIG.lakeWaterY + wfHeight * 0.5,
    VALLEY_CONFIG.waterfallZ
  );
  group.add(waterfallMesh);

  // Drifting Waterfall Plunge Mist Cards (zero-GC animation)
  const mistTex = track(createMistTexture());
  const mistMat = track(
    new THREE.SpriteMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      color: 0xd9d2cc,
    })
  );
  const mistSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; phase: number }> = [];
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Sprite(mistMat);
    const baseX = VALLEY_CONFIG.waterfallX + (i - 2.5) * 2.2;
    const baseY = VALLEY_CONFIG.lakeWaterY + 1.8 + (i % 3) * 1.4;
    const baseZ = VALLEY_CONFIG.waterfallZ + 4.2 + (i % 2) * 2.1;
    sp.position.set(baseX, baseY, baseZ);
    sp.scale.set(9.5 + (i % 3) * 3.0, 5.5 + (i % 2) * 2.5, 1);
    group.add(sp);
    mistSprites.push({ sprite: sp, baseX, baseY, baseZ, phase: i * 1.15 });
  }

  // 6. Procedural Alpha-Cut Spruce Forest (Hero Rim + Far Conifer LOD)
  const spruceTex = track(createSpruceBranchTexture(maxAniso));
  const heroSpruceGeo = track(buildHeroSpruceGeometry(11));
  const heroSpruceMat = track(
    new THREE.MeshStandardMaterial({
      map: spruceTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.02,
      color: 0xd9e2cf,
    })
  );
  // Subtle wind sway & warm golden-hour subsurface foliage backlighting (SSS)
  heroSpruceMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSunDir = { value: SUN_DIR.clone() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float swayMask = clamp(transformed.y / 9.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           float phase = instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.13;
         #else
           float phase = 0.0;
         #endif
         transformed.x += sin(uTime * 1.35 + phase + transformed.y * 0.4) * 0.16 * swayMask * swayMask;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSunDir;`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         float sss = pow(clamp(dot(normalize(-vViewPosition), normalize(uSunDir)), 0.0, 1.0), 3.0);
         reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.55, 0.36, 0.14) * sss * 0.38;`
      );
  };

  const HERO_SPRUCE_MAX = 240;
  const FAR_SPRUCE_MAX = 520;
  const rng = createSeededRng(20261226);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const heroSpruceInst = new THREE.InstancedMesh(heroSpruceGeo, heroSpruceMat, HERO_SPRUCE_MAX);
  heroSpruceInst.name = 'ValleyHeroSpruceForest';
  heroSpruceInst.castShadow = false;
  heroSpruceInst.receiveShadow = !isSoftwareGl;

  let heroPlaced = 0;
  for (let attempt = 0; attempt < 1800 && heroPlaced < HERO_SPRUCE_MAX; attempt++) {
    const a = rng() * Math.PI * 2;
    const r = 64 + rng() * 68;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;

    // Keep northern tarn lake & waterfall chute clear
    if (isInsideLakeEllipse(tx, tz, 4.5)) continue;
    // Keep narrow southern entrance vista sightline open
    if (tz > 55 && Math.abs(tx) < 12) continue;
    // Keep vertical cliff wall footprint clear
    if (tz < VALLEY_CONFIG.cliffZ + 5 && Math.abs(tx) < VALLEY_CONFIG.cliffHalfWidth + 3) continue;

    const ty = valleyHeightAt(tx, tz);
    if (ty < 0.0 || ty > 44.0) continue;

    const sc = 0.85 + rng() * 0.72;
    dummy.position.set(tx, ty - 0.15, tz);
    dummy.rotation.set((rng() - 0.5) * 0.06, rng() * Math.PI * 2, (rng() - 0.5) * 0.06);
    dummy.scale.set(sc * (0.9 + rng() * 0.2), sc * (0.95 + rng() * 0.3), sc * (0.9 + rng() * 0.2));
    dummy.updateMatrix();
    heroSpruceInst.setMatrixAt(heroPlaced, dummy.matrix);

    const shade = 0.76 + rng() * 0.36;
    tint.setRGB(shade * 0.92, shade * 1.0, shade * 0.86);
    heroSpruceInst.setColorAt(heroPlaced, tint);
    heroPlaced += 1;
  }
  heroSpruceInst.count = heroPlaced;
  heroSpruceInst.instanceMatrix.needsUpdate = true;
  if (heroSpruceInst.instanceColor) heroSpruceInst.instanceColor.needsUpdate = true;
  heroSpruceInst.computeBoundingSphere();
  group.add(heroSpruceInst);

  // Far ridge conifer LOD silhouettes (zero texture alpha cost!)
  const farSpruceGeo = track(buildFarConiferLodGeometry());
  const farSpruceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const farSpruceInst = new THREE.InstancedMesh(farSpruceGeo, farSpruceMat, FAR_SPRUCE_MAX);
  farSpruceInst.name = 'ValleyFarConiferLOD';
  farSpruceInst.castShadow = false;
  farSpruceInst.receiveShadow = false;

  let farPlaced = 0;
  for (let attempt = 0; attempt < 2400 && farPlaced < FAR_SPRUCE_MAX; attempt++) {
    const a = rng() * Math.PI * 2;
    const r = 115 + rng() * 110;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;

    if (isInsideLakeEllipse(tx, tz, 6.0)) continue;
    if (tz < VALLEY_CONFIG.cliffZ + 6 && tz > VALLEY_CONFIG.cliffZ - 14 && Math.abs(tx) < VALLEY_CONFIG.cliffHalfWidth + 6) continue;

    const ty = valleyHeightAt(tx, tz);
    if (ty < 4.0 || ty > 56.0) continue;

    const sc = 1.05 + rng() * 1.1;
    dummy.position.set(tx, ty - 0.5, tz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(sc * 0.95, sc * (1.0 + rng() * 0.35), sc * 0.95);
    dummy.updateMatrix();
    farSpruceInst.setMatrixAt(farPlaced, dummy.matrix);

    const fShade = 0.72 + rng() * 0.28;
    tint.setRGB(0.08 * fShade, 0.145 * fShade, 0.095 * fShade);
    farSpruceInst.setColorAt(farPlaced, tint);
    farPlaced += 1;
  }
  farSpruceInst.count = farPlaced;
  farSpruceInst.instanceMatrix.needsUpdate = true;
  if (farSpruceInst.instanceColor) farSpruceInst.instanceColor.needsUpdate = true;
  farSpruceInst.computeBoundingSphere();
  group.add(farSpruceInst);

  // 7. Alpine Talus Boulders & Wet Tarn Shore Stones (1 draw call, zero colliders)
  const talusGeo = track(new THREE.DodecahedronGeometry(1.0, 0));
  const talusMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.06,
    })
  );
  const TALUS_COUNT = 84;
  const talusInst = new THREE.InstancedMesh(talusGeo, talusMat, TALUS_COUNT);
  talusInst.name = 'ValleyTalusBoulders';
  talusInst.castShadow = false;
  talusInst.receiveShadow = !isSoftwareGl;

  let talusPlaced = 0;
  for (let i = 0; i < TALUS_COUNT; i++) {
    let bx = 0;
    let bz = 0;
    let by = 0;
    if (i < 42) {
      // Ring around the northern tarn shoreline
      const a = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.14;
      bx = VALLEY_CONFIG.lakeCenterX + Math.cos(a) * (VALLEY_CONFIG.lakeRadiusX + (rng() - 0.35) * 5.0);
      bz = VALLEY_CONFIG.lakeCenterZ + Math.sin(a) * (VALLEY_CONFIG.lakeRadiusZ + (rng() - 0.35) * 4.5);
      by = Math.max(VALLEY_CONFIG.lakeWaterY - 0.25, valleyHeightAt(bx, bz));
    } else {
      // Cliff talus apron & rocky valley rim clusters
      const a = rng() * Math.PI * 2;
      const r = 68 + rng() * 58;
      bx = Math.cos(a) * r;
      bz = Math.sin(a) * r;
      if (isInsideLakeEllipse(bx, bz, 1.0)) continue;
      by = Math.max(0, valleyHeightAt(bx, bz));
    }
    const sx = 1.1 + rng() * 2.4;
    const sy = 0.65 + rng() * 1.45;
    const sz = 1.0 + rng() * 2.2;
    dummy.position.set(bx, by + sy * 0.22, bz);
    dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    talusInst.setMatrixAt(talusPlaced, dummy.matrix);

    const wet = i < 42 ? 0.68 : 1.0;
    const tone = (0.16 + rng() * 0.14) * wet;
    tint.setRGB(tone * 1.05, tone * 0.98, tone * 1.02);
    talusInst.setColorAt(talusPlaced, tint);
    talusPlaced += 1;
  }
  talusInst.count = talusPlaced;
  talusInst.instanceMatrix.needsUpdate = true;
  if (talusInst.instanceColor) talusInst.instanceColor.needsUpdate = true;
  talusInst.computeBoundingSphere();
  group.add(talusInst);

  // Quality scaling without rebuilding geometry
  const setQuality = (quality: ValleyQuality) => {
    const heroRatio = quality === 'high' ? 1.0 : quality === 'medium' ? 0.68 : 0.36;
    const farRatio = quality === 'high' ? 1.0 : quality === 'medium' ? 0.65 : 0.35;
    heroSpruceInst.count = Math.max(24, Math.floor(heroPlaced * heroRatio));
    farSpruceInst.count = Math.max(48, Math.floor(farPlaced * farRatio));
    const showMist = quality !== 'low';
    for (let i = 0; i < mistSprites.length; i++) {
      mistSprites[i].sprite.visible = showMist;
    }
  };

  // Zero-GC per-frame update
  const update = (elapsed: number, _delta: number) => {
    timeUniform.value = elapsed;
    for (let i = 0; i < mistSprites.length; i++) {
      const m = mistSprites[i];
      if (!m.sprite.visible) continue;
      const drift = Math.sin(elapsed * 0.55 + m.phase);
      const lift = ((elapsed * 0.42 + m.phase * 0.31) % 1.0);
      m.sprite.position.set(
        m.baseX + drift * 1.8,
        m.baseY + lift * 2.6,
        m.baseZ + Math.cos(elapsed * 0.42 + m.phase) * 0.9
      );
    }
  };

  const dispose = () => {
    group.removeFromParent();
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    skyMesh,
    lakeMesh,
    waterfallMesh,
    cliffMesh,
    heroSpruceInst,
    farSpruceInst,
    talusInst,
    stats: {
      heroSpruceMax: heroPlaced,
      farSpruceMax: farPlaced,
      talusBoulderCount: talusPlaced,
      valleyVertexCount: valleyGeo.attributes.position.count,
    },
    setQuality,
    update,
    dispose,
  };
}
