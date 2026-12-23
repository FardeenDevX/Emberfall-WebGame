import * as THREE from 'three';
import { GAME_CONFIG } from './GameConfig';
import { SurfaceMaterial } from './ImpactAudio';
import { PhysicsWorld } from './PhysicsWorld';
import { VillageTextureSet } from './VillageTextures';
import { DebrisManager } from './DebrisManager';
import { HOUSE_BLUEPRINTS } from './VillageLayout';
import {
  computeBuildingStageFromRatio,
  getBuildingDestructionSpec,
} from './BuildingDestructionRegistry';
import { isStructuralDestructionBuilding } from './StructuralSupportGraph';

export type BuildingDamageStage = 0 | 1 | 2 | 3 | 4 | 5;

export interface DestructibleTag {
  kind: 'building' | 'floorboard' | 'prop' | 'tree' | 'ground';
  buildingId?: string;
  sectionKey?: string;
  plankId?: string;
  propName?: string;
  surfaceMaterial: SurfaceMaterial;
}

export interface BuildingSection {
  key: string;
  mesh: THREE.Object3D;
  halfExtents: THREE.Vector3;
  material: SurfaceMaterial;
  colliderHandles: number[];
  detached: boolean;
  priority: number; // 1 = primary wall/roof, 2 = chimney/beam/gable, 3 = minor trim
  upwardBoost: number;
  health: number;
  maxHealth: number;
}

interface FloorboardPlank {
  id: string;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  halfExtents: THREE.Vector3;
  colliderHandle: number | null;
  health: number;
  maxHealth: number;
  broken: boolean;
}

export interface BuildingDamageMaterialEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  isWindow: boolean;
}

export interface BuildingStructure {
  id: string;
  name: string;
  modelName?: string;
  center: THREE.Vector3;
  group: THREE.Group;
  colliderHandles: number[];
  health: number;
  maxHealth: number;
  damageStage: BuildingDamageStage;
  sections: BuildingSection[];
  floorboards: FloorboardPlank[];
  plasterMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  windowGlowMat: THREE.MeshStandardMaterial;
  damageMaterials?: BuildingDamageMaterialEntry[];
  smokeTimer: number;
}

export interface HouseBlueprint {
  id: string;
  name: string;
  modelName: string;
  style: 'cottage_porch' | 'two_story_manor' | 'workshop_leanto';
  x: number;
  z: number;
  rotY: number;
  slateRoof?: boolean;
  hasForge?: boolean;
}

const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _smokePos = new THREE.Vector3();
const _sectionBox = new THREE.Box3();
const _closestBoxPt = new THREE.Vector3();
const _deltaVec = new THREE.Vector3();

function computeWorldBox(obj: THREE.Object3D, outBox: THREE.Box3): THREE.Box3 {
  obj.updateWorldMatrix(true, true);
  return outBox.setFromObject(obj);
}

function getBoxDistanceToPoint(obj: THREE.Object3D, point: THREE.Vector3): number {
  computeWorldBox(obj, _sectionBox);
  if (_sectionBox.isEmpty()) {
    obj.getWorldPosition(_tmpPos);
    return _tmpPos.distanceTo(point);
  }
  return _sectionBox.distanceToPoint(point);
}

function tagRecursive(obj: THREE.Object3D, tag: DestructibleTag): void {
  obj.traverse((child) => {
    child.userData.destructible = tag;
  });
}

export function resolveDestructibleTag(obj: THREE.Object3D | null): DestructibleTag | undefined {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const tag = cur.userData?.destructible as DestructibleTag | undefined;
    if (tag) return tag;
    cur = cur.parent;
  }
  return undefined;
}

export interface BuildingDamageResult {
  hitBuilding: boolean;
  buildingName?: string;
  newStage?: BuildingDamageStage;
  stageChanged: boolean;
  collapsedNow: boolean;
  floorboardBroken: boolean;
}

export interface RuneGlyphImpactInput {
  anchorPos: THREE.Vector3;
  hitPoint: THREE.Vector3;
  normal: THREE.Vector3;
  tangentRight: THREE.Vector3;
  tangentUp: THREE.Vector3;
  worldScale: number;
  points2D: THREE.Vector2[];
  usedOutlineFallback: boolean;
  directHitTag?: DestructibleTag;
}

export interface RuneBuildingHitSummary {
  buildingId: string;
  buildingName: string;
  previousStage: BuildingDamageStage;
  newStage: BuildingDamageStage;
  stageChanged: boolean;
  collapsedNow: boolean;
}

export interface RuneBlastOutcome {
  hitAny: boolean;
  hitBuilding: boolean;
  buildingsHit: RuneBuildingHitSummary[];
  floorboardsBroken: string[];
  primaryMaterial: SurfaceMaterial;
  impactPoint: THREE.Vector3;
  damageApplied: number;
}

