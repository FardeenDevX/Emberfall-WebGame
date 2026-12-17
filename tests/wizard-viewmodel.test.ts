import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  calculateWizardViewmodelLayout,
  extractWizardRightArmGeometry,
  selectWizardViewmodelClip,
  WizardFirstPersonViewmodel,
  type WizardViewmodelState,
} from '../src/game/WizardViewmodel';

const idleState = (): WizardViewmodelState => ({
  speedRatio: 0,
  airborne: false,
  spellCharging: false,
  spellChargeRatio: 0,
  lightningCharging: false,
  lightningChargeRatio: 0,
  runeDrawing: false,
  dashActive: false,
  dashProgress: 0,
  dashLocalForward: 1,
  dashLocalRight: 0,
});

function createViewmodelFixture() {
  const scene = new THREE.Group();
  const bones = [
    new THREE.Bone(),
    new THREE.Bone(),
    new THREE.Bone(),
    new THREE.Bone(),
    new THREE.Bone(),
    new THREE.Bone(),
  ];
  bones[0].name = 'Root';
  bones[1].name = 'Shoulder.R';
  bones[2].name = 'UpperArm.R';
  bones[3].name = 'LowerArm.R';
  bones[4].name = 'Fist.R';
  bones[5].name = 'Weapon.R';
  bones[0].add(bones[1]);
  bones[1].add(bones[2]);
  bones[2].add(bones[3]);
  bones[3].add(bones[4]);
  bones[4].add(bones[5]);
  scene.add(bones[0]);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-1, 1, 0, -0.8, 1, 0, -0.9, 1.2, 0, 0, 0.5, 0, 0.2, 0.5, 0, 0.1, 0.7, 0],
      3
    )
  );
  geometry.setAttribute(
    'skinIndex',
    new THREE.Uint16BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4)
  );
  geometry.setAttribute(
    'skinWeight',
    new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4)
  );
  geometry.setIndex([0, 1, 2, 3, 4, 5]);
  const armMesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  armMesh.name = 'Wizard.001';
  scene.add(armMesh);
  scene.updateMatrixWorld(true);
  armMesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());

  const shoulderPad = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  shoulderPad.name = 'ShoulderPad.R';
  bones[2].add(shoulderPad);
  const staff = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.04, 0.8),
    new THREE.MeshStandardMaterial()
  );
  staff.name = 'Wizard_Staff';
  bones[5].add(staff);
  const face = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial());
  face.name = 'Face';
  scene.add(face);

  const animationNames = [
    'Idle_Weapon',
    'Walk',
    'Run_Weapon',
    'Spell1',
    'Spell2',
    'Staff_Attack',
  ];
  const animations = animationNames.map(
    (name) =>
      new THREE.AnimationClip(name, 0.4, [
        new THREE.QuaternionKeyframeTrack(
          'UpperArm.R.quaternion',
          [0, 0.4],
          [0, 0, 0, 1, 0, 0.15, 0, 0.989]
        ),
      ])
  );
  return { scene, animations };
}

test('right-arm extraction keeps weighted arm triangles and preserves skin attributes', () => {
  const { scene } = createViewmodelFixture();
  const mesh = scene.getObjectByName('Wizard.001') as THREE.SkinnedMesh;
  const extracted = extractWizardRightArmGeometry(mesh.geometry, mesh.skeleton.bones);

  assert.equal(extracted.getIndex()?.count, 3);
  assert.equal(extracted.getAttribute('skinIndex').count, mesh.geometry.getAttribute('skinIndex').count);
  assert.equal(extracted.getAttribute('skinWeight').count, mesh.geometry.getAttribute('skinWeight').count);
  assert.deepEqual(
    Array.from(extracted.getAttribute('skinIndex').array),
    Array.from(mesh.geometry.getAttribute('skinIndex').array)
  );
  assert.deepEqual(
    Array.from(extracted.getAttribute('skinWeight').array),
    Array.from(mesh.geometry.getAttribute('skinWeight').array)
  );
  assert.equal(mesh.geometry.getIndex()?.count, 6, 'source geometry remains unchanged');
  extracted.dispose();
});

