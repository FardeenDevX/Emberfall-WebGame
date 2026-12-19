import * as THREE from 'three';
import { BuildingStructure } from './VillageBuildings';
import { VillageGatesAndDoors } from './VillageGatesAndDoors';
import {
  clampInsideVillage,
  computeAvoidanceSteering,
  resolveBuildingPushout,
} from './VillageNavigation';

export type GuardFsmState = 'IDLE' | 'PATROL' | 'INVESTIGATE' | 'PURSUE';

export interface GuardBlueprint {
  id: string;
  name: string;
  cloakColor: number;
  patrolRoute: Array<[number, number]>;
}

const GUARD_ROSTER: GuardBlueprint[] = [
  {
    id: 'guard-rowan',
    name: 'Captain Rowan',
    cloakColor: 0x991b1b,
    patrolRoute: [
      [-1.5, 9.8],
      [9.2, 2.2],
      [1.2, -10.5],
      [-9.2, 2.2],
    ],
  },
  {
    id: 'guard-hal',
    name: 'Watchman Hal',
    cloakColor: 0x7c2d12,
    patrolRoute: [
      [-1.6, -15.4],
      [-16.2, -4.5],
      [-15.6, 5.2],
      [-2.2, 13.4],
    ],
  },
  {
    id: 'guard-vera',
    name: 'Gateward Vera',
    cloakColor: 0x1e3a8a,
    patrolRoute: [
      [1.8, 13.6],
      [16.2, 4.2],
      [15.8, -5.2],
      [2.2, -12.6],
    ],
  },
];

export interface GuardSnapshot {
  id: string;
  name: string;
  state: GuardFsmState;
  aggroScore: number;
  position: { x: number; y: number; z: number };
}

export interface GuardTickResult {
  alertMessage: string | null;
  pushbackImpulse: { x: number; z: number } | null;
}

interface GuardAgent {
  spec: GuardBlueprint;
  state: GuardFsmState;
  root: THREE.Group;
  torsoPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  routeIdx: number;
  investigateTarget: THREE.Vector3;
  pursueTarget: THREE.Vector3;
  stateTimer: number;
  aggroScore: number;
  warnCooldown: number;
  stridePhase: number;
}

const _steer = new THREE.Vector3();

