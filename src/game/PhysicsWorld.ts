import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG } from './GameConfig';

// Collision group bitmasks: high 16 bits = membership, low 16 bits = filter
const GROUP_STATIC_WORLD = (0x0001 << 16) | 0xffff;
const GROUP_DEBRIS = (0x0002 << 16) | (0x0001 | 0x0002);
// Large pre-split GLB sections collide against static world/terrain without
// depenetration-slingshotting against overlapping sibling section bounding boxes.
const GROUP_STRUCTURAL_DEBRIS = (0x0008 << 16) | 0x0001;
const PLAYER_FILTER_GROUPS = (0x0004 << 16) | 0x0001;

export interface StaticColliderTag {
  kind: 'building' | 'floorboard' | 'prop' | 'tree' | 'ground';
  buildingId?: string;
  sectionKey?: string;
  plankId?: string;
  propName?: string;
}

export interface DynamicDebrisBody {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

export interface RaycastHitResult {
  distance: number;
  point: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  colliderHandle: number;
}

export class PhysicsWorld {
  public readonly world: RAPIER.World;
  private charBody: RAPIER.RigidBody;
  private charCollider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;
  private colliders = new Map<number, RAPIER.Collider>();
  private colliderTags = new Map<number, StaticColliderTag>();
  private scratchRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private groundColliderHandle: number;
  private grounded = true;
  private disposed = false;

  private constructor(world: RAPIER.World) {
    this.world = world;

    // Initial flat ground plane collider (top surface at y = 0).
    // VillageWorld replaces this with a vertex-matched Rapier heightfield via setTerrainHeightfield().
    const groundHalfExtent = Math.max(128, Math.ceil(GAME_CONFIG.world.size * 0.5 / 64) * 64);
    const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    const groundCol = world.createCollider(
      RAPIER.ColliderDesc.cuboid(groundHalfExtent, 0.5, groundHalfExtent)
        .setCollisionGroups(GROUP_STATIC_WORLD)
        .setFriction(0.85)
        .setRestitution(0.15),
      groundBody
    );
    this.colliders.set(groundCol.handle, groundCol);
    this.groundColliderHandle = groundCol.handle;
    this.colliderTags.set(groundCol.handle, { kind: 'ground', propName: 'Terrain' });

    // Kinematic capsule character controller for the player wizard
    const sp = GAME_CONFIG.world.spawnPosition;
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(sp.x, sp.y, sp.z);
    this.charBody = world.createRigidBody(bodyDesc);

    const colDesc = RAPIER.ColliderDesc.capsule(
      GAME_CONFIG.player.capsuleHalfHeight,
      GAME_CONFIG.player.capsuleRadius
    ).setCollisionGroups((0x0004 << 16) | 0x0001);
    this.charCollider = world.createCollider(colDesc, this.charBody);

    this.controller = world.createCharacterController(0.02);
    this.controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    this.controller.enableAutostep(0.42, 0.18, true);
    this.controller.enableSnapToGround(0.45);
    this.controller.setApplyImpulsesToDynamicBodies(false);
  }

  /**
   * Replaces the initial flat ground collider with a Rapier heightfield sampled from the
   * exact same height function used to displace the visual terrain mesh.
   * Rapier stores heights column-major with col along X and row along Z.
   */
  public setTerrainHeightfield(
    size: number,
    segments: number,
    heightFn: (x: number, z: number) => number
  ): number {
    if (this.groundColliderHandle >= 0) {
      this.removeCollider(this.groundColliderHandle);
      this.groundColliderHandle = -1;
    }

    const count = segments + 1;
    const heights = new Float32Array(count * count);
    for (let col = 0; col < count; col += 1) {
      const x = (col / segments - 0.5) * size;
      for (let row = 0; row < count; row += 1) {
        const z = (row / segments - 0.5) * size;
        heights[col * count + row] = heightFn(x, z);
      }
    }

    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.heightfield(segments, segments, heights, { x: size, y: 1, z: size })
        .setCollisionGroups(GROUP_STATIC_WORLD)
        .setFriction(0.85)
        .setRestitution(0.15),
      body
    );
    this.colliders.set(col.handle, col);
    this.groundColliderHandle = col.handle;
    this.colliderTags.set(col.handle, { kind: 'ground', propName: 'Terrain Heightfield' });
    this.world.step();
    return col.handle;
  }

