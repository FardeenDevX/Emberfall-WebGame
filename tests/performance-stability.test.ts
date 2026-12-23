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

import { ArcaneRuneSystem } from '../src/game/ArcaneRuneSystem';
import { DebrisManager } from '../src/game/DebrisManager';
import { EffectsManager } from '../src/game/Effects';
import { ExplosionSystem } from '../src/game/ExplosionSystem';
import { FireballSystem } from '../src/game/FireballSystem';
import { GAME_CONFIG } from '../src/game/GameConfig';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { InteractivePropsSystem } from '../src/game/InteractiveProps';
import { LightningSystem } from '../src/game/LightningSystem';
import { ParticleTextureLibrary } from '../src/game/ParticleTextureLibrary';
import { PerfMonitor } from '../src/game/PerfMonitor';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { raycastCollidableTargets } from '../src/game/SpatialRaycast';
import { VillageWorldHandles } from '../src/game/VillageWorld';
import { PlayableWizardRig } from '../src/game/Wizard';

function isEffectivelyVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function countPointLights(scene: THREE.Scene): { total: number; visible: number } {
  let total = 0;
  let visible = 0;
  scene.traverse((obj) => {
    if (obj instanceof THREE.PointLight) {
      total += 1;
      if (isEffectivelyVisible(obj)) visible += 1;
    }
  });
  return { total, visible };
}

function createMockWizard(): PlayableWizardRig {
  const root = new THREE.Group();
  root.position.set(0, 0, 12);
  const upperBodyPivot = new THREE.Group();
  root.add(upperBodyPivot);
  const fpViewmodelRoot = new THREE.Group();
  return {
    root,
    upperBodyPivot,
    fpViewmodelRoot,
    getStaffTipWorldPosition: (out: THREE.Vector3) => out.set(0.4, 1.5, 11.4),
    setMovementState: () => {},
    setUpperBodyAimYawOffset: () => {},
    update: () => {},
    dispose: () => {},
  };
}

function createMockWorld(collidableTargets: THREE.Object3D[] = []): VillageWorldHandles {
  const group = new THREE.Group();
  for (const t of collidableTargets) group.add(t);
  return {
    group,
    ready: Promise.resolve(),
    buildings: [],
    collidableTargets,
    getZoneName: () => 'Ashen Village',
    setQuality: () => {},
    update: () => {},
    dispose: () => {},
  };
}

test('All spell & VFX systems keep PointLight total and visible count strictly constant during casts and explosions', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const lib = new ParticleTextureLibrary();
  const burstTex = new THREE.Texture();
  burstTex.version = 1;
  burstTex.source.version = 1;
  lib.textures.fireballBurstStrip = burstTex;

  const explosions = new ExplosionSystem(scene, physics, debris, audio, lib);
  const fireballs = new FireballSystem(scene, physics, debris, audio);
  const lightning = new LightningSystem(scene, physics, debris, audio);
  const rune = new ArcaneRuneSystem(scene, physics, debris, audio);
  const effects = new EffectsManager(scene);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial()
  );
  ground.userData.destructible = { kind: 'ground', surfaceMaterial: 'ground' };
  const world = createMockWorld([ground]);
  const wizard = createMockWizard();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 200);
  camera.position.set(0, 3, 16);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld(true);

  fireballs.setExplosionSystem(explosions, () => ({
    buildings: [],
    playerPosition: wizard.root.position,
  }));

  const baseline = countPointLights(scene);
  assert.ok(baseline.total > 0, 'Pooled lights exist at boot');
  assert.equal(
    baseline.visible,
    baseline.total,
    'Every pooled spell/flash light starts visible (with intensity=0) so shader NUM_POINT_LIGHTS is compiled at boot'
  );

  // 1. Fireball charge + launch + travel + explosion
  fireballs.startCharge(100);
  fireballs.update(0.25, 0.25, wizard, world);
  assert.deepEqual(countPointLights(scene), baseline, 'Fireball charge must not change active PointLight count');

  fireballs.releaseAndLaunch(camera, wizard, world, () => true);
  fireballs.update(0.05, 0.3, wizard, world);
  assert.deepEqual(countPointLights(scene), baseline, 'Fireball flight must not change active PointLight count');

  explosions.triggerExplosion(
    {
      origin: new THREE.Vector3(0, 0.5, 0),
      radius: 5,
      maxDamage: 40,
      powerScale: 1.4,
      source: 'fireball',
      spawnDebrisChunks: 4,
    },
    { buildings: [], playerPosition: wizard.root.position }
  );
  assert.deepEqual(countPointLights(scene), baseline, 'Explosion flash must not change active PointLight count');

  // 2. Stormcall charge + cast + effects bursts/bolts
  lightning.startCharge(100);
  lightning.update(0.2, 0.5, wizard);
  assert.deepEqual(countPointLights(scene), baseline, 'Stormcall charge must not change active PointLight count');

  lightning.releaseAndCast(camera, wizard, world, () => true);
  lightning.update(0.05, 0.55, wizard);
  assert.deepEqual(countPointLights(scene), baseline, 'Stormcall discharge must not change active PointLight count');

  effects.spawnLightningArc(new THREE.Vector3(0, 1, 0), new THREE.Vector3(4, 1, 0), 0x67e8f9, false);
  effects.spawnImpactBurst(new THREE.Vector3(2, 1, 0), 0x67e8f9);
  effects.update(0.05);
  assert.deepEqual(countPointLights(scene), baseline, 'EffectsManager bursts/bolts must not add PointLights');

  // 3. Arcane Rune draw + commit + burst
  rune.startDrawing('pointer', 0.3, 0.3, 100);
  rune.addDrawPoint(0.7, 0.3);
  rune.addDrawPoint(0.5, 0.7);
  rune.addDrawPoint(0.3, 0.3);
  rune.update(0.05, 0.6, camera);
  assert.deepEqual(countPointLights(scene), baseline, 'Arcane Rune drawing must not change active PointLight count');

  rune.commitDrawing(camera, world, () => true);
  rune.update(0.1, 0.7, camera);
  assert.deepEqual(countPointLights(scene), baseline, 'Arcane Rune burst must not add PointLights');

  // Clean disposal removes all owned lights & resources
  effects.dispose();
  rune.dispose();
  lightning.dispose();
  fireballs.dispose();
  explosions.dispose();
  debris.dispose();
  audio.dispose();
  physics.dispose();
  ground.geometry.dispose();
  (ground.material as THREE.Material).dispose();
  assert.deepEqual(countPointLights(scene), { total: 0, visible: 0 }, 'All pooled lights removed on dispose');
});

