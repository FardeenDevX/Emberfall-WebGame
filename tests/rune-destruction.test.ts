import assert from 'node:assert/strict';
import * as THREE from 'three';

// Minimal DOM Canvas/Document shim for headless Node physics & Three.js tests
let fakeNowMs = 10_000;
Object.defineProperty(globalThis, 'performance', {
  configurable: true,
  value: { now: () => fakeNowMs },
});

const stubGradient = { addColorStop: () => {} };
const stubCtx = {
  createRadialGradient: () => stubGradient,
  createLinearGradient: () => stubGradient,
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  fillRect: () => {},
  strokeRect: () => {},
  beginPath: () => {},
  moveTo: () => {},
  lineTo: () => {},
  arc: () => {},
  fill: () => {},
  stroke: () => {},
  closePath: () => {},
  save: () => {},
  restore: () => {},
  translate: () => {},
  rotate: () => {},
  scale: () => {},
};
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({
    width: 256,
    height: 256,
    getContext: () => stubCtx,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
};

import { ArcaneRuneSystem, RuneCommitResult } from '../src/game/ArcaneRuneSystem';
import { DebrisManager } from '../src/game/DebrisManager';
import { FireballSystem } from '../src/game/FireballSystem';
import { GAME_CONFIG } from '../src/game/GameConfig';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { PhysicsWorld } from '../src/game/PhysicsWorld';
import { RunePoint2D } from '../src/game/RuneGeometry';
import {
  buildMedievalHouses,
  BuildingStructure,
  RuneBlastOutcome,
} from '../src/game/VillageBuildings';
import { VillageTextureSet } from '../src/game/VillageTextures';
import { VillageWorldHandles } from '../src/game/VillageWorld';
import { PlayableWizardRig } from '../src/game/Wizard';
import { Landmark, PlayerGestureRecognizer } from '../src/vision/GestureRecognizer';

function createDummyTextures(): VillageTextureSet {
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

function makeCircleStroke(cx = 0.5, cy = 0.5, rx = 0.14, ry = 0.22, n = 48): RunePoint2D[] {
  const pts: RunePoint2D[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function makeTriangleStroke(cx = 0.5, cy = 0.5, rx = 0.14, ry = 0.22): RunePoint2D[] {
  const corners = [
    { x: cx, y: cy - ry },
    { x: cx + rx, y: cy + ry },
    { x: cx - rx, y: cy + ry },
    { x: cx, y: cy - ry },
  ];
  const pts: RunePoint2D[] = [];
  for (let c = 0; c < 3; c++) {
    const a = corners[c];
    const b = corners[c + 1];
    for (let s = 0; s < 14; s++) {
      const t = s / 14;
      pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  pts.push({ ...corners[0] });
  return pts;
}

function makeStarStroke(cx = 0.5, cy = 0.5, rx = 0.15, ry = 0.25): RunePoint2D[] {
  // 5-point pentagram traversal order: 0 -> 2 -> 4 -> 1 -> 3 -> 0
  const verts: RunePoint2D[] = [];
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    verts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  const order = [0, 2, 4, 1, 3, 0];
  const pts: RunePoint2D[] = [];
  for (let s = 0; s < order.length - 1; s++) {
    const a = verts[order[s]];
    const b = verts[order[s + 1]];
    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  pts.push({ ...verts[0] });
  return pts;
}

function makeThinFlatStroke(): RunePoint2D[] {
  // Valid but narrow/thin rectangle loop (~0.10 x 0.28 normalized)
  return [
    ...Array.from({ length: 12 }, (_, i) => ({ x: 0.48 + (i / 12) * 0.04, y: 0.36 })),
    ...Array.from({ length: 12 }, (_, i) => ({ x: 0.52, y: 0.36 + (i / 12) * 0.26 })),
    ...Array.from({ length: 12 }, (_, i) => ({ x: 0.52 - (i / 12) * 0.04, y: 0.62 })),
    ...Array.from({ length: 12 }, (_, i) => ({ x: 0.48, y: 0.62 - (i / 12) * 0.26 })),
    { x: 0.48, y: 0.36 },
  ];
}

function createTestWorld(physics: PhysicsWorld): {
  scene: THREE.Scene;
  world: VillageWorldHandles;
  buildings: BuildingStructure[];
  debris: DebrisManager;
  audio: ImpactAudioManager;
  runeSystem: ArcaneRuneSystem;
  fireballs: FireballSystem;
  camera: THREE.PerspectiveCamera;
  burstOutcomes: RuneBlastOutcome[];
} {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  const collidableTargets: THREE.Object3D[] = [];

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(130, 130).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial()
  );
  ground.userData.destructible = { kind: 'ground', surfaceMaterial: 'ground' };
  group.add(ground);
  collidableTargets.push(ground);

  const textures = createDummyTextures();
  const buildings = buildMedievalHouses(group, textures, physics, true, (x) => x);
  for (const b of buildings) {
    collidableTargets.push(b.group);
  }
  scene.add(group);
  scene.updateMatrixWorld(true);

  const world: VillageWorldHandles = {
    group,
    buildings,
    collidableTargets,
    getZoneName: () => 'Village Square',
    setQuality: () => {},
    update: () => {},
    dispose: () => {},
  };

  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  audio.updateSettings(true, 0);

  const burstOutcomes: RuneBlastOutcome[] = [];
  const runeSystem = new ArcaneRuneSystem(scene, physics, debris, audio);
  runeSystem.onBurstImpact = (o) => burstOutcomes.push(o);

  const fireballs = new FireballSystem(scene, physics, debris, audio);
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 180);

  return {
    scene,
    world,
    buildings,
    debris,
    audio,
    runeSystem,
    fireballs,
    camera,
    burstOutcomes,
  };
}

function aimCameraAtWorldPoint(
  camera: THREE.PerspectiveCamera,
  from: THREE.Vector3,
  target: THREE.Vector3
): void {
  camera.position.copy(from);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
}

function castRuneSync(
  runeSystem: ArcaneRuneSystem,
  camera: THREE.PerspectiveCamera,
  world: VillageWorldHandles,
  stroke: RunePoint2D[],
  debris: DebrisManager,
  physics: PhysicsWorld,
  stepThroughBurst = true
): RuneCommitResult {
  fakeNowMs += GAME_CONFIG.spells.arcaneRune.cooldownMs + 100;
  const started = runeSystem.startDrawing('keyboard', stroke[0].x, stroke[0].y, 100);
  assert.equal(started, true, 'startDrawing should succeed');
  for (let i = 1; i < stroke.length; i++) {
    runeSystem.addDrawPoint(stroke[i].x, stroke[i].y);
  }
  const result = runeSystem.commitDrawing(camera, world, () => true);
  if (stepThroughBurst && result.committed) {
    for (let f = 0; f < 25; f++) {
      runeSystem.update(0.03, f * 0.03, camera);
      debris.update(0.03);
      physics.movePlayer(0, -0.05, 0);
    }
  }
  return result;
}

function makeHandLandmarks(opts: {
  thumbTip: [number, number];
  indexTip: [number, number];
  indexExt?: boolean;
  middleExt?: boolean;
  ringExt?: boolean;
  pinkyExt?: boolean;
}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.65, z: 0 }));
  lm[0] = { x: 0.5, y: 0.78, z: 0 }; // wrist
  lm[5] = { x: 0.46, y: 0.58, z: 0 };
  lm[9] = { x: 0.5, y: 0.56, z: 0 };
  lm[13] = { x: 0.54, y: 0.58, z: 0 };
  lm[17] = { x: 0.58, y: 0.61, z: 0 };

  lm[1] = { x: 0.42, y: 0.72, z: 0 };
  lm[2] = { x: 0.40, y: 0.66, z: 0 };
  lm[3] = { x: 0.39, y: 0.60, z: 0 };
  lm[4] = { x: opts.thumbTip[0], y: opts.thumbTip[1], z: 0 };

  // Index
  lm[6] = { x: 0.46, y: 0.50, z: 0 };
  lm[7] = { x: 0.46, y: 0.44, z: 0 };
  lm[8] = {
    x: opts.indexTip[0],
    y: opts.indexTip[1],
    z: 0,
  };
  if (!opts.indexExt) {
    lm[6] = { x: 0.46, y: 0.54, z: 0 };
    lm[8] = { x: opts.indexTip[0], y: 0.65, z: 0 };
  }

  // Middle
  lm[10] = { x: 0.5, y: 0.48, z: 0 };
  lm[12] = { x: 0.5, y: opts.middleExt ? 0.34 : 0.63, z: 0 };

  // Ring
  lm[14] = { x: 0.54, y: 0.50, z: 0 };
  lm[16] = { x: 0.54, y: opts.ringExt ? 0.37 : 0.64, z: 0 };

  // Pinky
  lm[18] = { x: 0.58, y: 0.53, z: 0 };
  lm[20] = { x: 0.58, y: opts.pinkyExt ? 0.42 : 0.66, z: 0 };

  return lm;
}

async function runTests() {
  console.log('Running EMBERFALL Milestone D Physics & Destruction Test Suite...');

  // =========================================================================
  // SUITE 1: Shape-Aware Wall, Roof, Floorboard Damage + Stage Progression
  // =========================================================================
  {
    const physics = await PhysicsWorld.create();
    const {
      world,
      buildings,
      debris,
      runeSystem,
      camera,
      burstOutcomes,
    } = createTestWorld(physics);

    const house1 = buildings.find((b) => b.id === 'house-1')!;
    house1.group.updateMatrixWorld(true);

    // Compute world coordinates for Bakery Cottage front wall, roof, and porch planks
    const wallTarget = new THREE.Vector3(0, 1.9, 2.36).applyMatrix4(house1.group.matrixWorld);
    const camFront = new THREE.Vector3(0, 2.2, 11.5).applyMatrix4(house1.group.matrixWorld);
    aimCameraAtWorldPoint(camera, camFront, wallTarget);

    // 1. Cancelled Rune deals 0 damage
    fakeNowMs += 2000;
    runeSystem.startDrawing('keyboard', 0.4, 0.4, 100);
    runeSystem.addDrawPoint(0.6, 0.4);
    runeSystem.addDrawPoint(0.6, 0.6);
    runeSystem.cancelDrawing(false, 'Cancelled test');
    for (let f = 0; f < 30; f++) runeSystem.update(0.03, f * 0.03, camera);
    assert.equal(house1.health, 100, 'Cancelled Rune must deal 0 damage');
    assert.equal(burstOutcomes.length, 0, 'Cancelled Rune must not trigger burst outcome');

    // 2. Invalid (too small / open) Rune deals 0 damage
    fakeNowMs += 2000;
    runeSystem.startDrawing('keyboard', 0.5, 0.5, 100);
    runeSystem.addDrawPoint(0.51, 0.51);
    const invalidRes = runeSystem.commitDrawing(camera, world, () => true);
    assert.equal(invalidRes.committed, false, 'Tiny invalid Rune must not commit');
    for (let f = 0; f < 30; f++) runeSystem.update(0.03, f * 0.03, camera);
    assert.equal(house1.health, 100, 'Invalid Rune must deal 0 damage');

    // 3. Uncommitted / Phase 1 (before materializeSec = 0.28s) Rune deals 0 damage
    fakeNowMs += 2000;
    const circle = makeCircleStroke(0.5, 0.5, 0.14, 0.22);
    const pendingCommit = castRuneSync(runeSystem, camera, world, circle, debris, physics, false);
    assert.equal(pendingCommit.committed, true, 'Circle Rune commits');
    // Step 0.15s (< 0.28s materializeSec) -> MUST still be 0 damage!
    for (let f = 0; f < 5; f++) {
      runeSystem.update(0.03, f * 0.03, camera);
    }
    assert.equal(house1.health, 100, 'Rune in materialize phase before explosion must deal 0 damage');
    assert.equal(burstOutcomes.length, 0, 'Burst outcome must not fire before explosion phase');

    // Now advance past materializeSec (0.28s) and step 40 more frames -> strictly ONE damage event!
    for (let f = 5; f < 50; f++) {
      runeSystem.update(0.03, f * 0.03, camera);
      debris.update(0.03);
      physics.movePlayer(0, -0.05, 0);
    }
    assert.equal(burstOutcomes.length, 1, '1 committed Rune triggers strictly 1 damage event');
    assert.equal(house1.damageStage, 1, 'First circle wall cast advances house-1 to Stage 1');
    assert.ok(house1.health < 100 && house1.health > 48, 'Single Rune must not skip Stage 1');
    assert.ok(debris.activeDebrisCount >= 1, 'Stage 1 pops debris cleanly');

    // Verify scale-clamped damage: thin narrow stroke deals less than bold wide circle
    const thinScore = burstOutcomes[0].damageApplied;
    const house4 = buildings.find((b) => b.id === 'house-4')!;
    house4.group.updateMatrixWorld(true);
    const wall4 = new THREE.Vector3(0, 1.9, 2.36).applyMatrix4(house4.group.matrixWorld);
    const cam4 = new THREE.Vector3(0, 2.2, 11.5).applyMatrix4(house4.group.matrixWorld);
    aimCameraAtWorldPoint(camera, cam4, wall4);
    const thinRes = castRuneSync(runeSystem, camera, world, makeThinFlatStroke(), debris, physics);
    assert.equal(thinRes.committed, true, 'Thin loop commits cleanly');
    const thinOutcome = burstOutcomes[burstOutcomes.length - 1];
    assert.ok(
      thinOutcome.damageApplied <= thinScore,
      `Thin stroke (${thinOutcome.damageApplied}) should not exceed bold circle (${thinScore})`
    );
    assert.ok(
      thinOutcome.damageApplied >= Math.round(GAME_CONFIG.spells.arcaneRune.baseDamage * GAME_CONFIG.spells.arcaneRune.minScaleDamageFactor) - 1,
      'Damage stays above minScaleDamageFactor floor'
    );

    // 4. Star Rune onto roof damages/detaches roof tiles or roof sections
    const house2 = buildings.find((b) => b.id === 'house-2')!;
    house2.group.updateMatrixWorld(true);
    const roof2Target = new THREE.Vector3(-0.6, 4.4, 1.35).applyMatrix4(house2.group.matrixWorld);
    const cam2Roof = new THREE.Vector3(0, 4.8, 12.5).applyMatrix4(house2.group.matrixWorld);
    aimCameraAtWorldPoint(camera, cam2Roof, roof2Target);

    const star = makeStarStroke(0.5, 0.5, 0.16, 0.26);
    const starRes = castRuneSync(runeSystem, camera, world, star, debris, physics);
    assert.equal(starRes.committed, true, '5-point Star Rune commits');
    assert.equal(starRes.usedOutlineFallback, true, 'Star uses outline-only fallback');
    assert.equal(house2.damageStage, 1, 'Star onto roof advances house-2 to Stage 1');
    const tileDetached = house2.sections.some((s) => s.key.startsWith('roof_tile_') && s.detached);
    assert.equal(tileDetached, true, 'Star onto roof detaches roof tile cluster in Stage 1');

    // Cast 2nd Star onto roof -> advances house-2 to Stage 2 & detaches roof_front!
    castRuneSync(runeSystem, camera, world, star, debris, physics);
    assert.equal(house2.damageStage, 2, '2nd Star onto roof advances house-2 to Stage 2');
    const roofFrontDetached = house2.sections.some((s) => s.key === 'roof_front' && s.detached);
    assert.equal(roofFrontDetached, true, 'Stage 2 roof hit detaches roof_front section');

    // Cast 3rd Star onto roof -> collapses house-2 to Stage 3!
    castRuneSync(runeSystem, camera, world, star, debris, physics);
    assert.equal(house2.damageStage, 3, '3rd Star collapses house-2 to Stage 3');

    // 5. Detached roof section falls under gravity & collides with y=0 terrain
    // Let's track a fresh detached roof_front on house-3 (Alderman Manor, high y=6.87m!)
    const house3 = buildings.find((b) => b.id === 'house-3')!;
    house3.group.updateMatrixWorld(true);
    const roof3Target = new THREE.Vector3(0, 6.8, 1.4).applyMatrix4(house3.group.matrixWorld);
    const cam3Roof = new THREE.Vector3(0, 6.5, 13.0).applyMatrix4(house3.group.matrixWorld);
    aimCameraAtWorldPoint(camera, cam3Roof, roof3Target);
    castRuneSync(runeSystem, camera, world, star, debris, physics);
    assert.equal(house3.damageStage, 1);
    castRuneSync(runeSystem, camera, world, star, debris, physics);
    assert.equal(house3.damageStage, 2);

    const roof3 = house3.sections.find((s) => s.key === 'roof_front')!;
    assert.equal(roof3.detached, true, 'house-3 roof_front detached at Stage 2');
    const roofStartY = roof3.mesh.position.y;
    assert.ok(roofStartY > 3.5, `Detached 2-story roof starts elevated (y=${roofStartY.toFixed(2)})`);
    for (let f = 0; f < 90; f++) {
      debris.update(0.03);
      physics.movePlayer(0, -0.05, 0);
    }
    const roofEndY = roof3.mesh.position.y;
    assert.ok(roofEndY < roofStartY - 1.5, `Detached roof fell under gravity (${roofStartY.toFixed(2)} -> ${roofEndY.toFixed(2)})`);
    assert.ok(roofEndY >= -0.5, `Detached roof collided with ground terrain (y=${roofEndY.toFixed(2)})`);

    // 6. Triangle Rune onto porch floorboards breaks targeted planks WITHOUT collapsing whole house
    const brokenBefore = house4.floorboards.filter((p) => p.broken).length;
    assert.equal(brokenBefore, 0, 'house-4 porch floorboards start intact after upper wall hit');
    const house4FloorTarget = new THREE.Vector3(-0.32, 0.35, 3.18).applyMatrix4(house4.group.matrixWorld);
    const cam4Porch = new THREE.Vector3(0, 2.1, 9.2).applyMatrix4(house4.group.matrixWorld);
    aimCameraAtWorldPoint(camera, cam4Porch, house4FloorTarget);
    const healthBeforePorch = house4.health;
    const triangle = makeTriangleStroke(0.5, 0.5, 0.14, 0.22);
    const triRes = castRuneSync(runeSystem, camera, world, triangle, debris, physics);
    assert.equal(triRes.committed, true, 'Triangle Rune commits');
    const brokenPlanks = house4.floorboards.filter((p) => p.broken);
    assert.ok(brokenPlanks.length >= 1, 'Triangle Rune breaks targeted porch floorboards');
    assert.equal(
      brokenPlanks.every((p) => p.colliderHandle === null),
      true,
      'Broken floorboards have their static Rapier collider removed'
    );
    assert.ok(house4.damageStage < 3, 'Breaking floorboards must NOT collapse the entire house');
    assert.equal(house4.health, healthBeforePorch, 'Floorboard-targeted cast leaves main house intact');

    // 7. Strict 32-body debris cap holds even when collapsing all remaining houses
    for (const b of buildings) {
      if (b.damageStage === 3) continue;
      b.group.updateMatrixWorld(true);
      const t = new THREE.Vector3(0, 2.0, 2.3).applyMatrix4(b.group.matrixWorld);
      const c = new THREE.Vector3(0, 2.2, 11.0).applyMatrix4(b.group.matrixWorld);
      aimCameraAtWorldPoint(camera, c, t);
      for (let k = 0; k < 4 && b.damageStage < 3; k++) {
        castRuneSync(runeSystem, camera, world, circle, debris, physics);
        assert.ok(
          debris.activeDebrisCount <= GAME_CONFIG.destruction.maxActiveDebris,
          `Active debris (${debris.activeDebrisCount}) must stay <= ${GAME_CONFIG.destruction.maxActiveDebris}`
        );
      }
    }

    physics.dispose();
    console.log('✓ Suite 1 passed (wall, roof, floorboards, stages 0->3, gravity/terrain, 0-damage guards, 32-body cap)');
  }

  // =========================================================================
  // SUITE 2: Static Wall Collision Blocking -> Removal After Rune Destruction
  //          + Detached Wall Gravity + Permanent Ground Integrity
  // =========================================================================
  {
    const physics = await PhysicsWorld.create();
    const { world, buildings, debris, runeSystem, camera } = createTestWorld(physics);

    const house1 = buildings.find((b) => b.id === 'house-1')!;
    house1.group.updateMatrixWorld(true);

    // Position player right in front of house-1 front wall, walking toward interior
    // First compute house-1 local -> world axes
    const frontOutside = new THREE.Vector3(0, 0.9, 3.6).applyMatrix4(house1.group.matrixWorld);
    const insideHouse = new THREE.Vector3(0, 0.9, 1.0).applyMatrix4(house1.group.matrixWorld);
    const stepVec = insideHouse.clone().sub(frontOutside).normalize();

    // Teleport kinematic player to frontOutside via PhysicsWorld charBody (movePlayer deltas)
    const curFoot = physics.getPlayerFootPosition();
    physics.movePlayer(frontOutside.x - curFoot.x, 0, frontOutside.z - curFoot.z);

    // Attempt to walk 2.6m straight through intact front wall -> MUST BE BLOCKED!
    for (let i = 0; i < 40; i++) {
      physics.movePlayer(stepVec.x * 0.08, -0.05, stepVec.z * 0.08);
    }
    const blockedPos = physics.getPlayerFootPosition();
    const distToHouseCenterBlocked = Math.hypot(blockedPos.x - house1.center.x, blockedPos.z - house1.center.z);
    assert.ok(
      distToHouseCenterBlocked > 2.35,
      `Intact front wall blocks player movement (dist=${distToHouseCenterBlocked.toFixed(2)}m)`
    );

    // Now blast house-1 front wall to Stage 2 so wall_front detaches!
    const wallTarget = new THREE.Vector3(0, 1.9, 2.36).applyMatrix4(house1.group.matrixWorld);
    const camFront = new THREE.Vector3(0, 2.2, 11.5).applyMatrix4(house1.group.matrixWorld);
    aimCameraAtWorldPoint(camera, camFront, wallTarget);
    const circle = makeCircleStroke(0.5, 0.5, 0.14, 0.22);

    castRuneSync(runeSystem, camera, world, circle, debris, physics); // Stage 1
    castRuneSync(runeSystem, camera, world, circle, debris, physics); // Stage 2 -> detaches wall_front!
    assert.equal(house1.damageStage, 2, 'house-1 reaches Stage 2');

    const wallFront = house1.sections.find((s) => s.key === 'wall_front')!;
    assert.equal(wallFront.detached, true, 'wall_front detached when targeted at Stage 2');
    assert.equal(wallFront.colliderHandles.length, 0, 'Detached wall_front collider removed');

    // Detached wall falls under gravity toward ground & collides cleanly
    const wallStartY = wallFront.mesh.position.y;
    for (let f = 0; f < 80; f++) {
      debris.update(0.03);
      physics.movePlayer(0, -0.05, 0);
    }
    assert.ok(wallFront.mesh.position.y < wallStartY, 'Detached wall moves under gravity');
    assert.ok(wallFront.mesh.position.y >= -0.6, 'Detached wall stays on terrain (no endless fall)');

    // Walk forward again -> player now walks smoothly through where wall_front used to be!
    for (let i = 0; i < 40; i++) {
      physics.movePlayer(stepVec.x * 0.08, -0.05, stepVec.z * 0.08);
    }
    const enteredPos = physics.getPlayerFootPosition();
    const distToHouseCenterAfter = Math.hypot(enteredPos.x - house1.center.x, enteredPos.z - house1.center.z);
    assert.ok(
      distToHouseCenterAfter < 1.9,
      `Destroyed wall allows player passage with no invisible wall (dist=${distToHouseCenterAfter.toFixed(2)}m)`
    );

    // Collapse house-1 completely to Stage 3 and check permanent ground collider integrity
    castRuneSync(runeSystem, camera, world, circle, debris, physics);
    assert.equal(house1.damageStage, 3, 'house-1 collapses to Stage 3');
    for (let i = 0; i < 20; i++) {
      const res = physics.movePlayer(0, -0.4, 0);
      assert.equal(res.grounded, true, 'Permanent ground remains solid after full collapse');
      assert.ok(res.y >= 0 && res.y < 1.0, `Player stays on ground/plinth (y=${res.y.toFixed(2)})`);
    }

    physics.dispose();
    console.log('✓ Suite 2 passed (intact wall blocks, detached wall opens passage & falls, ground stays solid)');
  }

  // =========================================================================
  // SUITE 3: Fireball Destruction Preserved + Gesture Stability Preserved
  // =========================================================================
  {
    const physics = await PhysicsWorld.create();
    const { world, buildings, debris, fireballs, camera } = createTestWorld(physics);

    const house1 = buildings.find((b) => b.id === 'house-1')!;
    house1.group.updateMatrixWorld(true);
    const wallTarget = new THREE.Vector3(0, 1.9, 2.36).applyMatrix4(house1.group.matrixWorld);
    const camFront = new THREE.Vector3(0, 2.2, 9.0).applyMatrix4(house1.group.matrixWorld);
    aimCameraAtWorldPoint(camera, camFront, wallTarget);

    const wizardPos = new THREE.Vector3(camFront.x, 1.5, camFront.z - 2);
    const mockWizard: PlayableWizardRig = {
      root: new THREE.Group(),
      setMovementState: () => {},
      setUpperBodyAimYawOffset: () => {},
      getStaffTipWorldPosition: (out) => out.copy(wizardPos),
      update: () => {},
      dispose: () => {},
    };
    mockWizard.root.position.copy(wizardPos);

    fakeNowMs += 2000;
    assert.equal(fireballs.startCharge(100), true, 'Fireball charge starts');
    fireballs.update(0.6, 0.6, mockWizard, world);
    assert.equal(fireballs.releaseAndLaunch(camera, mockWizard, world, () => true), true, 'Fireball launches');
    for (let f = 0; f < 30; f++) {
      fireballs.update(0.02, 0.6 + f * 0.02, mockWizard, world);
      debris.update(0.02);
      physics.movePlayer(0, -0.05, 0);
    }
    assert.equal(house1.damageStage, 1, 'Fireball destruction still advances building to Stage 1');

    // Gesture conflict checks (closed fist -> rune drawing without fireball; fast line -> no swipe)
    const recognizer = new PlayerGestureRecognizer();
    const fistLm = makeHandLandmarks({
      thumbTip: [0.47, 0.56],
      indexTip: [0.46, 0.65],
      indexExt: false,
      middleExt: false,
      ringExt: false,
      pinkyExt: false,
    });
    let startedRune = false;
    let startedFireball = false;
    let sawSwipe = false;
    for (let t = 0; t <= 200; t += 40) {
      const ev = recognizer.update(fistLm, { x: 0.5, y: 0.5 }, t, 1.0, false);
      if (ev.startRuneDraw) startedRune = true;
      if (ev.startFireballCharge) startedFireball = true;
      if (ev.gesture === 'swipe') sawSwipe = true;
    }
    assert.equal(startedRune, true, 'Closed fist enters Rune drawing');
    assert.equal(startedFireball, false, 'Closed fist never triggers Fireball');

    // Move fist horizontally at high velocity -> must NOT trigger swipe/slash
    for (let t = 240; t <= 400; t += 40) {
      const movedFist = makeHandLandmarks({
        thumbTip: [0.47 + (t - 200) * 0.002, 0.56],
        indexTip: [0.46 + (t - 200) * 0.002, 0.65],
      });
      const ev = recognizer.update(movedFist, { x: 0.5 + (t - 200) * 0.002, y: 0.5 }, t, 1.0, false);
      if (ev.gesture === 'swipe') sawSwipe = true;
      if (ev.startFireballCharge) startedFireball = true;
    }
    assert.equal(sawSwipe, false, 'Fast stroke never triggers accidental swipe');
    assert.equal(startedFireball, false, 'Rune drawing suppresses Fireball pinch');

    // Open palm cancels Rune without Fireball
    const openLm = makeHandLandmarks({
      thumbTip: [0.35, 0.52],
      indexTip: [0.46, 0.35],
      indexExt: true,
      middleExt: true,
      ringExt: true,
      pinkyExt: true,
    });
    let cancelledRune = false;
    for (let t = 440; t <= 800; t += 40) {
      const ev = recognizer.update(openLm, { x: 0.5, y: 0.5 }, t, 1.0, false);
      if (ev.cancelRuneDraw) cancelledRune = true;
      if (ev.startFireballCharge) startedFireball = true;
    }
    assert.equal(cancelledRune, true, 'Open palm cancels Rune cleanly');
    assert.equal(startedFireball, false, 'Open palm cancel does not trigger Fireball');

    physics.dispose();
    console.log('✓ Suite 3 passed (Fireball destruction & gesture conflict fixes preserved)');
  }

  console.log('\nALL MILESTONE D AUTOMATED TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