export function buildMedievalHouses(
  parent: THREE.Group,
  textures: VillageTextureSet,
  physics: PhysicsWorld,
  isSoftwareGl: boolean,
  track: <T extends { dispose: () => void }>(item: T) => T
): BuildingStructure[] {
  const basePlasterMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.plasterMap,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.05,
      roughness: 0.84,
      metalness: 0.08,
    })
  );
  const baseTimberMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.035,
      color: 0x8b6245,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.035,
      color: 0x5c3e2b,
      roughness: 0.82,
      metalness: 0.05,
    })
  );
  const baseRoofRedMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.roofRedMap,
      bumpMap: textures.roofBump,
      bumpScale: 0.05,
      roughness: 0.78,
      metalness: 0.05,
    })
  );
  const baseRoofSlateMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.roofSlateMap,
      bumpMap: textures.roofBump,
      bumpScale: 0.05,
      roughness: 0.74,
      metalness: 0.1,
    })
  );
  const baseWindowGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffdf9a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    })
  );
  const ironMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.45, metalness: 0.82 })
  );
  const forgeEmberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      emissive: 0xea580c,
      emissiveIntensity: 1.6,
      roughness: 0.4,
    })
  );
  const flowerLeafMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3b5e2b, roughness: 0.85 })
  );
  const flowerBloomMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 })
  );
  const interiorFloorMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      color: 0x3f2a1d,
      roughness: 0.9,
    })
  );

  // Shared Geometries
  const plinthGeo = track(new THREE.BoxGeometry(6.7, 0.44, 5.5));
  const interiorDeckWidth = 5.9;
  const interiorDeckDepth = 4.7;
  const interiorBoardCount = 16;
  const interiorBoardGap = 0.018;
  const interiorBoardPitch = interiorDeckWidth / interiorBoardCount;
  const interiorBoardWidth = interiorBoardPitch - interiorBoardGap;
  const interiorBoardThickness = 0.16;
  const interiorPlankGeo = track(
    new THREE.BoxGeometry(interiorBoardWidth, interiorBoardThickness, interiorDeckDepth)
  );
  const wallFBGeo = track(new THREE.BoxGeometry(6.1, 2.95, 0.28));
  const wallSideGeo = track(new THREE.BoxGeometry(0.28, 2.95, 4.9));
  const lowerStoneFBGeo = track(new THREE.BoxGeometry(6.2, 2.4, 0.34));
  const lowerStoneSideGeo = track(new THREE.BoxGeometry(0.34, 2.4, 5.0));
  const cornerBeamGeo = track(new THREE.BoxGeometry(0.26, 3.05, 0.26));
  const horizBeamGeo = track(new THREE.BoxGeometry(6.3, 0.22, 0.26));
  const sideHorizBeamGeo = track(new THREE.BoxGeometry(0.26, 0.22, 5.1));
  const braceGeo = track(new THREE.BoxGeometry(0.14, 2.1, 0.16));
  const roofSlopeGeo = track(new THREE.BoxGeometry(7.2, 0.2, 3.65));
  const roofTileClusterGeo = track(new THREE.BoxGeometry(1.15, 0.1, 0.85));
  const ridgeBeamGeo = track(new THREE.BoxGeometry(7.45, 0.22, 0.24));
  const rafterGeo = track(new THREE.BoxGeometry(0.14, 0.16, 3.85));
  const doorFrameGeo = track(new THREE.BoxGeometry(1.36, 2.25, 0.2));
  const doorLeafGeo = track(new THREE.BoxGeometry(1.06, 2.1, 0.14));
  const winFrameGeo = track(new THREE.BoxGeometry(1.12, 1.12, 0.18));
  const winGlassGeo = track(new THREE.BoxGeometry(0.86, 0.86, 0.22));
  const mullionVGeo = track(new THREE.BoxGeometry(0.06, 0.9, 0.24));
  const mullionHGeo = track(new THREE.BoxGeometry(0.9, 0.06, 0.24));
  const shutterGeo = track(new THREE.BoxGeometry(0.26, 0.96, 0.08));
  const chimneyBaseGeo = track(new THREE.BoxGeometry(0.95, 2.4, 0.95));
  const chimneyCapGeo = track(new THREE.BoxGeometry(1.18, 0.22, 1.18));
  const gablePrismGeo = track(createTriangularGableGeometry(6.1, 2.0, 4.85));
  const handleGeo = track(new THREE.SphereGeometry(0.06, 8, 8));

  // Porch & Balcony Plank Geometries (individual destructible floorboards)
  const porchPlankGeo = track(new THREE.BoxGeometry(0.62, 0.2, 1.55));
  const porchPostGeo = track(new THREE.BoxGeometry(0.16, 2.2, 0.16));
  const porchRoofGeo = track(new THREE.BoxGeometry(2.85, 0.14, 1.75));
  const balconyPlankGeo = track(new THREE.BoxGeometry(0.82, 0.18, 1.35));
  const railPostGeo = track(new THREE.BoxGeometry(0.1, 0.85, 0.1));
  const railBarGeo = track(new THREE.BoxGeometry(3.4, 0.1, 0.1));
  const flowerBoxGeo = track(new THREE.BoxGeometry(0.95, 0.22, 0.28));
  const foliageDotGeo = track(new THREE.DodecahedronGeometry(0.14, 0));

  const blueprints: ReadonlyArray<HouseBlueprint> = HOUSE_BLUEPRINTS;

  const structures: BuildingStructure[] = [];

  blueprints.forEach((bp) => {
    const hGroup = new THREE.Group();
    hGroup.position.set(bp.x, 0, bp.z);
    hGroup.rotation.y = bp.rotY;

    // Per-building cloned materials so charring/darkening is unique per house
    const plasterMat = track(basePlasterMat.clone());
    const woodMat = track(baseTimberMat.clone());
    const roofMat = track((bp.slateRoof ? baseRoofSlateMat : baseRoofRedMat).clone());
    const winGlowMat = track(baseWindowGlowMat.clone());

    const sections: BuildingSection[] = [];
    const floorboards: FloorboardPlank[] = [];
    const allColliders: number[] = [];

    const addWorldColliderForBox = (
      localPos: THREE.Vector3,
      hx: number,
      hy: number,
      hz: number,
      localRotY = 0
    ): number => {
      hGroup.updateMatrixWorld(true);
      _tmpPos.copy(localPos).applyMatrix4(hGroup.matrixWorld);
      _tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), bp.rotY + localRotY);
      const handle = physics.addStaticOrientedBoxCollider(
        _tmpPos.x,
        _tmpPos.y,
        _tmpPos.z,
        hx,
        hy,
        hz,
        _tmpQuat.x,
        _tmpQuat.y,
        _tmpQuat.z,
        _tmpQuat.w
      );
      allColliders.push(handle);
      return handle;
    };

    const registerSection = (
      key: string,
      mesh: THREE.Object3D,
      halfExtents: THREE.Vector3,
      material: SurfaceMaterial,
      colliderHandles: number[],
      priority: number,
      upwardBoost = 4.6
    ) => {
      tagRecursive(mesh, {
        kind: 'building',
        buildingId: bp.id,
        sectionKey: key,
        surfaceMaterial: material,
      });
      const spec = getBuildingDestructionSpec(bp.id, bp.modelName);
      const sectionMaxHp = Math.round(
        spec.maxHealth * (priority === 1 ? 0.55 : priority === 2 ? 0.38 : 0.22)
      );
      sections.push({
        key,
        mesh,
        halfExtents,
        material,
        colliderHandles,
        detached: false,
        priority,
        upwardBoost,
        health: sectionMaxHp,
        maxHealth: sectionMaxHp,
      });
    };

    const buildWindow = (
      wx: number,
      wy: number,
      wz: number,
      ry: number,
      withFlowerBox: boolean
    ): THREE.Group => {
      const winGroup = new THREE.Group();
      winGroup.position.set(wx, wy, wz);
      winGroup.rotation.y = ry;

      const frame = new THREE.Mesh(winFrameGeo, darkWoodMat);
      const glass = new THREE.Mesh(winGlassGeo, winGlowMat);
      const mv = new THREE.Mesh(mullionVGeo, darkWoodMat);
      const mh = new THREE.Mesh(mullionHGeo, darkWoodMat);
      const shutterL = new THREE.Mesh(shutterGeo, woodMat);
      shutterL.position.set(-0.68, 0, 0.02);
      const shutterR = new THREE.Mesh(shutterGeo, woodMat);
      shutterR.position.set(0.68, 0, 0.02);

      winGroup.add(frame, glass, mv, mh, shutterL, shutterR);

      if (withFlowerBox) {
        const box = new THREE.Mesh(flowerBoxGeo, darkWoodMat);
        box.position.set(0, -0.62, 0.14);
        winGroup.add(box);
        for (let i = -1; i <= 1; i++) {
          const leaf = new THREE.Mesh(foliageDotGeo, flowerLeafMat);
          leaf.position.set(i * 0.26, -0.45, 0.16);
          const bloom = new THREE.Mesh(foliageDotGeo, flowerBloomMat);
          bloom.scale.setScalar(0.65);
          bloom.position.set(i * 0.26 + 0.06, -0.37, 0.18);
          winGroup.add(leaf, bloom);
        }
      }
      return winGroup;
    };

    const buildDoor = (dx: number, dy: number, dz: number): THREE.Group => {
      const dGroup = new THREE.Group();
      dGroup.position.set(dx, dy, dz);
      const frame = new THREE.Mesh(doorFrameGeo, darkWoodMat);
      const leaf = new THREE.Mesh(doorLeafGeo, woodMat);
      leaf.position.z = 0.05;
      const handle = new THREE.Mesh(handleGeo, ironMat);
      handle.position.set(0.36, -0.05, 0.14);
      dGroup.add(frame, leaf, handle);
      return dGroup;
    };

    const addModularRoof = (baseY: number) => {
      const gable = new THREE.Mesh(gablePrismGeo, plasterMat);
      gable.position.y = baseY;
      gable.castShadow = !isSoftwareGl;
      hGroup.add(gable);
      registerSection('gable', gable, new THREE.Vector3(2.8, 0.9, 2.2), 'stone', [], 2, 5.2);

      // Front Roof Section + Rafters + Loose Tile Cluster
      const roofFGroup = new THREE.Group();
      roofFGroup.position.set(0, baseY + 1.02, 1.48);
      roofFGroup.rotation.x = 0.64;
      const roofF = new THREE.Mesh(roofSlopeGeo, roofMat);
      roofF.castShadow = !isSoftwareGl;
      roofF.receiveShadow = !isSoftwareGl;
      roofFGroup.add(roofF);
      for (let x = -2.8; x <= 2.81; x += 1.4) {
        const raf = new THREE.Mesh(rafterGeo, darkWoodMat);
        raf.position.set(x, -0.1, -0.06);
        roofFGroup.add(raf);
      }
      hGroup.add(roofFGroup);
      registerSection('roof_front', roofFGroup, new THREE.Vector3(3.4, 0.25, 1.75), 'roof_tile', [], 1, 5.8);

      // Detachable Roof Tile Clusters (pop off in Stage 1!)
      const tileF = new THREE.Mesh(roofTileClusterGeo, roofMat);
      tileF.position.set(-1.3, baseY + 1.24, 1.25);
      tileF.rotation.x = 0.64;
      hGroup.add(tileF);
      registerSection('roof_tile_front', tileF, new THREE.Vector3(0.58, 0.08, 0.44), 'roof_tile', [], 3, 6.2);

      // Back Roof Section + Rafters
      const roofBGroup = new THREE.Group();
      roofBGroup.position.set(0, baseY + 1.02, -1.48);
      roofBGroup.rotation.x = -0.64;
      const roofB = new THREE.Mesh(roofSlopeGeo, roofMat);
      roofB.castShadow = !isSoftwareGl;
      roofB.receiveShadow = !isSoftwareGl;
      roofBGroup.add(roofB);
      for (let x = -2.8; x <= 2.81; x += 1.4) {
        const raf = new THREE.Mesh(rafterGeo, darkWoodMat);
        raf.position.set(x, -0.1, 0.06);
        roofBGroup.add(raf);
      }
      hGroup.add(roofBGroup);
      registerSection('roof_back', roofBGroup, new THREE.Vector3(3.4, 0.25, 1.75), 'roof_tile', [], 1, 5.8);

      const tileB = new THREE.Mesh(roofTileClusterGeo, roofMat);
      tileB.position.set(1.4, baseY + 1.24, -1.25);
      tileB.rotation.x = -0.64;
      hGroup.add(tileB);
      registerSection('roof_tile_back', tileB, new THREE.Vector3(0.58, 0.08, 0.44), 'roof_tile', [], 3, 6.2);

      const ridge = new THREE.Mesh(ridgeBeamGeo, darkWoodMat);
      ridge.position.set(0, baseY + 2.08, 0);
      hGroup.add(ridge);
      registerSection('ridge_beam', ridge, new THREE.Vector3(3.5, 0.14, 0.14), 'wood', [], 2, 6.0);
    };

    // Permanent Low Stone Foundation Plinth (never disappears, steppable when walls collapse)
    const plinth = new THREE.Mesh(plinthGeo, stoneMat);
    plinth.position.y = 0.22;
    plinth.castShadow = !isSoftwareGl;
    plinth.receiveShadow = !isSoftwareGl;
    tagRecursive(plinth, { kind: 'building', buildingId: bp.id, sectionKey: 'plinth', surfaceMaterial: 'stone' });
    hGroup.add(plinth);
    addWorldColliderForBox(new THREE.Vector3(0, 0.2, 0), 3.35, 0.2, 2.75);

    // Interior floorboards remain independently supported and destructible after wall damage.
    for (let p = 0; p < interiorBoardCount; p++) {
      const px = -interiorDeckWidth / 2 + interiorBoardPitch / 2 + p * interiorBoardPitch;
      const plankMat = track(interiorFloorMat.clone());
      const plank = new THREE.Mesh(interiorPlankGeo, plankMat);
      plank.position.set(px, 0.46, 0);
      plank.castShadow = !isSoftwareGl;
      plank.receiveShadow = !isSoftwareGl;
      const plankId = `${bp.id}-interior-${p}`;
      tagRecursive(plank, {
        kind: 'floorboard',
        buildingId: bp.id,
        plankId,
        surfaceMaterial: 'wood',
      });
      hGroup.add(plank);

      const halfExtents = new THREE.Vector3(
        interiorBoardWidth / 2,
        interiorBoardThickness / 2,
        interiorDeckDepth / 2
      );
      const colH = addWorldColliderForBox(
        new THREE.Vector3(px, 0.46, 0),
        halfExtents.x,
        halfExtents.y,
        halfExtents.z
      );
      floorboards.push({
        id: plankId,
        mesh: plank,
        mat: plankMat,
        halfExtents,
        colliderHandle: colH,
        health: GAME_CONFIG.destruction.floorboardMaxHealth,
        maxHealth: GAME_CONFIG.destruction.floorboardMaxHealth,
        broken: false,
      });
    }

    // Keep detached wall boxes inside the adjoining permanent wall boundaries.
    if (bp.style === 'two_story_manor') {
      // Lower Story: 4 Separate Stone Wall Panels + Colliders
      const lowerFrontGroup = new THREE.Group();
      const lFrontWall = new THREE.Mesh(lowerStoneFBGeo, stoneMat);
      lFrontWall.position.set(0, 1.65, 2.38);
      lFrontWall.castShadow = !isSoftwareGl;
      lFrontWall.receiveShadow = !isSoftwareGl;
      const door = buildDoor(0, 1.6, 2.58);
      const winL = buildWindow(-1.85, 1.85, 2.58, 0, false);
      const winR = buildWindow(1.85, 1.85, 2.58, 0, false);
      lowerFrontGroup.add(lFrontWall, door, winL, winR);
      hGroup.add(lowerFrontGroup);
      const lfCol = addWorldColliderForBox(new THREE.Vector3(0, 1.65, 2.38), 3.1, 1.25, 0.24);
      registerSection('wall_front', lowerFrontGroup, new THREE.Vector3(2.6, 1.15, 0.24), 'stone', [lfCol], 1, 4.4);

      const lBackWall = new THREE.Mesh(lowerStoneFBGeo, stoneMat);
      lBackWall.position.set(0, 1.65, -2.38);
      lBackWall.castShadow = !isSoftwareGl;
      hGroup.add(lBackWall);
      const lbCol = addWorldColliderForBox(new THREE.Vector3(0, 1.65, -2.38), 3.1, 1.25, 0.24);
      registerSection('wall_back', lBackWall, new THREE.Vector3(2.6, 1.15, 0.24), 'stone', [lbCol], 1, 4.4);

      const lLeftWall = new THREE.Mesh(lowerStoneSideGeo, stoneMat);
      lLeftWall.position.set(-2.98, 1.65, 0);
      lLeftWall.castShadow = !isSoftwareGl;
      hGroup.add(lLeftWall);
      const llCol = addWorldColliderForBox(new THREE.Vector3(-2.98, 1.65, 0), 0.24, 1.25, 2.5);
      registerSection('wall_left', lLeftWall, new THREE.Vector3(0.24, 1.15, 1.95), 'stone', [llCol], 1, 4.4);

      const lRightWall = new THREE.Mesh(lowerStoneSideGeo, stoneMat);
      lRightWall.position.set(2.98, 1.65, 0);
      lRightWall.castShadow = !isSoftwareGl;
      hGroup.add(lRightWall);
      const lrCol = addWorldColliderForBox(new THREE.Vector3(2.98, 1.65, 0), 0.24, 1.25, 2.5);
      registerSection('wall_right', lRightWall, new THREE.Vector3(0.24, 1.15, 1.95), 'stone', [lrCol], 1, 4.4);

      // Upper Story Timber-Framed Walls + Balcony Floorboards
      const uFrontGroup = new THREE.Group();
      const uFront = new THREE.Mesh(wallFBGeo, plasterMat);
      uFront.position.set(0, 4.35, 2.38);
      uFront.castShadow = !isSoftwareGl;
      const hbF1 = new THREE.Mesh(horizBeamGeo, darkWoodMat);
      hbF1.position.set(0, 2.95, 2.46);
      const hbF2 = new THREE.Mesh(horizBeamGeo, darkWoodMat);
      hbF2.position.set(0, 5.8, 2.46);
      const uWinL = buildWindow(-1.5, 4.4, 2.52, 0, true);
      const uWinR = buildWindow(1.5, 4.4, 2.52, 0, true);
      uFrontGroup.add(uFront, hbF1, hbF2, uWinL, uWinR);
      hGroup.add(uFrontGroup);
      registerSection('upper_front', uFrontGroup, new THREE.Vector3(2.9, 1.35, 0.24), 'wood', [], 1, 5.2);

      const uBack = new THREE.Mesh(wallFBGeo, plasterMat);
      uBack.position.set(0, 4.35, -2.38);
      uBack.castShadow = !isSoftwareGl;
      hGroup.add(uBack);
      registerSection('upper_back', uBack, new THREE.Vector3(2.9, 1.35, 0.24), 'wood', [], 1, 5.2);

      const uLeftGroup = new THREE.Group();
      const uLeft = new THREE.Mesh(wallSideGeo, plasterMat);
      uLeft.position.set(-2.98, 4.35, 0);
      uLeft.castShadow = !isSoftwareGl;
      const uWinSideL = buildWindow(-3.12, 4.4, 0, -Math.PI / 2, false);
      uLeftGroup.add(uLeft, uWinSideL);
      hGroup.add(uLeftGroup);
      registerSection('upper_left', uLeftGroup, new THREE.Vector3(0.24, 1.35, 2.4), 'wood', [], 1, 5.2);

      const uRightGroup = new THREE.Group();
      const uRight = new THREE.Mesh(wallSideGeo, plasterMat);
      uRight.position.set(2.98, 4.35, 0);
      uRight.castShadow = !isSoftwareGl;
      const uWinSideR = buildWindow(3.12, 4.4, 0, Math.PI / 2, false);
      uRightGroup.add(uRight, uWinSideR);
      hGroup.add(uRightGroup);
      registerSection('upper_right', uRightGroup, new THREE.Vector3(0.24, 1.35, 2.4), 'wood', [], 1, 5.2);

      // Upper corner beams
      [
        [-3.02, 2.42],
        [3.02, 2.42],
        [-3.02, -2.42],
        [3.02, -2.42],
      ].forEach(([bx, bz], idx) => {
        const b = new THREE.Mesh(cornerBeamGeo, darkWoodMat);
        b.position.set(bx, 4.35, bz);
        hGroup.add(b);
        registerSection(`beam_upper_${idx}`, b, new THREE.Vector3(0.14, 1.5, 0.14), 'wood', [], 2, 5.4);
      });

      // Individual Destructible Balcony Floorboards (4 planks)
      for (let p = 0; p < 4; p++) {
        const px = -1.275 + p * 0.85;
        const plankMat = track(woodMat.clone());
        const plank = new THREE.Mesh(balconyPlankGeo, plankMat);
        plank.position.set(px, 2.95, 3.05);
        plank.castShadow = !isSoftwareGl;
        const plankId = `${bp.id}-balcony-${p}`;
        tagRecursive(plank, {
          kind: 'floorboard',
          buildingId: bp.id,
          plankId,
          surfaceMaterial: 'wood',
        });
        hGroup.add(plank);
        const colH = addWorldColliderForBox(new THREE.Vector3(px, 2.95, 3.05), 0.4, 0.09, 0.67);
        floorboards.push({
          id: plankId,
          mesh: plank,
          mat: plankMat,
          halfExtents: new THREE.Vector3(0.4, 0.09, 0.67),
          colliderHandle: colH,
          health: GAME_CONFIG.destruction.floorboardMaxHealth,
          maxHealth: GAME_CONFIG.destruction.floorboardMaxHealth,
          broken: false,
        });
      }

      // Balcony Railings
      const railGroup = new THREE.Group();
      const railTop = new THREE.Mesh(railBarGeo, darkWoodMat);
      railTop.position.set(0, 3.8, 3.65);
      railGroup.add(railTop);
      for (let rx = -1.6; rx <= 1.61; rx += 0.8) {
        const rp = new THREE.Mesh(railPostGeo, darkWoodMat);
        rp.position.set(rx, 3.4, 3.65);
        railGroup.add(rp);
      }
      hGroup.add(railGroup);
      registerSection('balcony_rail', railGroup, new THREE.Vector3(1.6, 0.45, 0.12), 'wood', [], 3, 5.5);

      addModularRoof(5.85);

      // Chimney
      const chimneyGroup = new THREE.Group();
      chimneyGroup.position.set(2.15, 7.2, -0.9);
      const chimney = new THREE.Mesh(chimneyBaseGeo, stoneMat);
      const chCap = new THREE.Mesh(chimneyCapGeo, stoneMat);
      chCap.position.y = 1.3;
      chimneyGroup.add(chimney, chCap);
      hGroup.add(chimneyGroup);
      registerSection('chimney', chimneyGroup, new THREE.Vector3(0.5, 1.3, 0.5), 'stone', [], 2, 6.2);
    } else {
      // 1.5-Story Cottage Porch OR Workshop Lean-To with 4 Separate Wall Colliders
      const fWallGroup = new THREE.Group();
      const fWall = new THREE.Mesh(wallFBGeo, plasterMat);
      fWall.position.set(0, 1.95, 2.36);
      fWall.castShadow = !isSoftwareGl;
      fWall.receiveShadow = !isSoftwareGl;
      const door = buildDoor(0, 1.58, 2.52);
      const winFL = buildWindow(-1.85, 2.08, 2.52, 0, true);
      const winFR = buildWindow(1.85, 2.08, 2.52, 0, true);
      const hbF = new THREE.Mesh(horizBeamGeo, darkWoodMat);
      hbF.position.set(0, 3.4, 2.44);
      fWallGroup.add(fWall, door, winFL, winFR, hbF);
      hGroup.add(fWallGroup);
      const fCol = addWorldColliderForBox(new THREE.Vector3(0, 1.95, 2.36), 3.05, 1.5, 0.22);
      registerSection('wall_front', fWallGroup, new THREE.Vector3(2.6, 1.4, 0.22), 'wood', [fCol], 1, 4.8);

      const bWallGroup = new THREE.Group();
      const bWall = new THREE.Mesh(wallFBGeo, plasterMat);
      bWall.position.set(0, 1.95, -2.36);
      bWall.castShadow = !isSoftwareGl;
      bWall.receiveShadow = !isSoftwareGl;
      const hbB = new THREE.Mesh(horizBeamGeo, darkWoodMat);
      hbB.position.set(0, 3.4, -2.44);
      bWallGroup.add(bWall, hbB);
      hGroup.add(bWallGroup);
      const bCol = addWorldColliderForBox(new THREE.Vector3(0, 1.95, -2.36), 3.05, 1.5, 0.22);
      registerSection('wall_back', bWallGroup, new THREE.Vector3(2.6, 1.4, 0.22), 'wood', [bCol], 1, 4.8);

      const lWallGroup = new THREE.Group();
      const lWall = new THREE.Mesh(wallSideGeo, plasterMat);
      lWall.position.set(-2.96, 1.95, 0);
      lWall.castShadow = !isSoftwareGl;
      lWall.receiveShadow = !isSoftwareGl;
      const hbL = new THREE.Mesh(sideHorizBeamGeo, darkWoodMat);
      hbL.position.set(-3.04, 3.4, 0);
      const brace1 = new THREE.Mesh(braceGeo, darkWoodMat);
      brace1.position.set(-3.06, 1.95, 1.1);
      brace1.rotation.x = 0.55;
      const winL = buildWindow(-3.1, 2.08, 0, -Math.PI / 2, true);
      lWallGroup.add(lWall, hbL, brace1, winL);
      hGroup.add(lWallGroup);
      const lCol = addWorldColliderForBox(new THREE.Vector3(-2.96, 1.95, 0), 0.22, 1.5, 2.45);
      registerSection('wall_left', lWallGroup, new THREE.Vector3(0.22, 1.4, 1.95), 'wood', [lCol], 1, 4.8);

      const rWallGroup = new THREE.Group();
      const rWall = new THREE.Mesh(wallSideGeo, plasterMat);
      rWall.position.set(2.96, 1.95, 0);
      rWall.castShadow = !isSoftwareGl;
      rWall.receiveShadow = !isSoftwareGl;
      const hbR = new THREE.Mesh(sideHorizBeamGeo, darkWoodMat);
      hbR.position.set(3.04, 3.4, 0);
      const brace2 = new THREE.Mesh(braceGeo, darkWoodMat);
      brace2.position.set(3.06, 1.95, -1.1);
      brace2.rotation.x = -0.55;
      const winR = buildWindow(3.1, 2.08, 0, Math.PI / 2, false);
      rWallGroup.add(rWall, hbR, brace2, winR);
      hGroup.add(rWallGroup);
      const rCol = addWorldColliderForBox(new THREE.Vector3(2.96, 1.95, 0), 0.22, 1.5, 2.45);
      registerSection('wall_right', rWallGroup, new THREE.Vector3(0.22, 1.4, 1.95), 'wood', [rCol], 1, 4.8);

      // Corner Timber Beams
      [
        [-3.0, 2.42],
        [3.0, 2.42],
        [-3.0, -2.42],
        [3.0, -2.42],
      ].forEach(([bx, bz], idx) => {
        const beam = new THREE.Mesh(cornerBeamGeo, darkWoodMat);
        beam.position.set(bx, 1.98, bz);
        beam.castShadow = !isSoftwareGl;
        hGroup.add(beam);
        registerSection(`corner_beam_${idx}`, beam, new THREE.Vector3(0.14, 1.5, 0.14), 'wood', [], 2, 5.4);
      });

      if (bp.style === 'cottage_porch') {
        // 4 Individual Destructible Porch Floorboard Planks + Colliders
        for (let p = 0; p < 4; p++) {
          const px = -0.96 + p * 0.64;
          const plankMat = track(woodMat.clone());
          const plank = new THREE.Mesh(porchPlankGeo, plankMat);
          plank.position.set(px, 0.25, 3.18);
          plank.castShadow = !isSoftwareGl;
          plank.receiveShadow = !isSoftwareGl;
          const plankId = `${bp.id}-porch-${p}`;
          tagRecursive(plank, {
            kind: 'floorboard',
            buildingId: bp.id,
            plankId,
            surfaceMaterial: 'wood',
          });
          hGroup.add(plank);
          const colH = addWorldColliderForBox(new THREE.Vector3(px, 0.25, 3.18), 0.3, 0.1, 0.77);
          floorboards.push({
            id: plankId,
            mesh: plank,
            mat: plankMat,
            halfExtents: new THREE.Vector3(0.3, 0.1, 0.77),
            colliderHandle: colH,
            health: GAME_CONFIG.destruction.floorboardMaxHealth,
            maxHealth: GAME_CONFIG.destruction.floorboardMaxHealth,
            broken: false,
          });
        }

        const postL = new THREE.Mesh(porchPostGeo, darkWoodMat);
        postL.position.set(-1.12, 1.45, 3.72);
        const postR = new THREE.Mesh(porchPostGeo, darkWoodMat);
        postR.position.set(1.12, 1.45, 3.72);
        const pRoof = new THREE.Mesh(porchRoofGeo, roofMat);
        pRoof.position.set(0, 2.75, 3.22);
        pRoof.rotation.x = 0.34;
        pRoof.castShadow = !isSoftwareGl;

        const porchTopGroup = new THREE.Group();
        porchTopGroup.add(postL, postR, pRoof);
        hGroup.add(porchTopGroup);
        registerSection('porch_canopy', porchTopGroup, new THREE.Vector3(1.4, 0.3, 0.85), 'roof_tile', [], 2, 5.2);
      } else {
        // Side Lean-To Canopy
        const leanGroup = new THREE.Group();
        const leanRoof = new THREE.Mesh(
          track(new THREE.BoxGeometry(1.9, 0.14, 4.2)),
          roofMat
        );
        leanRoof.position.set(3.85, 2.45, 0);
        leanRoof.rotation.z = -0.32;
        leanRoof.castShadow = !isSoftwareGl;
        const lPost1 = new THREE.Mesh(porchPostGeo, darkWoodMat);
        lPost1.position.set(4.5, 1.15, 1.85);
        const lPost2 = new THREE.Mesh(porchPostGeo, darkWoodMat);
        lPost2.position.set(4.5, 1.15, -1.85);
        leanGroup.add(leanRoof, lPost1, lPost2);
        hGroup.add(leanGroup);
        registerSection('lean_to', leanGroup, new THREE.Vector3(0.95, 0.2, 2.0), 'wood', [], 2, 5.0);

        if (bp.hasForge) {
          const forgeBase = new THREE.Mesh(
            track(new THREE.BoxGeometry(1.15, 0.9, 1.15)),
            stoneMat
          );
          forgeBase.position.set(4.55, 0.45, -0.75);
          tagRecursive(forgeBase, { kind: 'prop', propName: 'Forge Hearth', surfaceMaterial: 'stone' });
          const coals = new THREE.Mesh(
            track(new THREE.DodecahedronGeometry(0.36, 0)),
            forgeEmberMat
          );
          coals.position.set(4.55, 0.92, -0.75);
          tagRecursive(coals, { kind: 'prop', propName: 'Forge Coals', surfaceMaterial: 'stone' });
          const anvil = new THREE.Mesh(
            track(new THREE.BoxGeometry(0.62, 0.48, 0.34)),
            ironMat
          );
          anvil.position.set(4.65, 0.48, 0.85);
          tagRecursive(anvil, { kind: 'prop', propName: 'Iron Anvil', surfaceMaterial: 'metal' });
          hGroup.add(forgeBase, coals, anvil);
          addWorldColliderForBox(new THREE.Vector3(4.55, 0.5, -0.75), 0.6, 0.5, 0.6);
          addWorldColliderForBox(new THREE.Vector3(4.65, 0.48, 0.85), 0.36, 0.4, 0.25);
        }
      }

      addModularRoof(3.45);

      const chimneyGroup = new THREE.Group();
      chimneyGroup.position.set(-2.0, 4.9, -0.9);
      const chimney = new THREE.Mesh(chimneyBaseGeo, stoneMat);
      const chCap = new THREE.Mesh(chimneyCapGeo, stoneMat);
      chCap.position.y = 1.25;
      chimneyGroup.add(chimney, chCap);
      hGroup.add(chimneyGroup);
      registerSection('chimney', chimneyGroup, new THREE.Vector3(0.5, 1.2, 0.5), 'stone', [], 2, 6.2);
    }

    parent.add(hGroup);

    const destructionSpec = getBuildingDestructionSpec(bp.id, bp.modelName);
    structures.push({
      id: bp.id,
      name: bp.name,
      modelName: bp.modelName,
      center: new THREE.Vector3(bp.x, 0, bp.z),
      group: hGroup,
      colliderHandles: allColliders,
      health: destructionSpec.maxHealth,
      maxHealth: destructionSpec.maxHealth,
      damageStage: 0,
      sections,
      floorboards,
      plasterMat,
      woodMat,
      roofMat,
      windowGlowMat: winGlowMat,
      smokeTimer: 0,
    });
  });

  return structures;
}

