
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";

// Minimal DOM Canvas/Document shim for headless Node physics & Three.js tests
let fakeNowMs = 10_000;
Object.defineProperty(globalThis, "performance", {
  configurable: true,
  value: { now: () => fakeNowMs },
});

const stubGradient = { addColorStop: () => {} };
const stubCtx = {
  createRadialGradient: () => stubGradient,
  createLinearGradient: () => stubGradient,
  fillStyle: "",
  strokeStyle: "",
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

import {
  AetherstepController,
  computeCameraRelativeDashDirection,
} from "../src/game/Aetherstep";
import {
  ArcaneRuneSystem,
  RuneCommitResult,
} from "../src/game/ArcaneRuneSystem";
import { DebrisManager } from "../src/game/DebrisManager";
import { FireballSystem } from "../src/game/FireballSystem";
import { GAME_CONFIG } from "../src/game/GameConfig";
import { ImpactAudioManager } from "../src/game/ImpactAudio";
import { LightningCastResult, LightningSystem } from "../src/game/LightningSystem";
import { PhysicsWorld } from "../src/game/PhysicsWorld";
import { SpellInputController } from "../src/game/SpellInput";
import { loadSettings, saveSettings } from "../src/game/Storage";
import { RunePoint2D } from "../src/game/RuneGeometry";
import { SandboxEngine } from "../src/game/SandboxEngine";
import {
  buildGrimoirePages,
  getGrimoireSpellLiveStatus,
  GRIMOIRE_PAGES,
  resolveExclusiveModalOpen,
  resolveGrimoireKeyAction,
  stepGrimoirePage,
} from "../src/game/GrimoireData";
import {
  applyBuildingImpact,
  buildMedievalHouses,
  BuildingStructure,
  RuneBlastOutcome,
} from "../src/game/VillageBuildings";
import { VillageTextureSet } from "../src/game/VillageTextures";
import { VillageWorldHandles } from "../src/game/VillageWorld";
import { createPlayableWizard, PlayableWizardRig } from "../src/game/Wizard";
import { NormalizedLandmark } from "../src/vision/HandTracker";
import {
  mapRuneTrackingCoordinate,
  OneEuroFilter,
  PlayerGestureRecognizer,
} from "../src/vision/GestureRecognizer";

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

function makeCircleStroke(
  cx = 0.5,
  cy = 0.5,
  rx = 0.14,
  ry = 0.22,
  n = 48,
): RunePoint2D[] {
  const pts: RunePoint2D[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function makeTriangleStroke(
  cx = 0.5,
  cy = 0.5,
  rx = 0.14,
  ry = 0.22,
): RunePoint2D[] {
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
      pts.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
  }

  pts.push({ ...corners[0] });
  return pts;
}

function makeStarStroke(
  cx = 0.5,
  cy = 0.5,
  rx = 0.15,
  ry = 0.25,
): RunePoint2D[] {
  // 5-point pentagram traversal order: 0 -> 2 -> 4 -> 1 -> 3 -> 0
  const verts: RunePoint2D[] = [];

  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    verts.push({
      x: cx + Math.cos(a) * rx,
      y: cy + Math.sin(a) * ry,
    });
  }

  const order = [0, 2, 4, 1, 3, 0];
  const pts: RunePoint2D[] = [];

  for (let s = 0; s < order.length - 1; s++) {
    const a = verts[order[s]];
    const b = verts[order[s + 1]];

    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      pts.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
  }

  pts.push({ ...verts[0] });
  return pts;
}

function makeThinFlatStroke(): RunePoint2D[] {
  // Valid but narrow/thin rectangle loop (~0.10 x 0.28 normalized)
  return [
    ...Array.from({ length: 12 }, (_, i) => ({
      x: 0.48 + (i / 12) * 0.04,
      y: 0.36,
    })),
    ...Array.from({ length: 12 }, (_, i) => ({
      x: 0.52,
      y: 0.36 + (i / 12) * 0.26,
    })),
    ...Array.from({ length: 12 }, (_, i) => ({
      x: 0.52 - (i / 12) * 0.04,
      y: 0.62,
    })),
    ...Array.from({ length: 12 }, (_, i) => ({
      x: 0.48,
      y: 0.62 - (i / 12) * 0.26,
    })),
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
    new THREE.MeshBasicMaterial(),
  );

  ground.userData.destructible = {
    kind: "ground",
    surfaceMaterial: "ground",
  };

  group.add(ground);
  collidableTargets.push(ground);

  const textures = createDummyTextures();
  const buildings = buildMedievalHouses(
    group,
    textures,
    physics,
    true,
    (x) => x,
  );

  for (const b of buildings) {
    collidableTargets.push(b.group);
  }

  scene.add(group);
  scene.updateMatrixWorld(true);

  const world: VillageWorldHandles = {
    group,
    buildings,
    collidableTargets,
    getZoneName: () => "Village Square",
    setQuality: () => {},
    update: () => {},
    dispose: () => {},
  };

  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  audio.updateSettings(true, 0);

  const burstOutcomes: RuneBlastOutcome[] = [];
  const runeSystem = new ArcaneRuneSystem(
    scene,
    physics,
    debris,
    audio,
  );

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
  target: THREE.Vector3,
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
  stepThroughBurst = true,
): RuneCommitResult {
  fakeNowMs += GAME_CONFIG.spells.arcaneRune.cooldownMs + 100;

  const started = runeSystem.startDrawing(
    "keyboard",
    stroke[0].x,
    stroke[0].y,
    100,
  );

  assert.equal(started, true, "startDrawing should succeed");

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
}): NormalizedLandmark[] {
  const lm: NormalizedLandmark[] = Array.from({ length: 21 }, () => ({
    x: 0.5,
    y: 0.65,
    z: 0,
  }));

  lm[0] = { x: 0.5, y: 0.78, z: 0 };
  lm[5] = { x: 0.46, y: 0.58, z: 0 };
  lm[9] = { x: 0.5, y: 0.56, z: 0 };
  lm[13] = { x: 0.54, y: 0.58, z: 0 };
  lm[17] = { x: 0.58, y: 0.61, z: 0 };

  lm[1] = { x: 0.42, y: 0.72, z: 0 };
  lm[2] = { x: 0.4, y: 0.66, z: 0 };
  lm[3] = { x: 0.39, y: 0.6, z: 0 };
  lm[4] = {
    x: opts.thumbTip[0],
    y: opts.thumbTip[1],
    z: 0,
  };

  // Index
  lm[6] = { x: 0.46, y: 0.5, z: 0 };
  lm[7] = { x: 0.46, y: 0.44, z: 0 };
  lm[8] = {
    x: opts.indexTip[0],
    y: opts.indexTip[1],
    z: 0,
  };

  if (!opts.indexExt) {
    lm[6] = { x: 0.46, y: 0.54, z: 0 };
    lm[8] = {
      x: opts.indexTip[0],
      y: 0.65,
      z: 0,
    };
  }

  // Middle
  lm[10] = { x: 0.5, y: 0.48, z: 0 };
  lm[12] = {
    x: 0.5,
    y: opts.middleExt ? 0.34 : 0.63,
    z: 0,
  };

  // Ring
  lm[14] = { x: 0.54, y: 0.5, z: 0 };
  lm[16] = {
    x: 0.54,
    y: opts.ringExt ? 0.37 : 0.64,
    z: 0,
  };

  // Pinky
  lm[18] = { x: 0.58, y: 0.53, z: 0 };
  lm[20] = {
    x: 0.58,
    y: opts.pinkyExt ? 0.42 : 0.66,
    z: 0,
  };

  return lm;
}

