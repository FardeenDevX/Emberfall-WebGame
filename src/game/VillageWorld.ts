import {assetUrl} from './AssetPaths';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PhysicsWorld } from './PhysicsWorld';
import { createVillageTextures } from './VillageTextures';
import { buildMedievalHouses, BuildingStructure, DestructibleTag } from './VillageBuildings';
import {
  applyMedievalModelToBuilding,
  createInstancedPropMeshes,
  disposeObjectResources,
  loadMedievalAssetBatch,
  medievalBuildingUrl,
  medievalFantasyPropUrl,
  medievalPropUrl,
  trackObjectResources,
  type PropPlacement,
} from './VillageAssets';
import {
  BANNER_PLACEMENTS,
  FANTASY_PROP_VIGNETTES,
  LANDMARK_PLACEMENTS,
  STALL_LOCATIONS,
  WORLD_LAYOUT,
  getWorldZoneName,
  isPointNearAnyStructure,
  type FantasyPropModelName,
} from './VillageLayout';

export type { BuildingStructure, DestructibleTag };

export interface VillageWorldHandles {
  group: THREE.Group;
  buildings: BuildingStructure[];
  collidableTargets: THREE.Object3D[];
  ready?: Promise<void>;
  getZoneName: (x: number, z: number) => string;
  setQuality: (quality: 'low' | 'medium' | 'high', isSoftwareGl: boolean) => void;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
}

export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  if (dist <= WORLD_LAYOUT.flatPlateauRadius) return 0;
  const t = Math.min(1, (dist - WORLD_LAYOUT.flatPlateauRadius) / 36);
  return t * t * (4.2 + Math.sin(x * 0.085) * 1.6 + Math.cos(z * 0.075) * 1.5);
}

export function getGroundSurfaceMaterial(x: number, z: number): 'stone' | 'ground' {
  // Concentric cobblestone plaza around the village well at (0, 0)
  if (Math.hypot(x, z) < WORLD_LAYOUT.plazaRadius + 0.2) return 'stone';
  // North-South & East-West cobblestone avenues
  if (Math.abs(x) < 2.6 && z > -30 && z < 34) return 'stone';
  if (Math.abs(z) < 2.4 && x > -26 && x < 26) return 'stone';
  return 'ground';
}

