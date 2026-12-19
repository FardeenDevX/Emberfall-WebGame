import * as THREE from 'three';
import { ImpactAudioManager } from './ImpactAudio';
import { PhysicsWorld } from './PhysicsWorld';
import { BuildingStructure } from './VillageBuildings';

export type InteractableKind = 'gate' | 'door';

export interface DoorDoorwayMetrics {
  cx: number;
  thresholdY: number;
  doorZ: number;
  clearWidth: number;
  clearHeight: number;
}

const HOUSE_DOOR_METRICS: Record<string, DoorDoorwayMetrics> = {
  House_1: { cx: 0.0, thresholdY: 0.46, doorZ: 3.47, clearWidth: 1.38, clearHeight: 2.62 },
  Blacksmith: { cx: 1.79, thresholdY: 0.48, doorZ: 3.19, clearWidth: 1.32, clearHeight: 2.55 },
  House_2: { cx: -0.14, thresholdY: 0.44, doorZ: 1.62, clearWidth: 1.36, clearHeight: 2.6 },
  House_3: { cx: 0.0, thresholdY: 0.48, doorZ: 3.4, clearWidth: 1.38, clearHeight: 2.6 },
  Inn: { cx: 0.0, thresholdY: 0.44, doorZ: 4.04, clearWidth: 1.32, clearHeight: 2.56 },
  House_4: { cx: 0.0, thresholdY: 0.53, doorZ: 3.81, clearWidth: 1.4, clearHeight: 2.66 },
};

export interface GateSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  rotY: number;
  clearWidth: number;
  clearHeight: number;
  initiallyOpen: boolean;
}

const VILLAGE_GATE_SPECS: GateSpec[] = [
  {
    id: 'gate-south',
    label: 'South Village Gate',
    x: 0,
    z: 14.5,
    rotY: 0,
    clearWidth: 2.8,
    clearHeight: 2.95,
    initiallyOpen: true,
  },
  {
    id: 'gate-north',
    label: 'North Millward Gate',
    x: 0,
    z: -14.0,
    rotY: 0,
    clearWidth: 2.7,
    clearHeight: 2.95,
    initiallyOpen: false,
  },
  {
    id: 'gate-west',
    label: 'West Tavern Gate',
    x: -12.2,
    z: 2.0,
    rotY: Math.PI / 2,
    clearWidth: 2.7,
    clearHeight: 2.95,
    initiallyOpen: false,
  },
  {
    id: 'gate-east',
    label: 'East Stable Gate',
    x: 12.2,
    z: 2.0,
    rotY: Math.PI / 2,
    clearWidth: 2.7,
    clearHeight: 2.95,
    initiallyOpen: false,
  },
];

export interface InteractivePortalRecord {
  id: string;
  label: string;
  kind: InteractableKind;
  open: boolean;
  openProgress: number; // 0 = closed, 1 = open
  clearWidth: number;
  clearHeight: number;
  worldPos: THREE.Vector3;
  worldRotY: number;
  buildingId?: string;
  destroyed: boolean;
  cooldownRemaining: number;
  root: THREE.Group;
  pivots: Array<{
    pivot: THREE.Group;
    closedAngle: number;
    openAngle: number;
  }>;
  barrierSize: { hx: number; hy: number; hz: number };
  barrierLocalOffset: THREE.Vector3;
  barrierColliderHandle: number | null;
  postColliderHandles: number[];
}

export interface InteractivePortalSnapshot {
  id: string;
  label: string;
  kind: InteractableKind;
  open: boolean;
  openProgress: number;
  clearWidth: number;
  clearHeight: number;
  hasBlockingCollider: boolean;
  destroyed: boolean;
}

const _worldPos = new THREE.Vector3();
const _localVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

const TOGGLE_COOLDOWN_SEC = 0.42;
const INTERACT_RANGE_METERS = 3.6;