export function applyFloorboardImpact(
  buildings: BuildingStructure[],
  plankId: string,
  damage: number,
  impactPoint: THREE.Vector3,
  physics: PhysicsWorld,
  debris: DebrisManager,
  normalPush?: THREE.Vector3
): boolean {
  for (const b of buildings) {
    const plank = b.floorboards.find((p) => p.id === plankId);
    if (!plank || plank.broken) continue;

    plank.health = Math.max(0, plank.health - damage);
    const ratio = plank.health / plank.maxHealth;

    if (ratio <= 0) {
      plank.broken = true;
      plank.mat.color.setHex(0x4a3121);
      if (plank.colliderHandle !== null) {
        physics.removeCollider(plank.colliderHandle);
        plank.colliderHandle = null;
      }
      debris.spawnDynamicDebris(
        plank.mesh,
        plank.halfExtents,
        impactPoint,
        3.6,
        'wood',
        normalPush
      );
      return true;
    } else if (ratio < 0.7) {
      plank.mat.color.setHex(0x5a3b26);
    }
    return false;
  }
  return false;
}

export interface DetachSectionOptions {
  collapseDropOnly?: boolean;
  normalPush?: THREE.Vector3;
  persistAsRubble?: boolean;
  gravityDropOnly?: boolean;
  isStructuralSection?: boolean;
  noSelfCollision?: boolean;
  blastRadius?: number;
  impulseForce?: number;
  parkInsteadOfHide?: boolean;
}

