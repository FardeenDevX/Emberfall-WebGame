import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// Node FileReader polyfill required by Three.js GLTFExporter binary mode
if (typeof (globalThis as Record<string, unknown>).FileReader === 'undefined') {
  (globalThis as Record<string, unknown>).FileReader = class NodeFileReader {
    public result: ArrayBuffer | null = null;
    public onloadend: (() => void) | null = null;
    public onerror: ((err: unknown) => void) | null = null;
    public readAsArrayBuffer(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }
  };
}

const SRC_ROOT = path.resolve(
  'dev-assets/repair-library/environment/medieval-village/Medieval Village Pack - Dec 2020'
);
const OUT_ROOT = path.resolve('public/assets/environment/medieval-village');

interface DestructibleBuildingSpec {
  name: string;
  targetScale: number;
  preRotateY: number;
  twoStory: boolean;
  hasPorch?: boolean;
  hasLeanTo?: boolean;
  eaveRatio: number; // fraction of height where main roof begins
  upperRatio: number; // fraction of height where upper story begins (if twoStory)
}

const DESTRUCTIBLE_BUILDINGS: DestructibleBuildingSpec[] = [
  {
    name: 'House_1',
    targetScale: 4.05,
    preRotateY: 0,
    twoStory: true,
    eaveRatio: 0.54,
    upperRatio: 0.28,
  },
  {
    name: 'Blacksmith',
    targetScale: 2.8,
    preRotateY: 0,
    twoStory: false,
    hasLeanTo: true,
    eaveRatio: 0.44,
    upperRatio: 0.44,
  },
  {
    name: 'House_2',
    targetScale: 3.6,
    preRotateY: Math.PI, // door/steps face -Z in source OBJ -> rotate to +Z
    twoStory: true,
    hasPorch: true,
    eaveRatio: 0.55,
    upperRatio: 0.305,
  },
  {
    name: 'House_3',
    targetScale: 4.05,
    preRotateY: 0,
    twoStory: false,
    hasPorch: true,
    eaveRatio: 0.58,
    upperRatio: 0.58,
  },
  {
    name: 'Inn',
    targetScale: 3.25,
    preRotateY: 0,
    twoStory: true,
    eaveRatio: 0.48,
    upperRatio: 0.295,
  },
  {
    name: 'House_4',
    targetScale: 4.55,
    preRotateY: 0,
    twoStory: false,
    eaveRatio: 0.63,
    upperRatio: 0.63,
  },
];

interface LandmarkBuildingSpec {
  name: string;
  targetScale: number;
  preRotateY: number;
}

const LANDMARK_BUILDINGS: LandmarkBuildingSpec[] = [
  { name: 'Bell_Tower', targetScale: 3.9, preRotateY: 0 },
  { name: 'Mill', targetScale: 3.05, preRotateY: 0 },
  { name: 'Sawmill', targetScale: 2.85, preRotateY: 0 },
  { name: 'Stable', targetScale: 3.15, preRotateY: 0 },
];

const CURATED_PROPS: Array<{ name: string; targetScale: number }> = [
  { name: 'Well', targetScale: 3.05 },
  { name: 'Gazebo', targetScale: 3.6 },
  { name: 'MarketStand_1', targetScale: 2.85 },
  { name: 'MarketStand_2', targetScale: 2.85 },
  { name: 'Cart', targetScale: 2.85 },
  { name: 'Bench_1', targetScale: 2.7 },
  { name: 'Bench_2', targetScale: 2.7 },
  { name: 'Bonfire_Lit', targetScale: 3.1 },
  { name: 'Cauldron', targetScale: 3.0 },
  { name: 'Barrel', targetScale: 4.8 },
  { name: 'Crate', targetScale: 4.8 },
  { name: 'Fence', targetScale: 3.55 },
  { name: 'Bag', targetScale: 4.4 },
  { name: 'Bags', targetScale: 4.4 },
  { name: 'Hay', targetScale: 4.6 },
  { name: 'Package_1', targetScale: 4.2 },
  { name: 'Package_2', targetScale: 4.2 },
  { name: 'Sawmill_saw', targetScale: 2.75 },
  { name: 'Rock_1', targetScale: 4.8 },
  { name: 'Rock_2', targetScale: 5.0 },
  { name: 'Rock_3', targetScale: 4.8 },
];

