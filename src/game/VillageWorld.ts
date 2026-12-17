import {assetUrl} from './AssetPaths';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PhysicsWorld } from './PhysicsWorld';
import { createVillageTextures } from './VillageTextures';
import { buildMedievalHouses, BuildingStructure, DestructibleTag } from './VillageBuildings';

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
  if (dist <= 40) return 0;
  const t = Math.min(1, (dist - 40) / 24);
  return t * t * (2.6 + Math.sin(x * 0.14) * 1.1 + Math.cos(z * 0.12) * 1.1);
}

export function getGroundSurfaceMaterial(x: number, z: number): 'stone' | 'ground' {
  // Concentric cobblestone plaza around the village well at (0, 2)
  if (Math.hypot(x, z - 2) < 10.8) return 'stone';
  // North-South & East-West cobblestone avenues
  if (Math.abs(x) < 2.6 && z > -24 && z < 26) return 'stone';
  if (Math.abs(z - 2) < 2.4 && x > -26 && x < 26) return 'stone';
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
  const skyGeo = track(new THREE.SphereGeometry(120, 28, 18));
  const skyMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.skyMap,
      side: THREE.BackSide,
      fog: false,
    })
  );
  group.add(new THREE.Mesh(skyGeo, skyMat));
  scene.fog = new THREE.FogExp2(0x4a2d26, 0.0096);

  // 2. Ground Plane with Procedural PBR Cobblestones, Dirt Roads & Meadow Grass
  // Keep inner 38m flat (y=0) for exact Rapier collision parity; gently sculpt outer edge (>40m)
  const groundGeo = track(new THREE.PlaneGeometry(130, 130, 48, 48));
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
    addContactShadow(b.center.x, b.center.z, 8.6);
    collidableTargets.push(b.group);
  });

  // 4. Cobblestone Curbs & Plaza Ring Stones around Village Square
  const curbGeo = track(new THREE.BoxGeometry(1.15, 0.16, 0.36));
  const curbCount = 32;
  const curbInst = new THREE.InstancedMesh(curbGeo, stoneMat, curbCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < curbCount; i++) {
    const a = (i / curbCount) * Math.PI * 2;
    // Leave gaps at N, S, E, W avenues
    if (Math.abs(Math.sin(a)) < 0.22 || Math.abs(Math.cos(a)) < 0.22) {
      dummy.scale.setScalar(0.001);
    } else {
      dummy.scale.setScalar(1);
    }
    dummy.position.set(Math.cos(a) * 10.6, 0.06, 2 + Math.sin(a) * 10.6);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.updateMatrix();
    curbInst.setMatrixAt(i, dummy.matrix);
  }
  curbInst.instanceMatrix.needsUpdate = true;
  curbInst.computeBoundingSphere();
  group.add(curbInst);

  // 5. Detailed Stone Village Well at (0, 2)
  const wellGroup = new THREE.Group();
  wellGroup.position.set(0, 0, 2);
  addContactShadow(0, 2, 3.5);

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
  physics.addStaticCylinderCollider(0, 1.0, 2, 1.0, 1.5);

  // 6. Detailed Market Stalls with Goods (Apples, Loaves, Potion Jars, Cloth Banners)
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

  const stallLocations: Array<[number, number, number, boolean]> = [
    [-7.2, -2.5, 0.35, false],
    [7.2, -2.5, -0.35, true],
    [-6.5, 7.6, -0.45, true],
  ];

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

    // Market goods on tabletop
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
    physics.addStaticBoxCollider(sx, 0.9, sz, 1.4, 0.9, 0.65, sRot);
  });

  // 7. Detailed Wooden Fences (posts + dual rails)
  const fencePostGeo = track(new THREE.BoxGeometry(0.18, 1.15, 0.18));
  const fenceRailGeo = track(new THREE.BoxGeometry(3.2, 0.12, 0.12));
  const fenceConfigs: Array<[number, number, number]> = [
    [-5.5, 16, 0],
    [5.5, 16, 0],
    [-19.5, 4.5, Math.PI / 2],
    [19.5, 4.5, Math.PI / 2],
    [-8.5, -17.5, 0.15],
    [8.5, -17.5, -0.15],
  ];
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
    physics.addStaticBoxCollider(fx, 0.55, fz, 1.62, 0.55, 0.16, fRot);
  });

  // 8. Barrels with Iron Hoops & Crates
  const propCoords: Array<[number, number, boolean]> = [
    [-9.5, -5.8, true],
    [-10.3, -5.2, false],
    [9.4, -5.6, false],
    [10.2, -6.1, true],
    [-3.2, 4.2, true],
    [3.8, 4.8, false],
    [-11.2, 8.2, true],
    [11.4, 8.5, false],
  ];
  propCoords.forEach(([px, pz, isBarrel]) => {
    addContactShadow(px, pz, 1.15);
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
    } else {
      const c = new THREE.Mesh(crateGeo, timberMat);
      c.position.set(px, 0.325, pz);
      c.rotation.y = px * 0.4;
      c.castShadow = !isSoftwareGl;
      c.receiveShadow = !isSoftwareGl;
      tagObj(c, { kind: 'prop', propName: 'Wooden Crate', surfaceMaterial: 'wood' }, collidableTargets);
      group.add(c);
    }
    physics.addStaticBoxCollider(px, 0.44, pz, 0.42, 0.44, 0.42, 0);
  });

  // 9. Ornate Lantern Posts + Warm Lantern Illumination + Local Amber Embers
  const poleGeo = track(new THREE.CylinderGeometry(0.075, 0.11, 3.35, 8));
  const armGeo = track(new THREE.BoxGeometry(0.65, 0.1, 0.1));
  const cageGeo = track(new THREE.CylinderGeometry(0.18, 0.14, 0.36, 6));
  const capGeo = track(new THREE.ConeGeometry(0.24, 0.18, 6));

  const lanternPositions: Array<[number, number, number]> = [
    [-4.8, -4.8, Math.PI * 0.25],
    [4.8, -4.8, -Math.PI * 0.25],
    [-4.8, 8.8, -Math.PI * 0.25],
    [4.8, 8.8, Math.PI * 0.25],
    [-1.8, -16.5, 0],
    [1.8, -16.5, Math.PI],
  ];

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
    }
  });

  // 10. Stylized Multi-Tiered Pine & Broadleaf Oak Trees (InstancedMesh)
  const pineCoords: Array<[number, number, number]> = [];
  const oakCoords: Array<[number, number, number]> = [];

  for (let i = 0; i < 44; i++) {
    const tx = -44 + ((i * 19) % 88) + Math.sin(i * 2.1) * 2.4;
    const tz = -22 - Math.floor(i / 8) * 5.2 - (i % 3) * 1.4;
    if (Math.abs(tx) < 3.6 && tz > -32) continue; // Keep forest path open
    if (i % 3 === 0) oakCoords.push([tx, tz, 0.95 + (i % 3) * 0.16]);
    else pineCoords.push([tx, tz, 0.9 + (i % 4) * 0.15]);
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    if (Math.sin(a) < -0.45) continue;
    const r = 34 + (i % 3) * 5.5;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    if (i % 2 === 0) oakCoords.push([tx, tz, 0.92 + (i % 3) * 0.15]);
    else pineCoords.push([tx, tz, 0.9 + (i % 4) * 0.14]);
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
      tagObj(
        tree,
        { kind: 'tree', propName: name, surfaceMaterial: material },
        collidableTargets
      );
      group.add(tree);
      natureSwayNodes.push({ object: tree, phase });
    };

    pineReplacementIndexes.forEach((index) => {
      const [x, z, scale] = pineCoords[index];
      hideInstance(pTrunks, index, x, 1.6 * scale, z, index * 1.1);
      hideInstance(pT1, index, x, 2.85 * scale, z, index * 1.1);
      hideInstance(pT2, index, x, 4.15 * scale, z, index * 1.1 + 0.4);
      hideInstance(pT3, index, x, 5.35 * scale, z, index * 1.1 + 0.8);
      addNatureTree(pineResult.value.scene, pineCoords[index], index, 'foliage', 'Pine Tree');
    });
    oakReplacementIndexes.forEach((index) => {
      const [x, z, scale] = oakCoords[index];
      hideInstance(oTrunks, index, x, 1.5 * scale, z, index * 0.8);
      for (let canopy = 0; canopy < 4; canopy += 1) {
        hideInstance(oCanopies, index * 4 + canopy, x, 3.5 * scale, z, index + canopy);
      }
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

  // 11. Bushes, Mossy Boulders, Grass Tufts & Wildflowers (InstancedMesh)
  const bushGeo = track(new THREE.DodecahedronGeometry(0.65, 1));
  const bushMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }));
  const bushCount = 46;
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
  const bushCoords: Array<[number, number, number, number]> = [];
  for (let i = 0; i < bushCount; i++) {
    const a = (i / bushCount) * Math.PI * 2 + 0.2;
    const r = 13 + ((i * 7) % 24);
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const scale = 0.7 + (i % 4) * 0.25;
    const rotation = i * 0.7;
    bushCoords.push([bx, bz, scale, rotation]);
    // Avoid blocking main paths
    if (Math.abs(bx) < 3.6 || Math.abs(bz - 2) < 3.4) {
      dummy.scale.setScalar(0.001);
    } else {
      dummy.scale.set(scale * 1.15, scale * 0.78, scale);
    }
    dummy.position.set(bx, 0.35, bz);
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

  const bushReplacementIndexes = new Set([4, 12, 20, 30, 40]);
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

  // Mossy Boulders
  const rockGeo = track(new THREE.DodecahedronGeometry(0.7, 0));
  const rockCount = 26;
  const rockInst = new THREE.InstancedMesh(rockGeo, stoneMat, rockCount);
  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2;
    const r = 20 + ((i * 11) % 22);
    const rx = Math.cos(a) * r;
    const rz = Math.sin(a) * r;
    if (Math.abs(rx) < 3.8) {
      dummy.scale.setScalar(0.001);
    } else {
      const s = 0.65 + (i % 4) * 0.32;
      dummy.scale.set(s * 1.25, s * 0.72, s);
    }
    dummy.position.set(rx, 0.26, rz);
    dummy.rotation.set(i * 0.3, i * 1.2, i * 0.2);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  tagObj(rockInst, { kind: 'prop', propName: 'Boulder', surfaceMaterial: 'stone' }, collidableTargets);
  group.add(rockInst);

  // Wildflower Clusters & Grass Tufts
  const tuftGeo = track(new THREE.ConeGeometry(0.14, 0.42, 4));
  const tuftCount = 180;
  const tuftInst = new THREE.InstancedMesh(tuftGeo, bushMat, tuftCount);
  for (let i = 0; i < tuftCount; i++) {
    const gx = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 46;
    const gz = (Math.cos(i * 78.233) * 24634.6345 % 1) * 46;
    if (Math.hypot(gx, gz - 2) < 10.8 || Math.abs(gx) < 3.2 || Math.abs(gz - 2) < 3.0) {
      dummy.scale.setScalar(0.001);
    } else {
      dummy.scale.setScalar(0.8 + (i % 3) * 0.35);
    }
    dummy.position.set(gx, 0.18, gz);
    dummy.rotation.set(0, i * 0.9, 0);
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

  // 12. Distant Layered Mountain & Foothill Silhouettes
  const hillGeo = track(new THREE.ConeGeometry(18, 15, 7));
  const hillMat = track(new THREE.MeshStandardMaterial({ color: 0x262c22, roughness: 0.96 }));
  const hillCount = 18;
  const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  for (let i = 0; i < hillCount; i++) {
    const a = (i / hillCount) * Math.PI * 2;
    const dist = 66 + (i % 3) * 8;
    const hs = 1.0 + (i % 3) * 0.42;
    dummy.position.set(Math.cos(a) * dist, 4.5 * hs, Math.sin(a) * dist);
    dummy.rotation.set(0, a + 0.4, 0);
    dummy.scale.set(1.5, hs, 1.5);
    dummy.updateMatrix();
    hillInst.setMatrixAt(i, dummy.matrix);
  }
  hillInst.instanceMatrix.needsUpdate = true;
  hillInst.computeBoundingSphere();
  group.add(hillInst);

  // Playable world perimeter bounds (unchanged)
  physics.addStaticBoxCollider(0, 4, -56, 60, 5, 1);
  physics.addStaticBoxCollider(0, 4, 56, 60, 5, 1);
  physics.addStaticBoxCollider(-56, 4, 0, 1, 5, 60);
  physics.addStaticBoxCollider(56, 4, 0, 1, 5, 60);

  // 13. Floating Golden Embers near Lanterns & Village
  const moteCount = 140;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    if (i < 42) {
      const l = lanternPositions[i % lanternPositions.length];
      motePos[i * 3] = l[0] + (Math.random() - 0.5) * 2.2;
      motePos[i * 3 + 1] = 2.0 + Math.random() * 2.1;
      motePos[i * 3 + 2] = l[1] + (Math.random() - 0.5) * 2.2;
    } else {
      motePos[i * 3] = (Math.random() - 0.5) * 76;
      motePos[i * 3 + 1] = 0.7 + Math.random() * 6.5;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 76;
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

  // 14. Golden-Hour Dusk Three-Point Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0x7e94c8, 0x352216, 0.56);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffad5e, 1.88);
  sunLight.position.set(-30, 18, -24);
  sunLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 96;
    sunLight.shadow.camera.left = -38;
    sunLight.shadow.camera.right = 38;
    sunLight.shadow.camera.top = 38;
    sunLight.shadow.camera.bottom = -38;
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

  const getZoneName = (x: number, z: number): string => {
    if (z < -17) return 'Ashen Woods';
    if (Math.hypot(x, z - 2) < 12) return 'Village Square';
    return 'Ashen Village Streets';
  };

  const update = (elapsed: number, delta: number) => {
    motes.rotation.y += delta * 0.022;
    lanternGlowMat.emissiveIntensity = 1.28 + Math.sin(elapsed * 3.1) * 0.14;
    natureSwayNodes.forEach(({ object, phase }) => {
      object.rotation.x = Math.sin(elapsed * 0.24 + phase) * 0.003;
      object.rotation.z = Math.cos(elapsed * 0.19 + phase) * 0.004;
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
    ready: Promise.all([treeModelsReady, bushModelsReady]).then(() => undefined),
    getZoneName,
    setQuality,
    update,
    dispose,
  };
}
