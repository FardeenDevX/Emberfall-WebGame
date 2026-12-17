import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {
  createCompactFirstPersonStaffGeometry,
  createFirstPersonRightArmClips,
  extractRightArmSkinIndices,
  normalizeWizardNodeName,
  WizardViewmodelController,
} from '../src/game/WizardViewmodel';

interface RawGltfAccessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4';
}

interface RawGltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
}

interface RawGltfNode {
  name?: string;
  children?: number[];
  mesh?: number;
  skin?: number;
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}

interface RawGltfAnimation {
  name: string;
  samplers: Array<{
    input: number;
    output: number;
    interpolation?: string;
  }>;
  channels: Array<{
    sampler: number;
    target: {
      node?: number;
      path: 'translation' | 'rotation' | 'scale' | 'weights';
    };
  }>;
}

interface RawGltf {
  buffers: Array<{ uri: string; byteLength: number }>;
  bufferViews: RawGltfBufferView[];
  accessors: RawGltfAccessor[];
  nodes: RawGltfNode[];
  scenes: Array<{ nodes: number[] }>;
  meshes: Array<{
    name?: string;
    primitives: Array<{
      indices?: number;
      attributes: Record<string, number>;
    }>;
  }>;
  skins: Array<{
    inverseBindMatrices: number;
    joints: number[];
  }>;
  animations: RawGltfAnimation[];
}

const COMPONENT_COMPONENTS: Record<RawGltfAccessor['type'], number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT4: 16,
};

function readAccessorArray(
  gltf: RawGltf,
  buffer: Buffer,
  accessorIndex: number
): Float32Array | Uint16Array | Uint8Array | Uint32Array {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const itemSize = COMPONENT_COMPONENTS[acc.type];
  const totalCount = acc.count * itemSize;

  switch (acc.componentType) {
    case 5126: {
      const out = new Float32Array(totalCount);
      for (let i = 0; i < totalCount; i++) {
        out[i] = buffer.readFloatLE(byteOffset + i * 4);
      }
      return out;
    }
    case 5123: {
      const out = new Uint16Array(totalCount);
      for (let i = 0; i < totalCount; i++) {
        out[i] = buffer.readUInt16LE(byteOffset + i * 2);
      }
      return out;
    }
    case 5121: {
      return new Uint8Array(buffer.subarray(byteOffset, byteOffset + totalCount));
    }
    case 5125: {
      const out = new Uint32Array(totalCount);
      for (let i = 0; i < totalCount; i++) {
        out[i] = buffer.readUInt32LE(byteOffset + i * 4);
      }
      return out;
    }
    default:
      throw new Error(`Unsupported glTF componentType: ${acc.componentType}`);
  }
}

function loadRawWizardGltf() {
  const rawJson = readFileSync(
    new URL('../public/assets/characters/wizard/Wizard.gltf', import.meta.url),
    'utf8'
  );
  const gltf = JSON.parse(rawJson) as RawGltf;
  const uri = gltf.buffers[0].uri;
  const base64 = uri.slice(uri.indexOf(',') + 1);
  const bin = Buffer.from(base64, 'base64');
  return { gltf, bin };
}

