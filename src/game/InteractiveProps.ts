import * as THREE from 'three';
import { DynamicDebrisBody, PhysicsWorld } from './PhysicsWorld';

export type DynamicPropKind = 'barrel' | 'crate' | 'sack' | 'bundle';

export interface DynamicPropSpec {
  id: string;
  label: string;
  kind: DynamicPropKind;
  x: number;
  z: number;
  rotY: number;
  scale?: number;
  explosive?: boolean;
}

export const MAX_DYNAMIC_PROPS = 24;

// Curated foreground loose props (19 bodies, strictly <= 24 cap) placed across expanded districts.
// Includes 3 crimson-banded explosive powder kegs for K4 TNT-style chain reactions.
const CURATED_DYNAMIC_PROPS: DynamicPropSpec[] = [
  { id: 'dyn-barrel-1', label: 'Loose Barrel', kind: 'barrel', x: -4.2, z: 3.6, rotY: 0.4 },
  { id: 'dyn-crate-1', label: 'Supply Crate', kind: 'crate', x: 4.0, z: 4.4, rotY: 0.25 },
  { id: 'dyn-barrel-2', label: 'Ale Cask', kind: 'barrel', x: -6.2, z: -1.4, rotY: 1.1 },
  { id: 'dyn-crate-2', label: 'Merchant Box', kind: 'crate', x: 6.1, z: -1.2, rotY: -0.45 },
  { id: 'dyn-sack-1', label: 'Grain Sack', kind: 'sack', x: -3.2, z: 6.2, rotY: 0.6 },
  { id: 'dyn-sack-2', label: 'Flour Sack', kind: 'sack', x: 3.2, z: 6.4, rotY: -0.8 },
  { id: 'dyn-bundle-1', label: 'Cloth Bundle', kind: 'bundle', x: -7.2, z: 5.0, rotY: 0.3 },
  { id: 'dyn-bundle-2', label: 'Herb Bundle', kind: 'bundle', x: 7.2, z: 5.2, rotY: -0.2 },
  { id: 'dyn-barrel-3', label: 'Tavern Barrel', kind: 'barrel', x: -13.5, z: -1.0, rotY: 0.9 },
  { id: 'dyn-crate-3', label: 'Tavern Crate', kind: 'crate', x: -14.4, z: -0.2, rotY: -0.6 },
  { id: 'dyn-crate-4', label: 'Smithy Crate', kind: 'crate', x: 18.2, z: -17.0, rotY: 0.5 },
  { id: 'dyn-barrel-4', label: 'Quench Barrel', kind: 'barrel', x: 19.6, z: -16.8, rotY: 1.5 },
  { id: 'dyn-sack-3', label: 'Mill Sack', kind: 'sack', x: 8.4, z: -36.0, rotY: -0.3 },
  { id: 'dyn-barrel-5', label: 'Gate Barrel', kind: 'barrel', x: -2.8, z: 12.6, rotY: 0.2 },
  { id: 'dyn-crate-5', label: 'Gate Crate', kind: 'crate', x: 2.9, z: 12.4, rotY: -0.3 },
  { id: 'dyn-bundle-3', label: 'Hay Bundle', kind: 'bundle', x: 39.0, z: 24.5, rotY: 0.7 },
  // Explosive Powder Kegs (clearly marked crimson hoops + brass warning cap)
  { id: 'keg-industrial-1', label: 'Powder Keg', kind: 'barrel', x: 24.2, z: -14.0, rotY: 0.3, explosive: true },
  { id: 'keg-industrial-2', label: 'Powder Keg', kind: 'barrel', x: 26.8, z: -14.8, rotY: 1.2, explosive: true },
  { id: 'keg-country-1', label: 'Powder Keg', kind: 'barrel', x: -10.5, z: 29.0, rotY: -0.4, explosive: true },
];

interface DynamicPropEntry {
  spec: DynamicPropSpec;
  mesh: THREE.Group;
  body: DynamicDebrisBody;
  halfExtents: THREE.Vector3;
  bumpCooldown: number;
  baseY: number;
  detonated: boolean;
  lastPos: { x: number; y: number; z: number };
}

