import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DebrisManager } from './DebrisManager';
import { FireballSystem } from './FireballSystem';
import { EmberfallSettings, GAME_CONFIG } from './GameConfig';
import { ImpactAudioManager } from './ImpactAudio';
import { PhysicsWorld } from './PhysicsWorld';
import { SpellInputController } from './SpellInput';
import { updateDamagedBuildingsSmoke } from './VillageBuildings';
import { createVillageWorld, VillageWorldHandles } from './VillageWorld';
import { createPlayableWizard, PlayableWizardRig } from './Wizard';

export interface SandboxTelemetry {
  ready: boolean;
  playing: boolean;
  pointerLocked: boolean;
  zoneName: string;
  speedRatio: number;
  grounded: boolean;
  health: number;
  mana: number;
  fireballCharging: boolean;
  fireballChargeRatio: number;
  fireballCooldownRatio: number;
  position: { x: number; y: number; z: number };
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + shortestAngleDiff(current, target) * (1 - Math.exp(-lambda * dt));
}

const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _shakeOffset = new THREE.Vector3();

export class SandboxEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTexture: THREE.Texture;

  private physics: PhysicsWorld | null = null;
  private world: VillageWorldHandles | null = null;
  private wizard: PlayableWizardRig | null = null;
  private debris: DebrisManager | null = null;
  private audio = new ImpactAudioManager();
  private fireballs: FireballSystem | null = null;
  private spellInput: SpellInputController;

  private isSoftwareGl: boolean;
  private clock = new THREE.Clock();
  private rafId = 0;
  private timeoutId = 0;
  private disposed = false;

  // Game & control state
  private playing = false;
  private pointerLocked = false;
  private settings: EmberfallSettings;
  private keys = new Set<string>();

  // Camera & movement state
  private camYaw = 0; // 0 looks toward -Z (into village square from south spawn)
  private camPitch = 0.24;
  private camCurrentPos = new THREE.Vector3(0, 3.8, 17.5);
  private verticalVelocity = 0;
  private coyoteTimer = 0;
  private wizardYaw = Math.PI; // Facing -Z (since local +Z is forward on wizard mesh)
  private health: number = GAME_CONFIG.player.maxHealth;
  private mana: number = GAME_CONFIG.player.maxMana;
  private lastHudPush = 0;

  private onTelemetry: (t: SandboxTelemetry) => void;

  private constructor(
    container: HTMLElement,
    settings: EmberfallSettings,
    onTelemetry: (t: SandboxTelemetry) => void
  ) {
    this.container = container;
    this.settings = settings;
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.computePixelRatio(settings.renderQuality));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.renderQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 180);
    this.camera.position.copy(this.camCurrentPos);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    this.audio.updateSettings(settings.muted, settings.sfxVolume);
    this.spellInput = new SpellInputController({
      onFireballChargeStart: () => {
        if (!this.playing || !this.fireballs) return;
        this.fireballs.startCharge(this.mana);
      },
      onFireballRelease: () => {
        if (!this.playing || !this.fireballs || !this.wizard || !this.world) return;
        this.fireballs.releaseAndLaunch(this.camera, this.wizard, this.world, (cost) => {
          if (this.mana < cost) return false;
          this.mana = Math.max(0, this.mana - cost);
          return true;
        });
      },
    });
  }

  public static async create(
    container: HTMLElement,
    settings: EmberfallSettings,
    onTelemetry: (t: SandboxTelemetry) => void
  ): Promise<SandboxEngine> {
    const engine = new SandboxEngine(container, settings, onTelemetry);
    await engine.initWorld();
    return engine;
  }

  private async initWorld(): Promise<void> {
    this.physics = await PhysicsWorld.create();
    if (this.disposed) {
      this.physics.dispose();
      return;
    }

    this.world = createVillageWorld(this.scene, this.renderer, this.physics, this.isSoftwareGl);
    this.world.setQuality(this.settings.renderQuality, this.isSoftwareGl);
    this.wizard = createPlayableWizard(this.isSoftwareGl);
    const sp = GAME_CONFIG.world.spawnPosition;
    this.wizard.root.position.set(sp.x, 0, sp.z);
    this.wizard.root.rotation.y = this.wizardYaw;
    this.scene.add(this.wizard.root);

    this.debris = new DebrisManager(this.scene, this.physics);
    this.fireballs = new FireballSystem(this.scene, this.physics, this.debris, this.audio);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.emitTelemetry();
    this.tick();
  }

  private computePixelRatio(quality: EmberfallSettings['renderQuality']): number {
    if (this.isSoftwareGl || quality === 'low') return 1;
    if (quality === 'medium') return Math.min(window.devicePixelRatio, 1.35);
    return Math.min(window.devicePixelRatio, 2);
  }

  public updateSettings(next: EmberfallSettings): void {
    this.settings = next;
    this.audio.updateSettings(next.muted, next.sfxVolume);
    this.renderer.setPixelRatio(this.computePixelRatio(next.renderQuality));
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = next.renderQuality !== 'low';
    }
    this.world?.setQuality(next.renderQuality, this.isSoftwareGl);
  }

  public setPlaying(active: boolean): void {
    this.playing = active;
    this.spellInput.setEnabled(active);
    if (!active) {
      this.keys.clear();
      this.fireballs?.cancelCharge();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
    this.emitTelemetry();
  }

  public requestPointerLock(): void {
    if (!this.playing || this.disposed) return;
    try {
      this.renderer.domElement.requestPointerLock();
    } catch {
      // ignore pointer lock rejection
    }
  }

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitTelemetry();
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.playing || !this.pointerLocked) return;
    const sens = 0.0022 * this.settings.cameraSensitivity;
    this.camYaw -= e.movementX * sens;
    const ySign = this.settings.invertY ? -1 : 1;
    this.camPitch = THREE.MathUtils.clamp(
      this.camPitch + e.movementY * sens * ySign,
      GAME_CONFIG.camera.minPitch,
      GAME_CONFIG.camera.maxPitch
    );
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (!this.playing) return;
    const code = e.code;
    this.keys.add(code);
    this.spellInput.handleKeyDown(e);

    if (code === 'Space' && !e.repeat) {
      if (this.physics && (this.physics.isGrounded() || this.coyoteTimer > 0)) {
        this.verticalVelocity = GAME_CONFIG.player.jumpVelocity;
        this.coyoteTimer = 0;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    this.spellInput.handleKeyUp(e);
  };

  private handleWindowBlur = () => {
    this.keys.clear();
    this.spellInput.resetAll();
    this.fireballs?.cancelCharge();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private tick = () => {
    if (this.disposed) return;

    const delta = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    let speedRatio = 0;
    let grounded = true;

    if (this.physics && this.wizard && this.world) {
      if (this.playing) {
        // Camera-relative horizontal forward & right vectors from camYaw
        const forwardX = -Math.sin(this.camYaw);
        const forwardZ = -Math.cos(this.camYaw);
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);

        let moveForward = 0;
        let moveRight = 0;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

        let dirX = forwardX * moveForward + rightX * moveRight;
        let dirZ = forwardZ * moveForward + rightZ * moveRight;
        const mag = Math.hypot(dirX, dirZ);

        const isSprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        const speed = isSprinting ? GAME_CONFIG.player.sprintSpeed : GAME_CONFIG.player.walkSpeed;

        let vx = 0;
        let vz = 0;
        if (mag > 0.001) {
          dirX /= mag;
          dirZ /= mag;
          vx = dirX * speed;
          vz = dirZ * speed;
          speedRatio = isSprinting ? 1.5 : 1.0;

          // Smoothly rotate wizard toward movement direction (A/D strafe turns character smoothly toward motion)
          const targetYaw = Math.atan2(dirX, dirZ);
          this.wizardYaw = dampAngle(
            this.wizardYaw,
            targetYaw,
            GAME_CONFIG.player.turnSmoothing,
            delta
          );
          this.wizard.root.rotation.y = this.wizardYaw;
        }

        // Gravity & Jump integration
        if (this.physics.isGrounded() && this.verticalVelocity <= 0) {
          this.coyoteTimer = 0.12;
          this.verticalVelocity = -2.0; // gentle ground stick
        } else {
          this.coyoteTimer = Math.max(0, this.coyoteTimer - delta);
          this.verticalVelocity += GAME_CONFIG.world.gravity * delta;
        }

        const result = this.physics.movePlayer(
          vx * delta,
          this.verticalVelocity * delta,
          vz * delta
        );
        grounded = result.grounded;
        if (grounded && this.verticalVelocity < 0) {
          this.verticalVelocity = -2.0;
        }

        this.wizard.root.position.set(result.x, result.y, result.z);
        this.wizard.setMovementState(speedRatio, !grounded);

        // Orient wizard upper body & staff toward center-screen crosshair when charging/casting
        if (this.fireballs?.isAimingUpperBody) {
          const aimWorldYaw = this.camYaw + Math.PI;
          const yawOffset = THREE.MathUtils.clamp(
            shortestAngleDiff(this.wizardYaw, aimWorldYaw),
            -1.35,
            1.35
          );
          const pitchOffset = THREE.MathUtils.clamp(-this.camPitch * 0.55, -0.42, 0.35);
          this.wizard.setUpperBodyAimYawOffset(yawOffset, pitchOffset);
        } else {
          this.wizard.setUpperBodyAimYawOffset(0, 0);
        }

        // Passive mana regeneration (slower while charging)
        const regenFactor = this.fireballs?.isCharging ? 0.25 : 1.0;
        this.mana = Math.min(
          GAME_CONFIG.player.maxMana,
          this.mana + GAME_CONFIG.player.manaRegenPerSec * regenFactor * delta
        );

        // Update Fireball, Debris & Building Smoke
        this.fireballs?.update(delta, elapsed, this.wizard, this.world);
        this.debris?.update(delta);
        updateDamagedBuildingsSmoke(this.world.buildings, delta, this.debris!);

        // Third-person smooth follow camera behind and slightly above wizard
        const dist = GAME_CONFIG.camera.followDistance;
        const horizDist = Math.cos(this.camPitch) * dist;
        const vertOffset = Math.sin(this.camPitch) * dist + GAME_CONFIG.camera.followHeight;

        const shoulderX = Math.cos(this.camYaw) * GAME_CONFIG.camera.shoulderOffset;
        const shoulderZ = -Math.sin(this.camYaw) * GAME_CONFIG.camera.shoulderOffset;

        _camDesired.set(
          result.x + Math.sin(this.camYaw) * horizDist + shoulderX,
          Math.max(0.55, result.y + vertOffset),
          result.z + Math.cos(this.camYaw) * horizDist + shoulderZ
        );

        const alpha = 1 - Math.exp(-GAME_CONFIG.camera.followSmoothing * delta);
        this.camCurrentPos.lerp(_camDesired, alpha);

        this.debris?.sampleCameraShake(delta, elapsed, _shakeOffset);
        this.camera.position.copy(this.camCurrentPos).add(_shakeOffset);

        _camLook.set(
          result.x + shoulderX * 0.6 + _shakeOffset.x * 0.5,
          result.y + 1.55 + _shakeOffset.y * 0.5,
          result.z + shoulderZ * 0.6 + _shakeOffset.z * 0.5
        );
        this.camera.lookAt(_camLook);
      } else {
        // Title screen gentle scenic orbit over the golden-hour village
        this.wizard.setMovementState(0, false);
        this.wizard.setUpperBodyAimYawOffset(0, 0);
        const orbitAngle = elapsed * 0.08;
        this.camera.position.set(
          Math.sin(orbitAngle) * 24,
          10.5 + Math.sin(elapsed * 0.25) * 0.8,
          Math.cos(orbitAngle) * 24
        );
        this.camera.lookAt(0, 2.0, 0);
      }

      this.wizard.update(elapsed, delta);
      this.world.update(elapsed, delta);
    }

    this.renderer.render(this.scene, this.camera);

    if (elapsed - this.lastHudPush > 0.08) {
      this.lastHudPush = elapsed;
      this.emitTelemetry(speedRatio, grounded);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private emitTelemetry(speedRatio = 0, grounded = true): void {
    const pos = this.wizard
      ? this.wizard.root.position
      : { x: 0, y: 0, z: 0 };
    const zoneName = this.world ? this.world.getZoneName(pos.x, pos.z) : 'Ashen Village';

    this.onTelemetry({
      ready: Boolean(this.physics && this.world && this.wizard),
      playing: this.playing,
      pointerLocked: this.pointerLocked,
      zoneName,
      speedRatio,
      grounded,
      health: Math.round(this.health),
      mana: Math.round(this.mana),
      fireballCharging: this.fireballs?.isCharging ?? false,
      fireballChargeRatio: this.fireballs?.chargeRatio ?? 0,
      fireballCooldownRatio: this.fireballs?.getCooldownRemainingRatio() ?? 0,
      position: { x: pos.x, y: pos.y, z: pos.z },
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.timeoutId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.timeoutId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.timeoutId = window.setTimeout(cb, 80);
      }
    };
    this.timeoutId = window.setTimeout(poll, 5);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.fireballs?.dispose();
    this.debris?.dispose();
    this.audio.dispose();
    this.wizard?.dispose();
    this.world?.dispose();
    this.physics?.dispose();
    this.envTexture.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }
}