test('viewmodel omits the detached shoulder pad and keeps the staff on the cloned hand rig', () => {
  const { scene, animations } = createViewmodelFixture();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 180);
  let releaseCount = 0;
  const viewmodel = new WizardFirstPersonViewmodel(scene, animations, () => {
    releaseCount += 1;
  });
  camera.add(viewmodel.root);

  const visibleMeshes: string[] = [];
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) visibleMeshes.push(object.name);
  });
  assert.deepEqual(visibleMeshes.sort(), ['Wizard.001', 'Wizard_Staff']);
  assert.equal(scene.getObjectByName('ShoulderPad.R'), undefined);
  assert.equal(viewmodel.staffMesh.parent?.name, 'Weapon.R');
  assert.equal(viewmodel.root.visible, false);

  for (let i = 0; i < 5; i += 1) {
    viewmodel.setVisible(true);
    viewmodel.setVisible(false);
  }
  assert.equal(camera.children.filter((child) => child === viewmodel.root).length, 1);
  assert.equal(viewmodel.root.visible, false);

  let geometryDisposeCount = 0;
  viewmodel.armMesh.geometry.addEventListener('dispose', () => {
    geometryDisposeCount += 1;
  });
  viewmodel.dispose();
  viewmodel.dispose();
  assert.equal(viewmodel.root.parent, null);
  assert.equal(geometryDisposeCount, 1);
  assert.equal(releaseCount, 1);
});