test('ExplosionSystem never bumps baseTex.source.version across repeated simultaneous explosions', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const lib = new ParticleTextureLibrary();

  const baseTex = new THREE.Texture();
  baseTex.version = 1;
  baseTex.source.version = 1;
  lib.textures.fireballBurstStrip = baseTex;

  const explosions = new ExplosionSystem(scene, physics, debris, audio, lib);
  const ctx = { buildings: [], playerPosition: new THREE.Vector3(0, 1, 20) };

  const initialSourceVersion = baseTex.source.version;
  for (let i = 0; i < 12; i++) {
    explosions.triggerExplosion(
      {
        origin: new THREE.Vector3(i * 2, 1, 0),
        radius: 4.5,
        maxDamage: 30,
        powerScale: 1.0 + (i % 2) * 0.4,
        source: 'fireball',
        spawnDebrisChunks: 0,
      },
      ctx
    );
    explosions.update(0.05, ctx);
  }

  assert.equal(
    baseTex.source.version,
    initialSourceVersion,
    'Repeated explosions must NEVER increment shared texture source.version (prevents GPU gl.texImage2D re-uploads)'
  );

  // Advance until all flipbooks finish cleanly
  for (let i = 0; i < 40; i++) explosions.update(0.05, ctx);
  let remainingSprites = 0;
  scene.traverse((o) => {
    if (o instanceof THREE.Sprite) remainingSprites += 1;
  });
  assert.equal(remainingSprites, 0);

  explosions.dispose();
  debris.dispose();
  audio.dispose();
  physics.dispose();
});

test('SpatialRaycast matches naive recursive raycast hits across terrain, buildings, and obstacles', () => {
  const targets: THREE.Object3D[] = [];
  const boxGeo = new THREE.BoxGeometry(2, 3, 2);
  const mat = new THREE.MeshBasicMaterial();

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2),
    mat
  );
  ground.userData.destructible = { kind: 'ground', surfaceMaterial: 'ground' };
  targets.push(ground);

  for (let i = 0; i < 40; i++) {
    const group = new THREE.Group();
    const angle = (i / 40) * Math.PI * 2;
    const radius = 12 + (i % 4) * 8;
    group.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.position.y = 1.5;
    mesh.userData.destructible = { kind: 'building', buildingId: `b_${i}`, surfaceMaterial: 'stone' };
    group.add(mesh);
    group.updateMatrixWorld(true);
    targets.push(group);
  }
  ground.updateMatrixWorld(true);

  const raycaster = new THREE.Raycaster();
  raycaster.far = 35;

  // Test 36 radial rays + downward terrain ray
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    raycaster.set(
      new THREE.Vector3(0, 1.5, 0),
      new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).normalize()
    );
    const naive = raycaster.intersectObjects(targets, true);
    const spatial = raycastCollidableTargets(raycaster, targets, true);
    assert.equal(spatial.length, naive.length, `Ray ${i} hit count matches`);
    if (naive[0] && spatial[0]) {
      assert.equal(spatial[0].object, naive[0].object, `Ray ${i} closest object matches`);
      assert.ok(Math.abs(spatial[0].distance - naive[0].distance) < 1e-4, `Ray ${i} distance matches`);
    }
  }

  // Downward terrain hit
  raycaster.set(new THREE.Vector3(3, 5, 4), new THREE.Vector3(0, -1, 0));
  const naiveGround = raycaster.intersectObjects(targets, true);
  const spatialGround = raycastCollidableTargets(raycaster, targets, true);
  assert.equal(spatialGround[0]?.object, naiveGround[0]?.object);

  boxGeo.dispose();
  ground.geometry.dispose();
  mat.dispose();
});

