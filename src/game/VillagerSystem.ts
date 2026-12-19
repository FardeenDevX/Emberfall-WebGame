import * as THREE from 'three';
import { BuildingStructure } from './VillageBuildings';
import { VillageGatesAndDoors } from './VillageGatesAndDoors';
import {
  clampInsideVillage,
  computeAvoidanceSteering,
  resolveBuildingPushout,
} from './VillageNavigation';

export type VillagerFsmState = 'IDLE' | 'WANDER' | 'FLEE' | 'RETURN_TO_IDLE';

export interface VillagerBlueprint {
  id: string;
  name: string;
  role: string;
  tunicColor: number;
  cloakColor: number;
  hairColor: number;
  homeX: number;
  homeZ: number;
  anchorHub: Array<[number, number]>;
  socialGroupId: number;
}

const VILLAGER_ROSTER: VillagerBlueprint[] = [
  {
    id: 'villager-alden',
    name: 'Alden',
    role: 'Baker',
    tunicColor: 0xa16207,
    cloakColor: 0x78350f,
    hairColor: 0x451a03,
    homeX: -3.4,
    homeZ: -0.8,
    anchorHub: [
      [-3.4, -0.8],
      [-5.2, -1.6],
      [-2.8, 3.6],
      [-6.5, -5.2],
    ],
    socialGroupId: 1,
  },
  {
    id: 'villager-clara',
    name: 'Clara',
    role: 'Herbalist',
    tunicColor: 0x15803d,
    cloakColor: 0x365314,
    hairColor: 0x7c2d12,
    homeX: 3.6,
    homeZ: -1.1,
    anchorHub: [
      [3.6, -1.1],
      [5.4, -1.4],
      [18.8, -5.2],
      [4.0, 5.4],
    ],
    socialGroupId: 1,
  },
  {
    id: 'villager-bram',
    name: 'Bram',
    role: 'Carpenter',
    tunicColor: 0x1d4ed8,
    cloakColor: 0x334155,
    hairColor: 0x1c1917,
    homeX: -19.2,
    homeZ: 6.4,
    anchorHub: [
      [-19.2, 6.4],
      [-22.5, 11.8],
      [-15.4, 5.8],
      [-8.5, 16.5],
    ],
    socialGroupId: 2,
  },
  {
    id: 'villager-elena',
    name: 'Elena',
    role: 'Weaver',
    tunicColor: 0x7e22ce,
    cloakColor: 0x581c87,
    hairColor: 0xd97706,
    homeX: -4.2,
    homeZ: 6.2,
    anchorHub: [
      [-4.2, 6.2],
      [2.8, 6.8],
      [-8.8, 17.6],
      [-2.6, 1.4],
    ],
    socialGroupId: 1,
  },
  {
    id: 'villager-garrick',
    name: 'Garrick',
    role: 'Miller',
    tunicColor: 0xb45309,
    cloakColor: 0x44403c,
    hairColor: 0x78716c,
    homeX: 4.8,
    homeZ: -17.6,
    anchorHub: [
      [4.8, -17.6],
      [1.8, -10.5],
      [-2.2, -16.8],
      [7.6, -15.8],
    ],
    socialGroupId: 3,
  },
  {
    id: 'villager-mira',
    name: 'Mira',
    role: 'Innkeeper',
    tunicColor: 0xbe123c,
    cloakColor: 0x4c0519,
    hairColor: 0x292524,
    homeX: -16.5,
    homeZ: -2.4,
    anchorHub: [
      [-16.5, -2.4],
      [-19.8, -4.6],
      [-14.5, 2.2],
      [-5.6, 3.8],
    ],
    socialGroupId: 2,
  },
];

export interface VillagerSnapshot {
  id: string;
  name: string;
  role: string;
  state: VillagerFsmState;
  position: { x: number; y: number; z: number };
}

interface VillagerAgent {
  spec: VillagerBlueprint;
  state: VillagerFsmState;
  root: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  goal: THREE.Vector3;
  threatOrigin: THREE.Vector3;
  stateTimer: number;
  fleeCooldown: number;
  waypointIdx: number;
  stridePhase: number;
}

const _steer = new THREE.Vector3();
const _deltaPos = new THREE.Vector3();

