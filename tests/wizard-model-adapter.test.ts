import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  createRootMotionFreeWizardClip,
  selectWizardChargeClip,
  selectWizardLocomotionClip,
  selectWizardReleaseClip,
} from '../src/game/WizardModelAdapter';

const wizardClips = new Set([
  'Idle',
  'Idle_Weapon',
  'Walk',
  'Run',
  'Run_Weapon',
  'Spell1',
  'Spell2',
  'Staff_Attack',
  'Roll',
]);

test('copied Wizard glTF contains the expected skin, wand attachment, clips and embedded assets', () => {
  const model = JSON.parse(
    readFileSync(new URL('../public/assets/characters/wizard/Wizard.gltf', import.meta.url), 'utf8')
  ) as {
    asset: { version: string };
    animations: Array<{ name: string }>;
    buffers: Array<{ uri?: string }>;
    images: Array<{ bufferView?: number; uri?: string }>;
    materials: Array<{ name: string }>;
    nodes: Array<{ children?: number[]; name?: string }>;
    skins: Array<{ joints: number[] }>;
  };
  const jointNames = model.skins[0].joints.map((index) => model.nodes[index].name);
  const weaponNode = model.nodes.findIndex((node) => node.name === 'Weapon.R');
  const staffNode = model.nodes.findIndex((node) => node.name === 'Wizard_Staff');
  const parentOfStaff = model.nodes.findIndex((node) => node.children?.includes(staffNode));
  const clipNames = new Set(model.animations.map((animation) => animation.name));

  assert.equal(model.asset.version, '2.0');
  assert.equal(jointNames.length, 32);
  assert.ok(jointNames.includes('Weapon.R'));
  assert.equal(parentOfStaff, weaponNode);
  assert.deepEqual(
    ['Idle_Weapon', 'Walk', 'Run_Weapon', 'Spell1', 'Spell2', 'Staff_Attack'].filter((name) =>
      clipNames.has(name)
    ),
    ['Idle_Weapon', 'Walk', 'Run_Weapon', 'Spell1', 'Spell2', 'Staff_Attack']
  );
  assert.ok(!clipNames.has('Jump'));
  assert.ok(model.materials.some((material) => material.name === 'Wizard_Staff_Texture'));
  assert.ok(model.buffers.every((buffer) => buffer.uri?.startsWith('data:')));
  assert.ok(model.images.every((image) => image.bufferView !== undefined && image.uri === undefined));
});

test('wizard locomotion maps grounded and airborne movement without inventing a jump clip', () => {
  assert.equal(selectWizardLocomotionClip(wizardClips, 0, false), 'Idle_Weapon');
  assert.equal(selectWizardLocomotionClip(wizardClips, 1, false), 'Walk');
  assert.equal(selectWizardLocomotionClip(wizardClips, 1.5, false), 'Run_Weapon');
  assert.equal(selectWizardLocomotionClip(wizardClips, 0, true), 'Idle_Weapon');
  assert.equal(selectWizardLocomotionClip(wizardClips, 1.5, true), 'Run_Weapon');
  assert.equal(selectWizardLocomotionClip(new Set([...wizardClips, 'Jump']), 0, true), 'Jump');
});

test('wizard charge and release states use verified staff/spell clips with fallbacks', () => {
  assert.equal(selectWizardChargeClip(wizardClips, false), 'Spell1');
  assert.equal(selectWizardChargeClip(wizardClips, true), 'Spell2');
  assert.equal(selectWizardReleaseClip(wizardClips), 'Staff_Attack');
  assert.equal(selectWizardChargeClip(new Set(['Idle_Weapon']), true), 'Idle_Weapon');
});

test('wizard animation clips omit root motion while preserving skeletal pose tracks', () => {
  const clip = new THREE.AnimationClip('Walk', 1, [
    new THREE.VectorKeyframeTrack('Root.position', [0, 1], [0, 0, 0, 1, 0, 0]),
    new THREE.QuaternionKeyframeTrack(
      'Root.quaternion',
      [0, 1],
      [0, 0, 0, 1, 0, 0.1, 0, 0.99]
    ),
    new THREE.VectorKeyframeTrack('Root.scale', [0, 1], [1, 1, 1, 1, 1, 1]),
    new THREE.QuaternionKeyframeTrack(
      'Torso.quaternion',
      [0, 1],
      [0, 0, 0, 1, 0.1, 0, 0, 0.99]
    ),
  ]);

  const adapted = createRootMotionFreeWizardClip(clip);
  assert.deepEqual(adapted.tracks.map((track) => track.name), [
    'Root.scale',
    'Torso.quaternion',
  ]);
  assert.equal(clip.tracks.length, 4, 'the source clip remains unchanged');
});