  public static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: GAME_CONFIG.world.gravity, z: 0 });
    return new PhysicsWorld(world);
  }

  public addStaticBoxCollider(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    rotY = 0
  ): number {
    const halfAngle = rotY * 0.5;
    const bodyDesc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(cx, cy, cz)
      .setRotation({ x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle) });
    const body = this.world.createRigidBody(bodyDesc);
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setCollisionGroups(GROUP_STATIC_WORLD)
        .setFriction(0.75)
        .setRestitution(0.18),
      body
    );
    this.colliders.set(col.handle, col);
    return col.handle;
  }

  public addStaticOrientedBoxCollider(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    qx: number,
    qy: number,
    qz: number,
    qw: number
  ): number {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(cx, cy, cz)
      .setRotation({ x: qx, y: qy, z: qz, w: qw });
    const body = this.world.createRigidBody(bodyDesc);
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setCollisionGroups(GROUP_STATIC_WORLD)
        .setFriction(0.75)
        .setRestitution(0.18),
      body
    );
    this.colliders.set(col.handle, col);
    return col.handle;
  }

  public addStaticCylinderCollider(
    cx: number,
    cy: number,
    cz: number,
    halfHeight: number,
    radius: number
  ): number {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(halfHeight, radius)
        .setCollisionGroups(GROUP_STATIC_WORLD)
        .setFriction(0.75),
      body
    );
    this.colliders.set(col.handle, col);
    return col.handle;
  }

  public setColliderTag(handle: number, tag: StaticColliderTag): void {
    this.colliderTags.set(handle, tag);
  }

  public getColliderTag(handle: number): StaticColliderTag | undefined {
    return this.colliderTags.get(handle);
  }

  public removeCollider(handle: number): void {
    const col = this.colliders.get(handle);
    if (!col) return;
    const parent = col.parent();
    this.world.removeCollider(col, true);
    if (parent && parent.numColliders() === 0) {
      this.world.removeRigidBody(parent);
    }
    this.colliders.delete(handle);
    this.colliderTags.delete(handle);
  }

  public createDynamicBoxBody(
    position: { x: number; y: number; z: number },
    rotation: { x: number; y: number; z: number; w: number },
    halfExtents: { x: number; y: number; z: number },
    impulse: { x: number; y: number; z: number },
    torqueImpulse: { x: number; y: number; z: number },
    options?: {
      friction?: number;
      restitution?: number;
      density?: number;
      linearDamping?: number;
      angularDamping?: number;
      canSleep?: boolean;
      noSelfCollision?: boolean;
    }
  ): DynamicDebrisBody {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setRotation(rotation)
      .setLinearDamping(options?.linearDamping ?? 0.24)
      .setAngularDamping(options?.angularDamping ?? 0.36)
      .setCanSleep(options?.canSleep ?? true);

    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(
      Math.max(0.06, halfExtents.x),
      Math.max(0.05, halfExtents.y),
      Math.max(0.06, halfExtents.z)
    )
      .setCollisionGroups(options?.noSelfCollision ? GROUP_STRUCTURAL_DEBRIS : GROUP_DEBRIS)
      .setFriction(options?.friction ?? 0.78)
      .setRestitution(options?.restitution ?? 0.24)
      .setDensity(options?.density ?? 1.2);

    const collider = this.world.createCollider(colDesc, body);
    body.applyImpulse(impulse, true);
    body.applyTorqueImpulse(torqueImpulse, true);
    return { body, collider };
  }

  public removeDynamicBody(debris: DynamicDebrisBody): void {
    if (this.world.bodies.contains(debris.body.handle)) {
      this.world.removeRigidBody(debris.body);
    }
  }

  public castStaticRay(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxToi: number
  ): RaycastHitResult | null {
    const ray = this.scratchRay;
    ray.origin.x = origin.x;
    ray.origin.y = origin.y;
    ray.origin.z = origin.z;
    ray.dir.x = dir.x;
    ray.dir.y = dir.y;
    ray.dir.z = dir.z;
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxToi,
      true,
      undefined,
      PLAYER_FILTER_GROUPS,
      this.charCollider
    );
    if (!hit) return null;
    const pt = ray.pointAt(hit.timeOfImpact);
    return {
      distance: hit.timeOfImpact,
      point: { x: pt.x, y: pt.y, z: pt.z },
      normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
      colliderHandle: hit.collider.handle,
    };
  }

  public getStats(): { rigidBodies: number; colliders: number } {
    if (this.disposed) {
      return { rigidBodies: 0, colliders: 0 };
    }
    return {
      rigidBodies: this.world.bodies.len(),
      colliders: this.world.colliders.len(),
    };
  }

  public movePlayer(
    desiredDx: number,
    desiredDy: number,
    desiredDz: number
  ): { x: number; y: number; z: number; grounded: boolean } {
    this.controller.computeColliderMovement(
      this.charCollider,
      {
        x: desiredDx,
        y: desiredDy,
        z: desiredDz,
      },
      undefined,
      PLAYER_FILTER_GROUPS
    );

    const corrected = this.controller.computedMovement();
    const cur = this.charBody.translation();
    const nextPos = {
      x: cur.x + corrected.x,
      y: cur.y + corrected.y,
      z: cur.z + corrected.z,
    };

    this.charBody.setNextKinematicTranslation(nextPos);
    this.world.step();

    this.grounded = this.controller.computedGrounded();
    const footY = nextPos.y - (GAME_CONFIG.player.capsuleHalfHeight + GAME_CONFIG.player.capsuleRadius);

    return {
      x: nextPos.x,
      y: Math.max(0, footY),
      z: nextPos.z,
      grounded: this.grounded,
    };
  }

  public getPlayerFootPosition(): { x: number; y: number; z: number } {
    const cur = this.charBody.translation();
    return {
      x: cur.x,
      y: Math.max(0, cur.y - (GAME_CONFIG.player.capsuleHalfHeight + GAME_CONFIG.player.capsuleRadius)),
      z: cur.z,
    };
  }

  public isGrounded(): boolean {
    return this.grounded;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.colliders.clear();
    this.colliderTags.clear();
    this.world.free();
  }
}
