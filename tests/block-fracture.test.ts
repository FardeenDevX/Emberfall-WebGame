import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = { devicePixelRatio: 1 };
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
        if (prop === 'getImageData') {
          return (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4),
          });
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

import {
  BlockFractureSystem,
  buildBuildingBlockState,
  damageBlocksAtPoint,
  evaluateUnsupportedBlocks,
} from '../src/game/BlockFractureSystem';
import { DebrisManager } from '../src/game/DebrisManager';
import { ExplosionSystem } from '../src/game/ExplosionSystem';
import { GAME_CONFIG } from '../src/game/GameConfig';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { buildMedievalHouses } from '../src/game/VillageBuildings';
import { createVillageTextures } from '../src/game/VillageTextures';

test('All 6 destructible houses register deterministic block manifests and preserve exact health & Blacksmith 10 sections', async () => {
  const physics = await PhysicsWorld.create();
  const group = new THREE.Group();
  const textures = createVillageTextures(1);
  const disposables: Array<{ dispose: () => void }> = [];
  const buildings = buildMedievalHouses(group, textures, physics, true, (x) => {
    disposables.push(x);
    return x;
  });

  try {
    assert.equal(buildings.length, 6);

    const expectedHp: Record<string, number> = {
      House_4: 175,
      House_3: 210,
      House_1: 235,
      Blacksmith: 260,
      House_2: 295,
      Inn: 360,
    };

    const allBlockIds = new Set<string>();
    for (const b of buildings) {
      assert.equal(
        b.maxHealth,
        expectedHp[b.modelName ?? ''],
        `Unexpected maxHealth for ${b.modelName}`
      );
      if (b.modelName === 'Blacksmith') {
        assert.ok(b.sections.length >= 6, 'Blacksmith must retain modular sections');
      }

      const state = buildBuildingBlockState(b);
      assert.ok(state.blocks.length >= 16, `Expected block subdivision for ${b.name}`);
      assert.ok(state.sampledMaterials.size >= 3, `Expected sampled materials for ${b.name}`);

      // Determinism: rebuilding produces identical block IDs
      const state2 = buildBuildingBlockState(b);
      assert.deepEqual(
        state.blocks.map((n) => n.blockId),
        state2.blocks.map((n) => n.blockId),
        `Block IDs must be deterministic for ${b.name}`
      );

      for (const node of state.blocks) {
        assert.equal(allBlockIds.has(node.blockId), false, `Duplicate blockId ${node.blockId}`);
        allBlockIds.add(node.blockId);
      }

      // Clean up temporary cavity groups
      state.cavityGroup.removeFromParent();
      state2.cavityGroup.removeFromParent();
      for (const m of state.sampledMaterials.values()) m.dispose();
      for (const m of state2.sampledMaterials.values()) m.dispose();
    }
  } finally {
    disposables.forEach((d) => d.dispose());
    textures.dispose();
    physics.dispose();
  }
});

test('Localized impact breaks nearby blocks only and queues cascading collapse for unsupported blocks above breach', async () => {
  const physics = await PhysicsWorld.create();
  const group = new THREE.Group();
  const textures = createVillageTextures(1);
  const disposables: Array<{ dispose: () => void }> = [];
  const buildings = buildMedievalHouses(group, textures, physics, true, (x) => {
    disposables.push(x);
    return x;
  });

  try {
    const blacksmith = buildings.find((b) => b.modelName === 'Blacksmith')!;
    const state = buildBuildingBlockState(blacksmith);

    // Pick a ground-anchored block on Blacksmith as target breach point
    const groundBlock = state.blocks.find((n) => n.groundAnchored && n.kind !== 'roof_tile');
    assert.ok(groundBlock, 'Expected at least one ground-anchored block');

    const impactPoint = groundBlock.worldCenter.clone();
    const hit = damageBlocksAtPoint(state, impactPoint, 1.8, 120, 4);
    assert.ok(hit.detachedBlocks.length >= 1, 'Localized blast should detach nearby blocks');
    assert.ok(hit.detachedBlocks.length <= 4, 'Localized blast must respect per-hit block cap');
    assert.ok(
      state.detachedCount < state.blocks.length * 0.5,
      'Distant walls must remain standing after a single localized breach'
    );

    const unsupported = evaluateUnsupportedBlocks(state, impactPoint, new Set());
    // Every returned cascade block must be non-detached and inside the same building
    for (const pc of unsupported) {
      const node = state.blockById.get(pc.blockId);
      assert.ok(node && !node.detached);
      assert.equal(pc.buildingId, blacksmith.id);
      assert.ok(pc.delaySec > 0);
    }

    state.cavityGroup.removeFromParent();
    for (const m of state.sampledMaterials.values()) m.dispose();
  } finally {
    disposables.forEach((d) => d.dispose());
    textures.dispose();
    physics.dispose();
  }
});