test('Repeated simultaneous explosions respect debris caps and frame-budgeted chain blasts', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const props = new InteractivePropsSystem(physics, true, [
    { id: 'keg-a', label: 'Powder Keg', kind: 'barrel', x: 0, z: 0, rotY: 0, explosive: true },
    { id: 'keg-b', label: 'Powder Keg', kind: 'barrel', x: 1.5, z: 0, rotY: 0, explosive: true },
    { id: 'keg-c', label: 'Powder Keg', kind: 'barrel', x: 3.0, z: 0, rotY: 0, explosive: true },
  ]);
  const explosions = new ExplosionSystem(scene, physics, debris, audio, null);
  const ctx = { buildings: [], interactiveProps: props, playerPosition: new THREE.Vector3(0, 1, 18) };

  const bodiesBefore = physics.getStats().rigidBodies;

  // Trigger explosion near all 3 kegs
  const res = explosions.triggerExplosion(
    {
      origin: new THREE.Vector3(0.5, 0.6, 0),
      radius: 7,
      maxDamage: 50,
      powerScale: 1.4,
      source: 'fireball',
      spawnDebrisChunks: 6,
    },
    ctx
  );
  assert.equal(res.chainExplosionsTriggered, 3, 'All 3 nearby kegs queued for chain detonation');
  assert.ok(explosions.pendingChainCount === 3);

  // Advance past all delays by 1 frame: frame budget limits chain blasts to 1 per frame!
  explosions.update(0.5, ctx);
  assert.equal(explosions.pendingChainCount, 2, 'At most 1 chain blast executes per frame');
  explosions.update(0.016, ctx);
  assert.equal(explosions.pendingChainCount, 1);
  explosions.update(0.016, ctx);
  assert.equal(explosions.pendingChainCount, 0);

  // Fire 10 more heavy blasts to confirm debris/particle/ring caps hold
  for (let i = 0; i < 10; i++) {
    explosions.triggerExplosion(
      {
        origin: new THREE.Vector3(i - 5, 0.8, 0),
        radius: 6,
        maxDamage: 45,
        powerScale: 1.4,
        source: 'fireball',
        spawnDebrisChunks: 6,
      },
      ctx
    );
  }
  assert.ok(debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris);
  assert.ok(debris.ringCount <= 24);
  assert.ok(debris.groundFireCount <= 10);
  assert.ok(debris.activeParticleCount <= 180);

  // Detonated keg bodies are actually removed from Rapier (not left falling at y=-50)
  const snaps = props.getSnapshots();
  assert.equal(snaps.length, 3);
  assert.ok(snaps.every((s) => s.speed === 0));
  assert.ok(
    physics.getStats().rigidBodies <= bodiesBefore + GAME_CONFIG.destruction.maxActiveDebris,
    'Physics body count stays strictly bounded after detonations'
  );

  // Clear and verify cleanup
  explosions.dispose();
  props.dispose();
  debris.dispose();
  audio.dispose();
  assert.equal(physics.getStats().rigidBodies, 2, 'Only ground + player rigid bodies remain after cleanup');
  physics.dispose();
  assert.equal(physics.getStats().rigidBodies, 0, 'getStats() safely returns 0 after physics.dispose()');
});

test('PerfMonitor keeps bounded snapshots and tracks error count accurately', () => {
  const perf = new PerfMonitor(true);
  for (let i = 0; i < 200; i++) {
    perf.record('raycastMs', i * 0.01);
    perf.recordRaycast(2, 50);
    perf.endFrame(8 + (i % 5));
  }
  perf.recordError();
  const snap = perf.snapshot();
  assert.equal(snap.frameCount, 200);
  assert.equal(snap.errorCount, 1);
  assert.equal(snap.raycastsLastFrame, 1);
  assert.equal(snap.raycastCandidatesLastFrame, 2);
  assert.equal(snap.raycastTotalTargetsLastFrame, 50);
  assert.ok(snap.timings.raycastMs.calls === 200);
  assert.ok(snap.avgFrameMs > 0);
  perf.reset();
  assert.equal(perf.snapshot().frameCount, 0);
});

test('Repeated Fireball casts reuse fixed pools and dispose cleanly', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const fireballs = new FireballSystem(scene, physics, debris, audio);
  const wizard = createMockWizard();
  const world = createMockWorld();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 200);
  camera.position.set(0, 3, 16);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld(true);

  const initialChildren = scene.children.length;
  for (let i = 0; i < 25; i++) {
    fireballs.startCharge(100);
    fireballs.update(0.1, i * 0.2, wizard, world);
    fireballs.releaseAndLaunch(camera, wizard, world, () => true);
    fireballs.update(0.05, i * 0.2 + 0.05, wizard, world);
  }
  assert.equal(
    scene.children.length,
    initialChildren,
    '25 sequential Fireball casts must never grow scene child count'
  );

  fireballs.dispose();
  debris.dispose();
  audio.dispose();
  physics.dispose();
  assert.equal(scene.children.length, 0);
});