export interface InteractivePropSnapshot {
  id: string;
  kind: DynamicPropKind;
  position: { x: number; y: number; z: number };
  speed: number;
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();

export class InteractivePropsSystem {
  public readonly group = new THREE.Group();
  private props: DynamicPropEntry[] = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private physics: PhysicsWorld;
  private isSoftwareGl: boolean;

  constructor(
    physics: PhysicsWorld,
    isSoftwareGl: boolean,
    specs: DynamicPropSpec[] = CURATED_DYNAMIC_PROPS
  ) {
    this.physics = physics;
    this.isSoftwareGl = isSoftwareGl;
    this.group.name = 'interactive-dynamic-props';

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    // Shared composite medieval prop geometries & materials
    const barrelBodyGeo = track(new THREE.CylinderGeometry(0.32, 0.35, 0.78, 10));
    const barrelLidGeo = track(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 10));
    const hoopGeo = track(new THREE.TorusGeometry(0.335, 0.02, 6, 12));
    hoopGeo.rotateX(Math.PI / 2);

    const crateBoxGeo = track(new THREE.BoxGeometry(0.64, 0.58, 0.64));
    const crateTrimGeo = track(new THREE.BoxGeometry(0.68, 0.07, 0.68));
    const sackGeo = track(new THREE.DodecahedronGeometry(0.31, 1));
    const sackTieGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 0.14, 7));
    const bundleGeo = track(new THREE.BoxGeometry(0.58, 0.38, 0.44));
    const strapGeo = track(new THREE.BoxGeometry(0.6, 0.4, 0.06));

    const oakMat = track(
      new THREE.MeshStandardMaterial({ color: 0x7a5031, roughness: 0.84, metalness: 0.04 })
    );
    const darkWoodMat = track(
      new THREE.MeshStandardMaterial({ color: 0x4b311d, roughness: 0.88, metalness: 0.05 })
    );
    const ironMat = track(
      new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.42, metalness: 0.84 })
    );
    const sackMat = track(
      new THREE.MeshStandardMaterial({ color: 0xb69567, roughness: 0.94, metalness: 0.0 })
    );
    const twineMat = track(
      new THREE.MeshStandardMaterial({ color: 0x6b4c2e, roughness: 0.9, metalness: 0.0 })
    );
    const clothMat = track(
      new THREE.MeshStandardMaterial({ color: 0x8b4534, roughness: 0.88, metalness: 0.02 })
    );

    const crimsonMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0x450a0a,
        emissiveIntensity: 0.45,
        roughness: 0.62,
        metalness: 0.14,
      })
    );
    const hazardBandMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        emissive: 0x78350f,
        emissiveIntensity: 0.35,
        roughness: 0.45,
        metalness: 0.55,
      })
    );

    // Strictly enforce bounded pool cap <= MAX_DYNAMIC_PROPS (24)
    const boundedSpecs = specs.slice(0, MAX_DYNAMIC_PROPS);

    for (const spec of boundedSpecs) {
      const s = spec.scale ?? 1;
      const mesh = new THREE.Group();
      const halfExtents = new THREE.Vector3();
      let density = 1.1;

      if (spec.kind === 'barrel') {
        const body = new THREE.Mesh(barrelBodyGeo, spec.explosive ? crimsonMat : oakMat);
        body.castShadow = !this.isSoftwareGl;
        body.receiveShadow = !this.isSoftwareGl;
        const lid = new THREE.Mesh(barrelLidGeo, spec.explosive ? hazardBandMat : darkWoodMat);
        lid.position.y = 0.38;
        const hTop = new THREE.Mesh(hoopGeo, spec.explosive ? hazardBandMat : ironMat);
        hTop.position.y = 0.22;
        const hBot = new THREE.Mesh(hoopGeo, spec.explosive ? hazardBandMat : ironMat);
        hBot.position.y = -0.22;
        mesh.add(body, lid, hTop, hBot);
        halfExtents.set(0.32 * s, 0.39 * s, 0.32 * s);
        density = spec.explosive ? 0.9 : 1.05;
      } else if (spec.kind === 'crate') {
        const box = new THREE.Mesh(crateBoxGeo, oakMat);
        box.castShadow = !this.isSoftwareGl;
        box.receiveShadow = !this.isSoftwareGl;
        const topTrim = new THREE.Mesh(crateTrimGeo, darkWoodMat);
        topTrim.position.y = 0.24;
        const botTrim = new THREE.Mesh(crateTrimGeo, darkWoodMat);
        botTrim.position.y = -0.24;
        mesh.add(box, topTrim, botTrim);
        halfExtents.set(0.32 * s, 0.29 * s, 0.32 * s);
        density = 0.95;
      } else if (spec.kind === 'sack') {
        const body = new THREE.Mesh(sackGeo, sackMat);
        body.scale.set(0.95, 1.15, 0.9);
        body.castShadow = !this.isSoftwareGl;
        const neck = new THREE.Mesh(sackTieGeo, twineMat);
        neck.position.y = 0.34;
        mesh.add(body, neck);
        halfExtents.set(0.28 * s, 0.33 * s, 0.26 * s);
        density = 0.72;
      } else {
        const body = new THREE.Mesh(bundleGeo, clothMat);
        body.castShadow = !this.isSoftwareGl;
        const strapL = new THREE.Mesh(strapGeo, twineMat);
        strapL.position.x = -0.14;
        const strapR = new THREE.Mesh(strapGeo, twineMat);
        strapR.position.x = 0.14;
        mesh.add(body, strapL, strapR);
        halfExtents.set(0.29 * s, 0.19 * s, 0.22 * s);
        density = 0.65;
      }

      mesh.scale.setScalar(s);
      mesh.userData.destructible = {
        kind: 'prop',
        propName: spec.label,
        surfaceMaterial: spec.kind === 'sack' ? 'foliage' : 'wood',
      };

      const startY = halfExtents.y + 0.02;
      _euler.set(0, spec.rotY, 0);
      _quat.setFromEuler(_euler);

      const body = this.physics.createDynamicBoxBody(
        { x: spec.x, y: startY, z: spec.z },
        { x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w },
        { x: halfExtents.x, y: halfExtents.y, z: halfExtents.z },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        { friction: 0.82, restitution: 0.22, density }
      );
      body.body.setLinearDamping(0.68);
      body.body.setAngularDamping(0.84);

      mesh.position.set(spec.x, startY, spec.z);
      mesh.quaternion.copy(_quat);
      this.group.add(mesh);

      this.props.push({
        spec,
        mesh,
        body,
        halfExtents,
        bumpCooldown: 0,
        baseY: startY,
        detonated: false,
        lastPos: { x: spec.x, y: startY, z: spec.z },
      });
    }
  }

  public get count(): number {
    return this.props.length;
  }

  public findExplosivePropsInRadius(
    center: { x: number; y: number; z: number },
    radius: number
  ): Array<{ id: string; position: THREE.Vector3; distance: number }> {
    const out: Array<{ id: string; position: THREE.Vector3; distance: number }> = [];
    for (const p of this.props) {
      if (!p.spec.explosive || p.detonated) continue;
      const t = p.body.body.translation();
      const dist = Math.hypot(t.x - center.x, t.y - center.y, t.z - center.z);
      if (dist <= radius) {
        out.push({ id: p.spec.id, position: new THREE.Vector3(t.x, t.y, t.z), distance: dist });
      }
    }
    return out;
  }

  public detonatePropById(id: string): THREE.Vector3 | null {
    const entry = this.props.find((p) => p.spec.id === id);
    if (!entry || entry.detonated) return null;
    entry.detonated = true;
    const t = entry.body.body.translation();
    entry.lastPos = { x: t.x, y: t.y, z: t.z };
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    entry.mesh.visible = false;
    this.physics.removeDynamicBody(entry.body);
    return pos;
  }

  public applySpellBlastImpulse(
    center: { x: number; y: number; z: number },
    radius = 6.5,
    force = 8.5,
    torqueScale = 0.24
  ): number {
    let affected = 0;
    for (const p of this.props) {
      if (p.detonated) continue;
      const t = p.body.body.translation();
      const dx = t.x - center.x;
      const dy = t.y - center.y;
      const dz = t.z - center.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > radius) continue;

      const falloff = Math.max(0.18, Math.pow(1 - dist / radius, 1.15));
      const horiz = Math.hypot(dx, dz) || 1;
      const ix = (dx / horiz) * force * falloff;
      const iz = (dz / horiz) * force * falloff;
      const iy = (1.8 + falloff * 4.2) * Math.min(1.6, force / 7.5);
      p.body.body.applyImpulse({ x: ix, y: iy, z: iz }, true);
      p.body.body.applyTorqueImpulse(
        {
          x: iz * torqueScale * falloff,
          y: (dx - dz) * (torqueScale * 0.35) * falloff,
          z: -ix * torqueScale * falloff,
        },
        true
      );
      affected += 1;
    }
    return affected;
  }

  public update(
    delta: number,
    playerPos: { x: number; y: number; z: number },
    playerSpeedRatio: number
  ): void {
    const dt = Math.min(0.05, delta);
    const bumpRadius = 0.92;

    for (const p of this.props) {
      if (p.detonated) continue;
      if (p.bumpCooldown > 0) p.bumpCooldown = Math.max(0, p.bumpCooldown - dt);

      const t = p.body.body.translation();
      const r = p.body.body.rotation();

      // Player bump kick when walking or sprinting into loose foreground prop
      if (p.bumpCooldown <= 0 && playerSpeedRatio > 0.15) {
        const dx = t.x - playerPos.x;
        const dz = t.z - playerPos.z;
        const dy = Math.abs(t.y - (playerPos.y + 0.6));
        const dist = Math.hypot(dx, dz);
        if (dist < bumpRadius && dist > 0.001 && dy < 1.2) {
          const kick = (1.8 + playerSpeedRatio * 1.4) * (1 - dist / bumpRadius + 0.35);
          p.body.body.applyImpulse(
            { x: (dx / dist) * kick, y: 0.45, z: (dz / dist) * kick },
            true
          );
          p.body.body.applyTorqueImpulse(
            { x: (dz / dist) * 0.24, y: 0.08, z: -(dx / dist) * 0.24 },
            true
          );
          p.bumpCooldown = 0.22;
        }
      }

      // Soft reset if a prop ever gets launched outside playable bounds
      if (Math.hypot(t.x, t.z) > 86 || t.y < -4) {
        p.body.body.setTranslation({ x: p.spec.x, y: p.baseY, z: p.spec.z }, true);
        p.body.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        p.body.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        _pos.set(t.x, t.y, t.z);
        _quat.set(r.x, r.y, r.z, r.w);
        p.mesh.position.copy(_pos);
        p.mesh.quaternion.copy(_quat);
      }
    }
  }

  public getSnapshots(): InteractivePropSnapshot[] {
    return this.props.map((p) => {
      if (p.detonated) {
        return {
          id: p.spec.id,
          kind: p.spec.kind,
          position: {
            x: Number(p.lastPos.x.toFixed(2)),
            y: Number(p.lastPos.y.toFixed(2)),
            z: Number(p.lastPos.z.toFixed(2)),
          },
          speed: 0,
        };
      }
      const t = p.body.body.translation();
      const v = p.body.body.linvel();
      return {
        id: p.spec.id,
        kind: p.spec.kind,
        position: {
          x: Number(t.x.toFixed(2)),
          y: Number(t.y.toFixed(2)),
          z: Number(t.z.toFixed(2)),
        },
        speed: Number(Math.hypot(v.x, v.y, v.z).toFixed(2)),
      };
    });
  }

  public dispose(): void {
    for (const p of this.props) {
      if (!p.detonated) {
        this.physics.removeDynamicBody(p.body);
      }
    }
    this.props = [];
    this.group.removeFromParent();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