function detachSection(
  section: BuildingSection,
  impactPoint: THREE.Vector3,
  physics: PhysicsWorld,
  debris: DebrisManager,
  collapseDropOnly = false,
  normalPush?: THREE.Vector3,
  opts?: DetachSectionOptions
): void {
  if (section.detached) return;
  section.detached = true;

  const hadColliders = section.colliderHandles.length > 0;
  for (const h of section.colliderHandles) {
    physics.removeCollider(h);
  }
  section.colliderHandles.length = 0;
  if (hadColliders && opts?.isStructuralSection) {
    debris.wakeNearbyDebris(impactPoint, 10.0);
  }

  if (collapseDropOnly && debris.activeDebrisCount >= GAME_CONFIG.destruction.maxActiveDebris - 4) {
    if (opts?.parkInsteadOfHide) {
      // Prototype V2: keep destroyed sections recognizable as settled rubble around the plinth
      debris.parkStaticRubble(section.mesh, impactPoint, 0.24);
    } else {
      // When near the 32-body cap, cleanly drop/hide minor trim so primary roof/walls stay physical
      section.mesh.visible = false;
    }
    return;
  }

  debris.spawnDynamicDebris(
    section.mesh,
    section.halfExtents,
    impactPoint,
    section.upwardBoost,
    section.material,
    normalPush,
    {
      blastRadius: opts?.blastRadius,
      impulseForce: opts?.impulseForce,
      persistAsRubble: opts?.persistAsRubble ?? true,
      gravityDropOnly: opts?.gravityDropOnly,
      isStructuralSection: opts?.isStructuralSection,
      noSelfCollision: opts?.noSelfCollision,
    }
  );
}