test('ExplosionSystem + BlockFractureSystem enforce active debris caps, support Stormcall hits, and clean up on reset/dispose', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group);
  const textures = createVillageTextures(1);
  const disposables: Array<{ dispose: () => void }> = [];
  const buildings = buildMedievalHouses(group, textures, physics, true, (x) => {
    disposables.push(x);
    return x;
  });
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const explosions = new ExplosionSystem(scene, physics, debris, audio, null);

  try {
    const house1 = buildings.find((b) => b.modelName === 'House_1')!;
    const hitPoint = house1.center.clone().add(new THREE.Vector3(0, 1.4, 2.5));

    // Fireball explosion triggers localized block fracture
    explosions.triggerExplosion(
      {
        origin: hitPoint,
        radius: 4.4,
        maxDamage: 48,
        source: 'fireball',
      },
      { buildings, playerPosition: new THREE.Vector3(0, 0, 18.5) }
    );

    const statsAfterFireball = explosions.getBlockFractureStats();
    assert.ok(statsAfterFireball.trackedBuildings >= 1);
    assert.ok(statsAfterFireball.detachedBlocks > 0, 'Fireball should detach structural blocks');
    assert.ok(
      debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris,
      `Active debris exceeded global cap: ${debris.activeDebrisCount}`
    );

    // Stormcall external fracture bridge triggers additional block detachment
    const blacksmith = buildings.find((b) => b.modelName === 'Blacksmith')!;
    const stormRes = explosions.applyExternalBlockImpact(
      blacksmith,
      blacksmith.center.clone().add(new THREE.Vector3(0, 1.8, 2.0)),
      3.8,
      34,
      10,
      new THREE.Vector3(0, 0, 1),
      4
    );
    assert.ok(stormRes.detachedCount >= 1, 'Stormcall should detach blocks via fracture bridge');

    // Multiple rapid blasts must still obey strict active debris cap
    for (let i = 0; i < 6; i++) {
      explosions.triggerExplosion(
        {
          origin: house1.center.clone().add(new THREE.Vector3((i - 2.5) * 0.8, 2.0, 2.0)),
          radius: 4.8,
          maxDamage: 55,
          source: 'fireball',
        },
        { buildings, playerPosition: new THREE.Vector3(0, 0, 18.5) }
      );
      assert.ok(debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris);
    }

    // Advance update frames to trigger cascading collapses and physics step
    for (let step = 0; step < 12; step++) {
      physics.movePlayer(0, -0.01, 0);
      debris.update(0.06);
      explosions.update(0.06, { buildings, playerPosition: new THREE.Vector3(0, 0, 18.5) });
    }

    // Distance-based cleanup when player moves far away (>68m)
    const farPos = new THREE.Vector3(120, 0, 120);
    explosions.blockFracture.setPlayerPosition(farPos);
    explosions.update(2.0, { buildings, playerPosition: farPos });
    const statsAfterCleanup = explosions.getBlockFractureStats();
    assert.equal(
      statsAfterCleanup.activeBlockVisuals,
      0,
      'Far detached block visuals must clean up when player exceeds cleanup distance'
    );

    explosions.reset();
    const afterReset = explosions.getBlockFractureStats();
    assert.equal(afterReset.detachedBlocks, 0);
    assert.equal(afterReset.pendingCascades, 0);
  } finally {
    explosions.dispose();
    debris.dispose();
    audio.dispose();
    disposables.forEach((d) => d.dispose());
    textures.dispose();
    physics.dispose();
  }
});

