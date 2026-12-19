import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = {
    devicePixelRatio: 1,
    performance: globalThis.performance,
  };
}
if (typeof (globalThis as Record<string, unknown>).document === 'undefined') {
  const stubGradient = { addColorStop: () => {} };
  const stubCtx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return () => stubGradient;
        }
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 128,
      height: 128,
      getContext: () => stubCtx,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
}

import { GAME_CONFIG } from '../src/game/GameConfig';
import {
  HOUSE_BLUEPRINTS,
  LANDMARK_PLACEMENTS,
  WORLD_LAYOUT,
  getWorldZoneName,
} from '../src/game/VillageLayout';
import { groundHeightAt } from '../src/game/VillageWorld';
import {
  ExplosionSystem,
  computeBlastImpulse,
  computeExplosionFalloff,
  estimateObstructionFactor,
} from '../src/game/ExplosionSystem';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { DebrisManager } from '../src/game/DebrisManager';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { buildMedievalHouses } from '../src/game/VillageBuildings';
import { InteractivePropsSystem } from '../src/game/InteractiveProps';
import {
  createRootMotionFreeWizardClip,
  resolveWizardAnimState,
  selectWizardStateClip,
} from '../src/game/WizardModelAdapter';
import type { VillageTextureSet } from '../src/game/VillageTextures';

function dummyTextures(): VillageTextureSet {
  const mk = () => new THREE.Texture() as unknown as THREE.CanvasTexture;
  return {
    skyMap: mk(),
    groundMap: mk(),
    groundRoughness: mk(),
    plasterMap: mk(),
    stoneMap: mk(),
    stoneBump: mk(),
    woodMap: mk(),
    woodBump: mk(),
    roofRedMap: mk(),
    roofSlateMap: mk(),
    roofBump: mk(),
    dispose: () => {},
  };
}

test('K3.5 expanded world achieves >= 2x playable area, flat plateau, spacious non-overlapping districts, and NPC spawn disabled by default', () => {
  // Original K2/K3 playable area was +/-56m (112x112 = 12,544 m^2)
  const originalArea = 112 * 112;
  const expandedSide = WORLD_LAYOUT.playableHalfBound * 2;
  const expandedArea = expandedSide * expandedSide;
  assert.ok(
    expandedArea >= originalArea * 2.0,
    `Expanded playable area (${expandedArea} m^2) must be >= 2x original (${originalArea} m^2)`
  );
  assert.equal(GAME_CONFIG.world.playableHalfBound, WORLD_LAYOUT.playableHalfBound);

  // NPC spawning switch is preserved & disabled by default
  assert.equal(GAME_CONFIG.npc.spawnEnabled, false, 'NPC spawning must default to false');

  // Ground plateau is perfectly flat inside flatPlateauRadius and gently rises outside
  assert.equal(groundHeightAt(0, 0), 0);
  assert.equal(groundHeightAt(WORLD_LAYOUT.flatPlateauRadius - 1, 0), 0);
  assert.ok(
    groundHeightAt(WORLD_LAYOUT.flatPlateauRadius + 24, 0) > 0.5,
    'Outer countryside rises gently outside the flat plateau'
  );

  // All 6 houses + 5 landmarks maintain generous spacing & zero footprint overlap
  const allStructures = [
    ...HOUSE_BLUEPRINTS.map((h) => ({ id: h.id, x: h.x, z: h.z, r: h.keepoutRadius })),
    ...LANDMARK_PLACEMENTS.map((l) => ({ id: l.id, x: l.x, z: l.z, r: l.keepoutRadius })),
  ];
  for (let i = 0; i < allStructures.length; i++) {
    for (let j = i + 1; j < allStructures.length; j++) {
      const a = allStructures[i];
      const b = allStructures[j];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(
        dist >= 14,
        `Structures ${a.id} and ${b.id} must be spaced >= 14m apart (got ${dist.toFixed(2)}m)`
      );
      assert.ok(
        dist >= a.r + b.r - 0.5,
        `Structures ${a.id} and ${b.id} footprints must not overlap (dist=${dist.toFixed(2)}m, sumR=${(a.r + b.r).toFixed(2)}m)`
      );
    }
  }

  // All 6 districts are reachable via getWorldZoneName
  const zones = new Set([
    getWorldZoneName(0, 0),
    getWorldZoneName(-28, 22),
    getWorldZoneName(28, -22),
    getWorldZoneName(46, 28),
    getWorldZoneName(0, -56),
    getWorldZoneName(-10, 32),
  ]);
  assert.ok(zones.has('Village Plaza'));
  assert.ok(zones.has('Residential District'));
  assert.ok(zones.has('Industrial District'));
  assert.ok(zones.has('Stable & Farmland'));
  assert.ok(zones.has('Forest Outskirts'));
  assert.ok(zones.has('Open Countryside'));
});

