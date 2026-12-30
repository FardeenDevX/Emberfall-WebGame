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

import { VILLAGE_GATE_SPECS, type GateLayoutSpec } from './VillageLayout';
export { VILLAGE_GATE_SPECS };
export type GateSpec = GateLayoutSpec;

export interface InteractivePortalRecord {
  id: string;
  label: string;
  kind: InteractableKind;
  leafCount: 1 | 2;
  hasEmbeddedModelDoor: boolean;
  hasVisualLeaf: boolean;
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
  leafCount: 1 | 2;
  hasEmbeddedModelDoor: boolean;
  hasVisualLeaf: boolean;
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

  private physics: PhysicsWorld;
  private buildings: BuildingStructure[];

  constructor(
    physics: PhysicsWorld,
    buildings: BuildingStructure[],
    _isSoftwareGl: boolean
  ) {
    this.physics = physics;
    this.buildings = buildings;
    this.group.name = 'village-gates-and-doors';

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    this.buildCottageDoors(track);
  }


  private buildCottageDoors(_track: <T extends { dispose: () => void }>(item: T) => T): void {
    for (const building of this.buildings) {
      const modelName = building.modelName;
      if (!modelName) continue;
      const metrics = HOUSE_DOOR_METRICS[modelName];
      if (!metrics) continue;

      const root = new THREE.Group();
      root.name = `entrance-${building.id}`;
      // Align interactive portal directly at the embedded GLB doorway threshold.
      // Every medieval house GLB (House_1..4, Blacksmith, Inn) already bakes its door
      // mesh into section_wall_front, so we do NOT spawn a duplicate visual door mesh.
      _localVec.set(metrics.cx, metrics.thresholdY, metrics.doorZ);
      _worldPos.copy(_localVec).applyQuaternion(building.group.quaternion).add(building.center);
      root.position.copy(_worldPos);

      const buildingEuler = new THREE.Euler().setFromQuaternion(building.group.quaternion, 'YXZ');
      const worldRotY = buildingEuler.y;
      root.rotation.y = worldRotY;

      this.group.add(root);

      const doorW = metrics.clearWidth;
      const doorH = metrics.clearHeight;
      const record: InteractivePortalRecord = {
        id: `door-${building.id}`,
        label: `${building.name} Door`,
        kind: 'door',
        leafCount: 1,
        hasEmbeddedModelDoor: true,
        hasVisualLeaf: false,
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
        pivots: [],
        barrierSize: { hx: doorW * 0.48, hy: doorH * 0.48, hz: 0.08 },
        barrierLocalOffset: new THREE.Vector3(0, doorH * 0.5, 0.02),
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

      // If parent house's front wall collapsed (Stage >= 3), remove cottage door cleanly
      if (!p.destroyed && p.buildingId) {
        const owner = this.buildings.find((b) => b.id === p.buildingId);
        const frontDetached = owner?.sections.find((s) => s.key === 'wall_front')?.detached ?? false;
        if (!owner || owner.damageStage >= 3 || frontDetached) {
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
      leafCount: p.leafCount,
      hasEmbeddedModelDoor: p.hasEmbeddedModelDoor,
      hasVisualLeaf: p.hasVisualLeaf,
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