test('viewmodel animation transitions cover locomotion, charging, release, cancellation and recovery', () => {
  const { scene, animations } = createViewmodelFixture();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 180);
  const viewmodel = new WizardFirstPersonViewmodel(scene, animations, () => {});
  camera.add(viewmodel.root);
  const state = idleState();

  viewmodel.update(0, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Idle_Weapon');
  state.speedRatio = 1;
  viewmodel.update(0.1, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Walk');
  state.speedRatio = 1.5;
  viewmodel.update(0.2, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Run_Weapon');

  state.speedRatio = 0;
  state.spellCharging = true;
  state.spellChargeRatio = 0.6;
  viewmodel.update(0.3, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Spell1');
  state.spellCharging = false;
  state.spellChargeRatio = 0;
  viewmodel.update(0.4, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Idle_Weapon', 'cancelled charge returns to idle');

  state.lightningCharging = true;
  state.lightningChargeRatio = 0.4;
  viewmodel.update(0.5, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Spell2');
  state.lightningCharging = false;
  state.lightningChargeRatio = 0;
  viewmodel.update(0.6, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Idle_Weapon', 'cancelled Stormcall returns to idle');

  state.runeDrawing = true;
  viewmodel.update(0.7, 0.016, state);
  assert.equal(viewmodel.currentClipName, 'Idle_Weapon');
  state.runeDrawing = false;
  viewmodel.triggerCastRecoil('rune');
  assert.equal(viewmodel.currentClipName, 'Staff_Attack');
  viewmodel.update(0.8, 0.2, state);
  viewmodel.update(1.0, 0.2, state);
  assert.equal(viewmodel.currentClipName, 'Idle_Weapon', 'release animation recovers to locomotion');
  viewmodel.dispose();
});

test('viewmodel clip selection distinguishes charge, rune, dash locomotion and release', () => {
  const clips = new Set(['Idle_Weapon', 'Walk', 'Run_Weapon', 'Spell1', 'Spell2', 'Staff_Attack']);
  const state = idleState();
  assert.equal(selectWizardViewmodelClip(clips, state, false), 'Idle_Weapon');

  state.speedRatio = 1.5;
  assert.equal(selectWizardViewmodelClip(clips, state, false), 'Run_Weapon');
  state.dashActive = true;
  assert.equal(selectWizardViewmodelClip(clips, state, false), 'Run_Weapon');
  state.lightningCharging = true;
  assert.equal(selectWizardViewmodelClip(clips, state, false), 'Spell2');
  state.spellCharging = true;
  assert.equal(selectWizardViewmodelClip(clips, state, false), 'Spell2');
  assert.equal(selectWizardViewmodelClip(clips, state, true), 'Staff_Attack');
});

test('camera-space layout stays within safe near-plane distance at supported viewports', () => {
  const viewports = [
    [854, 480],
    [1024, 600],
    [1366, 768],
    [1920, 1080],
  ];
  const normalizedAnchors = viewports.map(([width, height]) => {
    const layout = calculateWizardViewmodelLayout(58, width / height, 0.1);
    const halfHeight = layout.depth * Math.tan(THREE.MathUtils.degToRad(58 * 0.5));
    const halfWidth = halfHeight * (width / height);
    assert.ok(layout.depth > 0.1 + 0.5);
    assert.ok(layout.scale > 0);
    assert.ok(layout.anchorX > 0 && layout.anchorX < halfWidth);
    assert.ok(layout.anchorY > -halfHeight && layout.anchorY < halfHeight);
    return [layout.anchorX / halfWidth, layout.anchorY / halfHeight];
  });
  normalizedAnchors.forEach((anchor) => {
    assert.ok(Math.abs(anchor[0] - 0.2) < 1e-8);
    assert.ok(Math.abs(anchor[1] - 0.14) < 1e-8);
  });
});

test('viewmodel staff tip follows the camera transform and FOV/aspect updates', () => {
  const { scene, animations } = createViewmodelFixture();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 180);
  const viewmodel = new WizardFirstPersonViewmodel(scene, animations, () => {});
  camera.add(viewmodel.root);
  viewmodel.setVisible(true);
  viewmodel.update(0, 0.016, idleState());
  camera.updateMatrixWorld(true);

  const before = viewmodel.getStaffTipWorldPosition(new THREE.Vector3());
  camera.position.set(1, 2, 3);
  camera.updateMatrixWorld(true);
  const after = viewmodel.getStaffTipWorldPosition(new THREE.Vector3());
  assert.ok(after.distanceTo(before) > 1, 'tip position follows camera movement');

  camera.aspect = 4 / 3;
  camera.fov = 66;
  camera.updateProjectionMatrix();
  viewmodel.update(0.1, 0.016, idleState());
  assert.ok(Number.isFinite(viewmodel.root.position.x));
  assert.ok(Number.isFinite(viewmodel.root.position.y));
  const synchronizedTip = viewmodel.getStaffTipWorldPosition(new THREE.Vector3());
  assert.ok(Number.isFinite(synchronizedTip.z));
  viewmodel.dispose();
});

test('shoulder anchoring follows the camera and the staff follows its animated hand bone', () => {
  const { scene, animations } = createViewmodelFixture();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 180);
  const viewmodel = new WizardFirstPersonViewmodel(scene, animations, () => {});
  camera.add(viewmodel.root);
  viewmodel.setVisible(true);

  const shoulderBone = scene.getObjectByName('Shoulder.R');
  assert.ok(shoulderBone instanceof THREE.Bone);
  const layout = calculateWizardViewmodelLayout(camera.fov, camera.aspect, camera.near);
  viewmodel.update(0, 0, idleState());
  camera.updateMatrixWorld(true);
  const shoulderPosition = shoulderBone.getWorldPosition(new THREE.Vector3());
  camera.worldToLocal(shoulderPosition);
  assert.ok(Math.abs(shoulderPosition.x - layout.anchorX) < 1e-6);
  assert.ok(Math.abs(shoulderPosition.y - layout.anchorY) < 1e-6);
  assert.ok(Math.abs(shoulderPosition.z + layout.depth) < 1e-6);

  const state = idleState();
  const weaponBone = viewmodel.staffMesh.parent;
  const upperArmBone = scene.getObjectByName('UpperArm.R');
  assert.ok(upperArmBone instanceof THREE.Bone);
  const staffLocalRotation = viewmodel.staffMesh.quaternion.clone();
  const upperArmRotationBefore = upperArmBone.quaternion.clone();
  const tipBeforeAnimation = viewmodel.getStaffTipWorldPosition(new THREE.Vector3());
  assert.equal(weaponBone?.name, 'Weapon.R');
  state.speedRatio = 1.5;
  for (let frame = 0; frame < 20; frame += 1) {
    viewmodel.update(frame / 60, 1 / 60, state);
  }
  assert.equal(viewmodel.staffMesh.parent, weaponBone);
  assert.ok(viewmodel.staffMesh.quaternion.equals(staffLocalRotation));
  assert.ok(upperArmBone.quaternion.angleTo(upperArmRotationBefore) > 0.01);
  const tipAfterAnimation = viewmodel.getStaffTipWorldPosition(new THREE.Vector3());
  assert.ok(
    tipAfterAnimation.distanceTo(tipBeforeAnimation) > 0.001,
    'staff tip should follow its animated hand attachment'
  );

  state.speedRatio = 0;
  state.dashActive = true;
  state.dashProgress = 0.5;
  state.dashLocalRight = 1;
  viewmodel.update(0.5, 1 / 60, state);
  const dashPosition = viewmodel.root.position.clone();
  state.dashActive = false;
  state.dashProgress = 0;
  state.dashLocalRight = 0;
  for (let frame = 0; frame < 90; frame += 1) {
    viewmodel.update(0.52 + frame / 60, 1 / 60, state);
  }
  assert.ok(viewmodel.root.position.distanceTo(dashPosition) > 0.01);
  viewmodel.dispose();
});