/**
 * Detaches a specific named structural section under gravity-driven structural
 * failure (used by the V2 support-graph cascade system).
 */
export function detachBuildingSectionByKey(
  buildings: BuildingStructure[],
  buildingId: string,
  sectionKey: string,
  impactPoint: THREE.Vector3,
  physics: PhysicsWorld,
  debris: DebrisManager,
  opts?: DetachSectionOptions
): boolean {
  const b = buildings.find((item) => item.id === buildingId);
  if (!b) return false;
  const s = b.sections.find((sec) => sec.key === sectionKey);
  if (!s || s.detached) return false;
  s.health = 0;
  const useStructuralV2 = isStructuralDestructionBuilding(buildingId);
  detachSection(s, impactPoint, physics, debris, opts?.collapseDropOnly ?? false, opts?.normalPush, {
    ...opts,
    persistAsRubble: opts?.persistAsRubble ?? true,
    gravityDropOnly: opts?.gravityDropOnly ?? true,
    parkInsteadOfHide: opts?.parkInsteadOfHide ?? useStructuralV2,
    isStructuralSection: opts?.isStructuralSection ?? useStructuralV2,
    noSelfCollision: opts?.noSelfCollision ?? useStructuralV2,
  });
  return true;
}

export interface BuildingImpactOptions {
  blastRadius?: number;
  impulseForce?: number;
  obstruction?: number;
}

