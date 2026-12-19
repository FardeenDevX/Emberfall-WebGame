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

import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { buildMedievalHouses, applyBuildingImpact } from '../src/game/VillageBuildings';
import { VillageGatesAndDoors } from '../src/game/VillageGatesAndDoors';
import { VillagerSystem } from '../src/game/VillagerSystem';
import { GuardSystem } from '../src/game/GuardSystem';
import { InteractivePropsSystem, MAX_DYNAMIC_PROPS } from '../src/game/InteractiveProps';
import { DebrisManager } from '../src/game/DebrisManager';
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

test('Interactive doors and village gates enforce apertures, toggle with cooldown, sync Rapier colliders, and clear on Stage 2 collapse', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const tracked: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    tracked.push(item);
    return item;
  };
  const parent = new THREE.Group();
  scene.add(parent);
  const buildings = buildMedievalHouses(parent, dummyTextures(), physics, true, track);
  const portals = new VillageGatesAndDoors(physics, buildings, true);
  scene.add(portals.group);

  const snapshots = portals.getSnapshots();
  const gates = snapshots.filter((p) => p.kind === 'gate');
  const doors = snapshots.filter((p) => p.kind === 'door');
  assert.ok(gates.length >= 3, 'Village mounts multiple interactive gates');
  assert.equal(doors.length, 6, 'All 6 houses mount interactive doors');

  for (const g of gates) {
    assert.ok(g.clearWidth >= 1.5, `${g.label} width ${g.clearWidth}m >= 1.5m`);
    assert.ok(g.clearHeight >= 2.45, `${g.label} height ${g.clearHeight}m >= 2.45m`);
    assert.equal(g.leafCount, 2, `${g.label} is a double-leaf village gate`);
    assert.equal(g.hasEmbeddedModelDoor, false, `${g.label} has no embedded GLB door`);
    assert.equal(g.hasVisualLeaf, true, `${g.label} mounts hinged visual leaves`);
  }
  for (const d of doors) {
    assert.ok(d.clearWidth >= 1.2, `${d.label} width ${d.clearWidth}m >= 1.2m`);
    assert.ok(d.clearHeight >= 2.45, `${d.label} height ${d.clearHeight}m >= 2.45m`);
    assert.equal(d.leafCount, 1, `${d.label} is a single-door entrance`);
    assert.equal(d.hasEmbeddedModelDoor, true, `${d.label} uses embedded GLB door`);
    assert.equal(d.hasVisualLeaf, false, `${d.label} must NOT mount a duplicate procedural door mesh`);
  }
  // Confirm zero duplicate Mesh children sit inside any entrance-* cottage door group
  portals.group.traverse((obj) => {
    if (obj.name.startsWith('entrance-')) {
      assert.equal(obj.children.length, 0, `${obj.name} must not spawn duplicate door meshes over GLB`);
    }
  });

  // Test North Gate starts closed -> blocks capsule -> toggle open -> cooldown rejects rapid spam -> capsule walks through!
  const north = gates.find((g) => g.id === 'gate-north')!;
  assert.equal(north.open, false);
  assert.equal(north.hasBlockingCollider, true);

  const setPlayer = (x: number, y: number, z: number) => {
    (physics as unknown as {
      charBody: { setTranslation: (p: { x: number; y: number; z: number }, w: boolean) => void };
    }).charBody.setTranslation({ x, y, z }, true);
  };

  setPlayer(0, 0.9, -12.3);
  for (let i = 0; i < 45; i++) physics.movePlayer(0, 0, -0.1);
  const blocked = physics.getPlayerFootPosition();
  assert.ok(blocked.z > -14.4, `Closed North Gate must block capsule (z=${blocked.z.toFixed(2)})`);

  // Nearby prompt & E-interaction toggle
  const prompt = portals.getNearestInteractable({ x: 0, y: 0, z: -13.1 });
  assert.ok(prompt?.prompt.includes('[E] Open North Millward Gate'));
  assert.ok(portals.interactNearest({ x: 0, y: 0, z: -13.1 }) !== null);
  assert.equal(portals.interactNearest({ x: 0, y: 0, z: -13.1 }), null, 'Cooldown rejects instant double-toggle');

  for (let i = 0; i < 40; i++) portals.update(0.03);
  const northAfter = portals.getSnapshots().find((p) => p.id === 'gate-north')!;
  assert.equal(northAfter.open, true);
  assert.equal(northAfter.hasBlockingCollider, false);
  assert.ok(northAfter.openProgress > 0.95, 'Hinged gate smoothly swings open');

  setPlayer(0, 0.9, -12.3);
  for (let i = 0; i < 55; i++) physics.movePlayer(0, 0, -0.1);
  const passed = physics.getPlayerFootPosition();
  assert.ok(passed.z < -16.0, `Open North Gate must let capsule walk through (z=${passed.z.toFixed(2)})`);

  // Verify cottage door cleanly disappears and removes collider when house-1 reaches Stage 3 (wall_front detached)
  const h1 = buildings[0];
  const impactPt = h1.center.clone().setY(1.8);
  applyBuildingImpact(buildings, 'house-1', 70, impactPt, physics, debris);
  applyBuildingImpact(buildings, 'house-1', 70, impactPt, physics, debris);
  portals.update(0.03);
  const h1Door = portals.getSnapshots().find((p) => p.id === 'door-house-1')!;
  assert.equal(h1.damageStage, 3, 'house-1 reaches Stage 3 after heavy impacts');
  assert.equal(h1Door.destroyed, true, 'House_1 door removes itself when front wall collapses');
  assert.equal(h1Door.hasBlockingCollider, false, 'Destroyed door leaves no ghost collider');

  portals.dispose();
  debris.dispose();
  tracked.forEach((d) => d.dispose());
  physics.dispose();
});