test('K4 explosion math enforces monotonic distance falloff, radial impulses, and LOS obstruction attenuation', () => {
  assert.equal(computeExplosionFalloff(0, 8), 1);
  assert.equal(computeExplosionFalloff(8, 8), 0);
  assert.equal(computeExplosionFalloff(12, 8), 0);
  const near = computeExplosionFalloff(1.5, 8);
  const mid = computeExplosionFalloff(4.0, 8);
  const far = computeExplosionFalloff(7.0, 8);
  assert.ok(near > mid && mid > far && far > 0);

  const openImp = computeBlastImpulse({ x: 0, y: 0, z: 0 }, { x: 2, y: 0.5, z: 0 }, 8, 12, 1.0);
  const blockedImp = computeBlastImpulse({ x: 0, y: 0, z: 0 }, { x: 2, y: 0.5, z: 0 }, 8, 12, 0.45);
  assert.ok(openImp.x > 0 && openImp.y > 0);
  assert.ok(blockedImp.x < openImp.x, 'Obstruction attenuates radial blast impulse');
  assert.equal(estimateObstructionFactor(false, undefined, 5), 1.0);
  assert.ok(estimateObstructionFactor(true, 2.0, 5.0) < 0.6);
});

test('K4 ExplosionSystem drives radial building damage, floorboard isolation, dynamic prop impulses, bounded keg chain reactions, and debris caps', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const explosions = new ExplosionSystem(scene, physics, debris, audio, null);

  const parent = new THREE.Group();
  scene.add(parent);
  const tracked: Array<{ dispose: () => void }> = [];
  const buildings = buildMedievalHouses(parent, dummyTextures(), physics, true, (i) => {
    tracked.push(i);
    return i;
  });

  // Mount two adjacent explosive kegs plus a third far away
  const props = new InteractivePropsSystem(physics, true, [
    { id: 'keg-a', label: 'Powder Keg', kind: 'barrel', x: 0.5, z: 0, rotY: 0, explosive: true },
    { id: 'keg-b', label: 'Powder Keg', kind: 'barrel', x: 2.2, z: 0, rotY: 0, explosive: true },
    { id: 'crate-a', label: 'Crate', kind: 'crate', x: -1.8, z: 0.4, rotY: 0 },
  ]);
  scene.add(props.group);

  let playerHitCount = 0;
  let lastPlayerHitStrength = 0;
  const ctx = {
    buildings,
    interactiveProps: props,
    playerPosition: new THREE.Vector3(0, 0.9, 3.0),
    onPlayerBlastImpulse: (strength: number) => {
      playerHitCount += 1;
      lastPlayerHitStrength = strength;
    },
  };

  // Trigger a blast near keg-a -> should push crate, queue keg-a & keg-b chain reactions, and notify close player hit reaction
  const res = explosions.triggerExplosion(
    {
      origin: new THREE.Vector3(0, 0.6, 0),
      radius: 6.5,
      maxDamage: 50,
      impulseForce: 14,
      powerScale: 1.4,
      spawnDebrisChunks: 5,
      source: 'fireball',
    },
    ctx
  );

  assert.ok(res.dynamicPropsPushed >= 1, 'Blast pushes nearby dynamic props');
  assert.ok(res.chainExplosionsTriggered >= 1, 'Nearby explosive powder keg queues chain reaction');
  assert.ok(res.chunksSpawned > 0 && res.chunksSpawned <= GAME_CONFIG.explosion.maxChunksPerBlast);
  assert.ok(playerHitCount === 1 && lastPlayerHitStrength > 0.2, 'Close blast triggers player hit reaction');
  assert.ok(
    debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris,
    'Debris count stays strictly bounded'
  );

  // Step simulation so queued keg chain reactions fire cleanly and boundedly
  for (let i = 0; i < 40; i++) {
    physics.world.step();
    explosions.update(0.03, ctx);
    props.update(0.03, new THREE.Vector3(30, 0, 30), 0);
  }
  assert.equal(explosions.pendingChainCount, 0, 'Queued chain explosions resolve completely');

  // Verify floorboard isolation: an explosion explicitly targeting a floorboard must NOT damage its parent building
  const targetHouse = buildings[0];
  const initialHouseHp = targetHouse.health;
  const plank = targetHouse.floorboards[0];
  const plankPos = plank.mesh.getWorldPosition(new THREE.Vector3());
  explosions.triggerExplosion(
    {
      origin: plankPos,
      radius: 4.5,
      maxDamage: 40,
      allowChainReaction: false,
      directTag: {
        kind: 'floorboard',
        buildingId: targetHouse.id,
        plankId: plank.id,
        surfaceMaterial: 'wood',
      },
      source: 'rune',
    },
    ctx
  );
  assert.equal(
    targetHouse.health,
    initialHouseHp,
    'Explosion directly targeting a floorboard preserves building health isolation'
  );

  explosions.dispose();
  props.dispose();
  debris.dispose();
  audio.dispose();
  tracked.forEach((d) => d.dispose());
  physics.dispose();
});