function tagObj(obj: THREE.Object3D, tag: DestructibleTag, targetList: THREE.Object3D[]): void {
  obj.traverse((child) => {
    child.userData.destructible = tag;
  });
  targetList.push(obj);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createVillageWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  physics: PhysicsWorld,
  isSoftwareGl: boolean
): VillageWorldHandles {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackedDisposables = new Set<{ dispose: () => void }>();
  const track = <T extends { dispose: () => void }>(item: T): T => {
    if (!trackedDisposables.has(item)) {
      trackedDisposables.add(item);
      disposables.push(item);
    }
    return item;
  };
  let disposed = false;

  const collidableTargets: THREE.Object3D[] = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures = track(createVillageTextures(maxAniso));

  // 1. Golden-Hour Sunset Sky Dome & Atmospheric Distance Fog
  const skyGeo = track(new THREE.SphereGeometry(210, 28, 18));
  const skyMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.skyMap,
      side: THREE.BackSide,
      fog: false,
    })
  );
  group.add(new THREE.Mesh(skyGeo, skyMat));
  scene.fog = new THREE.FogExp2(0x4a2d26, 0.0056);

  // 2. Ground Plane with Procedural PBR Cobblestones, Dirt Roads & Meadow Grass
  // Keep inner 58m flat (y=0) for exact Rapier collision parity; sculpt gentle countryside hills outside
  const groundGeo = track(new THREE.PlaneGeometry(WORLD_LAYOUT.groundSize, WORLD_LAYOUT.groundSize, 64, 64));
  groundGeo.rotateX(-Math.PI / 2);
  const posAttr = groundGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const gx = posAttr.getX(i);
    const gz = posAttr.getZ(i);
    const hillH = groundHeightAt(gx, gz);
    if (hillH > 0) {
      posAttr.setY(i, hillH);
    }
  }
  groundGeo.computeVertexNormals();

  const groundMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.groundMap,
      roughnessMap: textures.groundRoughness,
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = !isSoftwareGl;
  tagObj(ground, { kind: 'ground', propName: 'Terrain', surfaceMaterial: 'ground' }, collidableTargets);
  group.add(ground);

  // Shared materials
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.045,
      roughness: 0.84,
      metalness: 0.08,
    })
  );
  const timberMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.035,
      color: 0x7c573c,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      color: 0x4f3524,
      roughness: 0.84,
      metalness: 0.05,
    })
  );
  const roofShingleMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.roofRedMap,
      bumpMap: textures.roofBump,
      bumpScale: 0.04,
      roughness: 0.78,
    })
  );
  const ironMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2b313d, roughness: 0.42, metalness: 0.85 })
  );
  const lanternGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    })
  );
  const shadowTex = track(createContactShadowTexture());
  const shadowPlaneGeo = track(new THREE.PlaneGeometry(1, 1));
  shadowPlaneGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    })
  );
  const addContactShadow = (x: number, z: number, scale: number) => {
    const m = new THREE.Mesh(shadowPlaneGeo, shadowMat);
    m.position.set(x, 0.02, z);
    m.scale.setScalar(scale);
    group.add(m);
  };

  // 3. Six Visually Distinct Modular Destructible Medieval Houses
  const buildings = buildMedievalHouses(group, textures, physics, isSoftwareGl, track);
  buildings.forEach((b) => {
    addContactShadow(b.center.x, b.center.z, 11.5);
    collidableTargets.push(b.group);
  });

  // 4. Cobblestone Curbs & Plaza Ring Stones around Village Square
  const curbGeo = track(new THREE.BoxGeometry(1.15, 0.16, 0.36));
  const curbCount = 40;
  const curbInst = new THREE.InstancedMesh(curbGeo, stoneMat, curbCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < curbCount; i++) {
    const a = (i / curbCount) * Math.PI * 2;
    // Leave wide gaps at N, S, E, W avenues
    if (Math.abs(Math.sin(a)) < 0.24 || Math.abs(Math.cos(a)) < 0.24) {
      dummy.scale.setScalar(0.001);
    } else {
      dummy.scale.setScalar(1);
    }
    dummy.position.set(
      Math.cos(a) * WORLD_LAYOUT.plazaRadius,
      0.06,
      Math.sin(a) * WORLD_LAYOUT.plazaRadius
    );
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.updateMatrix();
    curbInst.setMatrixAt(i, dummy.matrix);
  }
  curbInst.instanceMatrix.needsUpdate = true;
  curbInst.computeBoundingSphere();
  group.add(curbInst);

  // 5. Detailed Stone Village Well at (0, 0)
  const wellGroup = new THREE.Group();
  wellGroup.position.set(WORLD_LAYOUT.wellPosition.x, 0, WORLD_LAYOUT.wellPosition.z);
  addContactShadow(WORLD_LAYOUT.wellPosition.x, WORLD_LAYOUT.wellPosition.z, 3.5);

  const wellBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.52, 1.65, 0.22, 16)),
    stoneMat
  );
  wellBase.position.y = 0.11;
  const wellWall = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.32, 1.38, 0.92, 16, 1, false)),
    stoneMat
  );
  wellWall.position.y = 0.56;
  wellWall.castShadow = !isSoftwareGl;
  wellWall.receiveShadow = !isSoftwareGl;

  const wellWater = new THREE.Mesh(
    track(new THREE.CircleGeometry(1.14, 16)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x163856,
        roughness: 0.08,
        metalness: 0.45,
      })
    )
  );
  wellWater.rotation.x = -Math.PI / 2;
  wellWater.position.y = 0.92;

  const wellPostGeo = track(new THREE.BoxGeometry(0.18, 2.1, 0.18));
  const wPostL = new THREE.Mesh(wellPostGeo, darkWoodMat);
  wPostL.position.set(-1.12, 1.85, 0);
  const wPostR = new THREE.Mesh(wellPostGeo, darkWoodMat);
  wPostR.position.set(1.12, 1.85, 0);

  const wellAxle = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 8)),
    timberMat
  );
  wellAxle.rotation.z = Math.PI / 2;
  wellAxle.position.y = 2.05;

  const wellBucket = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.22, 0.17, 0.34, 10)),
    timberMat
  );
  wellBucket.position.set(0.15, 1.45, 0);

  const wellRoof = new THREE.Mesh(
    track(new THREE.ConeGeometry(1.75, 1.1, 4)),
    roofShingleMat
  );
  wellRoof.position.y = 3.25;
  wellRoof.rotation.y = Math.PI / 4;
  wellRoof.castShadow = !isSoftwareGl;

  wellGroup.add(wellBase, wellWall, wellWater, wPostL, wPostR, wellAxle, wellBucket, wellRoof);
  tagObj(wellGroup, { kind: 'prop', propName: 'Village Well', surfaceMaterial: 'stone' }, collidableTargets);
  wellRoof.userData.destructible = { kind: 'prop', propName: 'Well Roof', surfaceMaterial: 'roof_tile' } satisfies DestructibleTag;
  group.add(wellGroup);
  physics.addStaticCylinderCollider(WORLD_LAYOUT.wellPosition.x, 1.0, WORLD_LAYOUT.wellPosition.z, 1.0, 1.5);

  // 6. Detailed Market Stalls with Goods
  const clothRedMat = track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.86 }));
  const clothGoldMat = track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.84 }));
  const appleMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
  const potionMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    })
  );
  const crateGeo = track(new THREE.BoxGeometry(0.72, 0.65, 0.72));
  const barrelGeo = track(new THREE.CylinderGeometry(0.36, 0.4, 0.88, 12));
  const hoopGeo = track(new THREE.TorusGeometry(0.38, 0.024, 6, 14));
  hoopGeo.rotateX(Math.PI / 2);

  const stallPostGeo = track(new THREE.BoxGeometry(0.14, 2.4, 0.14));
  const stallTableGeo = track(new THREE.BoxGeometry(2.7, 0.88, 1.15));
  const stallAwningGeo = track(new THREE.BoxGeometry(3.0, 0.12, 1.7));

  const stallLocations: ReadonlyArray<[number, number, number, boolean]> = STALL_LOCATIONS;
  const proceduralStalls: THREE.Group[] = [];

  stallLocations.forEach(([sx, sz, sRot, goldCloth]) => {
    const stall = new THREE.Group();
    stall.position.set(sx, 0, sz);
    stall.rotation.y = sRot;
    addContactShadow(sx, sz, 3.2);

    const table = new THREE.Mesh(stallTableGeo, timberMat);
    table.position.y = 0.44;
    table.castShadow = !isSoftwareGl;
    table.receiveShadow = !isSoftwareGl;
    stall.add(table);

    [
      [-1.24, -0.46],
      [1.24, -0.46],
      [-1.24, 0.46],
      [1.24, 0.46],
    ].forEach(([px, pz]) => {
      const p = new THREE.Mesh(stallPostGeo, darkWoodMat);
      p.position.set(px, 1.2, pz);
      stall.add(p);
    });

    const awning = new THREE.Mesh(stallAwningGeo, goldCloth ? clothGoldMat : clothRedMat);
    awning.position.set(0, 2.38, 0.08);
    awning.rotation.x = 0.22;
    awning.castShadow = !isSoftwareGl;
    stall.add(awning);

    const tray = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.16, 0.55)), darkWoodMat);
    tray.position.set(-0.65, 0.96, 0);
    stall.add(tray);

    for (let g = 0; g < 4; g++) {
      const item = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.1, 8, 8)),
        goldCloth ? potionMat : appleMat
      );
      item.position.set(-0.8 + (g % 2) * 0.28, 1.08, -0.1 + Math.floor(g / 2) * 0.22);
      stall.add(item);
    }

    const sideCrate = new THREE.Mesh(crateGeo, timberMat);
    sideCrate.position.set(0.7, 1.18, 0);
    stall.add(sideCrate);

    tagObj(stall, { kind: 'prop', propName: 'Market Stall', surfaceMaterial: 'wood' }, collidableTargets);
    group.add(stall);
    proceduralStalls.push(stall);
    physics.addStaticBoxCollider(sx, 0.72, sz, 1.35, 0.72, 0.65, sRot);
  });

  // 7. Wooden Fences (framing yards & perimeter, clear of scaled house & landmark footprints)
  const fencePostGeo = track(new THREE.BoxGeometry(0.18, 1.15, 0.18));
  const fenceRailGeo = track(new THREE.BoxGeometry(3.2, 0.12, 0.12));
  const fenceConfigs: Array<[number, number, number]> = [
    [-8.5, 19.5, 0.15],
    [-13.0, 24.5, 0.35],
    [-31.5, 15.0, 0.2],
    [-34.0, 28.5, 0.35],
    [16.5, 10.5, -0.25],
    [29.0, 20.5, 0.12],
    [39.5, 34.5, 0.2],
    [53.0, 22.0, Math.PI * 0.45],
    [16.0, -30.5, -0.2],
    [33.5, -28.0, 0.1],
    [-22.0, -24.0, 0.28],
    [-29.5, -10.5, Math.PI * 0.5],
  ];
  const proceduralFences: THREE.Group[] = [];
  fenceConfigs.forEach(([fx, fz, fRot]) => {
    const fGroup = new THREE.Group();
    fGroup.position.set(fx, 0, fz);
    fGroup.rotation.y = fRot;

    [-1.5, 0, 1.5].forEach((px) => {
      const post = new THREE.Mesh(fencePostGeo, darkWoodMat);
      post.position.set(px, 0.575, 0);
      post.castShadow = !isSoftwareGl;
      fGroup.add(post);
    });
    const railTop = new THREE.Mesh(fenceRailGeo, timberMat);
    railTop.position.y = 0.88;
    const railBot = new THREE.Mesh(fenceRailGeo, timberMat);
    railBot.position.y = 0.42;
    fGroup.add(railTop, railBot);

    tagObj(fGroup, { kind: 'prop', propName: 'Wooden Fence', surfaceMaterial: 'wood' }, collidableTargets);
    group.add(fGroup);
    proceduralFences.push(fGroup);
    physics.addStaticBoxCollider(fx, 0.58, fz, 1.4, 0.58, 0.16, fRot);
  });

  // 8. Barrels & Crates (kept clear of scaled building wall footprints & wide avenues)
  const propCoords: Array<[number, number, boolean]> = [
    [-10.2, -6.4, true],
    [-10.8, -5.4, false],
    [10.2, -6.4, false],
    [10.9, -5.4, true],
    [-10.5, 8.2, true],
    [10.6, 8.0, false],
    [-14.8, -6.8, true],
    [-15.2, -5.8, false],
    [33.2, -4.4, true],
    [33.8, -3.5, false],
    [16.5, -18.5, true],
    [36.5, -16.8, false],
    [38.5, 23.0, true],
    [40.2, 23.8, false],
  ];
  const proceduralBarrelsAndCrates: THREE.Object3D[] = [];
  propCoords.forEach(([px, pz, isBarrel]) => {
    addContactShadow(px, pz, 1.25);
    if (isBarrel) {
      const bGroup = new THREE.Group();
      bGroup.position.set(px, 0.44, pz);
      const b = new THREE.Mesh(barrelGeo, timberMat);
      b.castShadow = !isSoftwareGl;
      const h1 = new THREE.Mesh(hoopGeo, ironMat);
      h1.position.y = 0.24;
      const h2 = new THREE.Mesh(hoopGeo, ironMat);
      h2.position.y = -0.24;
      bGroup.add(b, h1, h2);
      tagObj(bGroup, { kind: 'prop', propName: 'Oak Barrel', surfaceMaterial: 'wood' }, collidableTargets);
      h1.userData.destructible = { kind: 'prop', propName: 'Iron Hoop', surfaceMaterial: 'metal' } satisfies DestructibleTag;
      h2.userData.destructible = { kind: 'prop', propName: 'Iron Hoop', surfaceMaterial: 'metal' } satisfies DestructibleTag;
      group.add(bGroup);
      proceduralBarrelsAndCrates.push(bGroup);
    } else {
      const c = new THREE.Mesh(crateGeo, timberMat);
      c.position.set(px, 0.325, pz);
      c.rotation.y = px * 0.4;
      c.castShadow = !isSoftwareGl;
      c.receiveShadow = !isSoftwareGl;
      tagObj(c, { kind: 'prop', propName: 'Wooden Crate', surfaceMaterial: 'wood' }, collidableTargets);
      group.add(c);
      proceduralBarrelsAndCrates.push(c);
    }
    physics.addStaticBoxCollider(px, 0.46, pz, 0.4, 0.46, 0.4, 0);
  });

  // 9. Ornate Lantern Posts + Warm Lantern Illumination + Local Amber Embers
  const poleGeo = track(new THREE.CylinderGeometry(0.075, 0.11, 3.35, 8));
  const armGeo = track(new THREE.BoxGeometry(0.65, 0.1, 0.1));
  const cageGeo = track(new THREE.CylinderGeometry(0.18, 0.14, 0.36, 6));
  const capGeo = track(new THREE.ConeGeometry(0.24, 0.18, 6));

  const lanternPositions: Array<[number, number, number]> = [
    [-6.2, -6.2, Math.PI * 0.25],
    [6.2, -6.2, -Math.PI * 0.25],
    [-6.2, 6.2, -Math.PI * 0.25],
    [6.2, 6.2, Math.PI * 0.25],
    [-2.4, -17.5, 0],
    [2.4, -17.5, Math.PI],
    [-2.4, 17.5, 0],
    [2.4, 17.5, Math.PI],
    [-17.2, 2.2, Math.PI * 0.5],
    [17.2, 2.2, -Math.PI * 0.5],
  ];

  const lanternLights: THREE.PointLight[] = [];
  lanternPositions.forEach(([lx, lz, rot], idx) => {
    const lGroup = new THREE.Group();
    lGroup.position.set(lx, 0, lz);
    lGroup.rotation.y = rot;
    addContactShadow(lx, lz, 0.9);

    const pole = new THREE.Mesh(poleGeo, darkWoodMat);
    pole.position.y = 1.675;
    pole.castShadow = !isSoftwareGl;
    const arm = new THREE.Mesh(armGeo, ironMat);
    arm.position.set(0.28, 3.25, 0);
    const lanternGlass = new THREE.Mesh(cageGeo, lanternGlowMat);
    lanternGlass.position.set(0.52, 2.95, 0);
    const lanternCap = new THREE.Mesh(capGeo, ironMat);
    lanternCap.position.set(0.52, 3.18, 0);

    lGroup.add(pole, arm, lanternGlass, lanternCap);
    tagObj(lGroup, { kind: 'prop', propName: 'Lantern Post', surfaceMaterial: 'wood' }, collidableTargets);
    arm.userData.destructible = { kind: 'prop', propName: 'Lantern Bracket', surfaceMaterial: 'metal' } satisfies DestructibleTag;
    group.add(lGroup);

    if (idx < 3) {
      const pLight = new THREE.PointLight(0xffa947, 2.1, 12, 1.8);
      pLight.position.set(lx, 3.0, lz);
      group.add(pLight);
      lanternLights.push(pLight);
    }
  });

  // 10. Stylized Multi-Tiered Pine & Broadleaf Oak Trees (InstancedMesh)
  const pineCoords: Array<[number, number, number]> = [];
  const oakCoords: Array<[number, number, number]> = [];

  const isTreePositionClear = (tx: number, tz: number): boolean => {
    if (Math.hypot(tx, tz) < 20.0) return false; // Keep central plaza & aprons clear
    if (Math.abs(tx) < 4.8 && tz > -66 && tz < 66) return false; // Keep N-S Grand Road open
    if (Math.abs(tz) < 4.6 && tx > -48 && tx < 42) return false; // Keep E-W Avenue open
    if (isPointNearAnyStructure(tx, tz, 4.5)) return false;
    return true;
  };

  // Forest Outskirts (North z < -46) + scenic framing groves
  for (let i = 0; i < 84; i++) {
    const tx = -84 + ((i * 23) % 168) + Math.sin(i * 2.1) * 3.0;
    const tz = -46 - Math.floor(i / 14) * 7.2 - (i % 3) * 1.8;
    if (!isTreePositionClear(tx, tz)) continue;
    if (i % 3 === 0) oakCoords.push([tx, tz, 1.0 + (i % 3) * 0.18]);
    else pineCoords.push([tx, tz, 0.95 + (i % 4) * 0.18]);
  }
  // Outer ring framing Open Countryside & East/West woods
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    if (Math.sin(a) < -0.5) continue; // North already dense
    const r = 58 + (i % 4) * 7.5;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    if (!isTreePositionClear(tx, tz)) continue;
    if (i % 2 === 0) oakCoords.push([tx, tz, 0.95 + (i % 3) * 0.18]);
    else pineCoords.push([tx, tz, 0.95 + (i % 4) * 0.16]);
  }

  const barkMat = track(
    new THREE.MeshStandardMaterial({ map: textures.woodMap, color: 0x4b3321, roughness: 0.9 })
  );
  const pineLeafMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
  const oakLeafMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }));

  // Pine Trees: Trunk + 3 layered scalloped cones
  const pineTrunkGeo = track(new THREE.CylinderGeometry(0.18, 0.34, 3.2, 7));
  const pineTier1Geo = track(new THREE.ConeGeometry(1.75, 2.3, 8));
  const pineTier2Geo = track(new THREE.ConeGeometry(1.35, 2.1, 8));
  const pineTier3Geo = track(new THREE.ConeGeometry(0.9, 1.9, 8));

  const pTrunks = new THREE.InstancedMesh(pineTrunkGeo, barkMat, pineCoords.length);
  const pT1 = new THREE.InstancedMesh(pineTier1Geo, pineLeafMat, pineCoords.length);
  const pT2 = new THREE.InstancedMesh(pineTier2Geo, pineLeafMat, pineCoords.length);
  const pT3 = new THREE.InstancedMesh(pineTier3Geo, pineLeafMat, pineCoords.length);
  const pineReplacementIndexes = new Set([
    Math.floor(pineCoords.length * 0.24),
    Math.floor(pineCoords.length * 0.68),
  ]);
  const oakReplacementIndexes = new Set([
    Math.floor(oakCoords.length * 0.31),
    Math.floor(oakCoords.length * 0.72),
  ]);
  [pTrunks, pT1, pT2, pT3].forEach((m) => {
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = !isSoftwareGl;
  });

  const tint = new THREE.Color();
  pineCoords.forEach(([tx, tz, sc], i) => {
    const visualScale = pineReplacementIndexes.has(i) ? 0.001 : sc;
    dummy.position.set(tx, 1.6 * sc, tz);
    dummy.rotation.set(0, i * 1.1, 0);
    dummy.scale.setScalar(visualScale);
    dummy.updateMatrix();
    pTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 2.85 * sc, tz);
    dummy.scale.setScalar(visualScale);
    dummy.updateMatrix();
    pT1.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 4.15 * sc, tz);
    dummy.rotation.y += 0.4;
    dummy.scale.setScalar(visualScale);
    dummy.updateMatrix();
    pT2.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 5.35 * sc, tz);
    dummy.rotation.y += 0.4;
    dummy.scale.setScalar(visualScale);
    dummy.updateMatrix();
    pT3.setMatrixAt(i, dummy.matrix);

    tint.setHSL(0.28 + (i % 5) * 0.015, 0.42, 0.2 + (i % 3) * 0.04);
    pT1.setColorAt(i, tint);
    pT2.setColorAt(i, tint.clone().offsetHSL(0, 0, 0.03));
    pT3.setColorAt(i, tint.clone().offsetHSL(0, 0, 0.05));

    physics.addStaticCylinderCollider(tx, 1.6, tz, 1.6, 0.36 * sc);
  });
  [pTrunks, pT1, pT2, pT3].forEach((inst, idx) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    tagObj(
      inst,
      { kind: 'tree', propName: 'Pine Tree', surfaceMaterial: idx === 0 ? 'wood' : 'foliage' },
      collidableTargets
    );
    group.add(inst);
  });

  // Broadleaf Oak Trees: Trunk + 4 rounded foliage clusters
  const oakTrunkGeo = track(new THREE.CylinderGeometry(0.24, 0.42, 3.0, 8));
  const oakCanopyGeo = track(new THREE.DodecahedronGeometry(1.35, 1));
  const oTrunks = new THREE.InstancedMesh(oakTrunkGeo, barkMat, oakCoords.length);
  const oCanopies = new THREE.InstancedMesh(oakCanopyGeo, oakLeafMat, oakCoords.length * 4);
  oTrunks.castShadow = !isSoftwareGl;
  oCanopies.castShadow = !isSoftwareGl;
  oCanopies.receiveShadow = !isSoftwareGl;

  const canopyOffsets: Array<[number, number, number, number]> = [
    [0, 4.1, 0, 1.15],
    [-0.95, 3.45, 0.45, 0.85],
    [0.95, 3.55, -0.35, 0.82],
    [0.15, 3.4, 0.85, 0.78],
  ];

  oakCoords.forEach(([tx, tz, sc], i) => {
    const visualScale = oakReplacementIndexes.has(i) ? 0.001 : sc;
    dummy.position.set(tx, 1.5 * sc, tz);
    dummy.rotation.set(0, i * 0.8, 0);
    dummy.scale.setScalar(visualScale);
    dummy.updateMatrix();
    oTrunks.setMatrixAt(i, dummy.matrix);

    const isAutumnAmber = i % 3 === 0;
    const baseHue = isAutumnAmber ? 0.09 : 0.24;
    const baseLit = isAutumnAmber ? 0.34 : 0.23;

    canopyOffsets.forEach(([ox, oy, oz, cs], k) => {
      const idx = i * 4 + k;
      dummy.position.set(tx + ox * sc, oy * sc, tz + oz * sc);
      dummy.rotation.set(k * 0.4, i + k, 0);
      dummy.scale.setScalar(visualScale * cs);
      dummy.updateMatrix();
      oCanopies.setMatrixAt(idx, dummy.matrix);

      tint.setHSL(baseHue + (k % 3) * 0.018, 0.46, baseLit + (k % 2) * 0.05);
      oCanopies.setColorAt(idx, tint);
    });

    physics.addStaticCylinderCollider(tx, 1.5, tz, 1.5, 0.42 * sc);
  });
  oTrunks.instanceMatrix.needsUpdate = true;
  oCanopies.instanceMatrix.needsUpdate = true;
  if (oCanopies.instanceColor) oCanopies.instanceColor.needsUpdate = true;
  oTrunks.computeBoundingSphere();
  oCanopies.computeBoundingSphere();
  tagObj(oTrunks, { kind: 'tree', propName: 'Oak Trunk', surfaceMaterial: 'wood' }, collidableTargets);
  tagObj(oCanopies, { kind: 'tree', propName: 'Oak Canopy', surfaceMaterial: 'foliage' }, collidableTargets);
  group.add(oTrunks, oCanopies);

  const natureSwayNodes: Array<{ object: THREE.Object3D; phase: number }> = [];
  const NATURE_EXPANSION_BASE = '/assets/environment/quaternius-stylized-nature-expansion';
  const hideInstance = (
    mesh: THREE.InstancedMesh,
    index: number,
    x: number,
    y: number,
    z: number,
    rotationY: number
  ) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotationY, 0);
    dummy.scale.setScalar(0.001);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  };
  const disposeLoadedScene = (root: THREE.Object3D) => {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        Object.values(material).forEach((value) => {
          if (value instanceof THREE.Texture) value.dispose();
        });
        material.dispose();
      });
    });
  };
  const addNatureTree = (
    model: THREE.Object3D,
    coordinates: [number, number, number],
    phase: number,
    material: 'wood' | 'foliage',
    name: string
  ) => {
    const [x, z, scale] = coordinates;
    const tree = model.clone(true);
    tree.position.set(x, groundHeightAt(x, z), z);
    tree.rotation.y = phase * 1.7;
    tree.scale.setScalar(scale);
    tree.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = !isSoftwareGl;
      object.receiveShadow = !isSoftwareGl;
    });
    trackObjectResources(tree, track, maxAniso);
    tagObj(
      tree,
      { kind: 'tree', propName: name, surfaceMaterial: material },
      collidableTargets
    );
    group.add(tree);
    natureSwayNodes.push({ object: tree, phase });
  };
  const pickUnusedIndex = (length: number, ratio: number, used: Set<number>): number => {
    if (length <= 0) return -1;
    const start = Math.floor(length * ratio);
    for (let offset = 0; offset < length; offset += 1) {
      const candidate = (start + offset) % length;
      if (!used.has(candidate)) {
        used.add(candidate);
        return candidate;
      }
    }
    return -1;
  };
  const hidePineInstance = (index: number) => {
    const [x, z, scale] = pineCoords[index];
    hideInstance(pTrunks, index, x, 1.6 * scale, z, index * 1.1);
    hideInstance(pT1, index, x, 2.85 * scale, z, index * 1.1);
    hideInstance(pT2, index, x, 4.15 * scale, z, index * 1.1 + 0.4);
    hideInstance(pT3, index, x, 5.35 * scale, z, index * 1.1 + 0.8);
  };
  const hideOakInstance = (index: number) => {
    const [x, z, scale] = oakCoords[index];
    hideInstance(oTrunks, index, x, 1.5 * scale, z, index * 0.8);
    for (let canopy = 0; canopy < 4; canopy += 1) {
      hideInstance(oCanopies, index * 4 + canopy, x, 3.5 * scale, z, index + canopy);
    }
  };

  const loader = new GLTFLoader();
  const treeModelsReady = Promise.allSettled([
    loader.loadAsync(assetUrl('/assets/environment/quaternius-stylized-nature/Pine_1.gltf')),
    loader.loadAsync(assetUrl('/assets/environment/quaternius-stylized-nature/CommonTree_1.gltf')),
  ]).then((results) => {
    const pineResult = results[0];
    const oakResult = results[1];
    if (pineResult.status !== 'fulfilled' || oakResult.status !== 'fulfilled') {
      if (pineResult.status === 'fulfilled') disposeLoadedScene(pineResult.value.scene);
      if (oakResult.status === 'fulfilled') disposeLoadedScene(oakResult.value.scene);
      throw pineResult.status === 'rejected' ? pineResult.reason : oakResult.status === 'rejected'
        ? oakResult.reason
        : new Error('Could not load selected tree models.');
    }
    if (disposed) {
      disposeLoadedScene(pineResult.value.scene);
      disposeLoadedScene(oakResult.value.scene);
      return;
    }

    pineReplacementIndexes.forEach((index) => {
      hidePineInstance(index);
      addNatureTree(pineResult.value.scene, pineCoords[index], index, 'foliage', 'Pine Tree');
    });
    oakReplacementIndexes.forEach((index) => {
      hideOakInstance(index);
      addNatureTree(
        oakResult.value.scene,
        oakCoords[index],
        index + 12,
        'foliage',
        'Broadleaf Tree'
      );
    });
  }).catch((error: unknown) => {
    console.error('Failed to load selected nature assets; keeping procedural trees.', error);
  });

  // Optional nature expansion trees: non-overlapping indexes, procedural fallback preserved per model
  const usedPineIndexes = new Set(pineReplacementIndexes);
  const usedOakIndexes = new Set(oakReplacementIndexes);
  const deadTreePineIndex = pickUnusedIndex(pineCoords.length, 0.46, usedPineIndexes);
  const birchOakIndex = pickUnusedIndex(oakCoords.length, 0.16, usedOakIndexes);
  const mapleOakIndex = pickUnusedIndex(oakCoords.length, 0.52, usedOakIndexes);

  const expansionTreeSpecs: ReadonlyArray<{
    url: string;
    species: 'pine' | 'oak';
    index: number;
    phaseOffset: number;
    material: 'wood' | 'foliage';
    label: string;
  }> = [
    {
      url: assetUrl(`${NATURE_EXPANSION_BASE}/DeadTree_1.gltf`),
      species: 'pine',
      index: deadTreePineIndex,
      phaseOffset: 0,
      material: 'wood',
      label: 'Dead Tree',
    },
    {
      url: assetUrl(`${NATURE_EXPANSION_BASE}/BirchTree_1.gltf`),
      species: 'oak',
      index: birchOakIndex,
      phaseOffset: 24,
      material: 'foliage',
      label: 'Birch Tree',
    },
    {
      url: assetUrl(`${NATURE_EXPANSION_BASE}/MapleTree_1.gltf`),
      species: 'oak',
      index: mapleOakIndex,
      phaseOffset: 36,
      material: 'foliage',
      label: 'Maple Tree',
    },
  ];

  const expansionTreeModelsReady = Promise.allSettled(
    expansionTreeSpecs.map(async (spec) => {
      if (spec.index < 0) return null;
      const gltf = await loader.loadAsync(spec.url);
      if (disposed) {
        disposeLoadedScene(gltf.scene);
        return null;
      }
      if (spec.species === 'pine') {
        hidePineInstance(spec.index);
        addNatureTree(
          gltf.scene,
          pineCoords[spec.index],
          spec.index + spec.phaseOffset,
          spec.material,
          spec.label
        );
      } else {
        hideOakInstance(spec.index);
        addNatureTree(
          gltf.scene,
          oakCoords[spec.index],
          spec.index + spec.phaseOffset,
          spec.material,
          spec.label
        );
      }
      return spec.label;
    })
  ).then((results) => {
    results.forEach((result, i) => {
      if (result.status === 'rejected') {
        console.warn(
          `Optional nature expansion tree ${expansionTreeSpecs[i].label} unavailable; keeping procedural tree.`,
          result.reason
        );
      }
    });
  });

  // 11. Bushes, Mossy Boulders, Grass Tufts & Wildflowers (InstancedMesh)
  const bushGeo = track(new THREE.DodecahedronGeometry(0.65, 1));
  const bushMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }));
  const bushCount = 92;
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
  const bushCoords: Array<[number, number, number, number]> = [];
  for (let i = 0; i < bushCount; i++) {
    const a = (i / bushCount) * Math.PI * 2 + 0.2;
    const r = 20 + ((i * 13) % 48);
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const scale = 0.72 + (i % 4) * 0.26;
    const rotation = i * 0.7;
    bushCoords.push([bx, bz, scale, rotation]);
    // Avoid blocking main paths or structures
    if (Math.abs(bx) < 4.2 || Math.abs(bz) < 4.0 || isPointNearAnyStructure(bx, bz, 1.5)) {
      dummy.scale.setScalar(0.001);
    } else {
      dummy.scale.set(scale * 1.15, scale * 0.78, scale);
    }
    dummy.position.set(bx, groundHeightAt(bx, bz) + 0.35, bz);
    dummy.rotation.set(0, rotation, 0);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.25 + (i % 4) * 0.02, 0.42, 0.22 + (i % 3) * 0.04);
    bushInst.setColorAt(i, tint);
  }
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  group.add(bushInst);

  const bushReplacementIndexes = new Set([4, 20, 30]);
  const largeFlowerBushIndexes = [12, 40].filter((i) => i >= 0 && i < bushCoords.length);
  const bushModelsReady = Promise.allSettled([
    loader.loadAsync(assetUrl('/assets/environment/quaternius-stylized-nature/Bush_Common.gltf')),
    loader.loadAsync(assetUrl('/assets/environment/quaternius-stylized-nature/Bush_Common_Flowers.gltf')),
  ]).then((results) => {
    const bushResult = results[0];
    const flowerResult = results[1];
    if (bushResult.status !== 'fulfilled' || flowerResult.status !== 'fulfilled') {
      if (bushResult.status === 'fulfilled') disposeLoadedScene(bushResult.value.scene);
      if (flowerResult.status === 'fulfilled') disposeLoadedScene(flowerResult.value.scene);
      throw bushResult.status === 'rejected' ? bushResult.reason : flowerResult.status === 'rejected'
        ? flowerResult.reason
        : new Error('Could not load selected bush models.');
    }
    if (disposed) {
      disposeLoadedScene(bushResult.value.scene);
      disposeLoadedScene(flowerResult.value.scene);
      return;
    }

    bushReplacementIndexes.forEach((index) => {
      const [x, z, scale, rotation] = bushCoords[index];
      hideInstance(bushInst, index, x, 0.35, z, rotation);
      const model = index % 2 === 0 ? flowerResult.value.scene : bushResult.value.scene;
      const bush = model.clone(true);
      bush.position.set(x, 0.15 * scale, z);
      bush.rotation.y = rotation;
      bush.scale.setScalar(scale * 0.72);
      bush.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = !isSoftwareGl;
        object.receiveShadow = !isSoftwareGl;
        track(object.geometry);
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((item) => {
          track(item);
          Object.values(item).forEach((value) => {
            if (value instanceof THREE.Texture) {
              value.anisotropy = maxAniso;
              track(value);
            }
          });
        });
      });
      group.add(bush);
      natureSwayNodes.push({ object: bush, phase: index * 0.6 });
    });
  }).catch((error: unknown) => {
    console.error('Failed to load selected bush assets; keeping procedural foliage.', error);
  });

  // Optional large flowering bush expansion (isolated so failure keeps procedural fallback at 12 & 40)
  const largeFlowerBushReady = loader
    .loadAsync(assetUrl(`${NATURE_EXPANSION_BASE}/Bush_Large_Flowers.gltf`))
    .then((gltf) => {
      if (disposed) {
        disposeLoadedScene(gltf.scene);
        return;
      }

      largeFlowerBushIndexes.forEach((index) => {
        const [x, z, scale, rotation] = bushCoords[index];
        hideInstance(bushInst, index, x, groundHeightAt(x, z) + 0.35, z, rotation);
        const bush = gltf.scene.clone(true);
        bush.position.set(x, groundHeightAt(x, z) + 0.15 * scale, z);
        bush.rotation.y = rotation;
        bush.scale.setScalar(scale * 0.72);
        bush.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          object.castShadow = !isSoftwareGl;
          object.receiveShadow = !isSoftwareGl;
        });
        trackObjectResources(bush, track, maxAniso);
        group.add(bush);
        natureSwayNodes.push({ object: bush, phase: index * 0.6 });
      });
    })
    .catch((error: unknown) => {
      console.warn(
        'Optional Bush_Large_Flowers asset unavailable; keeping procedural bushes at indexes 12 & 40.',
        error
      );
    });

  // Mossy Boulders (procedural fallback, upgraded to authored Rock_1..3 GLBs on load)
  const rockGeo = track(new THREE.DodecahedronGeometry(0.7, 0));
  const rockPlacements: Array<{ x: number; z: number; rotY: number; scale: number; variant: 0 | 1 | 2 }> = [];
  const rockInst = new THREE.InstancedMesh(rockGeo, stoneMat, 44);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const r = 28 + ((i * 17) % 44);
    const rx = Math.cos(a) * r;
    const rz = Math.sin(a) * r;
    const tooClose =
      Math.abs(rx) < 4.5 ||
      Math.abs(rz) < 4.0 ||
      isPointNearAnyStructure(rx, rz, 2.5);
    if (tooClose) {
      dummy.scale.setScalar(0.001);
    } else {
      const s = 0.7 + (i % 4) * 0.36;
      dummy.scale.set(s * 1.25, s * 0.72, s);
      rockPlacements.push({
        x: rx,
        z: rz,
        rotY: i * 1.2,
        scale: 0.72 + (i % 4) * 0.22,
        variant: (i % 3) as 0 | 1 | 2,
      });
    }
    dummy.position.set(rx, groundHeightAt(rx, rz) + 0.26, rz);
    dummy.rotation.set(i * 0.3, i * 1.2, i * 0.2);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  tagObj(rockInst, { kind: 'prop', propName: 'Boulder', surfaceMaterial: 'stone' }, collidableTargets);
  group.add(rockInst);

  // Static colliders for Village Landmarks & Additional Curated Story Props
  let millBlades: THREE.Object3D | null = null;
  let bonfireLight: THREE.PointLight | null = null;
  let plazaBonfireLight: THREE.PointLight | null = null;
  const bonfireFlames: Array<{ mesh: THREE.Mesh; phase: number; baseY: number; baseScale: number }> = [];

  // Helper to place oriented static box colliders relative to a rotated landmark or gazebo
  const addLocalStaticBox = (
    originX: number,
    originZ: number,
    rotY: number,
    localX: number,
    localY: number,
    localZ: number,
    hx: number,
    hy: number,
    hz: number
  ) => {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const wx = originX + localX * c + localZ * s;
    const wz = originZ - localX * s + localZ * c;
    physics.addStaticBoxCollider(wx, localY, wz, hx, hy, hz, rotY);
  };

  // Landmark colliders calibrated to scaled GLB footprints, keeping open bays/archways walkable
  const bellSpec = LANDMARK_PLACEMENTS.find((l) => l.modelName === 'Bell_Tower')!;
  const millSpec = LANDMARK_PLACEMENTS.find((l) => l.modelName === 'Mill')!;
  const sawmillSpec = LANDMARK_PLACEMENTS.find((l) => l.modelName === 'Sawmill')!;
  const stableSpec = LANDMARK_PLACEMENTS.find((l) => l.modelName === 'Stable')!;
  const gazeboSpec = LANDMARK_PLACEMENTS.find((l) => l.modelName === 'Gazebo')!;

  addLocalStaticBox(bellSpec.x, bellSpec.z, bellSpec.rotY, 0, 8.6, 0.38, 2.9, 8.6, 3.45);
  addLocalStaticBox(millSpec.x, millSpec.z, millSpec.rotY, 0, 6.8, 0, 5.0, 6.8, 2.7);
  addLocalStaticBox(sawmillSpec.x, sawmillSpec.z, sawmillSpec.rotY, 3.0, 3.2, 0.2, 2.75, 3.2, 2.95);
  addLocalStaticBox(sawmillSpec.x, sawmillSpec.z, sawmillSpec.rotY, -2.4, 2.8, -2.65, 2.8, 2.8, 0.35);
  addLocalStaticBox(sawmillSpec.x, sawmillSpec.z, sawmillSpec.rotY, -5.1, 2.8, -0.6, 0.35, 2.8, 2.1);
  addLocalStaticBox(stableSpec.x, stableSpec.z, stableSpec.rotY, -0.1, 3.0, -3.7, 6.7, 3.0, 0.35);
  addLocalStaticBox(stableSpec.x, stableSpec.z, stableSpec.rotY, 6.45, 3.0, 0.1, 0.35, 3.0, 4.0);
  addLocalStaticBox(stableSpec.x, stableSpec.z, stableSpec.rotY, -6.95, 3.0, -0.7, 0.35, 3.0, 3.0);
  addLocalStaticBox(stableSpec.x, stableSpec.z, stableSpec.rotY, -0.3, 2.6, -0.2, 0.32, 2.6, 3.4);
  addLocalStaticBox(stableSpec.x, stableSpec.z, stableSpec.rotY, -3.2, 0.65, 2.8, 2.5, 0.65, 0.22);
  // Gazebo corner posts only so center walkway (~2.7 x 3.6m) is completely open
  for (const [gx, gz] of [
    [-1.44, -1.9],
    [1.44, -1.9],
    [-1.44, 1.9],
    [1.44, 1.9],
  ]) {
    addLocalStaticBox(gazeboSpec.x, gazeboSpec.z, gazeboSpec.rotY, gx, 1.4, gz, 0.12, 1.4, 0.12);
  }
  physics.addStaticCylinderCollider(WORLD_LAYOUT.tavernBonfire.x, 0.55, WORLD_LAYOUT.tavernBonfire.z, 0.55, 0.62);
  physics.addStaticCylinderCollider(WORLD_LAYOUT.plazaBonfire.x, 0.55, WORLD_LAYOUT.plazaBonfire.z, 0.55, 0.55);
  physics.addStaticCylinderCollider(WORLD_LAYOUT.herbalistCauldron.x, 0.45, WORLD_LAYOUT.herbalistCauldron.z, 0.45, 0.55);
  physics.addStaticCylinderCollider(WORLD_LAYOUT.tavernCauldron.x, 0.45, WORLD_LAYOUT.tavernCauldron.z, 0.45, 0.52);
  physics.addStaticBoxCollider(WORLD_LAYOUT.merchantCart.x, 0.95, WORLD_LAYOUT.merchantCart.z, 0.66, 0.95, 1.3, WORLD_LAYOUT.merchantCart.rotY);
  physics.addStaticBoxCollider(WORLD_LAYOUT.stableCart.x, 0.95, WORLD_LAYOUT.stableCart.z, 0.66, 0.95, 1.3, WORLD_LAYOUT.stableCart.rotY);
  physics.addStaticBoxCollider(WORLD_LAYOUT.sawmillSaw.x, 0.75, WORLD_LAYOUT.sawmillSaw.z, 0.95, 0.75, 2.3, WORLD_LAYOUT.sawmillSaw.rotY);

  const benchCoords: Array<[number, number, number, 'Bench_1' | 'Bench_2']> = [
    [-5.2, 11.4, 0, 'Bench_1'],
    [5.2, 11.4, Math.PI, 'Bench_2'],
    [9.4, 20.6, Math.PI * 0.5, 'Bench_1'],
    [-4.2, -16.8, -0.35, 'Bench_2'],
  ];
  benchCoords.forEach(([bx, bz, bRot]) => {
    physics.addStaticBoxCollider(bx, 0.45, bz, 0.9, 0.45, 0.33, bRot);
  });

  // Wind-animated medieval village banners & pennants flanking gates & district entrances
  const bannerPivots: Array<{ cloth: THREE.Mesh; phase: number }> = [];
  const bannerPoleGeo = track(new THREE.CylinderGeometry(0.055, 0.075, 4.2, 6));
  const bannerBarGeo = track(new THREE.BoxGeometry(0.95, 0.08, 0.08));
  const bannerClothGeo = track(new THREE.PlaneGeometry(0.84, 1.9, 2, 4));
  bannerClothGeo.translate(0, -0.95, 0);
  BANNER_PLACEMENTS.forEach((bp, i) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bp.x, 0, bp.z);
    bGroup.rotation.y = bp.rotY;
    const pole = new THREE.Mesh(bannerPoleGeo, darkWoodMat);
    pole.position.y = 2.1;
    pole.castShadow = !isSoftwareGl;
    const bar = new THREE.Mesh(bannerBarGeo, ironMat);
    bar.position.set(0, 3.85, 0.14);
    const clothMat = track(
      new THREE.MeshStandardMaterial({
        color: bp.color,
        roughness: 0.85,
        side: THREE.DoubleSide,
      })
    );
    const cloth = new THREE.Mesh(bannerClothGeo, clothMat);
    cloth.position.set(0, 3.82, 0.16);
    bGroup.add(pole, bar, cloth);
    group.add(bGroup);
    bannerPivots.push({ cloth, phase: i * 1.15 });
  });

  // Load authored Medieval Village GLB assets (6 houses, 4 landmarks, 21 curated props)
  const medievalAssetEntries = [
    ['House_1', medievalBuildingUrl('House_1')],
    ['Blacksmith', medievalBuildingUrl('Blacksmith')],
    ['House_2', medievalBuildingUrl('House_2')],
    ['House_3', medievalBuildingUrl('House_3')],
    ['Inn', medievalBuildingUrl('Inn')],
    ['House_4', medievalBuildingUrl('House_4')],
    ['Bell_Tower', medievalBuildingUrl('Bell_Tower')],
    ['Mill', medievalBuildingUrl('Mill')],
    ['Sawmill', medievalBuildingUrl('Sawmill')],
    ['Stable', medievalBuildingUrl('Stable')],
    ['Well', medievalPropUrl('Well')],
    ['Gazebo', medievalPropUrl('Gazebo')],
    ['MarketStand_1', medievalPropUrl('MarketStand_1')],
    ['MarketStand_2', medievalPropUrl('MarketStand_2')],
    ['Cart', medievalPropUrl('Cart')],
    ['Bench_1', medievalPropUrl('Bench_1')],
    ['Bench_2', medievalPropUrl('Bench_2')],
    ['Bonfire_Lit', medievalPropUrl('Bonfire_Lit')],
    ['Cauldron', medievalPropUrl('Cauldron')],
    ['Barrel', medievalPropUrl('Barrel')],
    ['Crate', medievalPropUrl('Crate')],
    ['Fence', medievalPropUrl('Fence')],
    ['Bag', medievalPropUrl('Bag')],
    ['Bags', medievalPropUrl('Bags')],
    ['Hay', medievalPropUrl('Hay')],
    ['Package_1', medievalPropUrl('Package_1')],
    ['Package_2', medievalPropUrl('Package_2')],
    ['Sawmill_saw', medievalPropUrl('Sawmill_saw')],
    ['Rock_1', medievalPropUrl('Rock_1')],
    ['Rock_2', medievalPropUrl('Rock_2')],
    ['Rock_3', medievalPropUrl('Rock_3')],
  ] as const;

  const medievalReady = loadMedievalAssetBatch(loader, medievalAssetEntries)
    .then((assets) => {
      if (disposed) {
        assets.forEach((gltf) => disposeObjectResources(gltf.scene));
        return;
      }

      // A. Upgrade the 6 destructible buildings cleanly while keeping calibrated floorboard/collider/section parity
      for (const building of buildings) {
        if (!building.modelName) continue;
        const gltf = assets.get(building.modelName as (typeof medievalAssetEntries)[number][0]);
        if (!gltf) continue;
        applyMedievalModelToBuilding(building, gltf.scene, isSoftwareGl, track, physics);
      }

      const placePropModel = (
        key: (typeof medievalAssetEntries)[number][0],
        x: number,
        z: number,
        rotY: number,
        scale: number,
        tag: DestructibleTag,
        shadowScale?: number
      ): THREE.Object3D | null => {
        const gltf = assets.get(key);
        if (!gltf) return null;
        const inst = gltf.scene.clone(true);
        inst.position.set(x, 0, z);
        inst.rotation.y = rotY;
        inst.scale.setScalar(scale);
        inst.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = !isSoftwareGl;
            obj.receiveShadow = !isSoftwareGl;
          }
        });
        trackObjectResources(inst, track, maxAniso);
        tagObj(inst, tag, collidableTargets);
        group.add(inst);
        if (shadowScale) addContactShadow(x, z, shadowScale);
        return inst;
      };

      // B. Place the 4 Monumental Landmarks from shared VillageLayout
      placePropModel('Bell_Tower', bellSpec.x, bellSpec.z, bellSpec.rotY, 1.0, {
        kind: 'building',
        propName: 'Bell Tower',
        surfaceMaterial: 'stone',
      }, bellSpec.shadowScale);

      const millModel = placePropModel('Mill', millSpec.x, millSpec.z, millSpec.rotY, 1.0, {
        kind: 'building',
        propName: 'Windmill',
        surfaceMaterial: 'wood',
      }, millSpec.shadowScale);
      if (millModel) {
        millBlades = millModel.getObjectByName('Mill_Blades') ?? null;
      }

      placePropModel('Sawmill', sawmillSpec.x, sawmillSpec.z, sawmillSpec.rotY, 1.0, {
        kind: 'building',
        propName: 'Sawmill',
        surfaceMaterial: 'wood',
      }, sawmillSpec.shadowScale);

      placePropModel('Stable', stableSpec.x, stableSpec.z, stableSpec.rotY, 1.0, {
        kind: 'building',
        propName: 'Village Stable',
        surfaceMaterial: 'wood',
      }, stableSpec.shadowScale);

      const detachReplacedProp = (obj: THREE.Object3D) => {
        obj.removeFromParent();
        const idx = collidableTargets.indexOf(obj);
        if (idx !== -1) collidableTargets.splice(idx, 1);
      };

      // C. Upgrade Village Well
      const wellGltf = assets.get('Well');
      if (wellGltf) {
        detachReplacedProp(wellGroup);
        placePropModel('Well', WORLD_LAYOUT.wellPosition.x, WORLD_LAYOUT.wellPosition.z, 0.2, 1.0, {
          kind: 'prop',
          propName: 'Village Well',
          surfaceMaterial: 'stone',
        });
      }

      // D. Upgrade Market Stalls with MarketStand_1 / MarketStand_2
      if (assets.has('MarketStand_1') && assets.has('MarketStand_2')) {
        proceduralStalls.forEach(detachReplacedProp);
        stallLocations.forEach(([sx, sz, sRot, goldCloth]) => {
          placePropModel(goldCloth ? 'MarketStand_2' : 'MarketStand_1', sx, sz, sRot, 1.0, {
            kind: 'prop',
            propName: 'Market Stall',
            surfaceMaterial: 'wood',
          });
        });
      }

      // E. Place Gazebo, Bonfires (+ warm PointLight), Cauldrons, Carts, Benches & Sawmill Saw
      placePropModel('Gazebo', gazeboSpec.x, gazeboSpec.z, gazeboSpec.rotY, 1.0, {
        kind: 'prop',
        propName: 'Village Gazebo',
        surfaceMaterial: 'wood',
      }, gazeboSpec.shadowScale);

      const flameGeo = track(new THREE.ConeGeometry(0.22, 0.72, 6));
      const flameMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xff9b38,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const tavernBonfire = placePropModel('Bonfire_Lit', WORLD_LAYOUT.tavernBonfire.x, WORLD_LAYOUT.tavernBonfire.z, 0.3, 1.0, {
        kind: 'prop',
        propName: 'Hearth Bonfire',
        surfaceMaterial: 'wood',
      }, 2.4);
      if (tavernBonfire) {
        bonfireLight = new THREE.PointLight(0xff842b, 2.4, 11, 1.7);
        bonfireLight.position.set(WORLD_LAYOUT.tavernBonfire.x, 1.35, WORLD_LAYOUT.tavernBonfire.z);
        group.add(bonfireLight);
        const flameA = new THREE.Mesh(flameGeo, flameMat);
        flameA.position.set(WORLD_LAYOUT.tavernBonfire.x, 0.88, WORLD_LAYOUT.tavernBonfire.z);
        group.add(flameA);
        bonfireFlames.push({ mesh: flameA, phase: 0.3, baseY: 0.88, baseScale: 1.0 });
      }
      const plazaBonfire = placePropModel('Bonfire_Lit', WORLD_LAYOUT.plazaBonfire.x, WORLD_LAYOUT.plazaBonfire.z, 0.9, 0.85, {
        kind: 'prop',
        propName: 'Plaza Bonfire',
        surfaceMaterial: 'wood',
      }, 2.0);
      if (plazaBonfire) {
        plazaBonfireLight = new THREE.PointLight(0xff8c32, 1.85, 9.5, 1.8);
        plazaBonfireLight.position.set(WORLD_LAYOUT.plazaBonfire.x, 1.25, WORLD_LAYOUT.plazaBonfire.z);
        group.add(plazaBonfireLight);
        const flameB = new THREE.Mesh(flameGeo, flameMat);
        flameB.position.set(WORLD_LAYOUT.plazaBonfire.x, 0.76, WORLD_LAYOUT.plazaBonfire.z);
        group.add(flameB);
        bonfireFlames.push({ mesh: flameB, phase: 2.1, baseY: 0.76, baseScale: 0.84 });
      }

      placePropModel('Cauldron', WORLD_LAYOUT.herbalistCauldron.x, WORLD_LAYOUT.herbalistCauldron.z, 0.4, 1.0, {
        kind: 'prop',
        propName: 'Herbalist Cauldron',
        surfaceMaterial: 'metal',
      }, 1.8);
      placePropModel('Cauldron', WORLD_LAYOUT.tavernCauldron.x, WORLD_LAYOUT.tavernCauldron.z, -0.6, 0.92, {
        kind: 'prop',
        propName: 'Tavern Cauldron',
        surfaceMaterial: 'metal',
      }, 1.7);

      placePropModel('Cart', WORLD_LAYOUT.merchantCart.x, WORLD_LAYOUT.merchantCart.z, WORLD_LAYOUT.merchantCart.rotY, 1.0, {
        kind: 'prop',
        propName: 'Merchant Cart',
        surfaceMaterial: 'wood',
      }, 3.2);
      placePropModel('Cart', WORLD_LAYOUT.stableCart.x, WORLD_LAYOUT.stableCart.z, WORLD_LAYOUT.stableCart.rotY, 1.0, {
        kind: 'prop',
        propName: 'Stable Cart',
        surfaceMaterial: 'wood',
      }, 3.2);

      benchCoords.forEach(([bx, bz, bRot, key]) => {
        placePropModel(key, bx, bz, bRot, 1.0, {
          kind: 'prop',
          propName: 'Wooden Bench',
          surfaceMaterial: 'wood',
        }, 1.8);
      });

      placePropModel('Sawmill_saw', WORLD_LAYOUT.sawmillSaw.x, WORLD_LAYOUT.sawmillSaw.z, WORLD_LAYOUT.sawmillSaw.rotY, 1.0, {
        kind: 'prop',
        propName: 'Lumber Sawhorse',
        surfaceMaterial: 'wood',
      }, 3.2);

      // F. Instanced Repeated Props (Fences, Barrels, Crates, Boulders, Sacks, Packages, Hay)
      const fenceGltf = assets.get('Fence');
      if (fenceGltf) {
        proceduralFences.forEach(detachReplacedProp);
        const fencePlacements: PropPlacement[] = fenceConfigs.map(([fx, fz, fRot]) => ({
          x: fx,
          z: fz,
          rotY: fRot,
        }));
        group.add(
          createInstancedPropMeshes(
            fenceGltf.scene,
            fencePlacements,
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Wooden Fence', surfaceMaterial: 'wood' },
            collidableTargets
          )
        );
      }

      const barrelGltf = assets.get('Barrel');
      const crateGltf = assets.get('Crate');
      if (barrelGltf && crateGltf) {
        proceduralBarrelsAndCrates.forEach(detachReplacedProp);
        const barrelSpots: PropPlacement[] = propCoords
          .filter(([, , b]) => b)
          .map(([x, z], i) => ({ x, z, rotY: i * 1.1 }));
        const crateSpots: PropPlacement[] = propCoords
          .filter(([, , b]) => !b)
          .map(([x, z]) => ({ x, z, rotY: x * 0.4 }));
        group.add(
          createInstancedPropMeshes(
            barrelGltf.scene,
            barrelSpots,
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Oak Barrel', surfaceMaterial: 'wood' },
            collidableTargets
          ),
          createInstancedPropMeshes(
            crateGltf.scene,
            crateSpots,
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Wooden Crate', surfaceMaterial: 'wood' },
            collidableTargets
          )
        );
      }

      const rock1 = assets.get('Rock_1');
      const rock2 = assets.get('Rock_2');
      const rock3 = assets.get('Rock_3');
      if (rock1 && rock2 && rock3 && rockPlacements.length > 0) {
        detachReplacedProp(rockInst);
        const rockGroups = [rock1.scene, rock2.scene, rock3.scene];
        ([0, 1, 2] as const).forEach((variant) => {
          const subset = rockPlacements.filter((r) => r.variant === variant);
          if (subset.length === 0) return;
          group.add(
            createInstancedPropMeshes(
              rockGroups[variant],
              subset,
              isSoftwareGl,
              track,
              { kind: 'prop', propName: 'Boulder', surfaceMaterial: 'stone' },
              collidableTargets
            )
          );
        });
      }

      const bagGltf = assets.get('Bag');
      if (bagGltf) {
        group.add(
          createInstancedPropMeshes(
            bagGltf.scene,
            [
              { x: -8.1, z: -1.8, rotY: 0.4 },
              { x: 5.8, z: -18.5, rotY: 1.2 },
              { x: -18.8, z: -3.8, rotY: -0.5 },
            ],
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Grain Sack', surfaceMaterial: 'foliage' },
            collidableTargets
          )
        );
      }

      const bagsGltf = assets.get('Bags');
      if (bagsGltf) {
        group.add(
          createInstancedPropMeshes(
            bagsGltf.scene,
            [
              { x: 7.2, z: -18.0, rotY: -0.2 },
              { x: -5.5, z: 7.2, rotY: 0.7 },
              { x: 5.5, z: 7.0, rotY: 2.1 },
            ],
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Flour Sacks', surfaceMaterial: 'foliage' },
            collidableTargets
          )
        );
      }

      const hayGltf = assets.get('Hay');
      if (hayGltf) {
        group.add(
          createInstancedPropMeshes(
            hayGltf.scene,
            [
              { x: 22.8, z: 10.6, rotY: 0.2 },
              { x: 23.2, z: 18.8, rotY: 1.4 },
              { x: 27.6, z: 22.6, rotY: -0.7 },
              { x: 5.8, z: 17.8, rotY: 0.5 },
            ],
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Hay Bale', surfaceMaterial: 'foliage' },
            collidableTargets
          )
        );
      }

      const pkg1Gltf = assets.get('Package_1');
      if (pkg1Gltf) {
        group.add(
          createInstancedPropMeshes(
            pkg1Gltf.scene,
            [
              { x: -6.1, z: -3.2, rotY: 0.5 },
              { x: 6.2, z: -3.1, rotY: -0.4 },
              { x: -24.2, z: 10.8, rotY: 0.9 },
            ],
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Supply Bundle', surfaceMaterial: 'wood' },
            collidableTargets
          )
        );
      }

      const pkg2Gltf = assets.get('Package_2');
      if (pkg2Gltf) {
        group.add(
          createInstancedPropMeshes(
            pkg2Gltf.scene,
            [
              { x: 7.4, z: 7.0, rotY: -0.6 },
              { x: -7.5, z: 8.2, rotY: 0.3 },
              { x: -23.5, z: 15.8, rotY: 1.4 },
            ],
            isSoftwareGl,
            track,
            { kind: 'prop', propName: 'Merchant Parcel', surfaceMaterial: 'wood' },
            collidableTargets
          )
        );
      }
    })
    .catch((error: unknown) => {
      console.error('Failed to load medieval village GLB pack; keeping procedural baseline.', error);
    });

  // Load curated Fantasy Props MegaKit Batch 01 vignettes using the same GLTFLoader & batch helper
  const fantasyModelNames = new Set<FantasyPropModelName>();
  for (const spec of FANTASY_PROP_VIGNETTES) {
    fantasyModelNames.add(spec.model);
    if (spec.children) {
      for (const child of spec.children) fantasyModelNames.add(child.model);
    }
  }
  const fantasyAssetEntries = [...fantasyModelNames].map(
    (name) => [name, medievalFantasyPropUrl(name)] as const
  );

  const fantasyReady = loadMedievalAssetBatch(loader, fantasyAssetEntries)
    .then((assets) => {
      if (disposed) {
        assets.forEach((gltf) => disposeObjectResources(gltf.scene));
        return;
      }

      const configureMeshes = (root: THREE.Object3D) => {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = !isSoftwareGl;
            obj.receiveShadow = !isSoftwareGl;
          }
        });
      };

      for (const spec of FANTASY_PROP_VIGNETTES) {
        const gltf = assets.get(spec.model);
        if (!gltf) continue;

        const baseY = groundHeightAt(spec.x, spec.z);
        const inst = gltf.scene.clone(true);
        inst.position.set(spec.x, baseY, spec.z);
        inst.rotation.y = spec.rotY;
        if (spec.scale && spec.scale !== 1) inst.scale.setScalar(spec.scale);
        configureMeshes(inst);
        trackObjectResources(inst, track, maxAniso);
        tagObj(
          inst,
          { kind: 'prop', propName: spec.label, surfaceMaterial: spec.surfaceMaterial },
          collidableTargets
        );
        group.add(inst);

        if (spec.shadowScale) addContactShadow(spec.x, spec.z, spec.shadowScale);
        if (spec.colliderHalfExtents) {
          const [hx, hy, hz] = spec.colliderHalfExtents;
          physics.addStaticBoxCollider(
            spec.x,
            baseY + (spec.colliderCenterY ?? hy),
            spec.z,
            hx,
            hy,
            hz,
            spec.rotY
          );
        }

        if (spec.children) {
          const cosR = Math.cos(spec.rotY);
          const sinR = Math.sin(spec.rotY);
          for (const child of spec.children) {
            const childGltf = assets.get(child.model);
            if (!childGltf) continue;

            const childInst = childGltf.scene.clone(true);
            childInst.position.set(child.localX, child.localY, child.localZ);
            if (child.localRotY) childInst.rotation.y = child.localRotY;
            configureMeshes(childInst);
            trackObjectResources(childInst, track, maxAniso);
            tagObj(
              childInst,
              { kind: 'prop', propName: child.label, surfaceMaterial: child.surfaceMaterial },
              collidableTargets
            );
            inst.add(childInst);

            if (child.colliderHalfExtents) {
              const [chx, chy, chz] = child.colliderHalfExtents;
              const wx = spec.x + child.localX * cosR + child.localZ * sinR;
              const wz = spec.z - child.localX * sinR + child.localZ * cosR;
              physics.addStaticBoxCollider(
                wx,
                baseY + child.localY + (child.colliderCenterY ?? chy),
                wz,
                chx,
                chy,
                chz,
                spec.rotY + (child.localRotY ?? 0)
              );
            }
          }
        }
      }
    })
    .catch((error: unknown) => {
      console.error('Failed to load Fantasy Props dressing vignettes; keeping baseline village.', error);
    });

  // Wildflower Clusters & Grass Tufts across spacious meadows
  const tuftGeo = track(new THREE.ConeGeometry(0.14, 0.44, 4));
  const tuftCount = 320;
  const tuftInst = new THREE.InstancedMesh(tuftGeo, bushMat, tuftCount);
  const validGrassPlacements: Array<{
    index: number;
    x: number;
    y: number;
    z: number;
    rotationY: number;
  }> = [];
  for (let i = 0; i < tuftCount; i++) {
    const gx = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 84;
    const gz = (Math.cos(i * 78.233) * 24634.6345 % 1) * 84;
    const gy = groundHeightAt(gx, gz);
    const rotY = i * 0.9;
    const cleared =
      Math.hypot(gx, gz) < 14.5 ||
      Math.abs(gx) < 3.4 ||
      Math.abs(gz) < 3.2 ||
      isPointNearAnyStructure(gx, gz, 0.8);
    if (cleared) {
      dummy.scale.setScalar(0.001);
    } else {
      dummy.scale.setScalar(0.85 + (i % 3) * 0.35);
      validGrassPlacements.push({ index: i, x: gx, y: gy, z: gz, rotationY: rotY });
    }
    dummy.position.set(gx, gy + 0.18, gz);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    tuftInst.setMatrixAt(i, dummy.matrix);

    if (i % 6 === 0) tint.setHex(0xf59e0b); // golden wildflower
    else if (i % 9 === 0) tint.setHex(0xa855f7); // wild lavender
    else tint.setHSL(0.26 + (i % 4) * 0.02, 0.45, 0.26);
    tuftInst.setColorAt(i, tint);
  }
  tuftInst.instanceMatrix.needsUpdate = true;
  if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
  tuftInst.computeBoundingSphere();
  group.add(tuftInst);

  // Optional Grass_Large expansion: upgrade up to 36 deterministically distributed meadow positions
  const GRASS_EXPANSION_COUNT = 36;
  const selectedGrassPlacements: typeof validGrassPlacements = [];
  if (validGrassPlacements.length > 0) {
    const count = Math.min(GRASS_EXPANSION_COUNT, validGrassPlacements.length);
    for (let k = 0; k < count; k += 1) {
      const pick = Math.floor((k * validGrassPlacements.length) / count);
      selectedGrassPlacements.push(validGrassPlacements[pick]);
    }
  }

  const grassExpansionReady =
    selectedGrassPlacements.length === 0
      ? Promise.resolve()
      : loader
          .loadAsync(assetUrl(`${NATURE_EXPANSION_BASE}/Grass_Large.gltf`))
          .then((gltf) => {
            if (disposed) {
              disposeLoadedScene(gltf.scene);
              return;
            }

            gltf.scene.updateMatrixWorld(true);
            let sourceMesh: THREE.Mesh | null = null;
            gltf.scene.traverse((obj) => {
              if (!sourceMesh && obj instanceof THREE.Mesh && obj.geometry) {
                sourceMesh = obj;
              }
            });
            if (!sourceMesh) {
              disposeLoadedScene(gltf.scene);
              return;
            }

            const mesh = sourceMesh as THREE.Mesh;
            const grassGeo = track(mesh.geometry.clone());
            grassGeo.applyMatrix4(mesh.matrixWorld);
            const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            if (!rawMat) {
              disposeLoadedScene(gltf.scene);
              return;
            }
            const grassMat = track(rawMat);
            if ('side' in grassMat) {
              grassMat.side = THREE.DoubleSide;
            }
            Object.values(grassMat).forEach((value) => {
              if (value instanceof THREE.Texture) {
                value.anisotropy = maxAniso;
                track(value);
              }
            });
            // Free unbaked template geometry after cloning baked instance geometry
            mesh.geometry.dispose();

            const grassInst = new THREE.InstancedMesh(
              grassGeo,
              grassMat,
              selectedGrassPlacements.length
            );
            grassInst.castShadow = false;
            grassInst.receiveShadow = false;

            for (let k = 0; k < selectedGrassPlacements.length; k += 1) {
              const p = selectedGrassPlacements[k];
              hideInstance(tuftInst, p.index, p.x, p.y + 0.18, p.z, p.rotationY);
              const baseScale = 0.85 + ((p.index * 7) % 5) * 0.08;
              dummy.position.set(p.x, p.y, p.z);
              dummy.rotation.set(0, p.rotationY + k * 0.37, 0);
              dummy.scale.set(
                baseScale * (0.94 + (k % 3) * 0.06),
                baseScale * (0.92 + (k % 4) * 0.05),
                baseScale
              );
              dummy.updateMatrix();
              grassInst.setMatrixAt(k, dummy.matrix);
            }
            grassInst.instanceMatrix.needsUpdate = true;
            grassInst.computeBoundingSphere();
            group.add(grassInst);
          })
          .catch((error: unknown) => {
            console.warn(
              'Optional Grass_Large asset unavailable; keeping procedural meadow grass tufts.',
              error
            );
          });

  // 12. Distant Layered Mountain & Foothill Silhouettes framing the 220m world
  const hillGeo = track(new THREE.ConeGeometry(28, 22, 7));
  const hillMat = track(new THREE.MeshStandardMaterial({ color: 0x262c22, roughness: 0.96 }));
  const hillCount = 24;
  const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  for (let i = 0; i < hillCount; i++) {
    const a = (i / hillCount) * Math.PI * 2;
    const dist = 108 + (i % 3) * 14;
    const hs = 1.15 + (i % 3) * 0.48;
    dummy.position.set(Math.cos(a) * dist, 6.2 * hs, Math.sin(a) * dist);
    dummy.rotation.set(0, a + 0.4, 0);
    dummy.scale.set(1.65, hs, 1.65);
    dummy.updateMatrix();
    hillInst.setMatrixAt(i, dummy.matrix);
  }
  hillInst.instanceMatrix.needsUpdate = true;
  hillInst.computeBoundingSphere();
  group.add(hillInst);

  // Playable world perimeter bounds (+/-92m => 184x184m = 33,856 m^2, ~2.7x prior area)
  const bHalf = WORLD_LAYOUT.playableHalfBound;
  const bSpan = bHalf + 4;
  physics.addStaticBoxCollider(0, 4, -bHalf, bSpan, 5, 1);
  physics.addStaticBoxCollider(0, 4, bHalf, bSpan, 5, 1);
  physics.addStaticBoxCollider(-bHalf, 4, 0, 1, 5, bSpan);
  physics.addStaticBoxCollider(bHalf, 4, 0, 1, 5, bSpan);

  // 13. Floating Golden Embers near Lanterns & Across Districts
  const moteCount = 220;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    if (i < 60) {
      const l = lanternPositions[i % lanternPositions.length];
      motePos[i * 3] = l[0] + (Math.random() - 0.5) * 2.4;
      motePos[i * 3 + 1] = 2.0 + Math.random() * 2.4;
      motePos[i * 3 + 2] = l[1] + (Math.random() - 0.5) * 2.4;
    } else {
      motePos[i * 3] = (Math.random() - 0.5) * 140;
      motePos[i * 3 + 1] = 0.8 + Math.random() * 8.0;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
  }
  const moteGeo = track(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = track(
    new THREE.PointsMaterial({
      color: 0xfbbf24,
      size: 0.14,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // Gentle chimney smoke plumes rising from intact (damageStage === 0) houses (zero-GC pooled meshes)
  const wispGeo = track(new THREE.DodecahedronGeometry(0.32, 1));
  const chimneyOffsets: Array<{ modelName: string; lx: number; ly: number; lz: number }> = [
    { modelName: 'House_1', lx: 2.1, ly: 12.2, lz: -1.4 },
    { modelName: 'Blacksmith', lx: -2.2, ly: 8.8, lz: -1.2 },
    { modelName: 'House_2', lx: 1.8, ly: 11.4, lz: -0.9 },
    { modelName: 'House_3', lx: -1.5, ly: 8.6, lz: -1.0 },
    { modelName: 'Inn', lx: 2.6, ly: 11.8, lz: -1.5 },
    { modelName: 'House_4', lx: 1.5, ly: 6.8, lz: -0.8 },
  ];
  const chimneyWisps: Array<{
    buildingIndex: number;
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
  }> = [];
  const _chimneyPos = new THREE.Vector3();
  buildings.forEach((b, bIdx) => {
    const spec = chimneyOffsets.find((c) => c.modelName === b.modelName);
    if (!spec) return;
    _chimneyPos.set(spec.lx, spec.ly, spec.lz).applyQuaternion(b.group.quaternion).add(b.center);
    for (let w = 0; w < 3; w++) {
      const mat = track(
        new THREE.MeshBasicMaterial({
          color: 0xcbd5e1,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      const mesh = new THREE.Mesh(wispGeo, mat);
      mesh.position.copy(_chimneyPos);
      group.add(mesh);
      chimneyWisps.push({
        buildingIndex: bIdx,
        mesh,
        mat,
        baseX: _chimneyPos.x,
        baseY: _chimneyPos.y,
        baseZ: _chimneyPos.z,
        phase: bIdx * 0.41 + w * 0.333,
      });
    }
  });

  // 14. Golden-Hour Dusk Three-Point Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0x7e94c8, 0x352216, 0.56);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffad5e, 1.88);
  sunLight.position.set(-48, 28, -36);
  sunLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 150;
    sunLight.shadow.camera.left = -62;
    sunLight.shadow.camera.right = 62;
    sunLight.shadow.camera.top = 62;
    sunLight.shadow.camera.bottom = -62;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
  }
  group.add(sunLight);

  const twilightRim = new THREE.DirectionalLight(0x737de6, 0.36);
  twilightRim.position.set(24, 14, 28);
  group.add(twilightRim);

  scene.add(group);

  const setQuality = (quality: 'low' | 'medium' | 'high', softGl: boolean) => {
    if (softGl) return;
    if (quality === 'low') {
      sunLight.castShadow = false;
    } else {
      sunLight.castShadow = true;
      const mapDim = quality === 'medium' ? 1024 : 2048;
      if (sunLight.shadow.mapSize.width !== mapDim) {
        sunLight.shadow.mapSize.set(mapDim, mapDim);
        sunLight.shadow.map?.dispose();
        sunLight.shadow.map = null;
      }
    }
  };

  const getZoneName = (x: number, z: number): string => getWorldZoneName(x, z);

  const update = (elapsed: number, delta: number) => {
    motes.rotation.y += delta * 0.022;
    lanternGlowMat.emissiveIntensity = 1.28 + Math.sin(elapsed * 3.1) * 0.14;
    for (let i = 0; i < lanternLights.length; i++) {
      lanternLights[i].intensity =
        2.08 + Math.sin(elapsed * 4.3 + i * 1.9) * 0.16 + Math.sin(elapsed * 7.1 + i * 0.7) * 0.08;
    }
    if (millBlades) {
      millBlades.rotation.z += delta * 0.45;
    }
    if (bonfireLight) {
      bonfireLight.intensity = 2.25 + Math.sin(elapsed * 8.5) * 0.28 + Math.sin(elapsed * 13.7) * 0.14;
    }
    if (plazaBonfireLight) {
      plazaBonfireLight.intensity = 1.78 + Math.sin(elapsed * 7.8 + 1.4) * 0.22 + Math.sin(elapsed * 12.1) * 0.1;
    }
    for (let i = 0; i < bonfireFlames.length; i++) {
      const f = bonfireFlames[i];
      const pulse = 0.88 + Math.sin(elapsed * 9.5 + f.phase) * 0.14 + Math.cos(elapsed * 14.2 + f.phase) * 0.08;
      f.mesh.scale.set(f.baseScale * (0.94 + Math.sin(elapsed * 6.5 + f.phase) * 0.08), f.baseScale * pulse, f.baseScale * 0.94);
      f.mesh.position.y = f.baseY + (pulse - 0.9) * 0.18;
      f.mesh.rotation.y = elapsed * 1.6 + f.phase;
    }
    for (let i = 0; i < chimneyWisps.length; i++) {
      const w = chimneyWisps[i];
      const intact = buildings[w.buildingIndex]?.damageStage === 0;
      w.mesh.visible = intact;
      if (!intact) continue;
      const t = (elapsed * 0.22 + w.phase) % 1;
      w.mesh.position.set(
        w.baseX + Math.sin(elapsed * 0.8 + w.phase * 6) * (0.2 + t * 0.7) + t * 0.95,
        w.baseY + t * 4.4,
        w.baseZ + Math.cos(elapsed * 0.65 + w.phase * 5) * (0.18 + t * 0.5)
      );
      const s = 0.65 + t * 2.1;
      w.mesh.scale.setScalar(s);
      w.mat.opacity = Math.sin(t * Math.PI) * 0.24;
    }
    for (let i = 0; i < bannerPivots.length; i++) {
      const b = bannerPivots[i];
      b.cloth.rotation.x = 0.06 + Math.sin(elapsed * 2.2 + b.phase) * 0.08 + Math.sin(elapsed * 4.7 + b.phase) * 0.03;
      b.cloth.rotation.z = Math.cos(elapsed * 1.6 + b.phase) * 0.04;
    }
    natureSwayNodes.forEach(({ object, phase }) => {
      object.rotation.x = Math.sin(elapsed * 0.34 + phase) * 0.008;
      object.rotation.z = Math.cos(elapsed * 0.27 + phase) * 0.009;
    });
  };

  const dispose = () => {
    disposed = true;
    scene.remove(group);
    disposables.forEach((d) => d.dispose());
  };

  return {
    group,
    buildings,
    collidableTargets,
    ready: Promise.all([
      treeModelsReady,
      expansionTreeModelsReady,
      bushModelsReady,
      largeFlowerBushReady,
      grassExpansionReady,
      medievalReady,
      fantasyReady,
    ]).then(() => undefined),
    getZoneName,
    setQuality,
    update,
    dispose,
  };
}