async function runTests() {
  console.log(
    "Running EMBERFALL Milestone D Physics & Destruction Test Suite...",
  );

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

    const house1 = buildings.find((b) => b.id === "house-1")!;
    house1.group.updateMatrixWorld(true);

    const wallTarget = new THREE.Vector3(
      0,
      1.9,
      2.36,
    ).applyMatrix4(house1.group.matrixWorld);

    const camFront = new THREE.Vector3(
      0,
      2.2,
      11.5,
    ).applyMatrix4(house1.group.matrixWorld);

    aimCameraAtWorldPoint(camera, camFront, wallTarget);

    // 1. Cancelled Rune deals zero damage.
    fakeNowMs += 2000;

    runeSystem.startDrawing("keyboard", 0.4, 0.4, 100);
    runeSystem.addDrawPoint(0.6, 0.4);
    runeSystem.addDrawPoint(0.6, 0.6);
    runeSystem.cancelDrawing(false, "Cancelled test");

    for (let f = 0; f < 30; f++) {
      runeSystem.update(0.03, f * 0.03, camera);
    }

    assert.equal(house1.health, house1.maxHealth, "Cancelled Rune must deal 0 damage");
    assert.equal(
      burstOutcomes.length,
      0,
      "Cancelled Rune must not trigger burst outcome",
    );

    // 2. Invalid Rune deals zero damage.
    fakeNowMs += 2000;

    runeSystem.startDrawing("keyboard", 0.5, 0.5, 100);
    runeSystem.addDrawPoint(0.51, 0.51);

    const invalidRes = runeSystem.commitDrawing(camera, world, () => true);

    assert.equal(
      invalidRes.committed,
      false,
      "Tiny invalid Rune must not commit",
    );

    for (let f = 0; f < 30; f++) {
      runeSystem.update(0.03, f * 0.03, camera);
    }

    assert.equal(house1.health, house1.maxHealth, "Invalid Rune must deal 0 damage");

    // 3. Materialisation phase must not deal damage before the burst.
    fakeNowMs += 2000;

    const circle = makeCircleStroke(0.5, 0.5, 0.14, 0.22);

    const pendingCommit = castRuneSync(
      runeSystem,
      camera,
      world,
      circle,
      debris,
      physics,
      false,
    );

    assert.equal(pendingCommit.committed, true, "Circle Rune commits");

    for (let f = 0; f < 5; f++) {
      runeSystem.update(0.03, f * 0.03, camera);
    }

    assert.equal(
      house1.health,
      house1.maxHealth,
      "Rune before explosion phase must deal 0 damage",
    );

    assert.equal(
      burstOutcomes.length,
      0,
      "Burst outcome must not fire before explosion phase",
    );

    // Advance beyond the materialisation phase.
    for (let f = 5; f < 50; f++) {
      runeSystem.update(0.03, f * 0.03, camera);
      debris.update(0.03);
      physics.movePlayer(0, -0.05, 0);
    }

    assert.equal(
      burstOutcomes.length,
      1,
      "One committed Rune triggers exactly one damage event",
    );

    assert.equal(
      house1.damageStage,
      1,
      "First circle wall cast advances house-1 to Stage 1",
    );

    assert.ok(
      house1.health < house1.maxHealth && house1.health > house1.maxHealth * 0.65,
      `Single Rune must not skip Stage 1 (hp=${house1.health}/${house1.maxHealth})`,
    );

    assert.ok(
      house1.sections.some((s) => s.health < s.maxHealth),
      "Stage 1 applies localized wear to nearby structural sections",
    );

    // Verify scale-clamped damage.
    const thinScore = burstOutcomes[0].damageApplied;

    const house4 = buildings.find((b) => b.id === "house-4")!;
    house4.group.updateMatrixWorld(true);

    const wall4 = new THREE.Vector3(
      0,
      1.9,
      2.36,
    ).applyMatrix4(house4.group.matrixWorld);

    const cam4 = new THREE.Vector3(
      0,
      2.2,
      11.5,
    ).applyMatrix4(house4.group.matrixWorld);

    aimCameraAtWorldPoint(camera, cam4, wall4);

    const thinRes = castRuneSync(
      runeSystem,
      camera,
      world,
      makeThinFlatStroke(),
      debris,
      physics,
    );

    assert.equal(thinRes.committed, true, "Thin loop commits cleanly");

    const thinOutcome = burstOutcomes[burstOutcomes.length - 1];

    assert.ok(
      thinOutcome.damageApplied <= thinScore,
      `Thin stroke (${thinOutcome.damageApplied}) should not exceed bold circle (${thinScore})`,
    );

    assert.ok(
      thinOutcome.damageApplied >=
        Math.round(
          GAME_CONFIG.spells.arcaneRune.baseDamage *
            GAME_CONFIG.spells.arcaneRune.minScaleDamageFactor,
        ) - 1,
      "Damage stays above minScaleDamageFactor floor",
    );

    // 4. Star Rune damages the roof.
    const house2 = buildings.find((b) => b.id === "house-2")!;
    house2.group.updateMatrixWorld(true);

    const roof2Target = new THREE.Vector3(
      -0.6,
      4.4,
      1.35,
    ).applyMatrix4(house2.group.matrixWorld);

    const cam2Roof = new THREE.Vector3(
      0,
      4.8,
      12.5,
    ).applyMatrix4(house2.group.matrixWorld);

    aimCameraAtWorldPoint(camera, cam2Roof, roof2Target);

    const star = makeStarStroke(0.5, 0.5, 0.16, 0.26);

    const starRes = castRuneSync(
      runeSystem,
      camera,
      world,
      star,
      debris,
      physics,
    );

    assert.equal(starRes.committed, true, "5-point Star Rune commits");
    assert.equal(
      starRes.usedOutlineFallback,
      true,
      "Star uses outline-only fallback",
    );

    // First Star on house-2 (210 HP): advances to Stage 1
    assert.equal(
      house2.damageStage,
      1,
      "Star onto roof advances house-2 to Stage 1",
    );

    // Advance to Stage 2: roof tile clusters detach
    for (let k = 0; k < 4 && house2.damageStage < 2; k++) {
      castRuneSync(runeSystem, camera, world, star, debris, physics);
    }
    assert.equal(
      house2.damageStage,
      2,
      "Continued Star casts advance house-2 to Stage 2",
    );

    const tileDetached = house2.sections.some(
      (s) => s.key.startsWith("roof_tile_") && s.detached,
    );
    assert.equal(
      tileDetached,
      true,
      "Stage 2 detaches loose roof tile cluster",
    );

    // Advance to Stage 3: primary roof_front section detaches
    for (let k = 0; k < 4 && house2.damageStage < 3; k++) {
      castRuneSync(runeSystem, camera, world, star, debris, physics);
    }
    assert.equal(
      house2.damageStage,
      3,
      "Continued Star casts advance house-2 to Stage 3",
    );

    const roofFrontDetached = house2.sections.some(
      (s) => s.key === "roof_front" && s.detached,
    );
    assert.equal(
      roofFrontDetached,
      true,
      "Stage 3 roof hit detaches roof_front section",
    );

    // Finish collapsing house-2 to Stage 5
    for (let k = 0; k < 6 && house2.damageStage < 5; k++) {
      castRuneSync(runeSystem, camera, world, star, debris, physics);
    }
    assert.equal(
      house2.damageStage,
      5,
      "Continued Star casts collapse house-2 to Stage 5",
    );

    // 5. Detached roof section falls and collides with terrain.
    const house3 = buildings.find((b) => b.id === "house-3")!;
    house3.group.updateMatrixWorld(true);

    const roof3Target = new THREE.Vector3(
      0,
      6.8,
      1.4,
    ).applyMatrix4(house3.group.matrixWorld);

    const cam3Roof = new THREE.Vector3(
      0,
      6.5,
      13.0,
    ).applyMatrix4(house3.group.matrixWorld);

    aimCameraAtWorldPoint(camera, cam3Roof, roof3Target);

    for (let k = 0; k < 8 && house3.damageStage < 3; k++) {
      castRuneSync(runeSystem, camera, world, star, debris, physics);
    }
    assert.equal(house3.damageStage, 3);

    const roof3 = house3.sections.find((s) => s.key === "roof_front")!;

    assert.equal(
      roof3.detached,
      true,
      "house-3 roof_front detaches at Stage 3",
    );

    const roofStartY = roof3.mesh.position.y;

    assert.ok(
      roofStartY > 3.5,
      `Detached two-story roof starts elevated (y=${roofStartY.toFixed(2)})`,
    );

    for (let f = 0; f < 90; f++) {
      physics.movePlayer(0, 0, 0);
      debris.update(0.03);
    }

    const roofEndY = roof3.mesh.position.y;

    assert.ok(
      roofEndY < roofStartY - 1.5,
      `Detached roof falls under gravity (${roofStartY.toFixed(2)} -> ${roofEndY.toFixed(2)})`,
    );

    assert.ok(
      roofEndY >= -0.5,
      `Detached roof collides with ground terrain (y=${roofEndY.toFixed(2)})`,
    );

    // 6. Triangle Rune breaks targeted porch floorboards.
    const brokenBefore = house4.floorboards.filter(
      (p) => p.broken,
    ).length;

    assert.equal(
      brokenBefore,
      0,
      "house-4 porch floorboards start intact after upper wall hit",
    );

    const house4FloorTarget = new THREE.Vector3(
      -0.32,
      0.35,
      3.18,
    ).applyMatrix4(house4.group.matrixWorld);

    const cam4Porch = new THREE.Vector3(
      0,
      2.1,
      9.2,
    ).applyMatrix4(house4.group.matrixWorld);

    aimCameraAtWorldPoint(camera, cam4Porch, house4FloorTarget);

    const healthBeforePorch = house4.health;

    const triangle = makeTriangleStroke(0.5, 0.5, 0.14, 0.22);

    const triRes = castRuneSync(
      runeSystem,
      camera,
      world,
      triangle,
      debris,
      physics,
    );

    assert.equal(triRes.committed, true, "Triangle Rune commits");

    const brokenPlanks = house4.floorboards.filter(
      (p) => p.broken,
    );

    assert.ok(
      brokenPlanks.length >= 1,
      "Triangle Rune breaks targeted porch floorboards",
    );

    assert.equal(
      brokenPlanks.every((p) => p.colliderHandle === null),
      true,
      "Broken floorboards have their static Rapier collider removed",
    );

    assert.ok(
      house4.damageStage < 5,
      "Breaking floorboards must NOT collapse the entire house",
    );

    assert.equal(
      house4.health,
      healthBeforePorch,
      "Floorboard-targeted cast leaves main house intact",
    );

    // 7. Strict 32-body debris cap.
    for (const b of buildings) {
      if (b.damageStage === 5) continue;

      b.group.updateMatrixWorld(true);

      const t = new THREE.Vector3(
        0,
        2.0,
        2.3,
      ).applyMatrix4(b.group.matrixWorld);

      const c = new THREE.Vector3(
        0,
        2.2,
        11.0,
      ).applyMatrix4(b.group.matrixWorld);

      aimCameraAtWorldPoint(camera, c, t);

      for (let k = 0; k < 14 && b.damageStage < 5; k++) {
        castRuneSync(runeSystem, camera, world, circle, debris, physics);

        assert.ok(
          debris.activeDebrisCount <=
            GAME_CONFIG.destruction.maxActiveDebris,
          `Active debris (${debris.activeDebrisCount}) must stay <= ${GAME_CONFIG.destruction.maxActiveDebris}`,
        );
      }
    }

    physics.dispose();

    console.log(
      "✓ Suite 1 passed (wall, roof, floorboards, stages 0->5, gravity/terrain, 0-damage guards, 32-body cap)",
    );
  }

  // =========================================================================
  // SUITE 2: Static Wall Collision Blocking -> Removal After Rune Destruction
  //          + Detached Wall Gravity + Permanent Ground Integrity
  // =========================================================================
  {
    const physics = await PhysicsWorld.create();

    const { world, buildings, debris, runeSystem, camera } =
      createTestWorld(physics);

    const house1 = buildings.find((b) => b.id === "house-1")!;
    house1.group.updateMatrixWorld(true);

    const frontOutside = new THREE.Vector3(
      2.2,
      0.9,
      3.7,
    ).applyMatrix4(house1.group.matrixWorld);

    const insideHouse = new THREE.Vector3(
      2.2,
      0.9,
      0.7,
    ).applyMatrix4(house1.group.matrixWorld);

    const stepVec = insideHouse.clone().sub(frontOutside).normalize();

    // Teleport the player to the test position.
    const curFoot = physics.getPlayerFootPosition();

    physics.movePlayer(
      frontOutside.x - curFoot.x,
      0,
      frontOutside.z - curFoot.z,
    );

    // Intact front wall must block the player.
    for (let i = 0; i < 40; i++) {
      physics.movePlayer(
        stepVec.x * 0.08,
        -0.05,
        stepVec.z * 0.08,
      );
    }

    const blockedPos = physics.getPlayerFootPosition();

    const distToHouseCenterBlocked = Math.hypot(
      blockedPos.x - house1.center.x,
      blockedPos.z - house1.center.z,
    );

    assert.ok(
      distToHouseCenterBlocked > 2.8,
      `Intact front wall blocks player movement (dist=${distToHouseCenterBlocked.toFixed(2)}m)`,
    );

    // Aim at the front wall.
    const wallTarget = new THREE.Vector3(
      0,
      1.9,
      2.36,
    ).applyMatrix4(house1.group.matrixWorld);

    const camFront = new THREE.Vector3(
      0,
      2.2,
      11.5,
    ).applyMatrix4(house1.group.matrixWorld);

    aimCameraAtWorldPoint(camera, camFront, wallTarget);

    const circle = makeCircleStroke(0.5, 0.5, 0.14, 0.22);

    // Stage 1: damage the building.
    castRuneSync(runeSystem, camera, world, circle, debris, physics);

    const wallFront = house1.sections.find(
      (s) => s.key === "wall_front",
    )!;

    assert.equal(
      wallFront.detached,
      false,
      "Front wall remains attached at Stage 1",
    );

    // Record the wall's original world-space centre BEFORE detachment.
    const wallBounds = new THREE.Box3();

    wallFront.mesh.updateWorldMatrix(true, true);

    const wallStartY = wallBounds
      .setFromObject(wallFront.mesh)
      .getCenter(new THREE.Vector3()).y;

    // Move the player away from the detached wall.
    physics.movePlayer(
      -stepVec.x * 0.9,
      0,
      -stepVec.z * 0.9,
    );
    // Advance to Stage 2 first so the next breaching cast triggers Stage 3 wall detachment
    for (let k = 0; k < 5 && house1.damageStage < 2; k++) {
      castRuneSync(runeSystem, camera, world, circle, debris, physics);
    }
    // Commit Stage 3 wall breach without advancing the burst animation automatically.
    const stage3Result = castRuneSync(
      runeSystem,
      camera,
      world,
      circle,
      debris,
      physics,
      false,
    );

    assert.equal(
      stage3Result.committed,
      true,
      "Stage 3 breach Rune commits",
    );

    const fixedDelta = 1 / 60;

    let wallDetachedObserved = false;
    let wallPeakY = -Infinity;
    let wallEndY = NaN;

    // Advance Rune animation and Rapier in fixed steps.
    for (let f = 0; f < 120; f++) {
      runeSystem.update(
        fixedDelta,
        f * fixedDelta,
        camera,
      );

      // Capture the wall immediately when the explosion detaches it.
      // This happens before the first Rapier step applies its impulse.
      if (!wallDetachedObserved && wallFront.detached) {
        wallFront.mesh.updateWorldMatrix(true, true);

        const detachedStartY = wallBounds
          .setFromObject(wallFront.mesh)
          .getCenter(new THREE.Vector3()).y;

        assert.ok(
          Math.abs(detachedStartY - wallStartY) < 2.5,
          `Detached wall starts near its original position (${wallStartY.toFixed(2)} -> ${detachedStartY.toFixed(2)})`,
        );

        wallDetachedObserved = true;
      }

      // Advance Rapier first.
      physics.movePlayer(0, 0, 0);

      // Synchronize Three.js debris meshes after Rapier steps.
      debris.update(fixedDelta);

      if (wallDetachedObserved) {
        wallFront.mesh.updateWorldMatrix(true, true);

        const currentY = wallBounds
          .setFromObject(wallFront.mesh)
          .getCenter(new THREE.Vector3()).y;

        wallPeakY = Math.max(wallPeakY, currentY);
        wallEndY = currentY;
      }
    }

    // Verify Stage 3 breach destruction and collider removal.
    assert.ok(
      house1.damageStage >= 3,
      `House reaches Stage >= 3 (got ${house1.damageStage})`,
    );

    assert.equal(
      wallFront.detached,
      true,
      "Front wall detaches",
    );

    assert.equal(
      wallFront.colliderHandles.length,
      0,
      "Detached wall colliders are removed",
    );

    assert.equal(
      wallDetachedObserved,
      true,
      "Detached wall is observed in the physics simulation",
    );

    // The wall should rise above its original height from the explosion impulse.
    assert.ok(
      wallPeakY > wallStartY + 0.1,
      `Detached wall receives upward impulse (start ${wallStartY.toFixed(2)} -> peak ${wallPeakY.toFixed(2)})`,
    );

    // Gravity should subsequently bring the wall down.
    assert.ok(
      wallEndY < wallPeakY - 0.15,
      `Detached wall falls under gravity (peak ${wallPeakY.toFixed(2)} -> end ${wallEndY.toFixed(2)})`,
    );

    // The wall must remain supported by permanent terrain.
    assert.ok(
      wallEndY >= -0.6,
      `Detached wall stays on terrain (world center y=${wallEndY.toFixed(2)})`,
    );

    // The static opening must be clear; fallen dynamic rubble may still occupy the doorway.
    const staticPassage = physics.castStaticRay(
      { x: frontOutside.x, y: 1, z: frontOutside.z },
      { x: stepVec.x, y: 0, z: stepVec.z },
      4,
    );
    assert.equal(
      staticPassage,
      null,
      "Detached wall leaves no static collider blocking the entrance",
    );

    // Collapse the house to Stage 5 and verify permanent ground integrity.
    for (let k = 0; k < 8 && house1.damageStage < 5; k++) {
      castRuneSync(runeSystem, camera, world, circle, debris, physics);
    }

    assert.equal(
      house1.damageStage,
      5,
      "House-1 collapses to Stage 5",
    );

    for (let i = 0; i < 20; i++) {
      const res = physics.movePlayer(0, -0.4, 0);

      assert.equal(
        res.grounded,
        true,
        "Permanent ground remains solid after full collapse",
      );

      assert.ok(
        res.y >= 0 && res.y < 1.0,
        `Player stays on ground/plinth (y=${res.y.toFixed(2)})`,
      );
    }

    physics.dispose();

    console.log(
      "✓ Suite 2 passed (intact wall blocks, detached wall opens passage & falls, ground stays solid)",
    );
  }

  // =========================================================================
  // SUITE 3: Fireball Destruction Preserved + Gesture Stability Preserved
  // =========================================================================
  {
    const physics = await PhysicsWorld.create();

    const { world, buildings, debris, runeSystem, fireballs, camera } =
      createTestWorld(physics);

    const house1 = buildings.find((b) => b.id === "house-1")!;
    house1.group.updateMatrixWorld(true);

    const wallTarget = new THREE.Vector3(
      0,
      1.9,
      2.36,
    ).applyMatrix4(house1.group.matrixWorld);

    const camFront = new THREE.Vector3(
      0,
      2.2,
      9.0,
    ).applyMatrix4(house1.group.matrixWorld);

    aimCameraAtWorldPoint(camera, camFront, wallTarget);

    const wizardPos = new THREE.Vector3(
      camFront.x,
      1.5,
      camFront.z - 2,
    );

    const mockWizard: PlayableWizardRig = {
      root: new THREE.Group(),
      upperBodyPivot: new THREE.Group(),
      setMovementState: () => {},
      setUpperBodyAimYawOffset: () => {},
      getStaffTipWorldPosition: (out) => out.copy(wizardPos),
      update: () => {},
      dispose: () => {},
    };

    mockWizard.root.position.copy(wizardPos);

    fakeNowMs += 2000;

    assert.equal(
      fireballs.startCharge(100),
      true,
      "Fireball charge starts",
    );

    fireballs.update(0.6, 0.6, mockWizard, world);

    assert.equal(
      fireballs.releaseAndLaunch(camera, mockWizard, world, () => true),
      true,
      "Fireball launches",
    );

    for (let f = 0; f < 30; f++) {
      fireballs.update(0.02, 0.6 + f * 0.02, mockWizard, world);
      physics.movePlayer(0, 0, 0);
      debris.update(0.02);
    }

    assert.equal(
      house1.damageStage,
      1,
      "Fireball destruction still advances building to Stage 1",
    );

    // Interior floorboards remain supported after wall and roof sections detach.
    const interiorHouse = buildings.find((b) => b.id === "house-6")!;
    interiorHouse.group.updateMatrixWorld(true);
    const interiorPlanks = interiorHouse.floorboards.filter((p) =>
      p.id.includes("-interior-"),
    );
    assert.equal(interiorPlanks.length, 16, "Interior floor is made of modular boards");
    assert.equal(
      interiorPlanks.every(
        (p) =>
          p.colliderHandle !== null &&
          p.mesh.userData.destructible?.kind === "floorboard",
      ),
      true,
      "Each interior board has a floorboard tag and static collider",
    );

    const houseImpact = interiorHouse.center.clone();
    assert.equal(
      applyBuildingImpact(
        buildings,
        interiorHouse.id,
        34,
        houseImpact,
        physics,
        debris,
      ).newStage,
      1,
      "First wall hit advances the interior house to Stage 1",
    );
    assert.equal(
      applyBuildingImpact(
        buildings,
        interiorHouse.id,
        34,
        houseImpact,
        physics,
        debris,
      ).newStage,
      2,
      "Second wall hit advances the interior house to Stage 2",
    );
    assert.equal(
      applyBuildingImpact(
        buildings,
        interiorHouse.id,
        34,
        houseImpact,
        physics,
        debris,
      ).newStage,
      3,
      "Third wall hit advances the interior house to Stage 3 (wall & roof breach)",
    );
    assert.ok(
      interiorHouse.sections.some(
        (s) => s.detached && s.key.startsWith("wall_"),
      ) &&
        interiorHouse.sections.some(
          (s) =>
            s.detached &&
            (s.key.startsWith("roof_front") ||
              s.key.startsWith("roof_back")),
        ),
      "Wall and roof sections detach while interior floor remains intact",
    );

    const runeBoard = interiorPlanks[8];
    const runeBoardCollider = runeBoard.colliderHandle!;
    const runeBoardPosition = runeBoard.mesh.getWorldPosition(new THREE.Vector3());
    const supportedFloorHit = physics.castStaticRay(
      {
        x: runeBoardPosition.x,
        y: runeBoardPosition.y + 1,
        z: runeBoardPosition.z,
      },
      { x: 0, y: -1, z: 0 },
      2,
    );
    assert.equal(
      supportedFloorHit?.colliderHandle,
      runeBoardCollider,
      "Intact interior board remains physically supported after wall and roof damage",
    );

    // Arcane Rune breaks an interior board through its normal tagged floorboard path.
    const runeBoardWorld = {
      ...world,
      collidableTargets: [runeBoard.mesh],
    };
    const runeBoardTarget = runeBoard.mesh.getWorldPosition(new THREE.Vector3());
    aimCameraAtWorldPoint(
      camera,
      runeBoardTarget.clone().add(new THREE.Vector3(0.2, 6, 0.2)),
      runeBoardTarget,
    );
    const runeDebrisBefore = debris.activeDebrisCount;
    const interiorRuneResult = castRuneSync(
      runeSystem,
      camera,
      runeBoardWorld,
      makeCircleStroke(),
      debris,
      physics,
    );
    assert.equal(interiorRuneResult.committed, true, "Interior floor Rune commits");
    assert.equal(runeBoard.broken, true, "Arcane Rune breaks an interior floorboard");
    assert.equal(runeBoard.colliderHandle, null, "Rune removes broken board collider");
    const runeBoardStaticHitAfterBreak = physics.castStaticRay(
      {
        x: runeBoardPosition.x,
        y: runeBoardPosition.y + 1,
        z: runeBoardPosition.z,
      },
      { x: 0, y: -1, z: 0 },
      2,
    );
    assert.ok(
      runeBoardStaticHitAfterBreak &&
        runeBoardStaticHitAfterBreak.distance > 0.8 &&
        runeBoardStaticHitAfterBreak.colliderHandle !== runeBoardCollider,
      "Rune removes the board collider so the ray reaches the foundation below",
    );
    assert.ok(
      debris.activeDebrisCount > runeDebrisBefore,
      "Rune spawns interior floorboard as dynamic Rapier debris",
    );

    // Fireball breaks a different interior board and its debris settles on the permanent plinth.
    const fireballBoard = interiorPlanks[1];
    assert.equal(
      fireballBoard.broken,
      false,
      "Arcane Rune leaves the distant interior board intact for the Fireball check",
    );
    const fireballBoardCollider = fireballBoard.colliderHandle!;
    const fireballBoardOriginalPosition = fireballBoard.mesh.getWorldPosition(new THREE.Vector3());
    fireballBoard.mesh.position.y += 1.14;
    interiorHouse.group.updateMatrixWorld(true);
    const fireballBoardTarget = fireballBoard.mesh.getWorldPosition(new THREE.Vector3());
    const fireballBoardWorld = {
      ...world,
      collidableTargets: [fireballBoard.mesh],
    };
    aimCameraAtWorldPoint(
      camera,
      fireballBoardTarget.clone().add(new THREE.Vector3(0.2, 6, 0.2)),
      fireballBoardTarget,
    );
    wizardPos.copy(camera.position);
    mockWizard.root.position.copy(wizardPos);
    fakeNowMs += 2000;
    assert.equal(fireballs.startCharge(100), true, "Interior test Fireball charge starts");
    fireballs.update(0.6, 1.2, mockWizard, fireballBoardWorld);
    assert.equal(
      fireballs.releaseAndLaunch(camera, mockWizard, fireballBoardWorld, () => true),
      true,
      "Interior test Fireball launches",
    );
    for (let f = 0; f < 30 && !fireballBoard.broken; f++) {
      fireballs.update(0.02, 1.2 + f * 0.02, mockWizard, fireballBoardWorld);
      physics.movePlayer(0, 0, 0);
      debris.update(0.02);
    }
    assert.equal(fireballBoard.broken, true, "Fireball breaks an interior floorboard");
    assert.equal(fireballBoard.colliderHandle, null, "Fireball removes broken board collider");
    const fireballBoardRayPosition = fireballBoardOriginalPosition
      .clone()
      .add(
        new THREE.Vector3(0.14, 0, 0).applyQuaternion(
          interiorHouse.group.quaternion,
        ),
      );
    const fireballBoardStaticHitAfterBreak = physics.castStaticRay(
      {
        x: fireballBoardRayPosition.x,
        y: fireballBoardRayPosition.y + 1,
        z: fireballBoardRayPosition.z,
      },
      { x: 0, y: -1, z: 0 },
      2,
    );
    assert.ok(
      fireballBoardStaticHitAfterBreak &&
        fireballBoardStaticHitAfterBreak.distance > 0.8 &&
        fireballBoardStaticHitAfterBreak.colliderHandle !== fireballBoardCollider,
      "Fireball removes the board collider so the ray reaches the foundation below",
    );
    assert.ok(
      fireballBoard.mesh.parent !== interiorHouse.group,
      "Fireball detaches the broken board into the dynamic debris group",
    );

    for (let f = 0; f < 3; f++) {
      physics.movePlayer(0, 0, 0);
      debris.update(0.03);
    }
    const fireballBoardMidairY = fireballBoard.mesh.getWorldPosition(new THREE.Vector3()).y;
    for (let f = 0; f < 120; f++) {
      physics.movePlayer(0, 0, 0);
      debris.update(0.03);
    }
    const fireballBoardSettledY = fireballBoard.mesh.getWorldPosition(new THREE.Vector3()).y;
    assert.ok(
      fireballBoardSettledY < fireballBoardMidairY - 0.5,
      "Broken interior board falls under Rapier gravity",
    );
    assert.ok(
      fireballBoardSettledY >= 0.35 && fireballBoardSettledY < 0.8,
      `Broken board collides with permanent foundation (y=${fireballBoardSettledY.toFixed(2)})`,
    );

    // Impact scorch marks fade away rather than remaining as fixed dark blobs.
    const effectScene = new THREE.Scene();
    const effectDebris = new DebrisManager(effectScene, physics);
    effectDebris.spawnImpactFX(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 1, 0),
      "stone",
    );
    const scorch = effectScene.getObjectByName("Impact scorch decal") as THREE.Mesh;
    assert.ok(scorch, "Impact creates its surface scorch decal");
    const scorchMaterial = scorch.material as THREE.MeshBasicMaterial;
    effectDebris.update(0.5);
    assert.equal(
      scorchMaterial.opacity,
      0.56,
      "Scorch decal does not brighten before its fade period",
    );
    effectDebris.update(2.5);
    assert.ok(
      scorchMaterial.opacity > 0 && scorchMaterial.opacity < 0.56,
      "Scorch decal fades after its initial hold",
    );
    effectDebris.update(3.1);
    assert.equal(
      effectScene.getObjectByName("Impact scorch decal"),
      undefined,
      "Scorch decal is removed after its finite lifetime",
    );
    effectDebris.dispose();

    // Gesture conflict checks.
    const makeIndexPoint = (indexX = 0.46) =>
      makeHandLandmarks({
        thumbTip: [0.32, 0.56],
        indexTip: [indexX, 0.34],
        indexExt: true,
        middleExt: false,
        ringExt: false,
        pinkyExt: false,
      });
    const makeClosedFist = () =>
      makeHandLandmarks({
        thumbTip: [0.47, 0.56],
        indexTip: [0.46, 0.65],
        indexExt: false,
        middleExt: false,
        ringExt: false,
        pinkyExt: false,
      });
    const updateGesture = (
      target: PlayerGestureRecognizer,
      landmarks: NormalizedLandmark[] | null,
      timestamp: number,
    ) =>
      target.update(
        landmarks,
        landmarks ? { x: 0.5, y: 0.5 } : null,
        timestamp,
        1.0,
        false,
      );

    // A-B: A stable index point starts Rune drawing once.
    const recognizer = new PlayerGestureRecognizer();
    let runeStartCount = 0;
    for (let t = 0; t <= 160; t += 40) {
      const ev = updateGesture(recognizer, makeIndexPoint(), t);
      if (ev.startRuneDraw) {
        runeStartCount++;
        assert.equal(ev.gesture, "index_point");
        assert.equal(ev.activeSpellMode, "rune_drawing");
      }
    }

    assert.equal(runeStartCount, 1, "Stable index point starts Rune exactly once");

    // C: Fast index-tip movement draws, without Fireball or swipe events.
    const drawPoints: Array<{ x: number; y: number }> = [];
    let fireballStartedDuringRune = false;
    let sawSwipe = false;
    for (let i = 1; i <= 5; i++) {
      const ev = updateGesture(recognizer, makeIndexPoint(0.46 + i * 0.05), 160 + i * 40);
      if (ev.runeDrawPoint) drawPoints.push(ev.runeDrawPoint);
      if (ev.startFireballCharge) fireballStartedDuringRune = true;
      if (ev.gesture === "swipe") sawSwipe = true;
    }

    assert.ok(drawPoints.length >= 2, "Index movement emits Rune draw points");
    assert.ok(
      drawPoints[drawPoints.length - 1].x - drawPoints[0].x > 0.1,
      "Rune draw points follow rapid index-tip movement",
    );
    assert.equal(fireballStartedDuringRune, false, "Rune drawing suppresses Fireball");
    assert.equal(sawSwipe, false, "Rapid index movement never triggers swipe");

    // D-E: A stable closed fist commits this Rune and never starts Fireball.
    let runeCommitCount = 0;
    let fireballStartedByFist = false;
    for (let t = 400; t <= 560; t += 40) {
      const ev = updateGesture(recognizer, makeClosedFist(), t);
      if (ev.commitRuneDraw) {
        runeCommitCount++;
        assert.equal(ev.gesture, "closed_fist");
        assert.equal(ev.activeSpellMode, "cooldown");
      }
      if (ev.startFireballCharge) fireballStartedByFist = true;
    }
    assert.equal(runeCommitCount, 1, "Closed fist commits the existing Rune once");
    assert.equal(fireballStartedByFist, false, "Closed fist never starts Fireball");

    // F: Open palm safely cancels a separate Rune draw.
    const openPalmRecognizer = new PlayerGestureRecognizer();
    for (let t = 0; t <= 160; t += 40) {
      updateGesture(openPalmRecognizer, makeIndexPoint(), t);
    }
    const openLm = makeHandLandmarks({
      thumbTip: [0.35, 0.52],
      indexTip: [0.46, 0.35],
      indexExt: true,
      middleExt: true,
      ringExt: true,
      pinkyExt: true,
    });

    let openPalmCancelledRune = false;
    let fireballStartedByOpenPalm = false;
    for (let t = 200; t <= 520; t += 40) {
      const ev = updateGesture(openPalmRecognizer, openLm, t);
      if (ev.cancelRuneDraw) openPalmCancelledRune = true;
      if (ev.startFireballCharge) fireballStartedByOpenPalm = true;
    }
    assert.equal(
      openPalmCancelledRune,
      true,
      "Open palm cancels Rune cleanly",
    );
    assert.equal(fireballStartedByOpenPalm, false, "Open palm cancel does not start Fireball");

    const trackingLossRecognizer = new PlayerGestureRecognizer();
    for (let t = 0; t <= 160; t += 40) {
      updateGesture(trackingLossRecognizer, makeIndexPoint(), t);
    }

    let trackingLossCancelledRune = false;
    for (let t = 200; t <= 600; t += 40) {
      const ev = updateGesture(trackingLossRecognizer, null, t);
      if (ev.cancelRuneDraw) trackingLossCancelledRune = true;
    }
    assert.equal(trackingLossCancelledRune, true, "Tracking loss safely cancels Rune drawing");

    // G-H: A separate deliberate pinch from idle starts only Fireball charging.
    const pinchRecognizer = new PlayerGestureRecognizer();
    const pinchLm = makeHandLandmarks({
      thumbTip: [0.46, 0.64],
      indexTip: [0.46, 0.65],
      indexExt: false,
      middleExt: true,
      ringExt: false,
      pinkyExt: false,
    });
    let fireballStartCount = 0;
    let runeStartedDuringPinch = false;
    let fireballChargingObserved = false;
    for (let t = 0; t <= 160; t += 40) {
      const ev = updateGesture(pinchRecognizer, pinchLm, t);
      if (ev.startFireballCharge) fireballStartCount++;
      if (ev.startRuneDraw) runeStartedDuringPinch = true;
      if (ev.activeSpellMode === "fireball_charging") {
        fireballChargingObserved = true;
        assert.equal(ev.gesture, "pinch");
      }
    }
    assert.equal(fireballStartCount, 1, "Deliberate idle pinch starts Fireball charging once");
    assert.equal(fireballChargingObserved, true, "Pinch enters Fireball charging mode");
    assert.equal(runeStartedDuringPinch, false, "Fireball charging never starts Rune drawing");

    // I-J: Stable thumbs-up/down starts and releases Stormcall without Rune or Fireball conflicts.
    const makeThumbsUp = (x = 0.5) =>
      makeHandLandmarks({
        thumbTip: [x, 0.28],
        indexTip: [0.46, 0.65],
        indexExt: false,
        middleExt: false,
        ringExt: false,
        pinkyExt: false,
      });
    const makeThumbsDown = (x = 0.5) =>
      makeHandLandmarks({
        thumbTip: [x, 0.76],
        indexTip: [0.46, 0.65],
        indexExt: false,
        middleExt: false,
        ringExt: false,
        pinkyExt: false,
      });

    const stormRecognizer = new PlayerGestureRecognizer();
    let stormStartCount = 0;
    for (let t = 0; t <= 240; t += 40) {
      const ev = stormRecognizer.update(
        makeThumbsUp(),
        { x: 0.5, y: 0.5 },
        t,
        1,
        false,
      );
      if (ev.triggerLightning && ev.gesture === "thumbs_up") stormStartCount++;
    }
    assert.equal(stormStartCount, 1, "Stable thumbs-up starts Stormcall charging once");

    let stormReleaseCount = 0;
    for (let t = 280; t <= 520; t += 40) {
      const ev = stormRecognizer.update(
        makeThumbsDown(),
        { x: 0.5, y: 0.5 },
        t,
        1,
        false,
      );
      if (ev.triggerLightning && ev.gesture === "thumbs_down") stormReleaseCount++;
      assert.equal(ev.startFireballCharge, false, "Thumbs-down never starts Fireball");
      assert.equal(ev.startRuneDraw, false, "Thumbs-down never starts Rune drawing");
    }
    assert.equal(stormReleaseCount, 1, "Stable thumbs-down releases Stormcall once");

    const stormLoss = new PlayerGestureRecognizer();
    for (let t = 0; t <= 240; t += 40) {
      stormLoss.update(makeThumbsUp(), { x: 0.5, y: 0.5 }, t, 1, false);
    }
    let stormCancelled = false;
    for (let t = 280; t <= 600; t += 40) {
      const ev = stormLoss.update(null, null, t, 1, false);
      if (ev.cancelLightning) stormCancelled = true;
    }
    assert.equal(stormCancelled, true, "Tracking loss cancels Stormcall charging safely");

    // Coordinate sensitivity, mirroring, calibration and adaptive filter checks.
    const mappedNormal = mapRuneTrackingCoordinate(0.75, 0.25, 1, false);
    const mappedMirrored = mapRuneTrackingCoordinate(0.75, 0.25, 1, true);
    assert.equal(mappedMirrored.x, 0.25, "Mirrored mode maps without double mirroring");
    assert.ok(
      mapRuneTrackingCoordinate(0.75, 0.25, 2, false).x > mappedNormal.x,
      "Higher hand sensitivity expands cursor travel",
    );
    const calibrated = mapRuneTrackingCoordinate(
      0.75,
      0.25,
      1,
      false,
      { anchorX: 0.5, anchorY: 0.5, rangeX: 0.5, rangeY: 0.5 },
    );
    assert.ok(calibrated.x > 0.5 && calibrated.y < 0.5, "Calibration maps around an anchor");

    const filter = new OneEuroFilter();
    const slow = filter.filter(0.5, 0, 0.9);
    const fast = filter.filter(0.8, 16, 0.1);
    assert.equal(slow, 0.5, "Filter resets naturally on first sample");
    assert.ok(fast > 0.5 && fast < 0.8, "Filter remains adaptive and lag-bounded");
    filter.reset();
    assert.equal(filter.filter(0.2, 100, 0.9), 0.2, "Filter reset discards stale position");

    physics.dispose();

    console.log(
      "✓ Suite 3 passed (Fireball destruction & gesture conflict fixes preserved)",
    );
  }

  // =========================================================================
  // SUITE 4: Aetherstep State Machine, Direction Normalization, Rapier Wall
  //          Collision, Airborne Gravity & FX Cleanup
  // =========================================================================
  {
    const cfg = GAME_CONFIG.player.aetherstep;
    const ctrl = new AetherstepController(cfg);

    assert.equal(cfg.distanceMeters, 6.0, "Aetherstep distance is configured to 6 metres");
    assert.equal(cfg.durationSec, 0.5, "Aetherstep duration is configured to 0.5 seconds");
    assert.equal(cfg.cooldownSec, 0.5, "Aetherstep cooldown is configured to 0.5 seconds");
    assert.equal(cfg.manaCost, 0, "Aetherstep does not consume mana");
    assert.equal(ctrl.phase, "ready", "Aetherstep starts ready");

    // Guard checks: menu, modal open, rune drawing must reject
    assert.equal(
      ctrl.tryActivate({
        playing: false,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 0,
        moveRight: 0,
      }),
      false,
      "Cannot Aetherstep from menu/title screen",
    );
    assert.equal(
      ctrl.tryActivate({
        playing: true,
        modalOpen: true,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 0,
        moveRight: 0,
      }),
      false,
      "Cannot Aetherstep while modal is open",
    );
    assert.equal(
      ctrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: true,
        camYaw: 0,
        moveForward: 0,
        moveRight: 0,
      }),
      false,
      "Cannot Aetherstep during Rune drawing",
    );

    // Direction normalization & camera-relative angles
    const idleFwd = computeCameraRelativeDashDirection(Math.PI * 0.5, 0, 0);
    assert.ok(
      Math.abs(idleFwd.dirX - -1) < 1e-6 && Math.abs(idleFwd.dirZ) < 1e-6,
      "Idle dash defaults to camera forward (-sin(yaw), -cos(yaw))",
    );

    const diag = computeCameraRelativeDashDirection(0.4, 1, 1);
    assert.ok(
      Math.abs(Math.hypot(diag.dirX, diag.dirZ) - 1) < 1e-6,
      "Diagonal W+D dash direction is strictly unit-length",
    );
    const backDiag = computeCameraRelativeDashDirection(0.4, -1, -1);
    assert.ok(
      Math.abs(Math.hypot(backDiag.dirX, backDiag.dirZ) - 1) < 1e-6 &&
        Math.abs(backDiag.dirX + diag.dirX) < 1e-6 &&
        Math.abs(backDiag.dirZ + diag.dirZ) < 1e-6,
      "Diagonal S+A dash is opposite unit vector to W+D",
    );

    // Full READY -> DASHING -> COOLDOWN -> READY lifecycle + exact 6.0m distance
    assert.equal(
      ctrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 1,
        moveRight: 1,
      }),
      true,
      "Valid Aetherstep activates from ready",
    );
    assert.equal(ctrl.phase, "dashing", "Phase transitions to dashing");
    assert.equal(
      ctrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 0,
        moveRight: 0,
      }),
      false,
      "Repeated input rejected while already dashing",
    );

    let totalDx = 0;
    let totalDz = 0;
    let dashElapsed = 0;
    const stepDistances: number[] = [];
    const lockedDirX = ctrl.dirX;
    const lockedDirZ = ctrl.dirZ;
    for (let i = 0; i < 25; i++) {
      const s = ctrl.step(0.02);
      totalDx += s.dx;
      totalDz += s.dz;
      dashElapsed += 0.02;
      stepDistances.push(Math.hypot(s.dx, s.dz));
      assert.equal(
        ctrl.tryActivate({
          playing: true,
          modalOpen: false,
          runeDrawing: false,
          camYaw: 1.2,
          moveForward: -1,
          moveRight: 0,
        }),
        false,
        "Repeated Q activation is rejected while dashing",
      );
    }
    const traveled = Math.hypot(totalDx, totalDz);
    assert.ok(
      Math.abs(traveled - 6.0) < 0.02,
      `Diagonal dash covers exact ${cfg.distanceMeters}m (got ${traveled.toFixed(4)}m)`,
    );
    assert.ok(
      Math.abs(dashElapsed - cfg.durationSec) < 1e-9,
      `Dash lasts exactly ${cfg.durationSec} seconds`,
    );
    assert.ok(
      stepDistances[1] > stepDistances[0] &&
        stepDistances[12] > stepDistances[0] &&
        stepDistances[12] > stepDistances[24] &&
        stepDistances[24] < stepDistances[23],
      "Dash eases in, stays strong through the middle, and eases out",
    );
    assert.ok(
      Math.abs(ctrl.dirX - lockedDirX) < 1e-6 &&
        Math.abs(ctrl.dirZ - lockedDirZ) < 1e-6,
      "Dash direction stays locked through dash duration",
    );
    assert.equal(ctrl.phase, "cooldown", "Phase enters cooldown after dash completes");
    assert.ok(
      Math.abs(ctrl.cooldownRemaining - 0.5) < 1e-9,
      "Cooldown starts at the configured 0.5 seconds",
    );
    assert.equal(
      ctrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 0,
        moveRight: 0,
      }),
      false,
      "Cooldown prevents premature activation",
    );

    ctrl.step(0.25);
    assert.equal(ctrl.phase, "cooldown", "Still cooling down halfway through cooldown");
    assert.ok(
      Math.abs(ctrl.cooldownRatio - 0.5) < 1e-9,
      "HUD cooldown ratio reaches one-half after 0.25 seconds",
    );
    assert.ok(
      Math.abs(ctrl.cooldownRatio * cfg.cooldownSec - ctrl.cooldownRemaining) < 1e-9,
      "HUD cooldown seconds stay synchronized with controller state",
    );

    const cameraSwitchProbe = Object.create(SandboxEngine.prototype) as SandboxEngine;
    Object.assign(cameraSwitchProbe, {
      cameraMode: "third_person",
      playing: true,
      wizard: null,
      fireballs: null,
      arcaneRune: null,
      aetherstep: ctrl,
      onTelemetry: () => {},
    });
    cameraSwitchProbe.toggleCameraMode();
    assert.equal(
      ctrl.phase,
      "cooldown",
      "F5 camera switch does not reset Aetherstep cooldown",
    );
    assert.ok(
      Math.abs(ctrl.cooldownRemaining - 0.25) < 1e-9,
      "F5 camera switch preserves remaining cooldown",
    );
    assert.equal(
      ctrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 1,
        moveRight: 0,
      }),
      false,
      "Repeated Q activation is rejected during cooldown",
    );

    ctrl.step(0.25);
    assert.equal(ctrl.phase, "ready", "Returns to ready after cooldown expires");
    assert.equal(ctrl.cooldownRemaining, 0, "Cooldown reaches zero when ready");
    assert.equal(
      ctrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 1,
        moveRight: 0,
      }),
      true,
      "Q can activate again after the configured cooldown",
    );

    // Rapier unobstructed dash, wall collision, airborne gravity, and FX cleanup
    const physics = await PhysicsWorld.create();
    const { buildings, debris } = createTestWorld(physics);

    const openPhysics = await PhysicsWorld.create();
    const openStart = openPhysics.getPlayerFootPosition();
    const openCtrl = new AetherstepController(cfg);
    assert.equal(
      openCtrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 0,
        moveRight: 1,
      }),
      true,
      "Unobstructed Rapier dash activates",
    );
    for (let f = 0; f < 25; f++) {
      const s = openCtrl.step(0.02);
      openPhysics.movePlayer(s.dx, -0.04, s.dz);
    }
    const openEnd = openPhysics.getPlayerFootPosition();
    assert.ok(
      Math.abs(Math.hypot(openEnd.x - openStart.x, openEnd.z - openStart.z) - 6.0) < 0.02,
      `Unobstructed Rapier dash travels the full 6 metres (${Math.hypot(openEnd.x - openStart.x, openEnd.z - openStart.z).toFixed(3)}m)`,
    );
    assert.ok(
      openEnd.y < 0.02,
      `Grounded dash remains supported by terrain (${openEnd.y.toFixed(3)}m above ground)`,
    );

    // Airborne dash preserves vertical velocity & gravity without cancelling jump arc.
    const airFootBefore = openPhysics.getPlayerFootPosition();
    openPhysics.movePlayer(0, 3.0, 0); // Lift player 3m into air
    const airStart = openPhysics.getPlayerFootPosition();
    assert.ok(airStart.y > airFootBefore.y + 2.5, "Player is airborne for air-dash test");

    const airCtrl = new AetherstepController(cfg);
    assert.equal(
      airCtrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: 0,
        moveForward: 0,
        moveRight: -1,
      }),
      true,
    );
    let vy = 1.5;
    let airEndX = airStart.x;
    let firstAirDashY = airStart.y;
    for (let f = 0; f < 25; f++) {
      const s = airCtrl.step(0.02);
      vy += GAME_CONFIG.world.gravity * 0.02;
      const res = openPhysics.movePlayer(s.dx, vy * 0.02, s.dz);
      airEndX = res.x;
      if (f === 0) firstAirDashY = res.y;
    }
    const airEnd = openPhysics.getPlayerFootPosition();
    assert.ok(
      Math.abs(airEndX - airStart.x + 6.0) < 0.02,
      `Airborne dash travels the full 6 metres horizontally (${(airEndX - airStart.x).toFixed(2)}m)`,
    );
    assert.ok(
      firstAirDashY > airStart.y,
      "Airborne dash preserves the existing upward vertical velocity",
    );
    assert.ok(
      airEnd.y < airStart.y - 0.35,
      `Airborne dash preserves gravity fall (${airStart.y.toFixed(2)}m -> ${airEnd.y.toFixed(2)}m)`,
    );
    openPhysics.dispose();

    const house1 = buildings.find((b) => b.id === "house-1")!;
    house1.group.updateMatrixWorld(true);

    const outsideFront = new THREE.Vector3(2.2, 0.9, 4.2).applyMatrix4(
      house1.group.matrixWorld,
    );
    const insideTarget = new THREE.Vector3(2.2, 0.9, 0.7).applyMatrix4(
      house1.group.matrixWorld,
    );
    const toWall = insideTarget.clone().sub(outsideFront).normalize();
    const wallYaw = Math.atan2(-toWall.x, -toWall.z);

    const curFoot = physics.getPlayerFootPosition();
    physics.movePlayer(outsideFront.x - curFoot.x, 0, outsideFront.z - curFoot.z);

    const wallCtrl = new AetherstepController(cfg);
    assert.equal(
      wallCtrl.tryActivate({
        playing: true,
        modalOpen: false,
        runeDrawing: false,
        camYaw: wallYaw,
        moveForward: 1,
        moveRight: 0,
      }),
      true,
    );

    for (let f = 0; f < 25; f++) {
      const s = wallCtrl.step(0.02);
      physics.movePlayer(s.dx, -0.04, s.dz);
    }
    const postWallFoot = physics.getPlayerFootPosition();
    const distFromCenter = Math.hypot(
      postWallFoot.x - house1.center.x,
      postWallFoot.z - house1.center.z,
    );
    assert.ok(
      distFromCenter > 2.6,
      `Aetherstep stops at intact building wall instead of tunneling (dist=${distFromCenter.toFixed(2)}m)`,
    );

    // Short-lived Aetherstep FX clean up cleanly without accumulating
    debris.spawnAetherstepBurst(new THREE.Vector3(0, 0, 0), 0, -1, true, false);
    debris.spawnAetherstepTrail(new THREE.Vector3(0, 0, -1), 0, -1, false);
    for (let f = 0; f < 40; f++) {
      debris.update(0.02);
    }
    debris.dispose();
    physics.dispose();

    console.log(
      "✓ Suite 4 passed (Aetherstep state machine, normalization, wall collision, airborne gravity, FX cleanup)",
    );
  }

  // =========================================================================
  // SUITE 5: Stormcall Input, Targeting, Damage, Range, Cooldown & FX Cleanup
  // =========================================================================
  {
    const physics = await PhysicsWorld.create();
    const fixture = createTestWorld(physics);
    const { scene, world, buildings, debris, audio, camera } = fixture;
    const lightning = new LightningSystem(scene, physics, debris, audio);
    const house = buildings.find((building) => building.id === "house-1")!;
    house.group.updateMatrixWorld(true);

    const outsideFront = new THREE.Vector3(2.2, 0.9, 4.2).applyMatrix4(
      house.group.matrixWorld,
    );
    const insideTarget = new THREE.Vector3(2.2, 0.9, 0.7).applyMatrix4(
      house.group.matrixWorld,
    );
    const wallDirection = insideTarget.clone().sub(outsideFront).normalize();
    const wizard = createPlayableWizard(true);
    wizard.root.position.set(outsideFront.x, 0, outsideFront.z);
    wizard.root.rotation.y = Math.atan2(-wallDirection.x, -wallDirection.z);
    scene.add(wizard.root);
    if (wizard.fpViewmodelRoot) camera.add(wizard.fpViewmodelRoot);

    wizard.setFirstPersonMode?.(false);
    lightning.setFirstPersonMode(false);
    camera.position.copy(outsideFront).add(new THREE.Vector3(0, 1.8, 5));
    camera.lookAt(insideTarget);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);

    const config = GAME_CONFIG.spells.lightning;
    assert.ok(config.chargeDurationMs > 0, "Stormcall charge duration is configurable");
    assert.ok(config.maxRange > 0, "Stormcall range is configurable");
    assert.ok(config.visualLifetimeSec > 0, "Stormcall VFX lifetime is configurable");
    assert.equal(config.damage, 34, "Stormcall damage is configured");

    assert.equal(
      lightning.startCharge(config.manaCost - 1),
      false,
      "Insufficient mana prevents Stormcall charging",
    );
    assert.equal(lightning.isCharging, false);
    assert.equal(lightning.feedbackMessage, "Not enough mana for Stormcall");

    let mana = GAME_CONFIG.player.maxMana;
    let lightningStarts = 0;
    let lightningReleases = 0;
    let fireballStarts = 0;
    let runeStarts = 0;
    const castResults: LightningCastResult[] = [];
    const spellInput = new SpellInputController({
      onFireballChargeStart: () => { fireballStarts += 1; },
      onFireballRelease: () => {},
      onLightningChargeStart: () => {
        lightningStarts += 1;
        lightning.startCharge(mana);
      },
      onLightningRelease: () => {
        lightningReleases += 1;
        const cast = lightning.releaseAndCast(camera, wizard, world, (cost) => {
          if (mana < cost) return false;
          mana -= cost;
          return true;
        });
        if (cast) castResults.push(cast);
      },
      onLightningCancel: () => lightning.cancelCharge(),
      onRuneDrawStart: () => { runeStarts += 1; },
    });
    spellInput.setEnabled(true);
    const keyEvent = (code: string, repeat = false) =>
      ({ code, repeat }) as KeyboardEvent;

    spellInput.handleKeyDown(keyEvent("Digit2"));
    spellInput.handleKeyDown(keyEvent("Digit2", true));
    spellInput.handleKeyDown(keyEvent("Digit1"));
    spellInput.handleKeyDown(keyEvent("KeyR"));
    spellInput.triggerWebcamRuneStart();
    assert.equal(lightningStarts, 1, "Holding key 2 starts Stormcall once");
    assert.equal(lightning.isCharging, true, "Key 2 enters Stormcall charging");
    assert.equal(fireballStarts, 0, "Stormcall charging blocks Fireball input");
    assert.equal(runeStarts, 0, "Stormcall charging blocks Rune input and webcam starts");

    wizard.setLightningState?.(true, lightning.chargeRatio);
    wizard.update(0.52, 0.016);
    lightning.update(config.chargeDurationMs / 1000, 0.52, wizard);
    assert.equal(lightning.chargeRatio, 1, "Charge progress reaches full over configured duration");

    // Simulate F5 while holding 2 through the engine's existing camera-mode switch.
    const cameraSwitchProbe = Object.create(SandboxEngine.prototype) as SandboxEngine;
    Object.assign(cameraSwitchProbe, {
      cameraMode: "third_person",
      camYaw: 0,
      camPitch: 0.24,
      camCurrentPos: new THREE.Vector3(),
      playing: true,
      wizard,
      world,
      fireballs: null,
      lightning,
      arcaneRune: null,
      aetherstep: new AetherstepController(),
      onTelemetry: () => {},
    });
    cameraSwitchProbe.toggleCameraMode();
    assert.equal(cameraSwitchProbe["cameraMode"], "first_person");
    camera.position.set(
      wizard.root.position.x,
      1.62,
      wizard.root.position.z,
    );
    camera.lookAt(insideTarget);
    wizard.setLightningState?.(true, lightning.chargeRatio);
    wizard.update(0.54, 0.02);
    lightning.update(0, 0.54, wizard);
    camera.updateMatrixWorld(true);
    const firstPersonTip = wizard.getStaffTipWorldPosition(new THREE.Vector3());
    assert.equal(spellInput.isLightningHeld, true, "Camera switching preserves held key 2");
    assert.equal(lightning.isCharging, true, "Camera switching preserves Stormcall charge");

    const centerRay = new THREE.Raycaster();
    centerRay.setFromCamera(new THREE.Vector2(0, 0), camera);
    const crosshairHit = centerRay.intersectObjects(world.collidableTargets, true)[0];
    assert.ok(crosshairHit, "Center crosshair intersects a world target");
    assert.equal(
      (crosshairHit.object.userData.destructible as { kind?: string } | undefined)?.kind,
      "building",
      "Crosshair ray first encounters the intervening house wall",
    );
    const initialHouseHealth = house.health;
    spellInput.handleKeyUp(keyEvent("Digit2"));
    spellInput.handleKeyUp(keyEvent("Digit2"));
    const firstCastResult = castResults[0];
    assert.equal(lightningReleases, 1, "Releasing key 2 casts exactly once");
    assert.ok(firstCastResult, "Stormcall casts on key release");
    assert.equal(firstCastResult.damaged, true, "Stormcall damages the struck house wall");
    assert.equal(firstCastResult.targetTag?.kind, "building");
    assert.ok(
      firstCastResult.endpoint.distanceTo(crosshairHit.point) < 0.5,
      "Lightning endpoint follows the crosshair wall hit instead of passing through it",
    );
    assert.ok(
      firstCastResult.origin.distanceTo(firstPersonTip) < 0.001,
      "First-person beam originates at the actual wand tip",
    );
    assert.equal(mana, GAME_CONFIG.player.maxMana - config.manaCost, "Mana is deducted once");
    assert.ok(house.health < initialHouseHealth, "Existing building damage API receives Lightning");
    assert.equal(lightning.activeLightningCount, 1, "Cast creates a branching lightning beam");
    assert.ok(lightning.activeEffectCount > 0, "Cast creates temporary endpoint effects");
    assert.equal(
      lightning.startCharge(mana),
      false,
      "Stormcall cooldown rejects immediate recasting",
    );
    assert.equal(lightning.getCooldownRemainingRatio(), 1);

    lightning.update(0.3, 0.84, wizard);
    assert.equal(lightning.activeLightningCount, 0, "Beam fades after configured visual lifetime");
    lightning.update(0.25, 1.09, wizard);
    assert.equal(lightning.activeEffectCount, 0, "Beam and endpoint particles are disposed after expiry");

    fakeNowMs += config.cooldownMs + 1;
    assert.equal(lightning.getCooldownRemainingRatio(), 0, "Cooldown reaches ready at configured time");
    cameraSwitchProbe.toggleCameraMode();
    assert.equal(cameraSwitchProbe["cameraMode"], "third_person");
    camera.position.copy(outsideFront).add(new THREE.Vector3(0, 1.8, 5));
    camera.lookAt(insideTarget);
    wizard.setLightningState?.(false, 0);
    wizard.update(1.2, 0.016);
    camera.updateMatrixWorld(true);

    spellInput.handleKeyDown(keyEvent("Digit2"));
    wizard.setLightningState?.(true, lightning.chargeRatio);
    wizard.update(1.72, 0.016);
    lightning.update(config.chargeDurationMs / 1000, 1.72, wizard);
    wizard.setLightningState?.(true, lightning.chargeRatio);
    wizard.update(1.74, 0.016);
    const thirdPersonTip = wizard.getStaffTipWorldPosition(new THREE.Vector3());
    const secondHouseHealth = house.health;
    spellInput.handleKeyUp(keyEvent("Digit2"));
    const secondCastResult = castResults[1];
    assert.ok(secondCastResult, "Stormcall recasts after cooldown");
    assert.ok(
      secondCastResult.origin.distanceTo(thirdPersonTip) < 0.001,
      "Third-person beam originates at the articulated staff tip",
    );
    assert.ok(house.health < secondHouseHealth, "Repeated Stormcall damages the same wall through shared API");
    assert.equal(mana, GAME_CONFIG.player.maxMana - config.manaCost * 2);

    fakeNowMs += config.cooldownMs + 1;
    spellInput.handleKeyDown(keyEvent("Digit2"));
    assert.equal(lightning.isCharging, true, "Stormcall can charge again after cooldown");
    spellInput.handleKeyDown(keyEvent("Escape"));
    assert.equal(lightning.isCharging, false, "Escape safely cancels an active Stormcall charge");
    spellInput.handleKeyUp(keyEvent("Digit2"));
    assert.equal(lightningReleases, 2, "Cancelled charge does not cast on key release");
    assert.equal(mana, GAME_CONFIG.player.maxMana - config.manaCost * 2);

    spellInput.handleKeyDown(keyEvent("Digit1"));
    spellInput.handleKeyUp(keyEvent("Digit1"));
    assert.equal(fireballStarts, 1, "Fireball key 1 remains functional after Stormcall");
    spellInput.setEnabled(false);
    lightning.dispose();
    wizard.dispose();
    fixture.runeSystem.dispose();
    fixture.fireballs.dispose();
    debris.dispose();
    audio.dispose();
    physics.dispose();

    console.log(
      "✓ Suite 5 passed (Stormcall input, wand origins, wall targeting, mana, cooldown, damage, FX cleanup)",
    );
  }

  // =========================================================================
  // SUITE 6: Stormcall Range Clamp & Floorboard Damage
  // =========================================================================
  {
    const physics = await PhysicsWorld.create();
    const scene = new THREE.Scene();
    const debris = new DebrisManager(scene, physics);
    const audio = new ImpactAudioManager();
    audio.updateSettings(true, 0);
    const lightning = new LightningSystem(scene, physics, debris, audio);
    const target = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    );
    target.position.set(0, 1, 65);
    target.userData.destructible = {
      kind: "building",
      buildingId: "out-of-range-target",
      surfaceMaterial: "stone",
    };
    const rangeGroup = new THREE.Group();
    rangeGroup.add(target);
    scene.add(rangeGroup);
    const rangeWorld: VillageWorldHandles = {
      group: rangeGroup,
      buildings: [],
      collidableTargets: [target],
      getZoneName: () => "Test Range",
      setQuality: () => {},
      update: () => {},
      dispose: () => {},
    };
    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 180);
    camera.position.set(0, 1, 10);
    camera.lookAt(0, 1, 65);
    camera.updateMatrixWorld(true);
    const rangeWizard = {
      getStaffTipWorldPosition: (out: THREE.Vector3) => out.copy(rangeWandPosition),
    };
    const rangeWandPosition = new THREE.Vector3(0, 1, 0);
    assert.equal(
      lightning.startCharge(GAME_CONFIG.spells.lightning.manaCost),
      true,
      "Stormcall charges before a range-clamped cast",
    );
    lightning.update(
      GAME_CONFIG.spells.lightning.chargeDurationMs / 1000,
      0.52,
      rangeWizard,
    );
    let mana = GAME_CONFIG.player.maxMana;
    const rangeCast = lightning.releaseAndCast(camera, rangeWizard, rangeWorld, (cost) => {
      if (mana < cost) return false;
      mana -= cost;
      return true;
    });
    assert.ok(rangeCast, "Stormcall can cast safely when no target is in range");
    assert.ok(
      Math.abs(rangeCast!.origin.distanceTo(rangeCast!.endpoint) - GAME_CONFIG.spells.lightning.maxRange) <
        0.01,
      "Out-of-range target clamps beam to configured maximum range",
    );
    assert.equal(rangeCast!.targetTag, undefined, "Out-of-range destructible is not selected");
    assert.equal(rangeCast!.damaged, false, "Out-of-range destructible receives no damage");

    lightning.update(0.5, 1.02, rangeWizard);
    assert.equal(lightning.activeEffectCount, 0, "Out-of-range impact effects expire cleanly");
    target.removeFromParent();

    const buildingPhysics = await PhysicsWorld.create();
    const buildingFixture = createTestWorld(buildingPhysics);
    const house = buildingFixture.buildings.find((building) => building.id === "house-1")!;
    const plank = house.floorboards.find((floorboard) => floorboard.id.includes("-porch-"))!;
    plank.mesh.updateWorldMatrix(true, false);
    const boardPosition = plank.mesh.getWorldPosition(new THREE.Vector3());
    const boardQuaternion = plank.mesh.getWorldQuaternion(new THREE.Quaternion());
    const boardScale = plank.mesh.getWorldScale(new THREE.Vector3());
    const boardTarget = new THREE.Mesh(
      new THREE.BoxGeometry(
        plank.halfExtents.x * 2,
        plank.halfExtents.y * 2,
        plank.halfExtents.z * 2,
      ),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    );
    boardTarget.position.copy(boardPosition);
    boardTarget.quaternion.copy(boardQuaternion);
    boardTarget.scale.copy(boardScale);
    boardTarget.userData.destructible = {
      kind: "floorboard",
      buildingId: house.id,
      plankId: plank.id,
      surfaceMaterial: "wood",
    };
    rangeGroup.add(boardTarget);
    rangeWorld.buildings = buildingFixture.buildings;
    rangeWorld.collidableTargets = [boardTarget];
    physics.addStaticBoxCollider(
      boardPosition.x,
      boardPosition.y,
      boardPosition.z,
      plank.halfExtents.x,
      plank.halfExtents.y,
      plank.halfExtents.z,
      house.group.rotation.y,
    );
    rangeWandPosition.set(
      boardPosition.x,
      boardPosition.y + 2,
      boardPosition.z + 2,
    );
    camera.position.copy(rangeWandPosition);
    camera.lookAt(boardPosition);
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    const plankHealth = plank.health;
    fakeNowMs += GAME_CONFIG.spells.lightning.cooldownMs + 1;
    assert.equal(
      lightning.startCharge(GAME_CONFIG.spells.lightning.manaCost),
      true,
      "Stormcall recharges before the floorboard test",
    );
    lightning.update(
      GAME_CONFIG.spells.lightning.chargeDurationMs / 1000,
      1.6,
      rangeWizard,
    );
    const floorboardCast = lightning.releaseAndCast(
      camera,
      rangeWizard,
      rangeWorld,
      () => true,
    );
    assert.equal(floorboardCast?.targetTag?.kind, "floorboard");
    assert.equal(floorboardCast?.damaged, true, "Lightning uses shared floorboard damage API");
    assert.equal(plank.health, plankHealth - GAME_CONFIG.spells.lightning.damage);

    lightning.dispose();
    target.geometry.dispose();
    (target.material as THREE.Material).dispose();
    boardTarget.geometry.dispose();
    (boardTarget.material as THREE.Material).dispose();
    debris.dispose();
    audio.dispose();
    physics.dispose();
    buildingFixture.runeSystem.dispose();
    buildingFixture.fireballs.dispose();
    buildingFixture.debris.dispose();
    buildingFixture.audio.dispose();
    buildingPhysics.dispose();
    console.log("✓ Suite 6 passed (Stormcall range clamp, floorboard damage and safe targeting)");
  }

  // =========================================================================
  // SUITE 7: Natural Webcam Rune Filtering, Calibration & Stormcall Gesture Parity
  // =========================================================================
  {
    const makeThumbPose = (opts: {
      side: "left" | "right";
      dir: "up" | "down" | "side";
      tiltX?: number;
      wristX?: number;
      wristY?: number;
    }): NormalizedLandmark[] => {
      const sign = opts.side === "right" ? 1 : -1;
      const wx = opts.wristX ?? 0.5;
      const wy = opts.wristY ?? 0.65;
      const lm: NormalizedLandmark[] = Array.from({ length: 21 }, () => ({
        x: wx,
        y: wy,
        z: 0,
      }));
      // Horizontal rotated hand (common in real camera thumbs up / thumbs down)
      lm[0] = { x: wx, y: wy, z: 0 };
      lm[5] = { x: wx + sign * 0.14, y: wy - 0.08, z: 0 };
      lm[9] = { x: wx + sign * 0.16, y: wy, z: 0 }; // palmScale = 0.16
      lm[13] = { x: wx + sign * 0.15, y: wy + 0.06, z: 0 };
      lm[17] = { x: wx + sign * 0.13, y: wy + 0.12, z: 0 };

      // 4 fingers tightly curled toward palm center
      lm[6] = { x: wx + sign * 0.18, y: wy - 0.07, z: 0 };
      lm[8] = { x: wx + sign * 0.13, y: wy - 0.06, z: 0 };
      lm[10] = { x: wx + sign * 0.19, y: wy, z: 0 };
      lm[12] = { x: wx + sign * 0.14, y: wy + 0.01, z: 0 };
      lm[14] = { x: wx + sign * 0.18, y: wy + 0.06, z: 0 };
      lm[16] = { x: wx + sign * 0.13, y: wy + 0.06, z: 0 };
      lm[18] = { x: wx + sign * 0.16, y: wy + 0.11, z: 0 };
      lm[20] = { x: wx + sign * 0.12, y: wy + 0.11, z: 0 };

      // Thumb MCP/IP/TIP
      lm[1] = { x: wx + sign * 0.04, y: wy - 0.05, z: 0 };
      lm[2] = { x: wx + sign * 0.08, y: wy - 0.09, z: 0 };
      const tilt = opts.tiltX ?? 0.03;
      if (opts.dir === "up") {
        lm[3] = { x: wx + sign * 0.08 + tilt * 0.5, y: wy - 0.17, z: 0 };
        lm[4] = { x: wx + sign * 0.08 + tilt, y: wy - 0.27, z: 0 };
      } else if (opts.dir === "down") {
        lm[2] = { x: wx + sign * 0.08, y: wy + 0.04, z: 0 };
        lm[3] = { x: wx + sign * 0.08 + tilt * 0.5, y: wy + 0.14, z: 0 };
        lm[4] = { x: wx + sign * 0.08 + tilt, y: wy + 0.24, z: 0 };
      } else {
        // Sideways transitional thumb mid-rotation
        lm[3] = { x: wx + sign * 0.13, y: wy - 0.03, z: 0 };
        lm[4] = { x: wx + sign * 0.19, y: wy - 0.02, z: 0 };
      }
      return lm;
    };

    const makePalm = (): NormalizedLandmark[] =>
      makeHandLandmarks({
        thumbTip: [0.34, 0.52],
        indexTip: [0.46, 0.34],
        indexExt: true,
        middleExt: true,
        ringExt: true,
        pinkyExt: true,
      });

    const makeFist = (): NormalizedLandmark[] =>
      makeHandLandmarks({
        thumbTip: [0.47, 0.56],
        indexTip: [0.46, 0.65],
        indexExt: false,
        middleExt: false,
        ringExt: false,
        pinkyExt: false,
      });

    const makeIndex = (x = 0.46, y = 0.34): NormalizedLandmark[] =>
      makeHandLandmarks({
        thumbTip: [0.32, 0.56],
        indexTip: [x, y],
        indexExt: true,
        middleExt: false,
        ringExt: false,
        pinkyExt: false,
      });

    // 1-4: Left & Right hands + Mirrored & Unmirrored modes + Rotation Grace + Open Palm vs Thumbs Up/Down
    for (const side of ["left", "right"] as const) {
      for (const mirror of [true, false]) {
        const rec = new PlayerGestureRecognizer();
        let chargeStarted = 0;
        let released = 0;

        // Open palm & closed fist in idle NEVER start Stormcall
        for (let t = 0; t <= 240; t += 40) {
          const evOpen = rec.update(makePalm(), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
          assert.equal(evOpen.triggerLightning, false, "Open palm never starts Stormcall");
        }
        for (let t = 280; t <= 480; t += 40) {
          const evFist = rec.update(makeFist(), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
          assert.equal(evFist.triggerLightning, false, "Closed fist never starts Stormcall");
        }

        // Thumbs up starts charging once
        for (let t = 520; t <= 760; t += 40) {
          const ev = rec.update(makeThumbPose({ side, dir: "up", tiltX: 0.04 }), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
          if (ev.triggerLightning && ev.gesture === "thumbs_up") chargeStarted++;
        }
        assert.equal(chargeStarted, 1, `${side} hand (mirror=${mirror}) thumbs up starts Stormcall once`);

        // Mid-rotation through sideways thumb (320ms) does NOT cancel Stormcall prematurely
        for (let t = 800; t <= 1120; t += 40) {
          const evMid = rec.update(makeThumbPose({ side, dir: "side" }), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
          assert.equal(evMid.cancelLightning ?? false, false, "Wrist rotation grace preserves Stormcall charge");
        }

        // Thumbs down closed fist releases Stormcall exactly once
        for (let t = 1160; t <= 1400; t += 40) {
          const ev = rec.update(makeThumbPose({ side, dir: "down", tiltX: -0.03 }), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
          if (ev.triggerLightning && ev.gesture === "thumbs_down") {
            released++;
            assert.equal(ev.activeSpellMode, "stormcall_release");
          }
        }
        assert.equal(released, 1, `${side} hand (mirror=${mirror}) thumbs down fist releases Stormcall once`);

        // Continuing to hold thumbs down OR jumping immediately to thumbs up without neutral recovery must NOT re-trigger
        let prematureRetrigger = 0;
        for (let t = 1440; t <= 2000; t += 40) {
          const ev = rec.update(makeThumbPose({ side, dir: "up" }), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
          if (ev.triggerLightning) prematureRetrigger++;
        }
        assert.equal(prematureRetrigger, 0, "Requires neutral hand recovery before restarting Stormcall");

        // Return to neutral (open palm) -> now after cooldown + neutral recovery, next thumbs up works
        for (let t = 2040; t <= 2200; t += 40) {
          rec.update(makePalm(), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
        }
        let secondStarted = 0;
        for (let t = 2240; t <= 2480; t += 40) {
          const ev = rec.update(makeThumbPose({ side, dir: "up" }), { x: 0.5, y: 0.5 }, t, 1.0, mirror);
          if (ev.triggerLightning && ev.gesture === "thumbs_up") secondStarted++;
        }
        assert.equal(secondStarted, 1, "Stormcall sequence restarts cleanly after neutral recovery");
      }
    }

    // 5. Thumbs down alone in idle cannot cast Stormcall; Closed fist commits Rune without triggering Stormcall
    {
      const rec = new PlayerGestureRecognizer();
      for (let t = 0; t <= 320; t += 40) {
        const ev = rec.update(makeThumbPose({ side: "right", dir: "down" }), { x: 0.5, y: 0.5 }, t, 1.0, false);
        assert.equal(ev.triggerLightning, false, "Idle thumbs down never casts Stormcall");
      }
      // Transition into Rune drawing via index point, then closed fist commits Rune & never touches Stormcall
      for (let t = 360; t <= 520; t += 40) {
        rec.update(makeIndex(), { x: 0.5, y: 0.5 }, t, 1.0, false);
      }
      let committed = 0;
      for (let t = 560; t <= 720; t += 40) {
        const ev = rec.update(makeFist(), { x: 0.5, y: 0.5 }, t, 1.0, false);
        if (ev.commitRuneDraw) committed++;
        assert.equal(ev.triggerLightning, false, "Rune commit closed fist never triggers Stormcall");
      }
      assert.equal(committed, 1, "Closed fist commits active Rune cleanly");
    }

    // 6-8. Stormcall cooldown matches Fireball (420ms), shared keyboard & webcam cooldown, single mana deduction, insufficient mana, tracking loss isolation
    {
      assert.equal(
        GAME_CONFIG.spells.lightning.cooldownMs,
        GAME_CONFIG.spells.fireball.cooldownMs,
        "Stormcall cooldown matches Fireball cooldown (420ms)",
      );
      assert.equal(GAME_CONFIG.spells.lightning.cooldownMs, 420);

      const physics = await PhysicsWorld.create();
      const fixture = createTestWorld(physics);
      const { scene, world, debris, audio, camera } = fixture;
      const lightning = new LightningSystem(scene, physics, debris, audio);
      const wizard = createPlayableWizard(true);
      wizard.root.position.set(0, 0, 12);
      scene.add(wizard.root);
      camera.position.set(0, 1.8, 17);
      camera.lookAt(0, 1.5, 0);
      camera.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);

      let mana = GAME_CONFIG.player.maxMana;
      const gestureRec = new PlayerGestureRecognizer();
      const spellInput = new SpellInputController({
        onFireballChargeStart: () => {},
        onFireballRelease: () => {},
        onLightningChargeStart: (source) => {
          if (!lightning.startCharge(mana)) {
            spellInput.abortLightningStart(source);
            if (source === "webcam") {
              gestureRec.syncExternalStormcallEnd(
                Math.ceil(lightning.getCooldownRemainingRatio() * GAME_CONFIG.spells.lightning.cooldownMs),
                false,
              );
            }
          }
        },
        onLightningRelease: (source) => {
          const cast = lightning.releaseAndCast(camera, wizard, world, (cost) => {
            if (mana < cost) return false;
            mana -= cost;
            return true;
          });
          if (cast) {
            gestureRec.syncExternalStormcallEnd(
              GAME_CONFIG.spells.lightning.cooldownMs,
              source === "webcam",
            );
            gestureRec.syncExternalSpellCooldown(GAME_CONFIG.spells.lightning.cooldownMs);
          }
        },
        onLightningCancel: (source) => {
          lightning.cancelCharge();
          if (source === "webcam") gestureRec.syncExternalStormcallEnd(200, false);
        },
      });
      spellInput.setEnabled(true);

      // Keyboard cast puts shared cooldown active; webcam gesture immediately after must NOT bypass cooldown
      spellInput.handleKeyDown({ code: "Digit2", repeat: false } as KeyboardEvent);
      assert.equal(lightning.isCharging, true);
      spellInput.handleKeyUp({ code: "Digit2" } as KeyboardEvent);
      assert.equal(mana, GAME_CONFIG.player.maxMana - GAME_CONFIG.spells.lightning.manaCost, "Single cast deducts mana once");
      assert.equal(lightning.feedbackMessage, "STORMCALL RELEASED");

      for (let t = 0; t <= 240; t += 40) {
        const ev = gestureRec.update(makeThumbPose({ side: "right", dir: "up" }), { x: 0.5, y: 0.5 }, t, 1.0, false);
        if (ev.triggerLightning && ev.gesture === "thumbs_up") spellInput.triggerWebcamLightning(true);
      }
      assert.equal(lightning.isCharging, false, "Webcam thumbs-up cannot bypass keyboard Stormcall cooldown");

      // Advance past shared 420ms cooldown -> webcam Stormcall sequence succeeds
      fakeNowMs += GAME_CONFIG.spells.lightning.cooldownMs + 10;
      for (let t = 440; t <= 680; t += 40) {
        const ev = gestureRec.update(makeThumbPose({ side: "right", dir: "up" }), { x: 0.5, y: 0.5 }, t, 1.0, false);
        if (ev.triggerLightning && ev.gesture === "thumbs_up") spellInput.triggerWebcamLightning(true);
      }
      assert.equal(lightning.isCharging, true, "Webcam thumbs-up charges Stormcall after cooldown expires");
      assert.equal(spellInput.isLightningWebcamActive, true);

      // Rapid duplicate release frames cast once
      for (let t = 720; t <= 920; t += 40) {
        const ev = gestureRec.update(makeThumbPose({ side: "right", dir: "down" }), { x: 0.5, y: 0.5 }, t, 1.0, false);
        if (ev.triggerLightning && ev.gesture === "thumbs_down") spellInput.triggerWebcamLightning(false);
      }
      assert.equal(
        mana,
        GAME_CONFIG.player.maxMana - GAME_CONFIG.spells.lightning.manaCost * 2,
        "Webcam thumbs-down casts and deducts mana exactly once",
      );

      // Webcam tracking loss must NOT cancel active Keyboard 2 Stormcall charge
      fakeNowMs += GAME_CONFIG.spells.lightning.cooldownMs + 10;
      spellInput.handleKeyDown({ code: "Digit2", repeat: false } as KeyboardEvent);
      assert.equal(spellInput.isLightningKeyboardActive, true);
      assert.equal(lightning.isCharging, true);
      for (let t = 1400; t <= 1900; t += 40) {
        const ev = gestureRec.update(null, null, t, 1.0, false);
        if (ev.cancelLightning && !spellInput.isLightningKeyboardActive) {
          spellInput.cancelWebcamLightning();
        }
      }
      assert.equal(lightning.isCharging, true, "Webcam tracking loss does not cancel Keyboard 2 Stormcall");
      spellInput.handleKeyUp({ code: "Digit2" } as KeyboardEvent);

      spellInput.setEnabled(false);
      lightning.dispose();
      wizard.dispose();
      fixture.runeSystem.dispose();
      fixture.fireballs.dispose();
      debris.dispose();
      audio.dispose();
      physics.dispose();
    }

    // 9. OneEuroFilter mouse-vs-webcam lag benchmark + smoothness=0 pass-through + stationary jitter attenuation
    {
      // Smoothness = 0 is zero-lag pass-through
      const directFilter = new OneEuroFilter();
      assert.equal(directFilter.filter(0.3, 0, 0), 0.3);
      assert.equal(directFilter.filter(0.75, 16, 0), 0.75, "Zero smoothness follows target with zero filter lag");

      // Fast stroke responsiveness comparison: default smoothness (0.55) vs ideal trajectory
      const strokeFilterX = new OneEuroFilter();
      const strokeFilterY = new OneEuroFilter();
      let maxTrailLag = 0;
      for (let step = 0; step <= 24; step++) {
        const tMs = step * 33;
        const angle = (step / 24) * Math.PI * 2;
        const idealX = 0.5 + Math.cos(angle) * 0.22;
        const idealY = 0.5 + Math.sin(angle) * 0.22;
        const fx = strokeFilterX.filter(idealX, tMs, 0.55);
        const fy = strokeFilterY.filter(idealY, tMs, 0.55);
        if (step >= 2) {
          maxTrailLag = Math.max(maxTrailLag, Math.hypot(fx - idealX, fy - idealY));
        }
      }
      assert.ok(
        maxTrailLag < 0.045,
        `Default webcam filter tracks fast 30fps circle within <4.5% viewport error (measured ${(maxTrailLag * 100).toFixed(2)}%)`,
      );

      // High smoothness (0.9) suppresses stationary hand micro-tremor effectively
      const jitterFilter = new OneEuroFilter();
      jitterFilter.filter(0.5, 0, 0.9);
      let maxJitterOutput = 0;
      for (let i = 1; i <= 20; i++) {
        const noisy = 0.5 + (i % 2 === 0 ? 0.005 : -0.005);
        const out = jitterFilter.filter(noisy, i * 33, 0.9);
        maxJitterOutput = Math.max(maxJitterOutput, Math.abs(out - 0.5));
      }
      assert.ok(
        maxJitterOutput < 0.003,
        `High smoothness reduces +/-0.005 tremor below 0.003 (measured ${maxJitterOutput.toFixed(5)})`,
      );
    }

    // 10. Calibration mirror toggle compensation & storage persistence round-trip
    {
      const cal = { anchorX: 0.35, anchorY: 0.45, rangeX: 0.4, rangeY: 0.4, mirrored: true };
      // Center raw hand position under mirrored capture was rawX = 1 - 0.35 = 0.65
      const centerMirrored = mapRuneTrackingCoordinate(0.65, 0.45, 1.0, true, cal);
      const centerUnmirrored = mapRuneTrackingCoordinate(0.65, 0.45, 1.0, false, cal);
      assert.ok(Math.abs(centerMirrored.x - 0.5) < 1e-6, "Calibrated center maps to 0.5 when mirrored matches");
      assert.ok(Math.abs(centerUnmirrored.x - 0.5) < 1e-6, "Mirrored metadata keeps center aligned if mirror toggle flips");

      const memStore = new Map<string, string>();
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem: (k: string) => memStore.get(k) ?? null,
          setItem: (k: string, v: string) => void memStore.set(k, v),
        },
      });
      saveSettings({
        ...loadSettings(),
        handSensitivity: 1.45,
        drawingSmoothness: 0.35,
        runeTrackingCalibration: cal,
      });
      const reloaded = loadSettings();
      assert.equal(reloaded.handSensitivity, 1.45);
      assert.equal(reloaded.drawingSmoothness, 0.35);
      assert.deepEqual(reloaded.runeTrackingCalibration, cal);
    }

    console.log(
      "✓ Suite 7 passed (Natural webcam OneEuro filter, calibration mirror persistence, Stormcall gesture state machine & cooldown parity)",
    );
  }

  // ------------------------------------------------------------------
  // SUITE 8: Arcane Grimoire Data, Navigation, Pause & Modal Safety
  // ------------------------------------------------------------------
  {
    // 1. Dynamic GameConfig spell data & no Shield entry
    assert.deepEqual(
      GRIMOIRE_PAGES.map((p) => p.id),
      ["index", "fireball", "stormcall", "arcane_rune", "aetherstep"],
      "Grimoire includes Index and the four working spells in chapter order",
    );
    assert.equal(
      GRIMOIRE_PAGES.some((p) => /shield/i.test(p.id) || /shield/i.test(p.tabLabel)),
      false,
      "Grimoire must not list an unimplemented Shield spell",
    );

    const aetherPage = GRIMOIRE_PAGES.find((p) => p.id === "aetherstep");
    assert.ok(aetherPage?.spell);
    const aetherStatsText = aetherPage.spell.stats.map((s) => `${s.label}:${s.value}`).join("|");
    assert.ok(aetherStatsText.includes("6.0 m"), "Aetherstep distance reflects GAME_CONFIG (6.0 m)");
    assert.ok(aetherStatsText.includes("0.50 s"), "Aetherstep duration/cooldown reflects 0.50 s");
    assert.ok(aetherStatsText.includes("0 MP"), "Aetherstep mana cost reflects 0 MP");

    // Verify dynamic derivation if config values change
    const customConfig = structuredClone(GAME_CONFIG) as unknown as typeof GAME_CONFIG;
    (customConfig.spells.fireball as { manaCost: number }).manaCost = 99;
    (customConfig.player.aetherstep as { distanceMeters: number }).distanceMeters = 8.5;
    const customPages = buildGrimoirePages(customConfig);
    const customFireball = customPages.find((p) => p.id === "fireball")?.spell;
    const customAether = customPages.find((p) => p.id === "aetherstep")?.spell;
    assert.equal(customFireball?.stats[0]?.value, "99 MP", "Fireball stats compute dynamically from config");
    assert.equal(customAether?.stats[1]?.value, "8.5 m", "Aetherstep stats compute dynamically from config");

    // 2. Keyboard toggles (B, Esc, Arrows), key-repeat suppression & modal exclusivity
    assert.equal(
      resolveGrimoireKeyAction({
        playing: false,
        activeModal: "none",
        currentPageId: "index",
        event: { code: "KeyB" },
      }).handled,
      false,
      "KeyB does not open Grimoire on main menu when not playing",
    );

    const opened = resolveGrimoireKeyAction({
      playing: true,
      activeModal: "none",
      currentPageId: "index",
      event: { code: "KeyB", repeat: false },
    });
    assert.equal(opened.handled, true);
    assert.equal(opened.nextModal, "grimoire");

    const repeated = resolveGrimoireKeyAction({
      playing: true,
      activeModal: "grimoire",
      currentPageId: "index",
      event: { code: "KeyB", repeat: true },
    });
    assert.equal(repeated.nextModal, "grimoire", "Held KeyB repeat must not flicker close Grimoire");

    const arrowNext = resolveGrimoireKeyAction({
      playing: true,
      activeModal: "grimoire",
      currentPageId: "index",
      event: { code: "ArrowRight" },
    });
    assert.equal(arrowNext.nextPageId, "fireball");
    assert.equal(stepGrimoirePage("aetherstep", 1), "aetherstep", "Forward clamps at last spread");
    assert.equal(stepGrimoirePage("index", -1), "index", "Backward clamps at index spread");

    const closedByB = resolveGrimoireKeyAction({
      playing: true,
      activeModal: "grimoire",
      currentPageId: "fireball",
      event: { code: "KeyB", repeat: false },
    });
    assert.equal(closedByB.nextModal, "none");

    const closedByEsc = resolveGrimoireKeyAction({
      playing: true,
      activeModal: "grimoire",
      currentPageId: "stormcall",
      event: { code: "Escape" },
    });
    assert.equal(closedByEsc.nextModal, "none");

    const blockedBySettings = resolveGrimoireKeyAction({
      playing: true,
      activeModal: "settings",
      currentPageId: "index",
      event: { code: "KeyB" },
    });
    assert.equal(blockedBySettings.nextModal, "settings", "Grimoire cannot overlap Settings");
    assert.equal(resolveExclusiveModalOpen("grimoire", "help"), "grimoire");

    // 3. SandboxEngine pause, Pointer Lock exit, input blocking & preserved state
    interface PauseProbeShape {
      playing: boolean;
      modalOpen: boolean;
      pointerLocked: boolean;
      cameraMode: string;
      camYaw: number;
      camPitch: number;
      mana: number;
      webcamEnabled: boolean;
      keys: Set<string>;
      renderer: { domElement: unknown };
      spellInput: SpellInputController;
      gestureRecognizer: { reset: () => void; update: (...args: unknown[]) => unknown };
      fireballs: { cancelCharge: () => void };
      lightning: { cancelCharge: () => void };
      arcaneRune: { cancelDrawing: (reset?: boolean) => void; isDrawing: boolean };
      wizard: { root: { position: THREE.Vector3 } };
      aetherstep: AetherstepController;
      audio: { playSpellSelection: () => void; playAetherstep: () => void };
      debris: { spawnAetherstepBurst: () => void };
      physics: { isGrounded: () => boolean };
      dashCamImpulse: THREE.Vector3;
      aetherstepTrailTimer: number;
      emitTelemetry: () => void;
      setModalOpen: (open: boolean) => void;
      handleSpellSlotPointerDown: (slot: "fireball" | "stormcall" | "rune" | "aetherstep", x: number, y: number) => void;
      activateSpellSlot: (slot: "fireball" | "stormcall" | "rune" | "aetherstep") => void;
    }

    const pauseProbe = Object.create(SandboxEngine.prototype) as unknown as PauseProbeShape;

    const dummyCanvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) };
    let pointerLockExitCalls = 0;
    const prevDoc = (globalThis as unknown as { document: Record<string, unknown> }).document;
    (globalThis as unknown as { document: Record<string, unknown> }).document = {
      ...prevDoc,
      pointerLockElement: dummyCanvas,
      exitPointerLock: () => {
        pointerLockExitCalls += 1;
        (globalThis as unknown as { document: Record<string, unknown> }).document.pointerLockElement = null;
      },
    };

    let fireballCancelCount = 0;
    let lightningCancelCount = 0;
    let runeCancelCount = 0;
    let gestureResetCount = 0;
    let fireballChargeAttempts = 0;

    pauseProbe.playing = true;
    pauseProbe.modalOpen = false;
    pauseProbe.pointerLocked = true;
    pauseProbe.cameraMode = "first_person";
    pauseProbe.camYaw = 1.25;
    pauseProbe.camPitch = -0.18;
    pauseProbe.mana = 73;
    pauseProbe.webcamEnabled = true;
    pauseProbe.keys = new Set(["KeyW", "ShiftLeft"]);
    pauseProbe.renderer = { domElement: dummyCanvas };
    pauseProbe.wizard = { root: { position: new THREE.Vector3(4.5, 1.1, -6.2) } };
    pauseProbe.aetherstep = new AetherstepController();
    pauseProbe.audio = { playSpellSelection: () => {}, playAetherstep: () => {} };
    pauseProbe.debris = { spawnAetherstepBurst: () => {} };
    pauseProbe.dashCamImpulse = new THREE.Vector3();
    pauseProbe.aetherstepTrailTimer = 0;
    pauseProbe.physics = { isGrounded: () => true };
    pauseProbe.emitTelemetry = () => {};
    pauseProbe.gestureRecognizer = {
      reset: () => {
        gestureResetCount += 1;
      },
      update: () => ({}),
    };
    pauseProbe.fireballs = { cancelCharge: () => { fireballCancelCount += 1; } };
    pauseProbe.lightning = { cancelCharge: () => { lightningCancelCount += 1; } };
    pauseProbe.arcaneRune = {
      isDrawing: false,
      cancelDrawing: () => { runeCancelCount += 1; },
    };
    pauseProbe.spellInput = new SpellInputController({
      onFireballChargeStart: () => { fireballChargeAttempts += 1; },
      onFireballRelease: () => {},
      onFireballCancel: () => {},
      onLightningChargeStart: () => {},
      onLightningRelease: () => {},
      onLightningCancel: () => {},
      onRuneDrawStart: () => {},
      onRuneDrawPoint: () => {},
      onRuneDrawCommit: () => {},
      onRuneDrawCancel: () => {},
    });
    pauseProbe.spellInput.setEnabled(true);

    // Open Grimoire -> pauses inputs and exits Pointer Lock without altering player/camera/mana/webcam
    pauseProbe.setModalOpen(true);
    assert.equal(pointerLockExitCalls, 1, "Opening Grimoire exits active Pointer Lock");
    assert.equal(pauseProbe.pointerLocked, false);
    assert.equal(pauseProbe.keys.size, 0, "Opening Grimoire clears held movement keys");
    assert.equal(fireballCancelCount, 1);
    assert.equal(lightningCancelCount, 1);
    assert.equal(runeCancelCount, 1);
    assert.equal(gestureResetCount, 1);

    // Attempt spell activations & dash while Grimoire is open
    pauseProbe.handleSpellSlotPointerDown("fireball", 100, 100);
    pauseProbe.activateSpellSlot("aetherstep");
    assert.equal(fireballChargeAttempts, 0, "Fireball blocked while Grimoire open");
    assert.equal(pauseProbe.aetherstep.phase, "ready", "Aetherstep blocked while Grimoire open");

    // Verify player/camera/mana/webcam preserved across close
    pauseProbe.setModalOpen(false);
    assert.equal(pauseProbe.mana, 73);
    assert.equal(pauseProbe.cameraMode, "first_person");
    assert.equal(pauseProbe.camYaw, 1.25);
    assert.equal(pauseProbe.camPitch, -0.18);
    assert.equal(pauseProbe.webcamEnabled, true);
    assert.deepEqual(pauseProbe.wizard.root.position.toArray(), [4.5, 1.1, -6.2]);

    // Gameplay inputs resume cleanly once closed
    pauseProbe.activateSpellSlot("aetherstep");
    assert.equal(pauseProbe.aetherstep.phase, "dashing", "Spells & dash resume cleanly after Grimoire closes");

    // 4. Live telemetry synchronization & control text completeness
    assert.deepEqual(
      getGrimoireSpellLiveStatus("stormcall", {
        mana: 100,
        fireballCooldownRatio: 0,
        lightningCooldownRatio: 0,
        runeCooldownRatio: 0,
        aetherstepState: "ready",
        aetherstepCooldownRatio: 0,
      }),
      { label: "Ready to Cast", tone: "ready" },
    );
    assert.equal(
      getGrimoireSpellLiveStatus("fireball", {
        mana: 100,
        fireballCooldownRatio: 0.5,
        lightningCooldownRatio: 0,
        runeCooldownRatio: 0,
        aetherstepState: "ready",
        aetherstepCooldownRatio: 0,
      }).tone,
      "cooldown",
    );
    assert.equal(
      getGrimoireSpellLiveStatus("stormcall", {
        mana: 10,
        fireballCooldownRatio: 0,
        lightningCooldownRatio: 0,
        runeCooldownRatio: 0,
        aetherstepState: "ready",
        aetherstepCooldownRatio: 0,
      }).tone,
      "mana",
    );
    assert.equal(
      getGrimoireSpellLiveStatus("aetherstep", {
        mana: 0,
        fireballCooldownRatio: 0,
        lightningCooldownRatio: 0,
        runeCooldownRatio: 0,
        aetherstepState: "dashing",
        aetherstepCooldownRatio: 0,
      }).tone,
      "active",
    );

    const arrowIgnoredWhenClosed = resolveGrimoireKeyAction({
      playing: true,
      activeModal: "none",
      currentPageId: "index",
      event: { code: "ArrowRight" },
    });
    assert.equal(arrowIgnoredWhenClosed.handled, false, "Arrows ignored when Grimoire is closed");

    const allControlsJoined = GRIMOIRE_PAGES.flatMap((p) => p.spell?.controls.map((c) => c.instruction) ?? []).join(" | ");
    assert.ok(allControlsJoined.includes("Hold 1") && allControlsJoined.includes("Thumb-Index Pinch"));
    assert.ok(allControlsJoined.includes("Hold 2") && allControlsJoined.includes("Thumbs Up") && allControlsJoined.includes("Thumbs Down Closed Fist"));
    assert.ok(allControlsJoined.includes("Hold R") && allControlsJoined.includes("Index Finger Point") && allControlsJoined.includes("Closed Fist"));
    assert.ok(allControlsJoined.includes("Press Q"));

    // 5. Repeated open/close cycles & audio mute safety without leaks
    for (let i = 0; i < 5; i++) {
      pauseProbe.setModalOpen(true);
      pauseProbe.setModalOpen(false);
    }
    assert.equal(pauseProbe.mana, 73, "Repeated open/close cycles preserve mana");
    assert.equal(pauseProbe.cameraMode, "first_person", "Repeated cycles preserve camera mode");

    const grimoireAudio = new ImpactAudioManager();
    grimoireAudio.updateSettings(true, 0.8);
    grimoireAudio.playGrimoireOpen();
    grimoireAudio.playGrimoirePageTurn();
    grimoireAudio.playGrimoireBookmark();
    grimoireAudio.playGrimoireClose();
    grimoireAudio.dispose();

    // 6. Full-page no-scroll layout invariants across Grimoire components & CSS
    const bookSrc = fs.readFileSync(path.resolve("src/components/grimoire/GrimoireBook.tsx"), "utf8");
    const pageSrc = fs.readFileSync(path.resolve("src/components/grimoire/GrimoirePage.tsx"), "utf8");
    const cssSrc = fs.readFileSync(path.resolve("src/index.css"), "utf8");
    assert.ok(!bookSrc.includes("overflow-y-auto") && !bookSrc.includes("overflow-x-auto"), "GrimoireBook must not scroll spreads");
    assert.ok(!pageSrc.includes("overflow-y-auto") && !pageSrc.includes("overflow-x-auto"), "GrimoirePage must not scroll pages");
    assert.ok(cssSrc.includes("grid-template-columns: repeat(2, minmax(0, 1fr))"), "Grimoire spread preserves two visible pages together");

    (globalThis as unknown as { document: Record<string, unknown> }).document = prevDoc;

    console.log(
      "✓ Suite 8 passed (Arcane Grimoire dynamic config stats, live telemetry sync, No Shield entry, modal exclusivity, B/Esc/Arrow controls, audio lifecycle, full-page layout & SandboxEngine pause/resume)",
    );
  }

  console.log("\nALL MILESTONE G, H & J AUTOMATED TESTS PASSED!");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