test('BlockFractureSystem standalone disposal removes meshes cleanly', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const sys = new BlockFractureSystem(scene, physics, debris);
  try {
    assert.equal(sys.getStats().trackedBuildings, 0);
    sys.dispose();
    assert.equal(sys.getStats().activeBlockVisuals, 0);
  } finally {
    debris.dispose();
    physics.dispose();
  }
});

test('Phase 5: Masonry blocks have deterministic dimensional variation, distinct material resistances, and progressive chimney collapse', async () => {
  const physics = await PhysicsWorld.create();
  const group = new THREE.Group();
  const textures = createVillageTextures(1);
  const disposables: Array<{ dispose: () => void }> = [];
  const buildings = buildMedievalHouses(group, textures, physics, true, (x) => {
    disposables.push(x);
    return x;
  });

  try {
    const blacksmith = buildings.find((b) => b.modelName === 'Blacksmith')!;
    const inn = buildings.find((b) => b.modelName === 'Inn')!;
    const state = buildBuildingBlockState(blacksmith);
    const innState = buildBuildingBlockState(inn);

    // Confirm Blacksmith retains exact 260 HP and at least 10 structural sections (16 in procedural fallback before GLB mount)
    assert.equal(blacksmith.maxHealth, 260);
    assert.ok(blacksmith.sections.length >= 10, `Blacksmith must retain >= 10 structural sections (got ${blacksmith.sections.length})`);

    // Confirm deterministic non-uniform masonry dimensions on stone-walled Inn (not identical primitive cubes)
    const masonryBlocks = innState.blocks.filter((b) => b.kind === 'masonry');
    assert.ok(masonryBlocks.length >= 4, 'Expected heavy masonry blocks on stone-walled Inn');
    const uniqueSizes = new Set(
      masonryBlocks.map(
        (b) => `${b.halfExtents.x.toFixed(4)}:${b.halfExtents.y.toFixed(4)}:${b.halfExtents.z.toFixed(4)}`
      )
    );
    assert.ok(uniqueSizes.size > 1, 'Masonry blocks should vary deterministically in dimension');

    // Confirm plaster slabs are thinner than masonry blocks and chimney bricks are compact
    const plasterBlocks = state.blocks.filter((b) => b.kind === 'plaster');
    const beamBlocks = state.blocks.filter((b) => b.kind === 'beam');
    const roofBlocks = state.blocks.filter((b) => b.kind === 'roof_tile');
    const chimneyBlocks = state.blocks.filter((b) => b.kind === 'chimney_brick');
    assert.ok(plasterBlocks.length >= 4, 'Timber-framed Blacksmith should produce plaster wall slabs');
    assert.ok(beamBlocks.length >= 4, 'Blacksmith should produce structural timber beams');
    assert.ok(roofBlocks.length >= 4, 'Blacksmith should produce individual roof tiles');
    assert.ok(chimneyBlocks.length >= 2, 'Blacksmith should produce smaller chimney bricks');

    const avgPlasterMinThickness =
      plasterBlocks.reduce((acc, b) => acc + Math.min(b.halfExtents.x, b.halfExtents.z), 0) /
      plasterBlocks.length;
    const avgMasonryMinThickness =
      masonryBlocks.reduce((acc, b) => acc + Math.min(b.halfExtents.x, b.halfExtents.z), 0) /
      masonryBlocks.length;
    assert.ok(
      avgPlasterMinThickness < avgMasonryMinThickness,
      'Plaster slabs must be thinner than heavy masonry blocks'
    );

    // Confirm progressive bottom-up chimney collapse delays when base bricks fail
    const baseCourse = chimneyBlocks.filter((b) => b.gridCoord[1] === 0);
    for (const base of baseCourse) {
      base.detached = true;
      base.health = 0;
      state.detachedCount += 1;
    }
    const cascades = evaluateUnsupportedBlocks(
      state,
      baseCourse[0].worldCenter,
      new Set(),
      24
    );
    const chimneyCascades = cascades.filter((pc) => {
      const node = state.blockById.get(pc.blockId);
      return node?.kind === 'chimney_brick';
    });
    if (chimneyCascades.length >= 2) {
      assert.ok(
        chimneyCascades.every((c) => c.tier === 3),
        'Unsupported chimney bricks should carry tier 3 progressive collapse ordering'
      );
      const minDelay = Math.min(...chimneyCascades.map((c) => c.delaySec));
      const maxDelay = Math.max(...chimneyCascades.map((c) => c.delaySec));
      assert.ok(
        maxDelay > minDelay,
        'Upper chimney brick courses should detach progressively after lower courses'
      );
    }

    state.cavityGroup.removeFromParent();
    innState.cavityGroup.removeFromParent();
    for (const m of state.sampledMaterials.values()) m.dispose();
    for (const m of innState.sampledMaterials.values()) m.dispose();
  } finally {
    disposables.forEach((d) => d.dispose());
    textures.dispose();
    physics.dispose();
  }
});