function parseMtlLinearColors(mtlText: string): Map<string, [number, number, number]> {
  const map = new Map<string, [number, number, number]>();
  let cur: string | null = null;
  for (const raw of mtlText.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('newmtl ')) {
      cur = line.slice(7).trim();
    } else if (cur && line.startsWith('Kd ')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
        map.set(cur, [parts[0], parts[1], parts[2]]);
      }
    }
  }
  return map;
}

function buildPbrMaterial(
  matName: string,
  linearKd: [number, number, number] | undefined
): THREE.MeshStandardMaterial {
  const [r, g, b] = linearKd ?? [0.4, 0.38, 0.35];
  // Blender OBJ MTLs export Principled BSDF Kd in linear RGB; assign directly without double-gamma darkening.
  const color = new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

  let roughness = 0.84;
  let metalness = 0.04;
  let emissive = new THREE.Color(0x000000);
  let emissiveIntensity = 0;

  if (matName === 'Windows') {
    color.setHex(0xffdf9a);
    emissive.setHex(0xf59e0b);
    emissiveIntensity = 1.15;
    roughness = 0.25;
    metalness = 0.08;
  } else if (matName === 'Bell') {
    roughness = 0.32;
    metalness = 0.82;
  } else if (matName === 'Metal' || matName === 'DarkMetal') {
    roughness = 0.42;
    metalness = 0.84;
  } else if (matName === 'Fire') {
    color.setHex(0xff8c2b);
    emissive.setHex(0xea580c);
    emissiveIntensity = 1.8;
    roughness = 0.35;
  } else if (matName === 'Soup') {
    emissive.setHex(0x84cc16);
    emissiveIntensity = 0.35;
    roughness = 0.22;
  } else if (matName === 'Orange') {
    emissive.setHex(0xf97316);
    emissiveIntensity = 0.9;
    roughness = 0.4;
  } else if (matName.startsWith('RoofTiles')) {
    roughness = 0.72;
    metalness = 0.08;
  } else if (matName.startsWith('Stone')) {
    roughness = 0.88;
    metalness = 0.06;
  } else if (matName.includes('Wood')) {
    roughness = 0.8;
    metalness = 0.04;
  } else if (matName === 'Plaster' || matName === 'Beige') {
    roughness = 0.9;
    metalness = 0.02;
  }

  return new THREE.MeshStandardMaterial({
    name: matName,
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
    side: THREE.DoubleSide,
  });
}

interface StoryStretchSpec {
  baseY: number;
  capY: number;
  extraH: number;
}

interface DoorApertureSpec {
  cx: number;
  doorHalfW: number;
  outerHalfW: number;
  zMin: number;
  zMax: number;
  thresholdY: number;
  oldHeaderY: number;
  newHeaderY: number;
  wallTopY: number;
  widthScale: number;
}

const STORY_STRETCHES: Record<string, StoryStretchSpec> = {
  House_1: { baseY: 0.45, capY: 3.15, extraH: 0.45 },
  Blacksmith: { baseY: 0.40, capY: 2.75, extraH: 0.65 },
  House_2: { baseY: 0.40, capY: 3.05, extraH: 0.55 },
  House_3: { baseY: 0.45, capY: 3.15, extraH: 0.45 },
  Inn: { baseY: 0.45, capY: 2.60, extraH: 0.90 },
  House_4: { baseY: 0.45, capY: 3.05, extraH: 0.55 },
  Bell_Tower: { baseY: 0.45, capY: 3.10, extraH: 0.45 },
  Mill: { baseY: 0.35, capY: 3.00, extraH: 0.60 },
  Sawmill: { baseY: 0.45, capY: 2.15, extraH: 0.68 },
  Stable: { baseY: 0.45, capY: 2.15, extraH: 0.85 },
  Gazebo: { baseY: 0.35, capY: 2.00, extraH: 0.68 },
};