export class VillageGatesAndDoors {
  public readonly group = new THREE.Group();
  private portals: InteractivePortalRecord[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  private timberMat: THREE.MeshStandardMaterial;
  private darkWoodMat: THREE.MeshStandardMaterial;
  private ironMat: THREE.MeshStandardMaterial;
  private brassMat: THREE.MeshStandardMaterial;
  private lanternMat: THREE.MeshStandardMaterial;

  private physics: PhysicsWorld;
  private buildings: BuildingStructure[];
  private isSoftwareGl: boolean;

  constructor(
    physics: PhysicsWorld,
    buildings: BuildingStructure[],
    isSoftwareGl: boolean
  ) {
    this.physics = physics;
    this.buildings = buildings;
    this.isSoftwareGl = isSoftwareGl;
    this.group.name = 'village-gates-and-doors';

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    this.timberMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x6f4b2f,
        roughness: 0.84,
        metalness: 0.05,
      })
    );
    this.darkWoodMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3b281a,
        roughness: 0.88,
        metalness: 0.06,
      })
    );
    this.ironMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x333a42,
        roughness: 0.42,
        metalness: 0.85,
      })
    );
    this.brassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd4a44a,
        roughness: 0.34,
        metalness: 0.88,
      })
    );
    this.lanternMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.2,
        roughness: 0.3,
      })
    );

    this.buildVillageGates(track);
    this.buildCottageDoors(track);
  }

  private buildVillageGates(track: <T extends { dispose: () => void }>(item: T) => T): void {
    const postGeo = track(new THREE.BoxGeometry(0.32, 3.25, 0.32));
    const capGeo = track(new THREE.BoxGeometry(0.42, 0.2, 0.42));
    const lanternGlassGeo = track(new THREE.BoxGeometry(0.2, 0.26, 0.2));

    for (const spec of VILLAGE_GATE_SPECS) {
      const root = new THREE.Group();
      root.position.set(spec.x, 0, spec.z);
      root.rotation.y = spec.rotY;

      const halfSpan = spec.clearWidth * 0.5;
      const postXOffset = halfSpan + 0.18;

      // Overhead archway lintel set safely above clearHeight (3.15m bottom >= 2.45m!)
      const lintelY = spec.clearHeight + 0.22;
      const lintelGeo = track(new THREE.BoxGeometry(spec.clearWidth + 0.72, 0.26, 0.36));
      const lintel = new THREE.Mesh(lintelGeo, this.darkWoodMat);
      lintel.position.set(0, lintelY, 0);
      lintel.castShadow = !this.isSoftwareGl;
      lintel.receiveShadow = !this.isSoftwareGl;
      root.add(lintel);

      const braceGeo = track(new THREE.BoxGeometry(0.14, 0.56, 0.16));
      const braceL = new THREE.Mesh(braceGeo, this.darkWoodMat);
      braceL.position.set(-halfSpan + 0.12, spec.clearHeight - 0.04, 0);
      braceL.rotation.z = -Math.PI * 0.25;
      const braceR = new THREE.Mesh(braceGeo, this.darkWoodMat);
      braceR.position.set(halfSpan - 0.12, spec.clearHeight - 0.04, 0);
      braceR.rotation.z = Math.PI * 0.25;
      root.add(braceL, braceR);

      const postColliderHandles: number[] = [];
      for (const side of [-1, 1] as const) {
        const px = side * postXOffset;
        const post = new THREE.Mesh(postGeo, this.darkWoodMat);
        post.position.set(px, 1.625, 0);
        post.castShadow = !this.isSoftwareGl;
        post.receiveShadow = !this.isSoftwareGl;
        root.add(post);

        const cap = new THREE.Mesh(capGeo, this.ironMat);
        cap.position.set(px, 3.3, 0);
        root.add(cap);

        const lantern = new THREE.Mesh(lanternGlassGeo, this.lanternMat);
        lantern.position.set(px, 3.52, 0);
        root.add(lantern);

        const lanternTop = new THREE.Mesh(capGeo, this.ironMat);
        lanternTop.scale.set(0.65, 0.5, 0.65);
        lanternTop.position.set(px, 3.68, 0);
        root.add(lanternTop);

        const worldPost = new THREE.Vector3(px, 1.6, 0)
          .applyAxisAngle(_yAxis, spec.rotY)
          .add(root.position);
        const postCol = this.physics.addStaticBoxCollider(
          worldPost.x,
          worldPost.y,
          worldPost.z,
          0.18,
          1.6,
          0.18,
          spec.rotY
        );
        this.physics.setColliderTag(postCol, {
          kind: 'prop',
          propName: `${spec.label} Post`,
        });
        postColliderHandles.push(postCol);
      }

      // Double-leaf hinged gate panels (each covers halfSpan)
      const leafWidth = halfSpan - 0.02;
      const leafHeight = 2.48;
      const leafGeo = track(new THREE.BoxGeometry(leafWidth, leafHeight, 0.1));
      const strapGeo = track(new THREE.BoxGeometry(leafWidth * 0.78, 0.09, 0.12));
      const latchGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10));
      latchGeo.rotateX(Math.PI / 2);

      const pivots: InteractivePortalRecord['pivots'] = [];
      for (const side of [-1, 1] as const) {
        const pivot = new THREE.Group();
        pivot.position.set(side * halfSpan, 0, 0);

        const leaf = new THREE.Mesh(leafGeo, this.timberMat);
        leaf.position.set(-side * leafWidth * 0.5, leafHeight * 0.5 + 0.02, 0);
        leaf.castShadow = !this.isSoftwareGl;
        leaf.receiveShadow = !this.isSoftwareGl;
        pivot.add(leaf);

        for (const strapY of [0.52, 1.48, 2.15]) {
          const strap = new THREE.Mesh(strapGeo, this.ironMat);
          strap.position.set(-side * leafWidth * 0.48, strapY, 0);
          pivot.add(strap);
        }

        const latch = new THREE.Mesh(latchGeo, this.brassMat);
        latch.position.set(-side * (leafWidth - 0.16), 1.18, 0);
        pivot.add(latch);

        const closedAngle = 0;
        const openAngle = side === -1 ? -Math.PI * 0.52 : Math.PI * 0.52;
        pivot.rotation.y = spec.initiallyOpen ? openAngle : closedAngle;

        root.add(pivot);
        pivots.push({ pivot, closedAngle, openAngle });
      }

      this.group.add(root);

      const record: InteractivePortalRecord = {
        id: spec.id,
        label: spec.label,
        kind: 'gate',
        open: spec.initiallyOpen,
        openProgress: spec.initiallyOpen ? 1 : 0,
        clearWidth: spec.clearWidth,
        clearHeight: spec.clearHeight,
        worldPos: root.position.clone(),
        worldRotY: spec.rotY,
        destroyed: false,
        cooldownRemaining: 0,
        root,
        pivots,
        barrierSize: { hx: halfSpan - 0.04, hy: 1.35, hz: 0.12 },
        barrierLocalOffset: new THREE.Vector3(0, 1.35, 0),
        barrierColliderHandle: null,
        postColliderHandles,
      };

      if (!spec.initiallyOpen) {
        this.enableBarrierCollider(record);
      }
      this.portals.push(record);
    }
  }

  private buildCottageDoors(track: <T extends { dispose: () => void }>(item: T) => T): void {
    for (const building of this.buildings) {
      const modelName = building.modelName;
      if (!modelName) continue;
      const metrics = HOUSE_DOOR_METRICS[modelName];
      if (!metrics) continue;

      const root = new THREE.Group();
      // Mount flush at the exterior edge of the doorway frame (clear of wall_front mesh planes)
      _localVec.set(metrics.cx, metrics.thresholdY, metrics.doorZ + 0.05);
      _worldPos.copy(_localVec).applyQuaternion(building.group.quaternion).add(building.center);
      root.position.copy(_worldPos);

      const buildingEuler = new THREE.Euler().setFromQuaternion(building.group.quaternion, 'YXZ');
      const worldRotY = buildingEuler.y;
      root.rotation.y = worldRotY;

      const doorW = metrics.clearWidth;
      const doorH = metrics.clearHeight;
      const leafGeo = track(new THREE.BoxGeometry(doorW, doorH, 0.09));
      const strapGeo = track(new THREE.BoxGeometry(doorW * 0.72, 0.08, 0.11));
      const ringGeo = track(new THREE.TorusGeometry(0.065, 0.016, 6, 12));

      const pivot = new THREE.Group();
      pivot.position.set(-doorW * 0.5, 0, 0);

      const leaf = new THREE.Mesh(leafGeo, this.timberMat);
      leaf.position.set(doorW * 0.5, doorH * 0.5, 0);
      leaf.castShadow = !this.isSoftwareGl;
      leaf.receiveShadow = !this.isSoftwareGl;
      pivot.add(leaf);

      for (const yFrac of [0.22, 0.78]) {
        const strap = new THREE.Mesh(strapGeo, this.ironMat);
        strap.position.set(doorW * 0.44, doorH * yFrac, 0);
        pivot.add(strap);
      }

      const ring = new THREE.Mesh(ringGeo, this.brassMat);
      ring.position.set(doorW - 0.18, 1.15, 0.06);
      pivot.add(ring);

      root.add(pivot);
      this.group.add(root);

      const record: InteractivePortalRecord = {
        id: `door-${building.id}`,
        label: `${building.name} Door`,
        kind: 'door',
        open: false,
        openProgress: 0,
        clearWidth: metrics.clearWidth,
        clearHeight: metrics.clearHeight,
        worldPos: _worldPos.clone(),
        worldRotY,
        buildingId: building.id,
        destroyed: false,
        cooldownRemaining: 0,
        root,
        pivots: [{ pivot, closedAngle: 0, openAngle: Math.PI * 0.54 }],
        barrierSize: { hx: doorW * 0.48, hy: doorH * 0.48, hz: 0.08 },
        barrierLocalOffset: new THREE.Vector3(0, doorH * 0.5, 0.08),
        barrierColliderHandle: null,
        postColliderHandles: [],
      };
      this.enableBarrierCollider(record);
      this.portals.push(record);
    }
  }

  private enableBarrierCollider(portal: InteractivePortalRecord): void {
    if (portal.barrierColliderHandle !== null || portal.destroyed) return;
    _localVec
      .copy(portal.barrierLocalOffset)
      .applyAxisAngle(_yAxis, portal.worldRotY)
      .add(portal.worldPos);
    const handle = this.physics.addStaticBoxCollider(
      _localVec.x,
      _localVec.y,
      _localVec.z,
      portal.barrierSize.hx,
      portal.barrierSize.hy,
      portal.barrierSize.hz,
      portal.worldRotY
    );
    this.physics.setColliderTag(handle, {
      kind: 'prop',
      propName: portal.label,
      buildingId: portal.buildingId,
    });
    portal.barrierColliderHandle = handle;
  }

  private disableBarrierCollider(portal: InteractivePortalRecord): void {
    if (portal.barrierColliderHandle === null) return;
    this.physics.removeCollider(portal.barrierColliderHandle);
    portal.barrierColliderHandle = null;
  }

  public getNearestInteractable(playerPos: { x: number; y: number; z: number }): {
    portal: InteractivePortalRecord;
    prompt: string;
    distance: number;
  } | null {
    let best: InteractivePortalRecord | null = null;
    let bestDist = INTERACT_RANGE_METERS;
    for (const p of this.portals) {
      if (p.destroyed) continue;
      const dist = Math.hypot(playerPos.x - p.worldPos.x, playerPos.z - p.worldPos.z);
      if (dist <= bestDist) {
        bestDist = dist;
        best = p;
      }
    }
    if (!best) return null;
    const action = best.open ? 'Close' : 'Open';
    return {
      portal: best,
      prompt: `[E] ${action} ${best.label}`,
      distance: bestDist,
    };
  }

  public interactNearest(
    playerPos: { x: number; y: number; z: number },
    audio?: ImpactAudioManager
  ): InteractivePortalRecord | null {
    const target = this.getNearestInteractable(playerPos);
    if (!target) return null;
    if (!this.togglePortalById(target.portal.id, audio)) return null;
    return target.portal;
  }

  public togglePortalById(id: string, audio?: ImpactAudioManager): boolean {
    const portal = this.portals.find((p) => p.id === id);
    if (!portal || portal.destroyed || portal.cooldownRemaining > 0) return false;
    portal.open = !portal.open;
    portal.cooldownRemaining = TOGGLE_COOLDOWN_SEC;
    if (portal.open) {
      this.disableBarrierCollider(portal);
    } else {
      this.enableBarrierCollider(portal);
    }
    audio?.playDoorToggle(portal.open, portal.kind === 'gate');
    return true;
  }

  public isBlockedLine(x: number, z: number): boolean {
    for (const p of this.portals) {
      if (p.destroyed || p.open) continue;
      if (Math.hypot(x - p.worldPos.x, z - p.worldPos.z) < p.clearWidth * 0.6) {
        return true;
      }
    }
    return false;
  }

  public update(delta: number): void {
    const swingRate = 8.5;
    const stepAlpha = 1 - Math.exp(-swingRate * delta);

    for (const p of this.portals) {
      if (p.cooldownRemaining > 0) {
        p.cooldownRemaining = Math.max(0, p.cooldownRemaining - delta);
      }

      // If parent house's front wall collapsed (Stage >= 2), remove cottage door cleanly
      if (!p.destroyed && p.buildingId) {
        const owner = this.buildings.find((b) => b.id === p.buildingId);
        const frontDetached = owner?.sections.find((s) => s.key === 'wall_front')?.detached ?? false;
        if (!owner || owner.damageStage >= 2 || frontDetached) {
          p.destroyed = true;
          p.root.visible = false;
          this.disableBarrierCollider(p);
          continue;
        }
      }

      const targetProgress = p.open ? 1 : 0;
      if (Math.abs(p.openProgress - targetProgress) > 0.002) {
        p.openProgress += (targetProgress - p.openProgress) * stepAlpha;
      } else {
        p.openProgress = targetProgress;
      }

      for (const leaf of p.pivots) {
        leaf.pivot.rotation.y =
          leaf.closedAngle + (leaf.openAngle - leaf.closedAngle) * p.openProgress;
      }
    }
  }

  public getSnapshots(): InteractivePortalSnapshot[] {
    return this.portals.map((p) => ({
      id: p.id,
      label: p.label,
      kind: p.kind,
      open: p.open,
      openProgress: Number(p.openProgress.toFixed(2)),
      clearWidth: p.clearWidth,
      clearHeight: p.clearHeight,
      hasBlockingCollider: p.barrierColliderHandle !== null,
      destroyed: p.destroyed,
    }));
  }

  public dispose(): void {
    for (const p of this.portals) {
      this.disableBarrierCollider(p);
      for (const h of p.postColliderHandles) {
        this.physics.removeCollider(h);
      }
      p.postColliderHandles = [];
    }
    this.portals = [];
    this.group.removeFromParent();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
    void _tmpQuat;
  }
}