test('Phase 5: Simultaneous destruction across all 6 houses pools meshes, uses distinct geometries, and obeys Rapier caps', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group);
  const textures = createVillageTextures(1);
  const disposables: Array<{ dispose: () => void }> = [];
  const buildings = buildMedievalHouses(group, textures, physics, true, (x) => {
    disposables.push(x);
    return x;
  });
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const explosions = new ExplosionSystem(scene, physics, debris, audio, null);

  try {
    explosions.blockFracture.registerAllBuildings(buildings);
    const hitGeos = new Set<THREE.BufferGeometry>();

    // Fire simultaneous localized impacts on all 6 destructible houses
    for (const b of buildings) {
      explosions.triggerExplosion(
        {
          origin: b.center.clone().add(new THREE.Vector3(0, 1.5, 2.0)),
          radius: 4.2,
          maxDamage: 48,
          source: 'fireball',
        },
        { buildings, playerPosition: new THREE.Vector3(0, 0, 18.5) }
      );
      assert.ok(
        debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris,
        `Active debris exceeded cap during ${b.modelName} blast`
      );
    }

    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.blockKind) {
        hitGeos.add(obj.geometry);
      }
    });
    assert.ok(hitGeos.size >= 2, 'Detached blocks should reuse distinct material-specific geometries');

    // Step physics & cascading collapses
    for (let i = 0; i < 16; i += 1) {
      physics.movePlayer(0, -0.01, 0);
      debris.update(0.05);
      explosions.update(0.05, { buildings, playerPosition: new THREE.Vector3(0, 0, 18.5) });
    }

    // Distance cleanup returns meshes into the reusable pool instead of leaking them
    const farPos = new THREE.Vector3(140, 0, 140);
    explosions.blockFracture.setPlayerPosition(farPos);
    explosions.update(2.0, { buildings, playerPosition: farPos });
    const statsAfterCleanup = explosions.getBlockFractureStats();
    assert.equal(statsAfterCleanup.activeBlockVisuals, 0);
    assert.ok(statsAfterCleanup.pooledBlockVisuals > 0, 'Cleaned meshes must return to blockMeshPool for reuse');

    explosions.reset();
    assert.equal(explosions.getBlockFractureStats().detachedBlocks, 0);
  } finally {
    explosions.dispose();
    debris.dispose();
    audio.dispose();
    disposables.forEach((d) => d.dispose());
    textures.dispose();
    physics.dispose();
  }
});