// Post-story-stretch doorway aperture targets: every door clears >= 2.52m vertical height above its threshold and >= 1.28m width.
const DOOR_APERTURES: Record<string, DoorApertureSpec> = {
  House_1: {
    cx: 0.0,
    doorHalfW: 0.62,
    outerHalfW: 1.15,
    zMin: 2.55,
    zMax: 4.35,
    thresholdY: 0.50,
    oldHeaderY: 2.52,
    newHeaderY: 3.15,
    wallTopY: 3.60,
    widthScale: 1.24,
  },
  Blacksmith: {
    cx: 1.55,
    doorHalfW: 0.72,
    outerHalfW: 1.22,
    zMin: 2.50,
    zMax: 4.55,
    thresholdY: 0.48,
    oldHeaderY: 2.38,
    newHeaderY: 3.10,
    wallTopY: 3.40,
    widthScale: 1.52,
  },
  House_2: {
    cx: -0.14,
    doorHalfW: 0.62,
    outerHalfW: 1.12,
    zMin: 0.85,
    zMax: 2.50,
    thresholdY: 0.45,
    oldHeaderY: 2.40,
    newHeaderY: 3.12,
    wallTopY: 3.60,
    widthScale: 1.30,
  },
  House_3: {
    cx: 0.0,
    doorHalfW: 0.62,
    outerHalfW: 1.15,
    zMin: 2.50,
    zMax: 4.25,
    thresholdY: 0.50,
    oldHeaderY: 2.52,
    newHeaderY: 3.15,
    wallTopY: 3.60,
    widthScale: 1.24,
  },
  Inn: {
    cx: 0.0,
    doorHalfW: 0.58,
    outerHalfW: 1.18,
    zMin: 3.60,
    zMax: 4.80,
    thresholdY: 0.48,
    oldHeaderY: 2.68,
    newHeaderY: 3.16,
    wallTopY: 3.50,
    widthScale: 1.36,
  },
  House_4: {
    cx: 0.0,
    doorHalfW: 0.72,
    outerHalfW: 1.22,
    zMin: 2.80,
    zMax: 4.80,
    thresholdY: 0.53,
    oldHeaderY: 3.05,
    newHeaderY: 3.22,
    wallTopY: 3.60,
    widthScale: 1.12,
  },
  Bell_Tower: {
    cx: 0.0,
    doorHalfW: 0.64,
    outerHalfW: 1.18,
    zMin: 2.55,
    zMax: 4.25,
    thresholdY: 0.48,
    oldHeaderY: 2.52,
    newHeaderY: 3.12,
    wallTopY: 3.55,
    widthScale: 1.24,
  },
  Mill: {
    cx: 0.0,
    doorHalfW: 0.52,
    outerHalfW: 1.08,
    zMin: 1.95,
    zMax: 3.30,
    thresholdY: 0.42,
    oldHeaderY: 2.24,
    newHeaderY: 3.08,
    wallTopY: 3.60,
    widthScale: 1.44,
  },
};

function applyStoryAndDoorCalibration(group: THREE.Group, modelName: string): void {
  const stretch = STORY_STRETCHES[modelName];
  if (stretch && stretch.extraH > 0) {
    const span = Math.max(0.1, stretch.capY - stretch.baseY);
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const pos = child.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y > stretch.capY) {
          pos.setY(i, y + stretch.extraH);
        } else if (y > stretch.baseY) {
          const t = (y - stretch.baseY) / span;
          pos.setY(i, y + t * stretch.extraH);
        }
      }
      pos.needsUpdate = true;
    });
  }

  const door = DOOR_APERTURES[modelName];
  if (door) {
    const blendSpan = Math.max(0.05, door.outerHalfW - door.doorHalfW);
    const lowSpan = Math.max(0.1, door.oldHeaderY - door.thresholdY);
    const highSpan = Math.max(0.1, door.wallTopY - door.oldHeaderY);
    const newHighSpan = Math.max(0.08, door.wallTopY - door.newHeaderY);

    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const pos = child.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (z < door.zMin || z > door.zMax) continue;

        const dx = x - door.cx;
        const absDx = Math.abs(dx);
        if (absDx >= door.outerHalfW) continue;

        // Smooth weight 1 inside door jambs, tapering to 0 at outerHalfW so wall stays manifold
        const wx =
          absDx <= door.doorHalfW
            ? 1
            : 1 - (absDx - door.doorHalfW) / blendSpan;

        let targetX = x;
        if (y >= door.thresholdY - 0.15 && y <= door.wallTopY + 0.05) {
          if (absDx <= door.doorHalfW) {
            targetX = door.cx + dx * door.widthScale;
          } else {
            const sign = dx >= 0 ? 1 : -1;
            const maxShift = door.doorHalfW * (door.widthScale - 1);
            targetX = x + sign * maxShift * wx;
          }
        }

        let targetY = y;
        if (y > door.thresholdY && y < door.wallTopY) {
          let remappedY = y;
          if (y <= door.oldHeaderY) {
            const t = (y - door.thresholdY) / lowSpan;
            remappedY = door.thresholdY + t * (door.newHeaderY - door.thresholdY);
          } else {
            const t = (y - door.oldHeaderY) / highSpan;
            remappedY = door.newHeaderY + t * newHighSpan;
          }
          targetY = y + (remappedY - y) * wx;
        }

        pos.setXYZ(i, targetX, targetY, z);
      }
      pos.needsUpdate = true;
    });
  }

  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.computeVertexNormals();
      child.geometry.computeBoundingBox();
      child.geometry.computeBoundingSphere();
    }
  });
}