function shortestAngle(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class GuardSystem {
  public readonly group = new THREE.Group();
  private guards: GuardAgent[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  private buildings: BuildingStructure[];
  private gates: VillageGatesAndDoors | null;
  private getGroundY: (x: number, z: number) => number;

  private activeAlert: string | null = null;
  private alertTimer = 0;

  constructor(
    buildings: BuildingStructure[],
    gates: VillageGatesAndDoors | null,
    getGroundY: (x: number, z: number) => number,
    isSoftwareGl: boolean
  ) {
    this.buildings = buildings;
    this.gates = gates;
    this.getGroundY = getGroundY;
    this.group.name = 'village-guards';

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    const legGeo = track(new THREE.CylinderGeometry(0.088, 0.072, 0.76, 7));
    const bootGeo = track(new THREE.BoxGeometry(0.16, 0.16, 0.24));
    const cuirassGeo = track(new THREE.CylinderGeometry(0.24, 0.21, 0.74, 8));
    const pauldronGeo = track(new THREE.SphereGeometry(0.13, 8, 6));
    const cloakGeo = track(new THREE.CylinderGeometry(0.24, 0.34, 0.7, 8, 1, true, 0.35, Math.PI * 1.3));
    const armGeo = track(new THREE.CylinderGeometry(0.07, 0.06, 0.58, 7));
    const headGeo = track(new THREE.SphereGeometry(0.17, 10, 8));
    const helmGeo = track(new THREE.CylinderGeometry(0.19, 0.2, 0.2, 10));
    const spearShaftGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 2.25, 6));
    const spearTipGeo = track(new THREE.ConeGeometry(0.075, 0.26, 4));
    const shieldGeo = track(new THREE.CylinderGeometry(0.28, 0.24, 0.06, 8));
    shieldGeo.rotateX(Math.PI / 2);

    const steelMat = track(
      new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.36, metalness: 0.85 })
    );
    const darkArmorMat = track(
      new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.45, metalness: 0.75 })
    );
    const leatherMat = track(new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.78 }));
    const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xd4a27d, roughness: 0.78 }));
    const haftMat = track(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.84 }));

    for (let idx = 0; idx < GUARD_ROSTER.length; idx++) {
      const spec = GUARD_ROSTER[idx];
      const cloakMat = track(
        new THREE.MeshStandardMaterial({
          color: spec.cloakColor,
          roughness: 0.88,
          side: THREE.DoubleSide,
        })
      );

      const root = new THREE.Group();
      const torsoPivot = new THREE.Group();
      torsoPivot.position.y = 0.76;

      const cuirass = new THREE.Mesh(cuirassGeo, steelMat);
      cuirass.position.y = 0.37;
      cuirass.castShadow = !isSoftwareGl;
      torsoPivot.add(cuirass);

      const cloak = new THREE.Mesh(cloakGeo, cloakMat);
      cloak.position.set(0, 0.34, -0.04);
      cloak.rotation.y = Math.PI;
      torsoPivot.add(cloak);

      const pL = new THREE.Mesh(pauldronGeo, darkArmorMat);
      pL.position.set(-0.26, 0.66, 0);
      const pR = new THREE.Mesh(pauldronGeo, darkArmorMat);
      pR.position.set(0.26, 0.66, 0);
      torsoPivot.add(pL, pR);

      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.set(0, 0.9, 0);
      const helm = new THREE.Mesh(helmGeo, steelMat);
      helm.position.set(0, 0.99, 0);
      helm.castShadow = !isSoftwareGl;
      torsoPivot.add(head, helm);

      const leftArm = new THREE.Group();
      leftArm.position.set(-0.28, 0.64, 0);
      const armLMesh = new THREE.Mesh(armGeo, darkArmorMat);
      armLMesh.position.y = -0.26;
      const shield = new THREE.Mesh(shieldGeo, steelMat);
      shield.position.set(-0.08, -0.34, 0.14);
      leftArm.add(armLMesh, shield);
      torsoPivot.add(leftArm);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.28, 0.64, 0);
      const armRMesh = new THREE.Mesh(armGeo, darkArmorMat);
      armRMesh.position.y = -0.26;
      const shaft = new THREE.Mesh(spearShaftGeo, haftMat);
      shaft.position.set(0.06, 0.16, 0.16);
      shaft.rotation.x = 0.08;
      const tip = new THREE.Mesh(spearTipGeo, steelMat);
      tip.position.set(0.06, 1.32, 0.25);
      tip.rotation.x = 0.08;
      rightArm.add(armRMesh, shaft, tip);
      torsoPivot.add(rightArm);

      const leftLeg = new THREE.Group();
      leftLeg.position.set(-0.12, 0.76, 0);
      const legLMesh = new THREE.Mesh(legGeo, darkArmorMat);
      legLMesh.position.y = -0.38;
      const bootL = new THREE.Mesh(bootGeo, leatherMat);
      bootL.position.set(0, -0.68, 0.04);
      leftLeg.add(legLMesh, bootL);

      const rightLeg = new THREE.Group();
      rightLeg.position.set(0.12, 0.76, 0);
      const legRMesh = new THREE.Mesh(legGeo, darkArmorMat);
      legRMesh.position.y = -0.38;
      const bootR = new THREE.Mesh(bootGeo, leatherMat);
      bootR.position.set(0, -0.68, 0.04);
      rightLeg.add(legRMesh, bootR);

      root.add(torsoPivot, leftLeg, rightLeg);
      const [sx, sz] = spec.patrolRoute[0];
      const sy = this.getGroundY(sx, sz);
      root.position.set(sx, sy, sz);
      this.group.add(root);

      this.guards.push({
        spec,
        state: 'PATROL',
        root,
        torsoPivot,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        position: new THREE.Vector3(sx, sy, sz),
        yaw: 0,
        routeIdx: 1 % spec.patrolRoute.length,
        investigateTarget: new THREE.Vector3(sx, sy, sz),
        pursueTarget: new THREE.Vector3(),
        stateTimer: 0,
        aggroScore: 0,
        warnCooldown: 0,
        stridePhase: idx * 1.1,
      });
    }
  }

  public get alertMessage(): string | null {
    return this.activeAlert;
  }

  public notifySpellImpact(
    impactPoint: { x: number; y: number; z: number },
    playerPos: { x: number; y: number; z: number },
    damagedBuilding: boolean,
    buildingStage = 0
  ): void {
    for (const guard of this.guards) {
      const dist = Math.hypot(
        guard.position.x - impactPoint.x,
        guard.position.z - impactPoint.z
      );
      if (dist > 28 && !damagedBuilding) continue;

      if (damagedBuilding) {
        guard.aggroScore += buildingStage >= 2 ? 2.4 : 1.3;
      } else if (dist <= 16) {
        guard.aggroScore += 0.65;
      }

      if (guard.aggroScore >= 2.0 || (damagedBuilding && buildingStage >= 2)) {
        guard.state = 'PURSUE';
        guard.pursueTarget.set(playerPos.x, playerPos.y, playerPos.z);
        guard.stateTimer = 10.5;
        this.activeAlert = `${guard.spec.name}: "Halt! Cease your sorcery!"`;
        this.alertTimer = 3.2;
      } else if (guard.state !== 'PURSUE') {
        guard.state = 'INVESTIGATE';
        guard.investigateTarget.set(impactPoint.x, impactPoint.y, impactPoint.z);
        guard.stateTimer = 5.5;
      }
    }
  }

  public update(
    delta: number,
    elapsed: number,
    playerPos: { x: number; y: number; z: number }
  ): GuardTickResult {
    const dt = Math.min(0.05, delta);
    let pushbackImpulse: { x: number; z: number } | null = null;

    if (this.alertTimer > 0) {
      this.alertTimer -= dt;
      if (this.alertTimer <= 0) this.activeAlert = null;
    }

    for (let i = 0; i < this.guards.length; i++) {
      const g = this.guards[i];
      if (g.warnCooldown > 0) g.warnCooldown = Math.max(0, g.warnCooldown - dt);
      if (g.state !== 'PURSUE' && g.aggroScore > 0) {
        g.aggroScore = Math.max(0, g.aggroScore - dt * 0.16);
      }

      let moveSpeed = 0;

      if (g.state === 'IDLE') {
        g.stateTimer -= dt;
        g.torsoPivot.position.y = 0.76 + Math.sin(elapsed * 2.0 + i) * 0.01;
        g.leftLeg.rotation.x *= 0.85;
        g.rightLeg.rotation.x *= 0.85;
        g.leftArm.rotation.x *= 0.85;
        g.rightArm.rotation.x *= 0.85;

        if (g.stateTimer <= 0) {
          g.routeIdx = (g.routeIdx + 1) % g.spec.patrolRoute.length;
          g.state = 'PATROL';
        }
      } else if (g.state === 'PATROL') {
        moveSpeed = 2.05;
        const [gx, gz] = g.spec.patrolRoute[g.routeIdx];
        const dist = computeAvoidanceSteering(
          g.position.x,
          g.position.z,
          gx,
          gz,
          this.buildings,
          this.gates,
          _steer
        );
        if (dist < 0.85) {
          g.state = 'IDLE';
          g.stateTimer = 1.6 + (i % 2) * 0.9;
        } else {
          g.position.x += _steer.x * moveSpeed * dt;
          g.position.z += _steer.z * moveSpeed * dt;
          const desiredYaw = Math.atan2(_steer.x, _steer.z);
          g.yaw += shortestAngle(g.yaw, desiredYaw) * Math.min(1, 7.5 * dt);
        }
      } else if (g.state === 'INVESTIGATE') {
        moveSpeed = 3.15;
        g.stateTimer -= dt;
        const dist = computeAvoidanceSteering(
          g.position.x,
          g.position.z,
          g.investigateTarget.x,
          g.investigateTarget.z,
          this.buildings,
          this.gates,
          _steer
        );
        if (dist > 2.2) {
          g.position.x += _steer.x * moveSpeed * dt;
          g.position.z += _steer.z * moveSpeed * dt;
          const desiredYaw = Math.atan2(_steer.x, _steer.z);
          g.yaw += shortestAngle(g.yaw, desiredYaw) * Math.min(1, 9 * dt);
        } else {
          moveSpeed = 0;
          g.yaw += dt * 1.4; // scan suspicious area
        }
        if (g.stateTimer <= 0) {
          g.state = 'PATROL';
        }
      } else if (g.state === 'PURSUE') {
        moveSpeed = 4.25;
        g.stateTimer -= dt;
        g.pursueTarget.set(playerPos.x, playerPos.y, playerPos.z);
        const distToPlayer = computeAvoidanceSteering(
          g.position.x,
          g.position.z,
          g.pursueTarget.x,
          g.pursueTarget.z,
          this.buildings,
          this.gates,
          _steer
        );

        if (distToPlayer <= 1.95) {
          moveSpeed = 0;
          if (g.warnCooldown <= 0) {
            g.warnCooldown = 2.4;
            this.activeAlert = `${g.spec.name}: "Stand down! Guard watch active!"`;
            this.alertTimer = 2.8;
            const px = playerPos.x - g.position.x;
            const pz = playerPos.z - g.position.z;
            const plen = Math.hypot(px, pz) || 1;
            pushbackImpulse = { x: (px / plen) * 0.65, z: (pz / plen) * 0.65 };
          }
        } else {
          g.position.x += _steer.x * moveSpeed * dt;
          g.position.z += _steer.z * moveSpeed * dt;
        }
        const desiredYaw = Math.atan2(
          playerPos.x - g.position.x,
          playerPos.z - g.position.z
        );
        g.yaw += shortestAngle(g.yaw, desiredYaw) * Math.min(1, 11 * dt);

        if (g.stateTimer <= 0) {
          g.aggroScore = Math.max(0, g.aggroScore - 1.2);
          g.state = 'INVESTIGATE';
          g.investigateTarget.copy(g.pursueTarget);
          g.stateTimer = 4.0;
        }
      }

      if (moveSpeed > 0.1) {
        g.stridePhase += dt * moveSpeed * 3.1;
        const swing = Math.sin(g.stridePhase) * (g.state === 'PURSUE' ? 0.68 : 0.45);
        g.leftLeg.rotation.x = swing;
        g.rightLeg.rotation.x = -swing;
        g.leftArm.rotation.x = -swing * 0.45;
        g.rightArm.rotation.x = g.state === 'PURSUE' ? -0.68 + swing * 0.2 : swing * 0.25;
        g.torsoPivot.position.y = 0.76 + Math.abs(Math.sin(g.stridePhase)) * 0.03;
      }

      resolveBuildingPushout(g.position, this.buildings);
      clampInsideVillage(g.position, 42);
      g.position.y = this.getGroundY(g.position.x, g.position.z);
      g.root.position.copy(g.position);
      g.root.rotation.y = g.yaw;
    }

    return {
      alertMessage: this.activeAlert,
      pushbackImpulse,
    };
  }

  public getSnapshots(): GuardSnapshot[] {
    return this.guards.map((g) => ({
      id: g.spec.id,
      name: g.spec.name,
      state: g.state,
      aggroScore: Number(g.aggroScore.toFixed(2)),
      position: {
        x: Number(g.position.x.toFixed(2)),
        y: Number(g.position.y.toFixed(2)),
        z: Number(g.position.z.toFixed(2)),
      },
    }));
  }

  public dispose(): void {
    this.guards = [];
    this.group.removeFromParent();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