test('K5 Wizard animation state machine resolves deterministic priorities, native clip selections, and strips root motion', () => {
  const clips = new Set([
    'Idle',
    'Idle_Weapon',
    'Idle_Attacking',
    'Walk',
    'Run',
    'Run_Weapon',
    'Roll',
    'Spell1',
    'Spell2',
    'Staff_Attack',
    'RecieveHit',
    'RecieveHit_2',
  ]);

  const base = {
    speedRatio: 0,
    airborne: false,
    spellCharging: false,
    lightningCharging: false,
    runeDrawing: false,
    dashActive: false,
    recoilRemaining: 0,
    hitReactRemaining: 0,
    spellReadyTimer: 0,
  };

  assert.equal(resolveWizardAnimState(base), 'idle');
  assert.equal(resolveWizardAnimState({ ...base, spellReadyTimer: 1.5 }), 'spell_ready');
  assert.equal(resolveWizardAnimState({ ...base, speedRatio: 0.6 }), 'walk');
  assert.equal(resolveWizardAnimState({ ...base, speedRatio: 1.0 }), 'run');
  assert.equal(resolveWizardAnimState({ ...base, speedRatio: 1.5 }), 'sprint');
  assert.equal(resolveWizardAnimState({ ...base, dashActive: true, speedRatio: 1.5 }), 'dash');
  assert.equal(resolveWizardAnimState({ ...base, spellCharging: true }), 'charge_fire');
  assert.equal(resolveWizardAnimState({ ...base, lightningCharging: true }), 'charge_storm');
  assert.equal(resolveWizardAnimState({ ...base, runeDrawing: true }), 'rune_prep');
  assert.equal(resolveWizardAnimState({ ...base, recoilRemaining: 0.2, spellCharging: true }), 'release');
  assert.equal(resolveWizardAnimState({ ...base, hitReactRemaining: 0.3, recoilRemaining: 0.2 }), 'hit_react');

  assert.equal(selectWizardStateClip(clips, 'dash', 1.6, false).clip, 'Roll');
  assert.equal(selectWizardStateClip(clips, 'spell_ready', 0, false).clip, 'Idle_Attacking');
  assert.equal(selectWizardStateClip(clips, 'hit_react', 0, false, 0).clip, 'RecieveHit');
  assert.equal(selectWizardStateClip(clips, 'hit_react', 0, false, 1).clip, 'RecieveHit_2');
  assert.equal(selectWizardStateClip(clips, 'charge_fire', 0, false).clip, 'Spell1');
  assert.equal(selectWizardStateClip(clips, 'charge_storm', 0, false).clip, 'Spell2');
  assert.equal(selectWizardStateClip(clips, 'release', 0, false).clip, 'Staff_Attack');

  // Verify root motion tracks are stripped
  const clip = new THREE.AnimationClip('Roll', 1, [
    new THREE.VectorKeyframeTrack('Root.position', [0, 1], [0, 0, 0, 0, 0, 2]),
    new THREE.QuaternionKeyframeTrack('Root.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    new THREE.QuaternionKeyframeTrack('Torso.quaternion', [0, 1], [0, 0, 0, 1, 0, 0.2, 0, 0.98]),
  ]);
  const clean = createRootMotionFreeWizardClip(clip);
  assert.equal(clean.tracks.length, 1);
  assert.equal(clean.tracks[0].name, 'Torso.quaternion');
});