function loadSanitizedObjWithPbr(
  objPath: string,
  mtlPath: string,
  scale: number,
  preRotateY = 0,
  modelName?: string
): THREE.Group {
  const mtlText = fs.readFileSync(mtlPath, 'utf8');
  const kdMap = parseMtlLinearColors(mtlText);
  // Strip stray `l ` line primitives (present in Inn.obj, Mill.obj, Well.obj) that cause OBJLoader to convert meshes into LineSegments
  const objText = fs
    .readFileSync(objPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('l '))
    .join('\n');

  const mtl = new MTLLoader().parse(mtlText, '');
  const loaded = new OBJLoader().setMaterials(mtl).parse(objText);

  // Replace MTL MeshPhongMaterials with clean PBR MeshStandardMaterials
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const getMat = (name: string) => {
    let m = matCache.get(name);
    if (!m) {
      m = buildPbrMaterial(name, kdMap.get(name));
      matCache.set(name, m);
    }
    return m;
  };

  loaded.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (Array.isArray(child.material)) {
      child.material = child.material.map((m) => getMat(m.name || 'Default'));
    } else if (child.material) {
      child.material = getMat(child.material.name || 'Default');
    }
  });

  // Compute global normalized transform: rotate preRotateY, uniform scale, center X/Z, ground minY=0
  const xform = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeRotationY(preRotateY));

  loaded.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.applyMatrix4(xform);
      child.geometry.computeVertexNormals();
      child.geometry.computeBoundingBox();
    }
  });

  const bounds = new THREE.Box3().setFromObject(loaded);
  const center = bounds.getCenter(new THREE.Vector3());
  const offset = new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z);

  loaded.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.applyMatrix4(offset);
      child.geometry.computeBoundingBox();
      child.geometry.computeBoundingSphere();
    }
  });

  if (modelName) {
    applyStoryAndDoorCalibration(loaded, modelName);
  }

  return loaded;
}

function classifyBuildingTriangle(
  cx: number,
  cy: number,
  cz: number,
  matName: string,
  bounds: THREE.Box3,
  spec: DestructibleBuildingSpec
): string {
  const height = bounds.max.y;
  const plinthY = 0.28;
  if (cy <= plinthY) return 'plinth';

  const eaveY = height * spec.eaveRatio;
  const isRoofMat = matName.startsWith('RoofTiles');
  const halfX = Math.max(0.5, bounds.max.x);
  const halfZ = Math.max(0.5, bounds.max.z);
  const normX = cx / halfX;
  const normZ = cz / halfZ;

  // Roof section & detachable tile clusters
  if (isRoofMat || cy >= eaveY) {
    // Chimney stone stack on buildings that have tall stone chimneys
    if (
      (spec.name === 'House_1' ||
        spec.name === 'Blacksmith' ||
        spec.name === 'House_2' ||
        spec.name === 'Inn') &&
      matName.startsWith('Stone') &&
      cy >= height * 0.74 &&
      (Math.abs(normX) > 0.28 || Math.abs(normZ) > 0.28)
    ) {
      return 'chimney';
    }
    const roofFrac = THREE.MathUtils.clamp((cy - eaveY) / Math.max(0.5, height - eaveY), 0, 1);
    if (roofFrac >= 0.14 && roofFrac <= 0.62) {
      if (cz >= 0 && normX < -0.18 && normX > -0.62) {
        return 'roof_tile_front';
      }
      if (cz < 0 && normX > 0.18 && normX < 0.62) {
        return 'roof_tile_back';
      }
    }
    return cz >= 0 ? 'roof_front' : 'roof_back';
  }

  // Two-story upper wall ring
  if (spec.twoStory && cy >= height * spec.upperRatio) {
    const ax = Math.abs(normX);
    const az = Math.abs(normZ);
    if (az >= ax) return cz >= 0 ? 'upper_front' : 'upper_back';
    return cx >= 0 ? 'upper_right' : 'upper_left';
  }

  // Lower ground walls partitioned cleanly into 4 quadrants around building center
  const ax = Math.abs(normX);
  const az = Math.abs(normZ);
  if (az >= ax) return cz >= 0 ? 'wall_front' : 'wall_back';
  return cx >= 0 ? 'wall_right' : 'wall_left';
}