test('VillagerSystem executes IDLE -> WANDER -> FLEE -> RETURN_TO_IDLE FSM with obstacle avoidance and clean disposal', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const tracked: Array<{ dispose: () => void }> = [];
  const parent = new THREE.Group();
  scene.add(parent);
  const buildings = buildMedievalHouses(parent, dummyTextures(), physics, true, (i) => {
    tracked.push(i);
    return i;
  });
  const portals = new VillageGatesAndDoors(physics, buildings, true);
  const villagers = new VillagerSystem(buildings, portals, () => 0, true);
  scene.add(villagers.group);

  const initial = villagers.getSnapshots();
  assert.equal(initial.length, 6, 'Spawns 6 named villagers');
  assert.ok(initial.some((v) => v.state === 'IDLE'));
  assert.ok(initial.some((v) => v.state === 'WANDER'));

  // Step forward so an IDLE villager transitions into WANDER
  for (let i = 0; i < 160; i++) villagers.update(0.04, i * 0.04);
  const afterWander = villagers.getSnapshots();
  assert.ok(afterWander.some((v) => v.state === 'WANDER'), 'Villagers transition between IDLE and WANDER');

  // Trigger spell hazard right next to Alden
  const aldenPos = afterWander.find((v) => v.name === 'Alden')!.position;
  villagers.notifyHazard(aldenPos, 1.5);
  const fleeing = villagers.getSnapshots().find((v) => v.name === 'Alden')!;
  assert.equal(fleeing.state, 'FLEE', 'Nearby spell hazard makes villager FLEE');

  // Advance past flee cooldown -> should move away from threat and transition to RETURN_TO_IDLE
  for (let i = 0; i < 200; i++) villagers.update(0.04, 10 + i * 0.04);
  const returning = villagers.getSnapshots().find((v) => v.name === 'Alden')!;
  assert.ok(
    returning.state === 'RETURN_TO_IDLE' || returning.state === 'IDLE',
    `Fleeing villager calms down to RETURN_TO_IDLE/IDLE (got ${returning.state})`
  );

  // Confirm villagers never clip inside intact building centers
  for (const v of villagers.getSnapshots()) {
    for (const b of buildings) {
      const dist = Math.hypot(v.position.x - b.center.x, v.position.z - b.center.z);
      assert.ok(dist >= 4.0, `${v.name} avoids clipping into ${b.name} (${dist.toFixed(2)}m)`);
    }
  }

  villagers.dispose();
  assert.equal(villagers.getSnapshots().length, 0);
  portals.dispose();
  tracked.forEach((d) => d.dispose());
  physics.dispose();
});