export function applyBuildingImpact(
  buildings: BuildingStructure[],
  buildingId: string,
  damage: number,
  impactPoint: THREE.Vector3,
  physics: PhysicsWorld,
  debris: DebrisManager,
  normalPush?: THREE.Vector3,
  impactOpts?: BuildingImpactOptions
): BuildingDamageResult {
  const b = buildings.find((item) => item.id === buildingId);
  if (!b) {
    return { hitBuilding: false, stageChanged: false, collapsedNow: false, floorboardBroken: false };
  }

  if (b.damageStage === 5) {
    return {
      hitBuilding: true,
      buildingName: b.name,
      newStage: 5,
      stageChanged: false,
      collapsedNow: false,
      floorboardBroken: false,
    };
  }

  const prevStage = b.damageStage;
  b.health = Math.max(0, b.health - damage);
  const ratio = b.health / Math.max(1, b.maxHealth);
  const spec = getBuildingDestructionSpec(b.id, b.modelName);

  // Compute intact section distances ONCE per impact (avoids 7x redundant Box3.setFromObject passes)
  const sectionDistances = new Map<string, number>();
  for (const s of b.sections) {
    if (s.detached) continue;
    const dist = getBoxDistanceToPoint(s.mesh, impactPoint);
    sectionDistances.set(s.key, dist);
    if (dist <= 4.5) {
      const localFactor = 1 - Math.min(1, dist / 4.5) * 0.6;
      s.health = Math.max(0, s.health - damage * localFactor);
    }
  }
  const cachedDist = (s: { key: string; mesh: THREE.Object3D }): number => {
    const d = sectionDistances.get(s.key);
    return d !== undefined ? d : getBoxDistanceToPoint(s.mesh, impactPoint);
  };

  const nextStage = computeBuildingStageFromRatio(ratio, prevStage, spec.thresholds);
  b.damageStage = nextStage;
  const stageChanged = nextStage !== prevStage;
  let collapsedNow = false;

  // Progressive charring on building materials (both procedural baseline & cloned GLB materials)
  const applyMaterialCharring = (factor: number, windowEmissive: number) => {
    if (!b.damageMaterials?.length) return;
    for (const entry of b.damageMaterials) {
      entry.mat.color.copy(entry.baseColor).multiplyScalar(factor);
      if (entry.isWindow) {
        entry.mat.emissiveIntensity = windowEmissive;
      }
    }
  };

  // Visual progression across all 6 stages (0 = intact, 1..4 = progressive damage, 5 = collapsed)
  if (nextStage === 1) {
    b.plasterMat.color.setHex(0xd2c3b4);
    b.woodMat.color.setHex(0x7c553b);
    b.roofMat.color.setHex(0xcab0a1);
    b.windowGlowMat.emissiveIntensity = 1.05;
    applyMaterialCharring(0.82, 1.05);
  } else if (nextStage === 2) {
    b.plasterMat.color.setHex(0xb8a391);
    b.woodMat.color.setHex(0x694630);
    b.roofMat.color.setHex(0xb89a8c);
    b.windowGlowMat.emissiveIntensity = 0.68;
    applyMaterialCharring(0.66, 0.68);
  } else if (nextStage === 3) {
    b.plasterMat.color.setHex(0x8e7a6b);
    b.woodMat.color.setHex(0x523625);
    b.roofMat.color.setHex(0x8f7366);
    b.windowGlowMat.emissiveIntensity = 0.42;
    applyMaterialCharring(0.48, 0.42);
  } else if (nextStage === 4) {
    b.plasterMat.color.setHex(0x68574c);
    b.woodMat.color.setHex(0x3a261a);
    b.roofMat.color.setHex(0x655046);
    b.windowGlowMat.emissiveIntensity = 0.18;
    applyMaterialCharring(0.32, 0.18);
  } else if (nextStage === 5) {
    b.plasterMat.color.setHex(0x453b35);
    b.woodMat.color.setHex(0x2a1d15);
    b.roofMat.color.setHex(0x42352f);
    b.windowGlowMat.emissiveIntensity = 0;
    applyMaterialCharring(0.2, 0);
  }

  // Execute section detachments for every stage crossed so heavy blasts never skip structural states
  const useStructuralV2 = isStructuralDestructionBuilding(b.id);
  const obstruction = impactOpts?.obstruction ?? 1.0;
  const baseDetachOpts: DetachSectionOptions = {
    persistAsRubble: true,
    parkInsteadOfHide: useStructuralV2,
    isStructuralSection: useStructuralV2,
    noSelfCollision: useStructuralV2,
    blastRadius: useStructuralV2
      ? (impactOpts?.blastRadius ?? GAME_CONFIG.explosion.baseFireballRadius)
      : undefined,
    impulseForce:
      useStructuralV2 && impactOpts?.impulseForce !== undefined
        ? impactOpts.impulseForce * THREE.MathUtils.clamp(obstruction, 0.35, 1.0)
        : undefined,
  };

  if (stageChanged) {
    if (prevStage < 2 && nextStage >= 2) {
      // Stage 2: Loose roof tile clusters / minor trim nearest the blast detach
      b.sections
        .filter((s) => !s.detached && s.priority === 3)
        .map((s) => ({ s, dist: cachedDist(s) }))
        .sort((a, b2) => a.dist - b2.dist)
        .slice(0, 2)
        .forEach(({ s }) => {
          s.health = 0;
          detachSection(s, impactPoint, physics, debris, false, normalPush, baseDetachOpts);
        });
    }

    if (prevStage < 3 && nextStage >= 3) {
      // Stage 3: Major structural breach — nearest wall panel (opens collider!) + nearest roof slope
      const intactWalls = b.sections
        .filter((s) => !s.detached && s.key.startsWith('wall_'))
        .map((s) => ({ s, dist: cachedDist(s) }))
        .sort((a, b2) => a.dist - b2.dist);

      if (intactWalls[0]) {
        intactWalls[0].s.health = 0;
        detachSection(intactWalls[0].s, impactPoint, physics, debris, false, normalPush, baseDetachOpts);
      }

      const intactRoofs = b.sections
        .filter(
          (s) =>
            !s.detached &&
            (s.key.startsWith('roof_front') || s.key.startsWith('roof_back'))
        )
        .map((s) => ({ s, dist: cachedDist(s) }))
        .sort((a, b2) => a.dist - b2.dist);

      if (intactRoofs[0]) {
        intactRoofs[0].s.health = 0;
        detachSection(intactRoofs[0].s, impactPoint, physics, debris, false, normalPush, baseDetachOpts);
      }
    }

    if (prevStage < 4 && nextStage >= 4) {
      // Stage 4: Partial collapse — nearest upper story wall + opposite roof slope + 2 beams/chimney
      const intactUppers = b.sections
        .filter((s) => !s.detached && s.key.startsWith('upper_'))
        .map((s) => ({ s, dist: cachedDist(s) }))
        .sort((a, b2) => a.dist - b2.dist);

      if (intactUppers[0]) {
        intactUppers[0].s.health = 0;
        detachSection(intactUppers[0].s, impactPoint, physics, debris, false, normalPush, baseDetachOpts);
      }

      const intactOppositeRoof = b.sections
        .filter(
          (s) =>
            !s.detached &&
            (s.key.startsWith('roof_front') || s.key.startsWith('roof_back'))
        )
        .map((s) => ({ s, dist: cachedDist(s) }))
        .sort((a, b2) => a.dist - b2.dist);

      if (intactOppositeRoof[0]) {
        intactOppositeRoof[0].s.health = 0;
        detachSection(intactOppositeRoof[0].s, impactPoint, physics, debris, false, normalPush, baseDetachOpts);
      }

      b.sections
        .filter((s) => !s.detached && s.priority === 2)
        .map((s) => ({ s, dist: cachedDist(s) }))
        .sort((a, b2) => a.dist - b2.dist)
        .slice(0, 2)
        .forEach(({ s }) => {
          s.health = 0;
          detachSection(s, impactPoint, physics, debris, false, normalPush, baseDetachOpts);
        });
    }

    if (nextStage === 5) {
      collapsedNow = true;
      // Stage 5: Final collapse — detach priority 1 & 2 pieces into bounded rubble, park/cull excess minor trim
      const remaining = b.sections
        .filter((s) => !s.detached)
        .sort((a, b2) => a.priority - b2.priority);

      for (const s of remaining) {
        s.health = 0;
        detachSection(s, impactPoint, physics, debris, s.priority >= 2, normalPush, baseDetachOpts);
      }

      // Break remaining intact floorboards too on full collapse
      for (const plank of b.floorboards) {
        if (!plank.broken) {
          plank.broken = true;
          if (plank.colliderHandle !== null) {
            physics.removeCollider(plank.colliderHandle);
            plank.colliderHandle = null;
          }
          debris.spawnDynamicDebris(
            plank.mesh,
            plank.halfExtents,
            impactPoint,
            3.8,
            'wood',
            normalPush,
            { persistAsRubble: useStructuralV2 }
          );
        }
      }
    }
  }

  return {
    hitBuilding: true,
    buildingName: b.name,
    newStage: nextStage,
    stageChanged,
    collapsedNow,
    floorboardBroken: false,
  };
}