function splitDestructibleBuilding(loaded: THREE.Group, spec: DestructibleBuildingSpec): THREE.Group {
  const root = new THREE.Group();
  root.name = spec.name;

  const totalBounds = new THREE.Box3().setFromObject(loaded);
  // Bucket: sectionKey -> materialName -> positions/normals/uvs
  const buckets = new Map<
    string,
    Map<
      string,
      {
        mat: THREE.MeshStandardMaterial;
        pos: number[];
        norm: number[];
        uv: number[];
      }
    >
  >();

  loaded.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const geo = child.geometry;
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const uvAttr = geo.attributes.uv;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const groups = geo.groups.length
      ? geo.groups
      : [{ start: 0, count: posAttr.count, materialIndex: 0 }];

    for (const g of groups) {
      const mat = (mats[g.materialIndex] ?? mats[0]) as THREE.MeshStandardMaterial;
      const matName = mat.name || 'Default';
      for (let i = g.start; i + 2 < g.start + g.count; i += 3) {
        const cx = (posAttr.getX(i) + posAttr.getX(i + 1) + posAttr.getX(i + 2)) / 3;
        const cy = (posAttr.getY(i) + posAttr.getY(i + 1) + posAttr.getY(i + 2)) / 3;
        const cz = (posAttr.getZ(i) + posAttr.getZ(i + 1) + posAttr.getZ(i + 2)) / 3;

        const sectionKey = classifyBuildingTriangle(cx, cy, cz, matName, totalBounds, spec);

        let secMap = buckets.get(sectionKey);
        if (!secMap) {
          secMap = new Map();
          buckets.set(sectionKey, secMap);
        }
        let matBucket = secMap.get(matName);
        if (!matBucket) {
          matBucket = { mat, pos: [], norm: [], uv: [] };
          secMap.set(matName, matBucket);
        }

        for (let k = 0; k < 3; k++) {
          const vi = i + k;
          matBucket.pos.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
          if (normAttr) {
            matBucket.norm.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
          }
          if (uvAttr) {
            matBucket.uv.push(uvAttr.getX(vi), uvAttr.getY(vi));
          }
        }
      }
    }
  });

  for (const [sectionKey, secMap] of buckets.entries()) {
    const secGroup = new THREE.Group();
    secGroup.name = `section_${sectionKey}`;

    for (const [matName, bucket] of secMap.entries()) {
      if (bucket.pos.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
      if (bucket.norm.length === bucket.pos.length) {
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.norm, 3));
      } else {
        geo.computeVertexNormals();
      }
      if (bucket.uv.length === (bucket.pos.length / 3) * 2) {
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
      }
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, bucket.mat);
      mesh.name = `${sectionKey}__${matName}`;
      secGroup.add(mesh);
    }

    if (secGroup.children.length > 0) {
      root.add(secGroup);
    }
  }

  return root;
}