test('GuardSystem executes PATROL -> INVESTIGATE -> PURSUE escalation and disposes cleanly', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const tracked: Array<{ dispose: () => void }> = [];
  const parent = new THREE.Group();
  scene.add(parent);
  const buildings = buildMedievalHouses(parent, dummyTextures(), physics, true, (i) => {
    tracked.push(i);
    return i;
  });
  const portals = new VillageGatesAndDoors(physics, buildings, true);
  const guards = new GuardSystem(buildings, portals, () => 0, true);
  scene.add(guards.group);

  const initial = guards.getSnapshots();
  assert.equal(initial.length, 3, 'Spawns 3 named guards');
  assert.ok(initial.every((g) => g.state === 'PATROL'));

  const rowanPos = initial[0].position;
  // Minor spell near Rowan triggers INVESTIGATE
  guards.notifySpellImpact({ x: rowanPos.x + 2, y: 0, z: rowanPos.z + 2 }, { x: 0, y: 0, z: 6 }, false, 0);
  assert.equal(guards.getSnapshots()[0].state, 'INVESTIGATE', 'Nearby cast makes guard INVESTIGATE');

  // Destroying a building (Stage 2) escalates guards to PURSUE with alert message
  guards.notifySpellImpact({ x: -22.0, y: 1.5, z: 18.0 }, { x: 0, y: 0, z: 8 }, true, 2);
  const pursuing = guards.getSnapshots().filter((g) => g.state === 'PURSUE');
  assert.ok(pursuing.length >= 1, 'Stage 2 building damage escalates guard to PURSUE');
  assert.ok(guards.alertMessage && guards.alertMessage.length > 0, 'Guard emits warning alert');

  // Step guard movement toward player
  const startDist = Math.hypot(pursuing[0].position.x - 0, pursuing[0].position.z - 8);
  for (let i = 0; i < 30; i++) guards.update(0.04, i * 0.04, { x: 0, y: 0, z: 8 });
  const after = guards.getSnapshots().find((g) => g.id === pursuing[0].id)!;
  const endDist = Math.hypot(after.position.x - 0, after.position.z - 8);
  assert.ok(endDist < startDist, 'Pursuing guard closes distance toward player');

  guards.dispose();
  assert.equal(guards.getSnapshots().length, 0);
  portals.dispose();
  tracked.forEach((d) => d.dispose());
  physics.dispose();
});

test('InteractivePropsSystem caps dynamic Rapier bodies <= 24 and responds to spell blasts & player bump impulses', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();

  // Pass 30 specs to verify strict <= 24 pool cap
  const oversized = Array.from({ length: 30 }, (_, i) => ({
    id: `test-prop-${i}`,
    label: 'Barrel',
    kind: 'barrel' as const,
    x: -10 + (i % 6) * 2.5,
    z: -10 + Math.floor(i / 6) * 2.5,
    rotY: 0,
  }));
  const props = new InteractivePropsSystem(physics, true, oversized);
  scene.add(props.group);
  assert.equal(props.count, MAX_DYNAMIC_PROPS, 'Pool strictly capped at 24 dynamic bodies');

  const target = props.getSnapshots()[0];
  const impacted = props.applySpellBlastImpulse(
    { x: target.position.x + 0.5, y: 0.4, z: target.position.z },
    4.0,
    9.0
  );
  assert.ok(impacted >= 1, 'Spell blast applies impulse to nearby dynamic prop');

  for (let i = 0; i < 15; i++) {
    physics.world.step();
    props.update(0.02, { x: 30, y: 0, z: 30 }, 0);
  }
  const afterBlast = props.getSnapshots()[0];
  assert.ok(
    Math.hypot(afterBlast.position.x - target.position.x, afterBlast.position.z - target.position.z) > 0.05,
    'Dynamic prop physically displaces after spell blast'
  );

  // Test player bump kick on another settled prop
  const bumpTarget = props.getSnapshots()[5];
  props.update(0.04, { x: bumpTarget.position.x + 0.35, y: 0, z: bumpTarget.position.z }, 1.2);
  physics.world.step();
  props.update(0.04, { x: 30, y: 0, z: 30 }, 0);
  const afterBump = props.getSnapshots()[5];
  assert.ok(afterBump.speed > 0.1, `Player bump imparts velocity (${afterBump.speed.toFixed(2)} m/s)`);

  props.dispose();
  assert.equal(props.count, 0);
  physics.dispose();
});