function computeRunePolygonFillRatio(points2D: THREE.Vector2[]): number {
  if (points2D.length < 3) return 0.35;
  let area = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const n = points2D.length;
  for (let i = 0; i < n; i++) {
    const a = points2D[i];
    const b = points2D[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
    if (a.x < minX) minX = a.x;
    if (a.x > maxX) maxX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.y > maxY) maxY = a.y;
  }
  const bboxArea = Math.max(0.08, (maxX - minX) * (maxY - minY));
  return THREE.MathUtils.clamp((Math.abs(area) * 0.5) / bboxArea, 0.1, 1.0);
}

function buildWorldGlyphSamplePoints(input: RuneGlyphImpactInput): THREE.Vector3[] {
  const samples: THREE.Vector3[] = [input.anchorPos.clone()];
  const pts = input.points2D;
  if (pts.length === 0) return samples;

  const stride = Math.max(1, Math.floor(pts.length / 24));
  for (let i = 0; i < pts.length; i += stride) {
    const p = pts[i];
    samples.push(
      new THREE.Vector3()
        .copy(input.anchorPos)
        .addScaledVector(input.tangentRight, p.x * input.worldScale)
        .addScaledVector(input.tangentUp, p.y * input.worldScale)
    );
  }
  return samples;
}

function measureGlyphBoxOverlap(
  obj: THREE.Object3D,
  input: RuneGlyphImpactInput,
  worldSamples: THREE.Vector3[],
  reachPadding: number,
  maxRadius: number
): { hit: boolean; dist: number; closestPoint: THREE.Vector3 } {
  computeWorldBox(obj, _sectionBox);
  if (_sectionBox.isEmpty()) {
    return { hit: false, dist: Infinity, closestPoint: input.hitPoint.clone() };
  }

  let bestDist = Infinity;
  const bestPoint = new THREE.Vector3();

  for (const s of worldSamples) {
    const d = _sectionBox.distanceToPoint(s);
    if (d < bestDist) {
      bestDist = d;
      _sectionBox.clampPoint(s, bestPoint);
    }
  }

  if (bestDist > reachPadding) {
    return { hit: false, dist: bestDist, closestPoint: bestPoint };
  }

  _deltaVec.subVectors(bestPoint, input.anchorPos);
  if (_deltaVec.length() > maxRadius) {
    return { hit: false, dist: bestDist, closestPoint: bestPoint };
  }

  const normalDepth = Math.abs(_deltaVec.dot(input.normal));
  const maxDepth = Math.max(1.5, input.worldScale * 0.65 + reachPadding);
  if (normalDepth > maxDepth) {
    return { hit: false, dist: bestDist, closestPoint: bestPoint };
  }

  return { hit: true, dist: bestDist, closestPoint: bestPoint };
}