function prepareLandmarkModel(loaded: THREE.Group, spec: LandmarkBuildingSpec): THREE.Group {
  const root = new THREE.Group();
  root.name = spec.name;

  for (const child of [...loaded.children]) {
    if (!(child instanceof THREE.Mesh)) continue;
    // Re-center Mill_Blades around its exact rotational hub so Z-rotation spins cleanly around axle
    if (spec.name === 'Mill' && child.name.includes('Blades')) {
      const box = new THREE.Box3().setFromObject(child);
      const center = box.getCenter(new THREE.Vector3());
      child.geometry.translate(-center.x, -center.y, -center.z);
      child.position.copy(center);
      child.name = 'Mill_Blades';
    } else {
      child.name = spec.name === 'Mill' ? 'Mill_Body' : spec.name;
    }
    root.add(child);
  }
  return root;
}

async function exportGlb(object: THREE.Object3D, outPath: string): Promise<number> {
  const exporter = new GLTFExporter();
  const glb = (await exporter.parseAsync(object, { binary: true })) as ArrayBuffer;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(glb));
  return glb.byteLength;
}

async function main(): Promise<void> {
  fs.mkdirSync(path.join(OUT_ROOT, 'buildings'), { recursive: true });
  fs.mkdirSync(path.join(OUT_ROOT, 'props'), { recursive: true });
  fs.copyFileSync(path.join(SRC_ROOT, 'License.txt'), path.join(OUT_ROOT, 'License.txt'));

  let totalBytes = 0;

  console.log('Converting destructible village buildings...');
  for (const spec of DESTRUCTIBLE_BUILDINGS) {
    const objPath = path.join(SRC_ROOT, 'Buildings/OBJ', `${spec.name}.obj`);
    const mtlPath = path.join(SRC_ROOT, 'Buildings/OBJ', `${spec.name}.mtl`);
    const loaded = loadSanitizedObjWithPbr(objPath, mtlPath, spec.targetScale, spec.preRotateY, spec.name);
    const sectioned = splitDestructibleBuilding(loaded, spec);
    const outPath = path.join(OUT_ROOT, 'buildings', `${spec.name}.glb`);
    const bytes = await exportGlb(sectioned, outPath);
    totalBytes += bytes;
    const size = new THREE.Box3().setFromObject(sectioned).getSize(new THREE.Vector3());
    console.log(
      `  ${spec.name}.glb (${(bytes / 1024).toFixed(1)} KB) size:(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}) sections:[${sectioned.children.map((c) => c.name.replace('section_', '')).join(', ')}]`
    );
  }

  console.log('Converting village landmarks...');
  for (const spec of LANDMARK_BUILDINGS) {
    const objPath = path.join(SRC_ROOT, 'Buildings/OBJ', `${spec.name}.obj`);
    const mtlPath = path.join(SRC_ROOT, 'Buildings/OBJ', `${spec.name}.mtl`);
    const loaded = loadSanitizedObjWithPbr(objPath, mtlPath, spec.targetScale, spec.preRotateY, spec.name);
    const landmark = prepareLandmarkModel(loaded, spec);
    const outPath = path.join(OUT_ROOT, 'buildings', `${spec.name}.glb`);
    const bytes = await exportGlb(landmark, outPath);
    totalBytes += bytes;
    const size = new THREE.Box3().setFromObject(landmark).getSize(new THREE.Vector3());
    console.log(
      `  ${spec.name}.glb (${(bytes / 1024).toFixed(1)} KB) size:(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}) children:[${landmark.children.map((c) => c.name).join(', ')}]`
    );
  }

  console.log('Converting curated props...');
  for (const spec of CURATED_PROPS) {
    const objPath = path.join(SRC_ROOT, 'Props/OBJ', `${spec.name}.obj`);
    const mtlPath = path.join(SRC_ROOT, 'Props/OBJ', `${spec.name}.mtl`);
    const loaded = loadSanitizedObjWithPbr(objPath, mtlPath, spec.targetScale, 0, spec.name);
    loaded.name = spec.name;
    const outPath = path.join(OUT_ROOT, 'props', `${spec.name}.glb`);
    const bytes = await exportGlb(loaded, outPath);
    totalBytes += bytes;
    const size = new THREE.Box3().setFromObject(loaded).getSize(new THREE.Vector3());
    console.log(
      `  ${spec.name}.glb (${(bytes / 1024).toFixed(1)} KB) size:(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)})`
    );
  }

  console.log(`Done! Generated 31 GLB assets totaling ${(totalBytes / 1024 / 1024).toFixed(2)} MB.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