function shortestAngle(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class VillagerSystem {
  public readonly group = new THREE.Group();
  private agents: VillagerAgent[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  private buildings: BuildingStructure[];
  private gates: VillageGatesAndDoors | null;
  private getGroundY: (x: number, z: number) => number;

  constructor(
    buildings: BuildingStructure[],
    gates: VillageGatesAndDoors | null,
    getGroundY: (x: number, z: number) => number,
    isSoftwareGl: boolean
  ) {
    this.buildings = buildings;
    this.gates = gates;
    this.getGroundY = getGroundY;
    this.group.name = 'village-villagers';

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    // Shared composite medieval humanoid geometries
    const legGeo = track(new THREE.CylinderGeometry(0.08, 0.065, 0.72, 7));
    const bootGeo = track(new THREE.BoxGeometry(0.14, 0.14, 0.22));
    const torsoGeo = track(new THREE.CylinderGeometry(0.2, 0.24, 0.68, 8));
    const cloakGeo = track(new THREE.CylinderGeometry(0.23, 0.3, 0.56, 8, 1, true, 0.35, Math.PI * 1.3));
    const armGeo = track(new THREE.CylinderGeometry(0.062, 0.052, 0.56, 7));
    const headGeo = track(new THREE.SphereGeometry(0.17, 10, 8));
    const capGeo = track(new THREE.ConeGeometry(0.19, 0.24, 8));
    const lanternGeo = track(new THREE.CylinderGeometry(0.06, 0.05, 0.14, 6));

    const pantsMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2f26, roughness: 0.9 }));
    const leatherMat = track(new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.72 }));
    const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xd9a882, roughness: 0.78 }));
    const basketMat = track(new THREE.MeshStandardMaterial({ color: 0xb48a4e, roughness: 0.85 }));

    for (let idx = 0; idx < VILLAGER_ROSTER.length; idx++) {
      const spec = VILLAGER_ROSTER[idx];
      const tunicMat = track(
        new THREE.MeshStandardMaterial({ color: spec.tunicColor, roughness: 0.86, metalness: 0.04 })
      );
      const cloakMat = track(
        new THREE.MeshStandardMaterial({
          color: spec.cloakColor,
          roughness: 0.9,
          side: THREE.DoubleSide,
        })
      );
      const hairMat = track(new THREE.MeshStandardMaterial({ color: spec.hairColor, roughness: 0.82 }));

      const root = new THREE.Group();
      const torsoPivot = new THREE.Group();
      torsoPivot.position.y = 0.74;

      const torso = new THREE.Mesh(torsoGeo, tunicMat);
      torso.position.y = 0.34;
      torso.castShadow = !isSoftwareGl;
      torsoPivot.add(torso);

      const cloak = new THREE.Mesh(cloakGeo, cloakMat);
      cloak.position.set(0, 0.32, -0.02);
      cloak.rotation.y = Math.PI;
      torsoPivot.add(cloak);

      const headPivot = new THREE.Group();
      headPivot.position.y = 0.72;
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 0.16;
      head.castShadow = !isSoftwareGl;
      const cap = new THREE.Mesh(capGeo, idx % 2 === 0 ? cloakMat : hairMat);
      cap.position.set(0, 0.31, -0.01);
      headPivot.add(head, cap);
      torsoPivot.add(headPivot);

      const buildLimb = (x: number, y: number, geo: THREE.BufferGeometry, mat: THREE.Material) => {
        const p = new THREE.Group();
        p.position.set(x, y, 0);
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = !isSoftwareGl;
        p.add(m);
        return { pivot: p, mesh: m };
      };

      const leftArmObj = buildLimb(-0.26, 0.62, armGeo, tunicMat);
      leftArmObj.mesh.position.y = -0.25;
      torsoPivot.add(leftArmObj.pivot);

      const rightArmObj = buildLimb(0.26, 0.62, armGeo, tunicMat);
      rightArmObj.mesh.position.y = -0.25;
      if (idx % 2 === 1) {
        const satchel = new THREE.Mesh(lanternGeo, basketMat);
        satchel.position.set(0, -0.52, 0.06);
        rightArmObj.pivot.add(satchel);
      }
      torsoPivot.add(rightArmObj.pivot);

      const leftLegObj = buildLimb(-0.11, 0.72, legGeo, pantsMat);
      leftLegObj.mesh.position.y = -0.36;
      const bootL = new THREE.Mesh(bootGeo, leatherMat);
      bootL.position.set(0, -0.66, 0.04);
      leftLegObj.pivot.add(bootL);

      const rightLegObj = buildLimb(0.11, 0.72, legGeo, pantsMat);
      rightLegObj.mesh.position.y = -0.36;
      const bootR = new THREE.Mesh(bootGeo, leatherMat);
      bootR.position.set(0, -0.66, 0.04);
      rightLegObj.pivot.add(bootR);

      root.add(torsoPivot, leftLegObj.pivot, rightLegObj.pivot);
      const startY = this.getGroundY(spec.homeX, spec.homeZ);
      root.position.set(spec.homeX, startY, spec.homeZ);
      this.group.add(root);

      this.agents.push({
        spec,
        state: idx % 2 === 0 ? 'IDLE' : 'WANDER',
        root,
        torsoPivot,
        headPivot,
        leftArm: leftArmObj.pivot,
        rightArm: rightArmObj.pivot,
        leftLeg: leftLegObj.pivot,
        rightLeg: rightLegObj.pivot,
        position: new THREE.Vector3(spec.homeX, startY, spec.homeZ),
        yaw: idx * 1.1,
        goal: new THREE.Vector3(spec.anchorHub[1][0], 0, spec.anchorHub[1][1]),
        threatOrigin: new THREE.Vector3(),
        stateTimer: 1.4 + idx * 0.5,
        fleeCooldown: 0,
        waypointIdx: 1,
        stridePhase: idx * 0.8,
      });
    }
  }

  public notifyHazard(origin: { x: number; y: number; z: number }, severity = 1): void {
    const alertRadius = 17.5 + severity * 4.5;
    for (const agent of this.agents) {
      const dist = Math.hypot(agent.position.x - origin.x, agent.position.z - origin.z);
      if (dist <= alertRadius) {
        agent.threatOrigin.set(origin.x, origin.y, origin.z);
        agent.state = 'FLEE';
        agent.fleeCooldown = 4.6 + Math.min(3.0, severity * 1.2);
        agent.stateTimer = agent.fleeCooldown;
      }
    }
  }

  public update(delta: number, elapsed: number): void {
    const dt = Math.min(0.05, delta);

    for (let i = 0; i < this.agents.length; i++) {
      const agent = this.agents[i];
      let moveSpeed = 0;

      if (agent.state === 'IDLE') {
        agent.stateTimer -= dt;
        // Subtle social idle breath & head glance toward peers / center
        agent.torsoPivot.position.y = 0.74 + Math.sin(elapsed * 2.2 + i) * 0.012;
        agent.headPivot.rotation.y = Math.sin(elapsed * 0.85 + i * 1.4) * 0.28;
        agent.leftArm.rotation.x *= 0.85;
        agent.rightArm.rotation.x *= 0.85;
        agent.leftLeg.rotation.x *= 0.85;
        agent.rightLeg.rotation.x *= 0.85;

        if (agent.stateTimer <= 0) {
          agent.waypointIdx = (agent.waypointIdx + 1) % agent.spec.anchorHub.length;
          const [gx, gz] = agent.spec.anchorHub[agent.waypointIdx];
          agent.goal.set(gx, 0, gz);
          agent.state = 'WANDER';
          agent.stateTimer = 7.5;
        }
      } else if (agent.state === 'WANDER') {
        moveSpeed = 1.55;
        agent.stateTimer -= dt;
        const dist = computeAvoidanceSteering(
          agent.position.x,
          agent.position.z,
          agent.goal.x,
          agent.goal.z,
          this.buildings,
          this.gates,
          _steer
        );

        if (dist < 0.75 || agent.stateTimer <= 0) {
          agent.state = 'IDLE';
          agent.stateTimer = 2.0 + (i % 3) * 0.85;
        } else {
          _deltaPos.copy(_steer).multiplyScalar(moveSpeed * dt);
          agent.position.x += _deltaPos.x;
          agent.position.z += _deltaPos.z;
          const desiredYaw = Math.atan2(_steer.x, _steer.z);
          agent.yaw += shortestAngle(agent.yaw, desiredYaw) * Math.min(1, 7.5 * dt);
        }
      } else if (agent.state === 'FLEE') {
        moveSpeed = 4.55;
        agent.fleeCooldown -= dt;
        // Flee radially away from hazard toward outer safe meadow ring
        let awayX = agent.position.x - agent.threatOrigin.x;
        let awayZ = agent.position.z - agent.threatOrigin.z;
        const awayLen = Math.hypot(awayX, awayZ);
        if (awayLen < 0.01) {
          awayX = Math.cos(i * 1.3);
          awayZ = Math.sin(i * 1.3);
        } else {
          awayX /= awayLen;
          awayZ /= awayLen;
        }
        const safeGoalX = THREE.MathUtils.clamp(agent.position.x + awayX * 14, -36, 36);
        const safeGoalZ = THREE.MathUtils.clamp(agent.position.z + awayZ * 14, -36, 36);
        computeAvoidanceSteering(
          agent.position.x,
          agent.position.z,
          safeGoalX,
          safeGoalZ,
          this.buildings,
          this.gates,
          _steer
        );
        agent.position.x += _steer.x * moveSpeed * dt;
        agent.position.z += _steer.z * moveSpeed * dt;
        const desiredYaw = Math.atan2(_steer.x, _steer.z);
        agent.yaw += shortestAngle(agent.yaw, desiredYaw) * Math.min(1, 12 * dt);

        if (agent.fleeCooldown <= 0) {
          agent.goal.set(agent.spec.homeX, 0, agent.spec.homeZ);
          agent.state = 'RETURN_TO_IDLE';
          agent.stateTimer = 9.0;
        }
      } else if (agent.state === 'RETURN_TO_IDLE') {
        moveSpeed = 2.05;
        agent.stateTimer -= dt;
        const dist = computeAvoidanceSteering(
          agent.position.x,
          agent.position.z,
          agent.goal.x,
          agent.goal.z,
          this.buildings,
          this.gates,
          _steer
        );
        if (dist < 1.1 || agent.stateTimer <= 0) {
          agent.state = 'IDLE';
          agent.stateTimer = 2.4 + (i % 2) * 0.8;
        } else {
          agent.position.x += _steer.x * moveSpeed * dt;
          agent.position.z += _steer.z * moveSpeed * dt;
          const desiredYaw = Math.atan2(_steer.x, _steer.z);
          agent.yaw += shortestAngle(agent.yaw, desiredYaw) * Math.min(1, 8 * dt);
        }
      }

      if (moveSpeed > 0.1) {
        agent.stridePhase += dt * moveSpeed * 3.4;
        const swing = Math.sin(agent.stridePhase) * (agent.state === 'FLEE' ? 0.82 : 0.48);
        agent.leftLeg.rotation.x = swing;
        agent.rightLeg.rotation.x = -swing;
        agent.leftArm.rotation.x =
          agent.state === 'FLEE' ? -2.2 + swing * 0.3 : -swing * 0.7;
        agent.rightArm.rotation.x =
          agent.state === 'FLEE' ? -2.2 - swing * 0.3 : swing * 0.7;
        agent.torsoPivot.position.y = 0.74 + Math.abs(Math.sin(agent.stridePhase)) * 0.035;
        agent.headPivot.rotation.y = 0;
      }

      resolveBuildingPushout(agent.position, this.buildings);
      clampInsideVillage(agent.position, 41);
      agent.position.y = this.getGroundY(agent.position.x, agent.position.z);
      agent.root.position.copy(agent.position);
      agent.root.rotation.y = agent.yaw;
    }
  }

  public getSnapshots(): VillagerSnapshot[] {
    return this.agents.map((a) => ({
      id: a.spec.id,
      name: a.spec.name,
      role: a.spec.role,
      state: a.state,
      position: {
        x: Number(a.position.x.toFixed(2)),
        y: Number(a.position.y.toFixed(2)),
        z: Number(a.position.z.toFixed(2)),
      },
    }));
  }

  public dispose(): void {
    this.agents = [];
    this.group.removeFromParent();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