export function applyRuneGlyphBlast(
  input: RuneGlyphImpactInput,
  buildings: BuildingStructure[],
  physics: PhysicsWorld,
  debris: DebrisManager
): RuneBlastOutcome {
  const cfg = GAME_CONFIG.spells.arcaneRune;
  const fillRatio = computeRunePolygonFillRatio(input.points2D);
  const rawScaleRatio = input.worldScale / Math.max(0.5, cfg.worldScale);
  const outlineFactor = input.usedOutlineFallback ? 1.06 : 1.0;
  const shapeSolidity = 0.72 + fillRatio * 0.56;
  const scaleFactor = THREE.MathUtils.clamp(
    rawScaleRatio * shapeSolidity * outlineFactor,
    cfg.minScaleDamageFactor,
    cfg.maxScaleDamageFactor
  );
  const damageApplied = Math.round(cfg.baseDamage * scaleFactor);

  const worldSamples = buildWorldGlyphSamplePoints(input);
  const maxRadius = Math.min(cfg.maxBlastRadius, input.worldScale * 1.15 + cfg.floorboardReachPadding);
  const floorboardFocused = input.directHitTag?.kind === 'floorboard';
  const floorboardReach = floorboardFocused ? cfg.floorboardReachPadding : 0.25;
  const sectionReach = floorboardFocused ? 0.16 : cfg.sectionReachPadding;

  const floorboardsBroken: string[] = [];
  let primaryMaterial: SurfaceMaterial = input.directHitTag?.surfaceMaterial ?? 'stone';
  const impactPoint = input.hitPoint.clone();

  // 1. Shape-aware floorboard breakage (interior, porch, and balcony planks)
  const floorboardDamage = Math.round(damageApplied * 1.28);
  const matchedPlanks: Array<{ id: string; dist: number; point: THREE.Vector3 }> = [];
  for (const b of buildings) {
    for (const plank of b.floorboards) {
      if (plank.broken) continue;
      if (input.directHitTag?.kind === 'floorboard' && input.directHitTag.plankId === plank.id) {
        computeWorldBox(plank.mesh, _sectionBox);
        _sectionBox.clampPoint(input.hitPoint, _closestBoxPt);
        matchedPlanks.push({ id: plank.id, dist: 0, point: _closestBoxPt.clone() });
        continue;
      }
      const overlap = measureGlyphBoxOverlap(plank.mesh, input, worldSamples, floorboardReach, maxRadius);
      if (overlap.hit) {
        matchedPlanks.push({ id: plank.id, dist: overlap.dist, point: overlap.closestPoint });
      }
    }
  }

  matchedPlanks.sort((a, b2) => a.dist - b2.dist);
  for (const item of matchedPlanks) {
    const broke = applyFloorboardImpact(
      buildings,
      item.id,
      floorboardDamage,
      item.point,
      physics,
      debris,
      input.normal
    );
    if (broke) {
      floorboardsBroken.push(item.id);
      primaryMaterial = 'wood';
      impactPoint.copy(item.point);
    }
  }

  // 2. Shape-aware building damage (strictly capped to at most one damage call per building)
  // If the cast directly targeted floorboards on an intact building, focus on planks; once Stage >= 1,
  // allow interior blast waves to progress remaining walls/roof to Stage 3 collapse.
  const buildingCandidates: Array<{
    building: BuildingStructure;
    dist: number;
    sectionMaterial: SurfaceMaterial;
    hitPoint: THREE.Vector3;
  }> = [];

  for (const b of buildings) {
    if (b.damageStage === 5) continue;
    if (floorboardFocused && matchedPlanks.length > 0) {
      continue;
    }

    // Quick coarse range guard before testing individual section boxes (calibrated for larger GLB footprints)
    if (b.center.distanceTo(input.hitPoint) > 18.0 + maxRadius) continue;

    let bestDist = Infinity;
    let bestMat: SurfaceMaterial = 'stone';
    let bestPt: THREE.Vector3 | null = null;

    if (input.directHitTag?.kind === 'building' && input.directHitTag.buildingId === b.id) {
      bestDist = 0;
      bestMat = input.directHitTag.surfaceMaterial;
      bestPt = input.hitPoint.clone();
    }

    for (const s of b.sections) {
      if (s.detached) continue;
      const overlap = measureGlyphBoxOverlap(s.mesh, input, worldSamples, sectionReach, maxRadius);
      if (overlap.hit && overlap.dist < bestDist) {
        bestDist = overlap.dist;
        bestMat = s.material;
        bestPt = overlap.closestPoint;
      }
    }

    if (bestPt !== null) {
      buildingCandidates.push({
        building: b,
        dist: bestDist,
        sectionMaterial: bestMat,
        hitPoint: bestPt,
      });
    }
  }

  buildingCandidates.sort((a, b2) => a.dist - b2.dist);
  const selectedBuildings = buildingCandidates.slice(0, cfg.maxBuildingsPerBurst);
  const buildingsHit: RuneBuildingHitSummary[] = [];

  for (const candidate of selectedBuildings) {
    const prevStage = candidate.building.damageStage;
    const res = applyBuildingImpact(
      buildings,
      candidate.building.id,
      damageApplied,
      candidate.hitPoint,
      physics,
      debris,
      input.normal
    );
    if (res.hitBuilding) {
      buildingsHit.push({
        buildingId: candidate.building.id,
        buildingName: candidate.building.name,
        previousStage: prevStage,
        newStage: res.newStage ?? prevStage,
        stageChanged: res.stageChanged,
        collapsedNow: res.collapsedNow,
      });
      primaryMaterial = candidate.sectionMaterial;
      impactPoint.copy(candidate.hitPoint);
    }
  }

  return {
    hitAny: buildingsHit.length > 0 || matchedPlanks.length > 0,
    hitBuilding: buildingsHit.length > 0,
    buildingsHit,
    floorboardsBroken,
    primaryMaterial,
    impactPoint,
    damageApplied,
  };
}

const _ruinAftermathAge = new WeakMap<BuildingStructure, number>();

export function updateDamagedBuildingsSmoke(
  buildings: BuildingStructure[],
  delta: number,
  debris: DebrisManager
): void {
  for (const b of buildings) {
    if (b.damageStage === 0) {
      _ruinAftermathAge.delete(b);
      continue;
    }
    let ruinAge = 0;
    if (b.damageStage === 5) {
      ruinAge = (_ruinAftermathAge.get(b) ?? 0) + delta;
      _ruinAftermathAge.set(b, ruinAge);
    }
    b.smokeTimer += delta;
    // Stage 5 ruins smolder richly right after collapse, then taper gracefully so long-lived
    // scenes stay crisp and performant without endless heavy smoke.
    const ruinTaper =
      b.damageStage === 5 ? THREE.MathUtils.clamp(ruinAge / 18.0, 0, 1) : 0;
    const interval =
      b.damageStage === 1
        ? 0.65
        : b.damageStage === 2
          ? 0.45
          : b.damageStage === 3
            ? 0.32
            : b.damageStage === 4
              ? 0.24
              : THREE.MathUtils.lerp(0.36, 1.45, ruinTaper);
    if (b.smokeTimer >= interval) {
      b.smokeTimer = 0;
      _smokePos.set(
        b.center.x + (Math.random() - 0.5) * 4.4,
        b.damageStage === 5 ? 0.85 : 3.4 + Math.random() * 1.8,
        b.center.z + (Math.random() - 0.5) * 3.8
      );
      debris.spawnSmokePuff(_smokePos);
      const emberChance =
        b.damageStage === 5 ? THREE.MathUtils.lerp(0.72, 0.16, ruinTaper) : 0.42;
      if (b.damageStage >= 4 && Math.random() < emberChance) {
        _smokePos.y = b.damageStage === 5 ? 0.42 : 2.1 + Math.random() * 1.4;
        debris.spawnEmberPuff(_smokePos);
      }
    }
  }
}

function createTriangularGableGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}
