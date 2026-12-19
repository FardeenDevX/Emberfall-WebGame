import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {
  computeSpellDockNdcBounds,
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

test('createFirstPersonRightArmClips prevents third-person arm swings and idle loops from disturbing FP anchor', () => {
  const { gltf, bin } = loadRawWizardGltf();
  const { gltfStub } = buildSceneAndAnimationsFromRawWizard(gltf, bin);

  const clips = createFirstPersonRightArmClips(gltfStub.animations);
  const idle = clips.find((c) => c.name === 'Idle_Weapon');
  const spell1 = clips.find((c) => c.name === 'Spell1');
  const spell2 = clips.find((c) => c.name === 'Spell2');
  const attack = clips.find((c) => c.name === 'Staff_Attack');

  assert.ok(idle && spell1 && spell2 && attack, 'expected Wizard clips are retained');

  for (const clip of [idle, spell1, spell2, attack]) {
    for (const track of clip.tracks) {
      const bone = normalizeWizardNodeName(track.name.slice(0, track.name.lastIndexOf('.')));
      assert.ok(
        ['fistr', 'fist1r', 'fist2r', 'thumb1r', 'thumb2r'].includes(bone),
        `${clip.name} only animates wrist/fingers (${bone}), keeping UpperArm.R/LowerArm.R locked to anchor`
      );
    }
  }
});

test('WizardViewmodelController starts above the HUD spell dock without downward jump across all 4 viewports', () => {
  const { gltf, bin } = loadRawWizardGltf();
  const { scene, gltfStub, skinnedMesh, staffMesh } = buildSceneAndAnimationsFromRawWizard(gltf, bin);

  const controller = new WizardViewmodelController(scene, gltfStub);
  controller.setFirstPersonMode(true);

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

  const idleState = {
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
  };

  const fistWorld = new THREE.Vector3();
  const tipWorld = new THREE.Vector3();
  const staffVert = new THREE.Vector3();
  const GAME_FOV = 58;

  for (const [width, height] of targetResolutions) {
    controller.setViewport(width, height, GAME_FOV);
    controller.setFirstPersonMode(true);

    const camera = new THREE.PerspectiveCamera(GAME_FOV, width / height, 0.1, 180);
    camera.position.set(0, 1.56, 0);
    camera.add(controller.fpViewmodelRoot);
    camera.updateMatrixWorld(true);
    controller.fpViewmodelRoot.updateMatrixWorld(true);

    const dockBounds = computeSpellDockNdcBounds(width, height);
    const staffPosAttr = staffMesh.geometry.getAttribute('position');

    const checkCurrentPose = (stepLabel: string) => {
      camera.updateMatrixWorld(true);
      controller.fpViewmodelRoot.updateMatrixWorld(true);
      fistBone.getWorldPosition(fistWorld);
      controller.getStaffTipWorldPosition(tipWorld);

      const fistCam = fistWorld.clone().applyMatrix4(camera.matrixWorldInverse);
      const tipCam = tipWorld.clone().applyMatrix4(camera.matrixWorldInverse);
      assert.ok(fistCam.z < -0.15, `${width}x${height} ${stepLabel}: fist in front of near=0.1`);
      assert.ok(tipCam.z < -0.15, `${width}x${height} ${stepLabel}: tip in front of near=0.1`);

      const fistNdc = fistWorld.clone().project(camera);
      const tipNdc = tipWorld.clone().project(camera);

      assert.ok(
        fistNdc.x >= 0.35 && fistNdc.x <= 0.85,
        `${width}x${height} ${stepLabel}: fist NDC X (${fistNdc.x.toFixed(3)}) in right safe region`
      );
      assert.ok(
        fistNdc.y > dockBounds.topY + 0.08 && fistNdc.y <= -0.15,
        `${width}x${height} ${stepLabel}: fist NDC Y (${fistNdc.y.toFixed(3)}) stays cleanly above spell dock top (${dockBounds.topY.toFixed(3)})`
      );
      assert.ok(
        Math.hypot(tipNdc.x, tipNdc.y) >= 0.25,
        `${width}x${height} ${stepLabel}: staff tip (${tipNdc.x.toFixed(3)}, ${tipNdc.y.toFixed(3)}) never obstructs crosshair`
      );

      // Verify EVERY vertex of the staff geometry avoids the `#spell-hotbar` rectangle & stays above dock
      let staffMinY = Infinity;
      for (let i = 0; i < staffPosAttr.count; i++) {
        staffVert.fromBufferAttribute(staffPosAttr, i).applyMatrix4(staffMesh.matrixWorld);
        const vertCam = staffVert.clone().applyMatrix4(camera.matrixWorldInverse);
        assert.ok(vertCam.z < -0.12, `${width}x${height} ${stepLabel}: staff vertex not clipped by near plane`);
        const vertNdc = staffVert.clone().project(camera);
        staffMinY = Math.min(staffMinY, vertNdc.y);

        const insideSpellDock =
          vertNdc.x >= dockBounds.minX - 0.02 &&
          vertNdc.x <= dockBounds.maxX + 0.02 &&
          vertNdc.y <= dockBounds.topY + 0.02;
        assert.ok(
          !insideSpellDock,
          `${width}x${height} ${stepLabel}: staff vertex (${vertNdc.x.toFixed(3)}, ${vertNdc.y.toFixed(3)}) must not intersect spell dock`
        );
      }

      assert.ok(
        staffMinY >= dockBounds.topY - 0.01,
        `${width}x${height} ${stepLabel}: lowest staff pommel (${staffMinY.toFixed(3)}) remains above/clear of spell dock (${dockBounds.topY.toFixed(3)})`
      );

      return { fistNdc: fistNdc.clone(), tipNdc: tipNdc.clone() };
    };

    const initialPose = checkCurrentPose('initial_load');

    // Simulate entering FP after 24.5s on Title Screen and running full 3s Idle_Weapon cycle
    for (let f = 1; f <= 180; f++) {
      controller.update(24.5 + f * 0.016, 0.016, idleState);
      if (f === 1) {
        const frame1Pose = checkCurrentPose('frame_1');
        assert.ok(
          Math.abs(frame1Pose.fistNdc.y - initialPose.fistNdc.y) < 0.005,
          `${width}x${height}: zero sudden downward drop on frame 1`
        );
      } else if (f === 60 || f === 120 || f === 180) {
        const laterPose = checkCurrentPose(`frame_${f}`);
        assert.ok(
          Math.abs(laterPose.fistNdc.y - initialPose.fistNdc.y) < 0.02,
          `${width}x${height} frame_${f}: idle loop stays anchored without drooping (${laterPose.fistNdc.y.toFixed(3)} vs ${initialPose.fistNdc.y.toFixed(3)})`
        );
      }
    }

    // Verify F5 toggle after recoil resets cleanly to the identical initial rest pose
    controller.triggerCastRecoil('lightning');
    for (let f = 0; f < 4; f++) {
      controller.update(28.0 + f * 0.016, 0.016, idleState);
    }
    controller.setFirstPersonMode(false);
    controller.setFirstPersonMode(true);
    const reenteredPose = checkCurrentPose('after_f5_toggle');
    assert.ok(
      Math.hypot(
        reenteredPose.fistNdc.x - initialPose.fistNdc.x,
        reenteredPose.fistNdc.y - initialPose.fistNdc.y
      ) < 0.003,
      `${width}x${height}: returning from third-person via F5 restores exact initial wand pose`
    );

    camera.remove(controller.fpViewmodelRoot);
  }

  controller.dispose();
});

test('WizardViewmodelController seats handle in palm and keeps crystal pointed forward across states', () => {
  const { gltf, bin } = loadRawWizardGltf();
  const { scene, gltfStub, skinnedMesh, staffMesh } = buildSceneAndAnimationsFromRawWizard(gltf, bin);

  const controller = new WizardViewmodelController(scene, gltfStub);
  controller.setViewport(1280, 720, 58);
  controller.setFirstPersonMode(true);

  const camera = new THREE.PerspectiveCamera(58, 1280 / 720, 0.1, 180);
  camera.add(controller.fpViewmodelRoot);
  camera.updateMatrixWorld(true);

  const findBone = (n: string) =>
    skinnedMesh.skeleton.bones.find((b) => normalizeWizardNodeName(b.name) === n);
  const fist = findBone('fistr')!;
  const fist1 = findBone('fist1r')!;
  const thumb2 = findBone('thumb2r')!;

  const palmW = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const handleW = new THREE.Vector3();
  const tipW = new THREE.Vector3();
  const staffDirCam = new THREE.Vector3();
  const staffUpCam = new THREE.Vector3();
  const camForward = new THREE.Vector3(0, 0, -1);

  const checkGripAndCrystal = (label: string) => {
    camera.updateMatrixWorld(true);
    controller.fpViewmodelRoot.updateMatrixWorld(true);

    fist.getWorldPosition(palmW);
    fist1.getWorldPosition(tmp);
    palmW.lerp(tmp, 0.52);
    thumb2.getWorldPosition(tmp);
    palmW.lerp(tmp, 0.22);

    handleW.set(0, 0, 0).applyMatrix4(staffMesh.matrixWorld);
    assert.ok(
      handleW.distanceTo(palmW) < 0.015,
      `${label}: staff handle sits inside palm centroid (${handleW.distanceTo(palmW).toFixed(4)}m)`
    );

    assert.ok(
      Math.abs(staffMesh.scale.x - staffMesh.scale.y) < 1e-4 &&
        Math.abs(staffMesh.scale.y - staffMesh.scale.z) < 1e-4,
      `${label}: staff crystal uses uniform scaling (no squashing)`
    );

    controller.getStaffTipWorldPosition(tipW);
    const tipCam = tipW.clone().applyMatrix4(camera.matrixWorldInverse);
    const handleCam = handleW.clone().applyMatrix4(camera.matrixWorldInverse);
    staffDirCam.subVectors(tipCam, handleCam).normalize();
    const forwardDot = staffDirCam.dot(camForward);
    assert.ok(
      forwardDot > 0.88,
      `${label}: crystal points clearly forward toward cast direction (dot=${forwardDot.toFixed(3)})`
    );
    assert.ok(
      tipCam.z < handleCam.z - 0.15,
      `${label}: crystal finial extends cleanly ahead of grip (tipZ=${tipCam.z.toFixed(3)}, handleZ=${handleCam.z.toFixed(3)})`
    );

    // Verify staff up vector remains generally upright (no sideways/upside-down twist)
    staffUpCam.set(0, 1, 0).transformDirection(staffMesh.matrixWorld).transformDirection(camera.matrixWorldInverse);
    assert.ok(
      staffUpCam.y > 0.7,
      `${label}: staff orientation remains upright without roll twist (upY=${staffUpCam.y.toFixed(3)})`
    );
  };

  checkGripAndCrystal('idle');

  const states = [
    { label: 'walk', state: { speedRatio: 0.75, airborne: false, spellCharging: false, spellChargeRatio: 0, lightningCharging: false, lightningChargeRatio: 0, runeDrawing: false, dashActive: false, dashProgress: 0, dashLocalRight: 0 } },
    { label: 'run', state: { speedRatio: 1.35, airborne: false, spellCharging: false, spellChargeRatio: 0, lightningCharging: false, lightningChargeRatio: 0, runeDrawing: false, dashActive: false, dashProgress: 0, dashLocalRight: 0 } },
    { label: 'fireball_charge', state: { speedRatio: 0.2, airborne: false, spellCharging: true, spellChargeRatio: 0.85, lightningCharging: false, lightningChargeRatio: 0, runeDrawing: false, dashActive: false, dashProgress: 0, dashLocalRight: 0 } },
    { label: 'lightning_charge', state: { speedRatio: 0, airborne: false, spellCharging: false, spellChargeRatio: 0, lightningCharging: true, lightningChargeRatio: 0.9, runeDrawing: false, dashActive: false, dashProgress: 0, dashLocalRight: 0 } },
  ];

  for (const { label, state } of states) {
    for (let f = 0; f < 20; f++) {
      controller.update(f * 0.016, 0.016, state);
    }
    checkGripAndCrystal(label);
  }

  controller.triggerCastRecoil('fireball');
  for (let f = 0; f < 6; f++) {
    controller.update(1.0 + f * 0.016, 0.016, states[0].state);
  }
  checkGripAndCrystal('recoil');

  camera.remove(controller.fpViewmodelRoot);
  controller.dispose();
});