function buildGeometryFromPrimitive(
  gltf: RawGltf,
  bin: Buffer,
  prim: RawGltf['meshes'][number]['primitives'][number]
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos = readAccessorArray(gltf, bin, prim.attributes.POSITION);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  if (prim.attributes.NORMAL !== undefined) {
    const norm = readAccessorArray(gltf, bin, prim.attributes.NORMAL);
    geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  }
  if (prim.attributes.TEXCOORD_0 !== undefined) {
    const uv = readAccessorArray(gltf, bin, prim.attributes.TEXCOORD_0);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  if (prim.attributes.JOINTS_0 !== undefined) {
    const joints = readAccessorArray(gltf, bin, prim.attributes.JOINTS_0);
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  }
  if (prim.attributes.WEIGHTS_0 !== undefined) {
    const weights = readAccessorArray(gltf, bin, prim.attributes.WEIGHTS_0);
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  }
  if (prim.indices !== undefined) {
    const indices = readAccessorArray(gltf, bin, prim.indices);
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  return geo;
}

function buildSceneAndAnimationsFromRawWizard(gltf: RawGltf, bin: Buffer): {
  scene: THREE.Group;
  gltfStub: GLTF;
  skinnedMesh: THREE.SkinnedMesh;
  staffMesh: THREE.Mesh;
} {
  const skin = gltf.skins[0];
  const jointSet = new Set(skin.joints);
  const nodeObjects: THREE.Object3D[] = gltf.nodes.map((nodeDef, idx) => {
    let obj: THREE.Object3D;
    if (jointSet.has(idx)) {
      obj = new THREE.Bone();
    } else if (nodeDef.mesh !== undefined && nodeDef.skin !== undefined) {
      const prim = gltf.meshes[nodeDef.mesh].primitives[0];
      const geo = buildGeometryFromPrimitive(gltf, bin, prim);
      obj = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
    } else if (nodeDef.mesh !== undefined) {
      const prim = gltf.meshes[nodeDef.mesh].primitives[0];
      const geo = buildGeometryFromPrimitive(gltf, bin, prim);
      obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
    } else {
      obj = new THREE.Object3D();
    }
    obj.name = nodeDef.name ?? `node_${idx}`;
    if (nodeDef.translation) {
      obj.position.set(...nodeDef.translation);
    }
    if (nodeDef.rotation) {
      obj.quaternion.set(...nodeDef.rotation);
    }
    if (nodeDef.scale) {
      obj.scale.set(...nodeDef.scale);
    }
    return obj;
  });

  gltf.nodes.forEach((nodeDef, idx) => {
    for (const childIdx of nodeDef.children ?? []) {
      nodeObjects[idx].add(nodeObjects[childIdx]);
    }
  });

  const scene = new THREE.Group();
  for (const rootIdx of gltf.scenes[0].nodes) {
    scene.add(nodeObjects[rootIdx]);
  }
  scene.updateMatrixWorld(true);

  const bones = skin.joints.map((jointIdx) => nodeObjects[jointIdx] as THREE.Bone);
  const ibmRaw = readAccessorArray(gltf, bin, skin.inverseBindMatrices) as Float32Array;
  const boneInverses: THREE.Matrix4[] = [];
  for (let i = 0; i < bones.length; i++) {
    boneInverses.push(new THREE.Matrix4().fromArray(ibmRaw, i * 16));
  }
  const skeleton = new THREE.Skeleton(bones, boneInverses);

  let skinnedMesh!: THREE.SkinnedMesh;
  let staffMesh!: THREE.Mesh;
  for (const obj of nodeObjects) {
    if (obj instanceof THREE.SkinnedMesh) {
      obj.bind(skeleton, new THREE.Matrix4());
      skinnedMesh = obj;
    } else if (obj instanceof THREE.Mesh && normalizeWizardNodeName(obj.name) === 'wizardstaff') {
      staffMesh = obj;
    }
  }

  const animations: THREE.AnimationClip[] = gltf.animations.map((animDef) => {
    let duration = 0;
    const tracks: THREE.KeyframeTrack[] = [];

    for (const channel of animDef.channels) {
      const nodeIdx = channel.target.node;
      if (nodeIdx === undefined) continue;
      const nodeName = nodeObjects[nodeIdx].name;
      const sampler = animDef.samplers[channel.sampler];
      const times = Array.from(readAccessorArray(gltf, bin, sampler.input));
      const values = Array.from(readAccessorArray(gltf, bin, sampler.output));
      if (times.length > 0) {
        duration = Math.max(duration, times[times.length - 1]);
      }

      if (channel.target.path === 'rotation') {
        tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values));
      } else if (channel.target.path === 'translation') {
        tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values));
      } else if (channel.target.path === 'scale') {
        tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.scale`, times, values));
      }
    }

    return new THREE.AnimationClip(animDef.name, duration, tracks);
  });

  const gltfStub = {
    scene,
    scenes: [scene],
    animations,
  } as unknown as GLTF;

  return { scene, gltfStub, skinnedMesh, staffMesh };
}

test('extractRightArmSkinIndices isolates contiguous right sleeve, wrist and fingers while dropping torso/cape', () => {
  const { gltf, bin } = loadRawWizardGltf();
  const { skinnedMesh } = buildSceneAndAnimationsFromRawWizard(gltf, bin);

  const coreNames = new Set([
    'upperarmr',
    'lowerarmr',
    'fistr',
    'fist1r',
    'fist2r',
    'weaponr',
    'thumb1r',
    'thumb2r',
  ]);
  const seamNames = new Set(['shoulderr', ...coreNames]);

  const coreIndices = new Set<number>();
  const seamIndices = new Set<number>();
  skinnedMesh.skeleton.bones.forEach((bone, idx) => {
    const norm = normalizeWizardNodeName(bone.name);
    if (coreNames.has(norm)) coreIndices.add(idx);
    if (seamNames.has(norm)) seamIndices.add(idx);
  });

  const kept = extractRightArmSkinIndices(skinnedMesh.geometry, coreIndices, seamIndices);
  assert.equal(kept.length / 3, 220, 'keeps the exact 220 right sleeve + hand triangles');

  const jointsAttr = skinnedMesh.geometry.getAttribute('skinIndex');
  const weightsAttr = skinnedMesh.geometry.getAttribute('skinWeight');
  for (const vIdx of kept) {
    let bestJ = jointsAttr.getX(vIdx);
    let bestW = weightsAttr.getX(vIdx);
    if (weightsAttr.getY(vIdx) > bestW) {
      bestW = weightsAttr.getY(vIdx);
      bestJ = jointsAttr.getY(vIdx);
    }
    if (weightsAttr.getZ(vIdx) > bestW) {
      bestW = weightsAttr.getZ(vIdx);
      bestJ = jointsAttr.getZ(vIdx);
    }
    if (weightsAttr.getW(vIdx) > bestW) {
      bestJ = jointsAttr.getW(vIdx);
    }
    assert.ok(seamIndices.has(Math.round(bestJ)), 'no torso/head/left-arm triangles leak in');
  }
});

test('createCompactFirstPersonStaffGeometry shortens tail behind grip and preserves finial and UVs', () => {
  const { gltf, bin } = loadRawWizardGltf();
  const { staffMesh } = buildSceneAndAnimationsFromRawWizard(gltf, bin);

  staffMesh.geometry.computeBoundingBox();
  const origBox = staffMesh.geometry.boundingBox!;
  const compact = createCompactFirstPersonStaffGeometry(staffMesh.geometry);
  const compactBox = compact.boundingBox!;

  assert.ok(origBox.min.z < -1.0, 'source third-person staff has long bottom pole');
  assert.ok(compactBox.min.z >= -0.45, 'compact staff tail stays cleanly inside viewmodel depth');
  assert.ok(
    Math.abs(compactBox.max.z - origBox.max.z) < 0.001 && compactBox.max.z > 0.78,
    'staff finial tip length is preserved'
  );
  assert.ok(compact.getAttribute('uv'), 'UV attribute remains intact on compact staff');
});

test('createFirstPersonRightArmClips prevents third-person arm swings and body motion from disturbing FP framing', () => {
  const { gltf, bin } = loadRawWizardGltf();
  const { gltfStub } = buildSceneAndAnimationsFromRawWizard(gltf, bin);

  const clips = createFirstPersonRightArmClips(gltfStub.animations);
  const idle = clips.find((c) => c.name === 'Idle_Weapon');
  const spell1 = clips.find((c) => c.name === 'Spell1');
  const spell2 = clips.find((c) => c.name === 'Spell2');
  const attack = clips.find((c) => c.name === 'Staff_Attack');

  assert.ok(idle && spell1 && spell2 && attack, 'expected Wizard clips are retained');

  for (const track of idle.tracks) {
    const bone = normalizeWizardNodeName(track.name.slice(0, track.name.lastIndexOf('.')));
    assert.ok(!['root', 'torso', 'head', 'upperarml', 'shoulderr'].includes(bone));
  }

  for (const actionClip of [spell1, spell2, attack]) {
    for (const track of actionClip.tracks) {
      const bone = normalizeWizardNodeName(track.name.slice(0, track.name.lastIndexOf('.')));
      assert.ok(
        ['fistr', 'fist1r', 'fist2r', 'thumb1r', 'thumb2r'].includes(bone),
        `${actionClip.name} only animates fingers/wrist (${bone}), never knocking UpperArm.R offscreen`
      );
    }
  }
});

test('WizardViewmodelController frames hand, staff tip, and hidden attachments across all target viewports', () => {
  const { gltf, bin } = loadRawWizardGltf();
  const { scene, gltfStub, skinnedMesh } = buildSceneAndAnimationsFromRawWizard(gltf, bin);

  const controller = new WizardViewmodelController(scene, gltfStub);
  controller.setFirstPersonMode(true);
  controller.update(0.25, 0.016, {
    speedRatio: 0,
    airborne: false,
    spellCharging: false,
    spellChargeRatio: 0,
    lightningCharging: false,
    lightningChargeRatio: 0,
    runeDrawing: false,
    dashActive: false,
    dashProgress: 0,
    dashLocalRight: 0,
  });

  // Verify non-arm meshes on cloned scene are hidden
  const visibleNamedMeshes: string[] = [];
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.visible) {
      visibleNamedMeshes.push(obj.name);
    }
  });
  assert.ok(!visibleNamedMeshes.includes('ShoulderPad.L'));
  assert.ok(!visibleNamedMeshes.includes('ShoulderPad.R'));
  assert.ok(!visibleNamedMeshes.includes('Pouch'));
  assert.ok(!visibleNamedMeshes.includes('Wizard'));
  assert.ok(visibleNamedMeshes.includes('Wizard_Staff'));
  assert.ok(visibleNamedMeshes.includes('Wizard.001'));

  const fistBone = skinnedMesh.skeleton.bones.find(
    (b) => normalizeWizardNodeName(b.name) === 'fistr'
  )!;
  assert.ok(fistBone);

  const targetResolutions: Array<[number, number]> = [
    [854, 480],
    [1024, 600],
    [1366, 768],
    [1920, 1080],
  ];

  const fistWorld = new THREE.Vector3();
  const tipWorld = new THREE.Vector3();

  for (const [width, height] of targetResolutions) {
    const camera = new THREE.PerspectiveCamera(72, width / height, 0.1, 220);
    camera.position.set(0, 1.56, 0);
    camera.add(controller.fpViewmodelRoot);
    camera.updateMatrixWorld(true);

    controller.fpViewmodelRoot.updateMatrixWorld(true);
    fistBone.getWorldPosition(fistWorld);
    controller.getStaffTipWorldPosition(tipWorld);

    const fistCam = fistWorld.clone().applyMatrix4(camera.matrixWorldInverse);
    const tipCam = tipWorld.clone().applyMatrix4(camera.matrixWorldInverse);

    assert.ok(fistCam.z < -0.15, `${width}x${height}: fist stays cleanly in front of near=0.1`);
    assert.ok(tipCam.z < -0.15, `${width}x${height}: staff tip stays cleanly in front of near=0.1`);

    const fistNdc = fistWorld.clone().project(camera);
    const tipNdc = tipWorld.clone().project(camera);

    assert.ok(
      fistNdc.x >= 0.18 && fistNdc.x <= 0.85,
      `${width}x${height}: fist NDC X (${fistNdc.x.toFixed(3)}) sits cleanly on right side`
    );
    assert.ok(
      fistNdc.y >= -0.95 && fistNdc.y <= -0.2,
      `${width}x${height}: fist NDC Y (${fistNdc.y.toFixed(3)}) sits cleanly in lower foreground`
    );
    assert.ok(
      Math.hypot(tipNdc.x, tipNdc.y) >= 0.22,
      `${width}x${height}: staff tip (${tipNdc.x.toFixed(3)}, ${tipNdc.y.toFixed(3)}) never obstructs crosshair`
    );

    camera.remove(controller.fpViewmodelRoot);
  }

  controller.dispose();
});
