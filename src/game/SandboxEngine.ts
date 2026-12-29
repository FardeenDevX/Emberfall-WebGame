import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AetherstepController, AetherstepPhase } from './Aetherstep';
import { ArcaneRuneSystem } from './ArcaneRuneSystem';
import { DebrisManager } from './DebrisManager';
import { ExplosionContext, ExplosionSystem } from './ExplosionSystem';
import { FireballSystem } from './FireballSystem';
import { EmberfallSettings, GAME_CONFIG, GestureType } from './GameConfig';
import { ImpactAudioManager } from './ImpactAudio';
import { LightningSystem } from './LightningSystem';
import { ParticleTextureLibrary } from './ParticleTextureLibrary';
import { perfMonitor } from './PerfMonitor';
import { PhysicsWorld } from './PhysicsWorld';
import { SpellInputController, SpellInputSource, SpellSlotId } from './SpellInput';
import { buildDestructionRegistrySnapshot } from './BuildingDestructionRegistry';
import { updateDamagedBuildingsSmoke } from './VillageBuildings';
import {
  createVillageWorld,
  getGroundSurfaceMaterial,
  groundHeightAt,
  VillageWorldHandles,
} from './VillageWorld';
import { VillageGatesAndDoors } from './VillageGatesAndDoors';
import { VillagerSystem } from './VillagerSystem';
import { GuardSystem } from './GuardSystem';
import { InteractivePropsSystem } from './InteractiveProps';
import { PlayableWizardRig } from './Wizard';
import { createImportedPlayableWizard } from './WizardModelAdapter';
import { HandTracker, HandTrackerStatus } from '../vision/HandTracker';
import { ActiveSpellMode, PlayerGestureRecognizer } from '../vision/GestureRecognizer';

export type CameraMode = 'third_person' | 'first_person';

export interface SandboxTelemetry {
  ready: boolean;
  playing: boolean;
  pointerLocked: boolean;
  cameraMode: CameraMode;
  zoneName: string;
  speedRatio: number;
  grounded: boolean;
  health: number;
  mana: number;
  fireballCharging: boolean;
  fireballChargeRatio: number;
  fireballCooldownRatio: number;
  lightningCharging: boolean;
  lightningChargeRatio: number;
  lightningCooldownRatio: number;
  lightningSource: SpellInputSource | null;
  lightningFeedback: string | null;
  runeDrawing: boolean;
  runeSource: 'keyboard' | 'webcam' | 'pointer' | null;
  runeCursor: { x: number; y: number };
  runePointCount: number;
  runeCooldownRatio: number;
  runeFeedback: string | null;
  webcamEnabled: boolean;
  webcamStatus: HandTrackerStatus;
  webcamError: string | null;
  webcamHandDetected: boolean;
  webcamGesture: GestureType;
  webcamActiveSpellMode: ActiveSpellMode;
  webcamConfidence: number;
  webcamReason: string | null;
  webcamIndexTip: { x: number; y: number } | null;
  webcamCalibrating: boolean;
  webcamCalibrationFeedback: string | null;
  aetherstepState: AetherstepPhase;
  aetherstepCooldownRatio: number;
  nearbyInteractablePrompt: string | null;
  guardAlert: string | null;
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
  private particleTextures: ParticleTextureLibrary | null = null;
  private explosions: ExplosionSystem | null = null;
  private audio = new ImpactAudioManager();
  private fireballs: FireballSystem | null = null;
  private lightning: LightningSystem | null = null;
  private arcaneRune: ArcaneRuneSystem | null = null;
  private gatesAndDoors: VillageGatesAndDoors | null = null;
  private villagers: VillagerSystem | null = null;
  private guards: GuardSystem | null = null;
  private interactiveProps: InteractivePropsSystem | null = null;
  private nearbyInteractablePrompt: string | null = null;
  private guardAlert: string | null = null;
  private spellInput: SpellInputController;
  private aetherstep = new AetherstepController();
  private handTracker = new HandTracker();
  private gestureRecognizer = new PlayerGestureRecognizer();

  private isSoftwareGl: boolean;
  private clock = new THREE.Clock();
  private rafId = 0;
  private timeoutId = 0;
  private frameScheduled = false;
  private consecutiveFrameErrors = 0;
  private lastErrorLogMs = 0;
  private disposed = false;

  // Game & control state
  private playing = false;
  private modalOpen = false;
  private pointerLocked = false;
  private settings: EmberfallSettings;
  private keys = new Set<string>();
  private runeCursorX = 0.5;
  private runeCursorY = 0.5;
  private runeSmoothX = 0.5;
  private runeSmoothY = 0.5;
  private lastUnlockedNormX = 0.5;
  private lastUnlockedNormY = 0.5;
  private runeCastCount = 0;
  private footstepTimer = 0;
  private previousCooldownRatios = {
    fireball: 0,
    lightning: 0,
    rune: 0,
    aetherstep: 0,
  };

  // Webcam & gesture telemetry
  private webcamEnabled = false;
  private webcamStatus: HandTrackerStatus = 'idle';
  private webcamError: string | null = null;
  private webcamHandDetected = false;
  private webcamGesture: GestureType = 'none';
  private webcamActiveSpellMode: ActiveSpellMode = 'idle';
  private webcamConfidence = 0;
  private webcamReason: string | null = null;
  private hasWebcamIndexTip = false;
  private webcamIndexTipX = 0.5;
  private webcamIndexTipY = 0.5;
  private visualCenterScratch = { x: 0.5, y: 0.5 };
  private pendingRuneCancelReason: string | null = null;
  private lastHandFrameMs = 0;
  private lastWebcamHudPushMs = 0;
  private webcamCalibrating = false;
  private webcamCalibrationFeedback: string | null = null;
  private calibrationStartedMs = 0;
  private calibrationSampleCount = 0;
  private calibrationMirrorCamera = true;
  private calibrationMinX = 1;
  private calibrationMaxX = 0;
  private calibrationMinY = 1;
  private calibrationMaxY = 0;
  private onCalibrationChange: ((calibration: import('./GameConfig').RuneTrackingCalibration | null) => void) | null;

  // Camera & movement state
  private cameraMode: CameraMode = 'third_person';
  private readonly baseCameraFov = 58;
  private camYaw = 0; // 0 looks toward -Z (into village square from south spawn)
  private camPitch = 0.24;
  private camCurrentPos = new THREE.Vector3(0, 3.8, 24.0);
  private dashCamImpulse = new THREE.Vector3();
  private aetherstepTrailTimer = 0;
  private verticalVelocity = 0;
  private prevGrounded = true;
  private coyoteTimer = 0;
  private wizardYaw = Math.PI; // Facing -Z (since local +Z is forward on wizard mesh)
  private prevWizardYaw = Math.PI;
  private health: number = GAME_CONFIG.player.maxHealth;
  private mana: number = GAME_CONFIG.player.maxMana;
  private lastHudPush = 0;

  private onTelemetry: (t: SandboxTelemetry) => void;

  private constructor(
    container: HTMLElement,
    settings: EmberfallSettings,
    onTelemetry: (t: SandboxTelemetry) => void,
    onCalibrationChange: ((calibration: import('./GameConfig').RuneTrackingCalibration | null) => void) | null = null
  ) {
    this.container = container;
    this.settings = settings;
    this.onTelemetry = onTelemetry;
    this.onCalibrationChange = onCalibrationChange;
    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(this.computePixelRatio(settings.renderQuality));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.renderQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.baseCameraFov, width / height, 0.1, 480);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(this.camCurrentPos);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.3;
    roomEnv.dispose();
    pmrem.dispose();

    this.audio.updateSettings(
      settings.muted,
      settings.sfxVolume,
      settings.masterVolume,
      settings.musicVolume,
      settings.ambienceVolume
    );
    this.spellInput = new SpellInputController({
      onFireballChargeStart: (source) => {
        if (!this.playing || !this.fireballs) {
          this.spellInput.abortFireballStart(source);
          return;
        }
        const started = this.fireballs.startCharge(this.mana);
        if (!started) {
          if (this.mana < GAME_CONFIG.spells.fireball.manaCost) {
            this.audio.playInsufficientMana();
          }
          this.spellInput.abortFireballStart(source);
        }
      },
      onFireballRelease: () => {
        if (!this.playing || !this.fireballs || !this.wizard || !this.world) return;
        const launched = this.fireballs.releaseAndLaunch(this.camera, this.wizard, this.world, (cost) => {
          if (this.mana < cost) return false;
          this.mana = Math.max(0, this.mana - cost);
          return true;
        });
        if (launched) {
          this.wizard.triggerCastRecoil?.('fireball');
          this.gestureRecognizer.syncExternalSpellCooldown(
            GAME_CONFIG.spells.fireball.cooldownMs * 0.76
          );
        }
      },
      onFireballCancel: () => {
        this.fireballs?.cancelCharge();
        this.emitTelemetry();
      },
      onLightningChargeStart: (source) => {
        if (!this.playing || !this.lightning) {
          this.spellInput.abortLightningStart(source);
          if (source === 'webcam') this.gestureRecognizer.syncExternalStormcallEnd(0, false);
          return;
        }
        const started = this.lightning.startCharge(this.mana);
        if (!started) {
          if (this.mana < GAME_CONFIG.spells.lightning.manaCost) {
            this.audio.playInsufficientMana();
          }
          this.spellInput.abortLightningStart(source);
          if (source === 'webcam') {
            const remMs = Math.ceil(
              this.lightning.getCooldownRemainingRatio() * GAME_CONFIG.spells.lightning.cooldownMs
            );
            this.gestureRecognizer.syncExternalStormcallEnd(remMs, false);
          }
        }
        this.emitTelemetry();
      },
      onLightningRelease: (source) => {
        if (!this.playing || !this.lightning || !this.wizard || !this.world) return;
        const cast = this.lightning.releaseAndCast(
          this.camera,
          this.wizard,
          this.world,
          (cost) => {
            if (this.mana < cost) return false;
            this.mana = Math.max(0, this.mana - cost);
            return true;
          }
        );
        if (cast) {
          this.wizard.triggerCastRecoil?.('lightning');
          this.handleSpellWorldReaction(
            cast.endpoint,
            Boolean(cast.buildingResult?.hitBuilding),
            cast.buildingResult?.newStage ?? 0,
            1.15,
            7.2,
            9.5
          );
          this.gestureRecognizer.syncExternalStormcallEnd(
            GAME_CONFIG.spells.lightning.cooldownMs,
            source === 'webcam'
          );
          this.gestureRecognizer.syncExternalSpellCooldown(
            GAME_CONFIG.spells.lightning.cooldownMs
          );
        } else if (source === 'webcam') {
          this.gestureRecognizer.syncExternalStormcallEnd(0, true);
        }
        this.emitTelemetry();
      },
      onLightningCancel: (source) => {
        this.lightning?.cancelCharge();
        if (source === 'webcam') {
          this.gestureRecognizer.syncExternalStormcallEnd(200, false);
        }
        this.emitTelemetry();
      },
      onRuneDrawStart: (source) => {
        if (!this.playing || !this.arcaneRune) return;
        let startX = 0.5;
        let startY = 0.5;
        if (source !== 'webcam' && !this.pointerLocked) {
          startX = this.lastUnlockedNormX;
          startY = this.lastUnlockedNormY;
        } else if (source === 'webcam' && this.hasWebcamIndexTip) {
          startX = this.webcamIndexTipX;
          startY = this.webcamIndexTipY;
        }
        this.runeCursorX = THREE.MathUtils.clamp(startX, 0.06, 0.94);
        this.runeCursorY = THREE.MathUtils.clamp(startY, 0.06, 0.94);
        this.runeSmoothX = this.runeCursorX;
        this.runeSmoothY = this.runeCursorY;
        const started = this.arcaneRune.startDrawing(
          source,
          this.runeCursorX,
          this.runeCursorY,
          this.mana
        );
        if (!started) {
          this.spellInput.cancelRuneDraw();
          if (source === 'webcam') {
            this.gestureRecognizer.syncExternalRuneEnd();
          }
        }
        this.emitTelemetry();
      },
      onRuneDrawPoint: (normX, normY, source) => {
        if (!this.playing || !this.arcaneRune?.isDrawing) return;
        if (source === 'webcam') {
          // One Euro Filter in GestureRecognizer already shapes webcam velocity responsiveness;
          // avoid double-smoothing latency on webcam strokes.
          this.runeSmoothX = normX;
          this.runeSmoothY = normY;
        } else {
          this.runeSmoothX = THREE.MathUtils.lerp(this.runeSmoothX, normX, 0.78);
          this.runeSmoothY = THREE.MathUtils.lerp(this.runeSmoothY, normY, 0.78);
        }
        this.runeCursorX = this.runeSmoothX;
        this.runeCursorY = this.runeSmoothY;
        this.arcaneRune.addDrawPoint(this.runeSmoothX, this.runeSmoothY);
      },
      onRuneDrawCommit: () => {
        if (!this.playing || !this.arcaneRune || !this.world) return;
        const res = this.arcaneRune.commitDrawing(this.camera, this.world, (cost) => {
          if (this.mana < cost) return false;
          this.mana = Math.max(0, this.mana - cost);
          return true;
        });
        if (res.committed) {
          this.runeCastCount += 1;
          this.wizard?.triggerCastRecoil?.('rune');
        }
        this.gestureRecognizer.syncExternalRuneEnd();
        this.emitTelemetry();
      },
      onRuneDrawCancel: () => {
        const reason = this.pendingRuneCancelReason ?? 'Rune cancelled';
        this.pendingRuneCancelReason = null;
        this.arcaneRune?.cancelDrawing(false, reason);
        this.gestureRecognizer.syncExternalRuneEnd();
        this.emitTelemetry();
      },
    });

    this.handTracker.setCallbacks(
      (frame) => {
        if (!this.playing || !this.webcamEnabled || this.disposed) return;
        if (this.modalOpen) return;
        this.lastHandFrameMs = performance.now();

        const landmarks = frame.hands[0] ?? null;
        let visualCenter: { x: number; y: number } | null = null;
        if (landmarks && landmarks.length >= 10) {
          const rawX = (landmarks[0].x + landmarks[9].x) * 0.5;
          const rawY = (landmarks[0].y + landmarks[9].y) * 0.5;
          this.visualCenterScratch.x = this.settings.mirrorCamera ? 1 - rawX : rawX;
          this.visualCenterScratch.y = rawY;
          visualCenter = this.visualCenterScratch;
        }

        if (this.webcamCalibrating && landmarks && landmarks[8]) {
          const rawX = this.settings.mirrorCamera ? 1 - landmarks[8].x : landmarks[8].x;
          const rawY = landmarks[8].y;
          this.calibrationMinX = Math.min(this.calibrationMinX, rawX);
          this.calibrationMaxX = Math.max(this.calibrationMaxX, rawX);
          this.calibrationMinY = Math.min(this.calibrationMinY, rawY);
          this.calibrationMaxY = Math.max(this.calibrationMaxY, rawY);
          this.calibrationSampleCount += 1;
        }
        if (
          this.webcamCalibrating &&
          performance.now() - this.calibrationStartedMs >= 3000
        ) {
          this.finishRuneCalibration();
        }

        const events = this.gestureRecognizer.update(
          landmarks,
          visualCenter,
          frame.timestampMs,
          this.settings.handSensitivity,
          this.settings.mirrorCamera,
          this.settings.drawingSmoothness,
          this.settings.runeTrackingCalibration
        );

        const stateChanged =
          this.webcamHandDetected !== events.handDetected ||
          this.webcamGesture !== events.gesture ||
          this.webcamActiveSpellMode !== events.activeSpellMode ||
          this.webcamReason !== events.reason ||
          events.triggerLightning ||
          Boolean(events.cancelLightning) ||
          events.startRuneDraw ||
          events.commitRuneDraw ||
          events.cancelRuneDraw ||
          events.startFireballCharge ||
          events.releaseFireball ||
          events.cancelFireball;

        this.webcamHandDetected = events.handDetected;
        this.webcamGesture = events.gesture;
        this.webcamActiveSpellMode = events.activeSpellMode;
        this.webcamConfidence = events.confidence;
        this.webcamReason = events.reason;
        if (events.indexTip) {
          this.hasWebcamIndexTip = true;
          this.webcamIndexTipX = events.indexTip.x;
          this.webcamIndexTipY = events.indexTip.y;
        } else {
          this.hasWebcamIndexTip = false;
        }

        // Mutually exclusive routing: Rune drawing, Fireball, and Stormcall cannot activate together
        if (events.startRuneDraw) {
          this.spellInput.triggerWebcamRuneStart();
        }
        if (events.runeDrawPoint) {
          this.spellInput.triggerWebcamRunePoint(events.runeDrawPoint.x, events.runeDrawPoint.y);
        }
        if (events.commitRuneDraw) {
          this.spellInput.triggerWebcamRuneCommit();
        } else if (events.cancelRuneDraw && !this.spellInput.isRuneKeyboardActive) {
          this.pendingRuneCancelReason = events.reason ?? 'Rune cancelled';
          this.spellInput.cancelRuneDraw();
        }

        if (events.startFireballCharge && !this.spellInput.isRuneHeld) {
          this.spellInput.triggerWebcamFireballPinch(true);
        } else if (events.releaseFireball) {
          this.spellInput.triggerWebcamFireballPinch(false);
        } else if (events.cancelFireball) {
          this.spellInput.triggerWebcamFireballCancel();
        }

        if (events.triggerLightning) {
          if (events.gesture === 'thumbs_up') {
            this.spellInput.triggerWebcamLightning(true);
          } else if (events.gesture === 'thumbs_down') {
            this.spellInput.triggerWebcamLightning(false);
          }
        } else if (events.cancelLightning && !this.spellInput.isLightningKeyboardActive) {
          this.spellInput.cancelWebcamLightning();
        }

        const nowMs = performance.now();
        if (stateChanged) {
          this.lastWebcamHudPushMs = nowMs;
          this.emitTelemetry();
        } else if (
          !this.arcaneRune?.isDrawing &&
          !this.lightning?.isCharging &&
          nowMs - this.lastWebcamHudPushMs >= 120
        ) {
          this.lastWebcamHudPushMs = nowMs;
          this.emitTelemetry();
        }
      },
      (status, error) => {
        this.webcamStatus = status;
        this.webcamError = error;
        if (status === 'error' || status === 'idle') {
          if (status === 'error') {
            this.webcamEnabled = false;
            this.webcamReason = error ?? 'Camera unavailable';
          } else {
            this.webcamReason = 'Camera off';
          }
          this.webcamHandDetected = false;
          this.webcamGesture = 'none';
          this.webcamActiveSpellMode = 'idle';
          this.webcamConfidence = 0;
          this.hasWebcamIndexTip = false;
          this.gestureRecognizer.reset();
          if (this.arcaneRune?.activeDrawSource === 'webcam') {
            this.pendingRuneCancelReason = 'Webcam disconnected — rune cancelled';
            this.spellInput.cancelRuneDraw();
          }
          this.spellInput.triggerWebcamFireballCancel();
          this.spellInput.cancelWebcamLightning();
        }
        this.emitTelemetry();
      }
    );
  }

  public static async create(
    container: HTMLElement,
    settings: EmberfallSettings,
    onTelemetry: (t: SandboxTelemetry) => void,
    onCalibrationChange: ((calibration: import('./GameConfig').RuneTrackingCalibration | null) => void) | null = null
  ): Promise<SandboxEngine> {
    const engine = new SandboxEngine(container, settings, onTelemetry, onCalibrationChange);
    await engine.initWorld();
    return engine;
  }

  private async initWorld(): Promise<void> {
    this.physics = await PhysicsWorld.create();
    if (this.disposed) {
      this.physics.dispose();
      return;
    }
    await this.audio.loadAssets();
    if (this.disposed) {
      this.physics.dispose();
      return;
    }

    this.world = createVillageWorld(this.scene, this.renderer, this.physics, this.isSoftwareGl);
    await this.world.ready;
    if (this.disposed) return;
    this.world.setQuality(this.settings.renderQuality, this.isSoftwareGl);
    const wizard = await createImportedPlayableWizard(this.isSoftwareGl);
    if (this.disposed) {
      wizard.dispose();
      return;
    }
    this.wizard = wizard;
    const sp = GAME_CONFIG.world.spawnPosition;
    this.wizard.root.position.set(sp.x, 0, sp.z);
    this.wizard.root.rotation.y = this.wizardYaw;
    this.scene.add(this.wizard.root);
    if (this.wizard.fpViewmodelRoot) {
      this.camera.add(this.wizard.fpViewmodelRoot);
    }
    const initWidth = this.container.clientWidth || window.innerWidth;
    const initHeight = this.container.clientHeight || window.innerHeight;
    this.wizard.setFirstPersonViewport?.(initWidth, initHeight, this.camera.fov);

    this.debris = new DebrisManager(this.scene, this.physics, groundHeightAt);
    this.particleTextures = new ParticleTextureLibrary();
    void this.particleTextures.loadAll().then(() => {
      if (!this.disposed && this.particleTextures && this.debris) {
        this.debris.attachParticleTextures(this.particleTextures);
        if (!this.isSoftwareGl) {
          const stripA = this.particleTextures.textures.fireballBurstStrip;
          const stripB = this.particleTextures.textures.spellsparkExplosionStrip;
          if (stripA) this.renderer.initTexture(stripA);
          if (stripB) this.renderer.initTexture(stripB);
        }
      }
    });
    this.explosions = new ExplosionSystem(
      this.scene,
      this.physics,
      this.debris,
      this.audio,
      this.particleTextures
    );
    this.fireballs = new FireballSystem(this.scene, this.physics, this.debris, this.audio);
    this.fireballs.setExplosionSystem(this.explosions, () => this.buildExplosionContext());
    this.lightning = new LightningSystem(this.scene, this.physics, this.debris, this.audio);
    this.lightning.setExplosionSystem(this.explosions);
    this.arcaneRune = new ArcaneRuneSystem(this.scene, this.physics, this.debris, this.audio);

    this.gatesAndDoors = new VillageGatesAndDoors(
      this.physics,
      this.world.buildings,
      this.isSoftwareGl
    );
    this.scene.add(this.gatesAndDoors.group);

    // K3.5 rule: preserve NPC systems & code intact, disabled by default via config switch
    if (GAME_CONFIG.npc.spawnEnabled) {
      this.villagers = new VillagerSystem(
        this.world.buildings,
        this.gatesAndDoors,
        groundHeightAt,
        this.isSoftwareGl
      );
      this.scene.add(this.villagers.group);

      this.guards = new GuardSystem(
        this.world.buildings,
        this.gatesAndDoors,
        groundHeightAt,
        this.isSoftwareGl
      );
      this.scene.add(this.guards.group);
    } else {
      this.villagers = null;
      this.guards = null;
      this.guardAlert = null;
    }

    this.interactiveProps = new InteractivePropsSystem(this.physics, this.isSoftwareGl);
    this.scene.add(this.interactiveProps.group);

    this.fireballs.onHit = (ev) => {
      this.handleSpellWorldReaction(
        ev.point,
        Boolean(ev.buildingResult?.hitBuilding),
        ev.buildingResult?.newStage ?? 0,
        1.0,
        6.5,
        8.8,
        false
      );
    };
    this.arcaneRune.onBurstImpact = (outcome) => {
      const maxStage = outcome.buildingsHit.reduce(
        (max, h) => Math.max(max, h.newStage),
        0
      );
      this.handleSpellWorldReaction(
        outcome.impactPoint,
        outcome.hitBuilding,
        maxStage,
        1.25,
        7.8,
        10.5
      );
    };
    this.applyCameraModeVisuals();

    if (!this.isSoftwareGl) {
      // Precompile once AFTER all always-visible pooled spell/flash lights are attached.
      if (typeof this.renderer.compileAsync === 'function') {
        void this.renderer.compileAsync(this.scene, this.camera).catch((error: unknown) => {
          console.warn('Three.js asynchronous shader precompilation failed; falling back to sync compile.', error);
          if (!this.disposed) {
            this.renderer.compile(this.scene, this.camera);
          }
        });
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    (window as unknown as { render_game_to_text?: () => string }).render_game_to_text = () =>
      JSON.stringify({
        ready: Boolean(this.physics && this.world && this.wizard),
        playing: this.playing,
        pointerLocked: this.pointerLocked,
        cameraMode: this.cameraMode,
        zoneName:
          this.world && this.wizard
            ? this.world.getZoneName(this.wizard.root.position.x, this.wizard.root.position.z)
            : 'Ashen Village',
        mana: Math.round(this.mana),
        position: this.wizard
          ? {
              x: Number(this.wizard.root.position.x.toFixed(3)),
              y: Number(this.wizard.root.position.y.toFixed(3)),
              z: Number(this.wizard.root.position.z.toFixed(3)),
            }
          : { x: 0, y: 0, z: 0 },
        camYaw: Number(this.camYaw.toFixed(4)),
        camPitch: Number(this.camPitch.toFixed(4)),
        runeDrawing: this.arcaneRune?.isDrawing ?? false,
        runeSource: this.arcaneRune?.activeDrawSource ?? null,
        runePointCount: this.arcaneRune?.pointCount ?? 0,
        runeFeedback: this.arcaneRune?.feedbackMessage ?? null,
        runeCastCount: this.runeCastCount,
        runeActiveBursts: this.arcaneRune?.activeBurstCount ?? 0,
        lightningCharging: this.lightning?.isCharging ?? false,
        lightningChargeRatio: this.lightning?.chargeRatio ?? 0,
        lightningCooldownRatio: this.lightning?.getCooldownRemainingRatio() ?? 0,
        activeDebrisCount: this.debris?.activeDebrisCount ?? 0,
        aetherstepState: this.aetherstep.phase,
        aetherstepCooldownRemaining: Number(this.aetherstep.cooldownRemaining.toFixed(3)),
        buildings:
          this.world?.buildings.map((b) => ({
            id: b.id,
            name: b.name,
            stage: b.damageStage,
            health: Math.round(b.health),
            maxHealth: Math.round(b.maxHealth),
            detachedSections: b.sections.filter((s) => s.detached).length,
            brokenPlanks: b.floorboards.filter((p) => p.broken).length,
          })) ?? [],
        destructionRegistry: this.world
          ? buildDestructionRegistrySnapshot(this.world.buildings)
          : [],
        webcamEnabled: this.webcamEnabled,
        webcamStatus: this.webcamStatus,
        webcamHandDetected: this.webcamHandDetected,
        webcamGesture: this.webcamGesture,
        webcamActiveSpellMode: this.webcamActiveSpellMode,
        webcamConfidence: Number(this.webcamConfidence.toFixed(2)),
        webcamReason: this.webcamReason,
        nearbyInteractablePrompt: this.nearbyInteractablePrompt,
        guardAlert: this.guardAlert,
        gatesAndDoors: this.gatesAndDoors?.getSnapshots() ?? [],
        npcSpawningEnabled: GAME_CONFIG.npc.spawnEnabled,
        pendingChainExplosions: this.explosions?.pendingChainCount ?? 0,
        villagers: this.villagers?.getSnapshots() ?? [],
        guards: this.guards?.getSnapshots() ?? [],
        dynamicPropsCount: this.interactiveProps?.count ?? 0,
      });

    if (perfMonitor.enabled) {
      (window as unknown as { __emberfallPerf?: () => unknown }).__emberfallPerf = () =>
        perfMonitor.snapshot();
    }

    this.emitTelemetry();
    this.tick();
  }

  private computePixelRatio(quality: EmberfallSettings['renderQuality']): number {
    if (this.isSoftwareGl || quality === 'low') return 1;
    if (quality === 'medium') return Math.min(window.devicePixelRatio, 1.35);
    return Math.min(window.devicePixelRatio, 2);
  }

  public startRuneCalibration(): void {
    this.webcamCalibrating = true;
    this.webcamCalibrationFeedback = 'Move hand side-to-side and up/down for 3s...';
    this.calibrationStartedMs = performance.now();
    this.calibrationSampleCount = 0;
    this.calibrationMirrorCamera = this.settings.mirrorCamera;
    this.calibrationMinX = 1;
    this.calibrationMaxX = 0;
    this.calibrationMinY = 1;
    this.calibrationMaxY = 0;
    this.emitTelemetry();
  }

  public resetRuneCalibration(): void {
    this.webcamCalibrating = false;
    this.calibrationSampleCount = 0;
    this.webcamCalibrationFeedback = 'Calibration reset to default';
    this.settings = { ...this.settings, runeTrackingCalibration: null };
    this.onCalibrationChange?.(null);
    this.emitTelemetry();
  }

  private finishRuneCalibration(): void {
    if (!this.webcamCalibrating) return;
    const spanX = this.calibrationMaxX - this.calibrationMinX;
    const spanY = this.calibrationMaxY - this.calibrationMinY;
    this.webcamCalibrating = false;
    if (this.calibrationSampleCount < 4 || spanX < 0.04 || spanY < 0.04) {
      this.webcamCalibrationFeedback = 'Calibration incomplete — show hand clearly and try again';
      this.emitTelemetry();
      return;
    }
    const centerX = THREE.MathUtils.clamp((this.calibrationMinX + this.calibrationMaxX) * 0.5, 0.06, 0.94);
    const centerY = THREE.MathUtils.clamp((this.calibrationMinY + this.calibrationMaxY) * 0.5, 0.06, 0.94);
    const rangeX = THREE.MathUtils.clamp(spanX, 0.12, 0.95);
    const rangeY = THREE.MathUtils.clamp(spanY, 0.12, 0.95);
    const calibration = {
      anchorX: centerX,
      anchorY: centerY,
      rangeX,
      rangeY,
      mirrored: this.calibrationMirrorCamera,
    };
    this.settings = { ...this.settings, runeTrackingCalibration: calibration };
    this.webcamCalibrationFeedback = 'Hand range calibrated';
    this.onCalibrationChange?.(calibration);
    this.emitTelemetry();
  }

  public updateSettings(next: EmberfallSettings): void {
    this.settings = next;
    this.audio.updateSettings(
      next.muted,
      next.sfxVolume,
      next.masterVolume,
      next.musicVolume,
      next.ambienceVolume
    );
    this.renderer.setPixelRatio(this.computePixelRatio(next.renderQuality));
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = next.renderQuality !== 'low';
      if (this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    this.world?.setQuality(next.renderQuality, this.isSoftwareGl);
  }

  public playUiClick(): void {
    this.audio.playUiClick();
  }

  public playUiHover(): void {
    this.audio.playUiHover();
  }

  public playGrimoireOpen(): void {
    this.audio?.playGrimoireOpen();
  }

  public playGrimoireClose(): void {
    this.audio?.playGrimoireClose();
  }

  public playGrimoirePageTurn(): void {
    this.audio?.playGrimoirePageTurn();
  }

  public playGrimoireBookmark(): void {
    this.audio?.playGrimoireBookmark();
  }

  public handleSpellSlotPointerDown(
    slot: SpellSlotId,
    clientX: number,
    clientY: number
  ): void {
    if (!this.playing || this.modalOpen) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    this.lastUnlockedNormX = THREE.MathUtils.clamp((clientX - rect.left) / width, 0.06, 0.94);
    this.lastUnlockedNormY = THREE.MathUtils.clamp((clientY - rect.top) / height, 0.06, 0.94);
    if (slot !== 'aetherstep') this.audio.playSpellSelection();

    if (slot === 'fireball') {
      this.spellInput.triggerPointerFireball(true);
    } else if (slot === 'stormcall') {
      this.spellInput.triggerPointerLightning(true);
    } else if (slot === 'rune') {
      this.spellInput.triggerPointerRuneStart();
    }
  }

  public handleSpellSlotPointerUp(slot: SpellSlotId): void {
    if (slot === 'fireball') {
      this.spellInput.triggerPointerFireball(false);
    } else if (slot === 'stormcall') {
      this.spellInput.triggerPointerLightning(false);
    } else if (slot === 'rune') {
      this.spellInput.triggerPointerRuneCommit();
    }
  }

  public cancelSpellSlotPointer(slot: SpellSlotId): void {
    if (slot === 'fireball') {
      this.spellInput.cancelPointerFireball();
    } else if (slot === 'stormcall') {
      this.spellInput.cancelPointerLightning();
    } else if (slot === 'rune') {
      this.spellInput.cancelRuneDraw();
    }
  }

  public activateSpellSlot(slot: SpellSlotId): void {
    if (!this.playing || this.modalOpen) return;
    this.audio.playSpellSelection();
    if (slot === 'fireball') {
      this.spellInput.triggerPointerFireball(true);
      this.spellInput.triggerPointerFireball(false);
    } else if (slot === 'stormcall') {
      this.spellInput.triggerPointerLightning(true);
      this.spellInput.triggerPointerLightning(false);
    } else if (slot === 'rune') {
      if (this.spellInput.isRunePointerActive) {
        this.spellInput.triggerPointerRuneCommit();
      } else {
        this.spellInput.triggerPointerRuneStart();
      }
    } else {
      this.activateAetherstep();
    }
  }

  private activateAetherstep(): void {
    const { moveForward, moveRight } = this.getDirectionalInput();
    const activated = this.aetherstep.tryActivate({
      playing: this.playing,
      modalOpen: this.modalOpen,
      runeDrawing: Boolean(this.arcaneRune?.isDrawing || this.spellInput.isRuneHeld),
      camYaw: this.camYaw,
      moveForward,
      moveRight,
    });

    if (!activated) return;
    this.aetherstepTrailTimer = 0;
    this.audio.playAetherstep();
    const fpActive = this.cameraMode === 'first_person' && this.playing;
    if (this.wizard) {
      this.debris?.spawnAetherstepBurst(
        this.wizard.root.position,
        this.aetherstep.dirX,
        this.aetherstep.dirZ,
        this.physics?.isGrounded() ?? true,
        fpActive
      );
    }
    const kickScale = fpActive
      ? GAME_CONFIG.player.aetherstep.fpCameraImpulse
      : GAME_CONFIG.player.aetherstep.tpCameraLagOffset;
    this.dashCamImpulse.set(
      -this.aetherstep.dirX * kickScale,
      fpActive ? -0.022 : -0.04,
      -this.aetherstep.dirZ * kickScale
    );
    this.emitTelemetry();
  }

  private applyCameraModeVisuals(): void {
    const fpActive = this.cameraMode === 'first_person' && this.playing;
    if (fpActive) {
      const width =
        this.container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280);
      const height =
        this.container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720);
      this.wizard?.setFirstPersonViewport?.(width, height, this.camera?.fov ?? this.baseCameraFov);
    }
    this.wizard?.setFirstPersonMode?.(fpActive);
    this.fireballs?.setFirstPersonMode(fpActive);
    this.lightning?.setFirstPersonMode(fpActive);
    this.arcaneRune?.setFirstPersonMode(fpActive);
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'third_person' ? 'first_person' : 'third_person';
    this.applyCameraModeVisuals();
    if (this.cameraMode === 'first_person') this.audio?.playWandEquip();

    if (this.cameraMode === 'third_person' && this.wizard) {
      const p = this.wizard.root.position;
      const dist = GAME_CONFIG.camera.followDistance;
      const horizDist = Math.cos(this.camPitch) * dist;
      const vertOffset = Math.sin(this.camPitch) * dist + GAME_CONFIG.camera.followHeight;
      const shoulderX = Math.cos(this.camYaw) * GAME_CONFIG.camera.shoulderOffset;
      const shoulderZ = -Math.sin(this.camYaw) * GAME_CONFIG.camera.shoulderOffset;
      this.camCurrentPos.set(
        p.x + Math.sin(this.camYaw) * horizDist + shoulderX,
        Math.max(0.55, p.y + vertOffset),
        p.z + Math.cos(this.camYaw) * horizDist + shoulderZ
      );
    }

    this.emitTelemetry();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.keys.clear();
      this.spellInput?.resetAll();
      this.gestureRecognizer?.reset();
      this.fireballs?.cancelCharge();
      this.lightning?.cancelCharge();
      this.arcaneRune?.cancelDrawing(false);
      if (
        typeof document !== 'undefined' &&
        this.renderer?.domElement &&
        document.pointerLockElement === this.renderer.domElement &&
        typeof document.exitPointerLock === 'function'
      ) {
        document.exitPointerLock();
      }
      if (this.pointerLocked) {
        this.pointerLocked = false;
      }
      this.emitTelemetry?.();
    }
  }

  public setPlaying(active: boolean): void {
    this.playing = active;
    this.spellInput.setEnabled(active);
    if (active) this.audio.startEnvironment();
    else {
      this.audio.stopEnvironment();
      this.footstepTimer = 0;
    }
    if (!active) {
      this.keys.clear();
      this.aetherstep.reset();
      this.aetherstepTrailTimer = 0;
      this.dashCamImpulse.set(0, 0, 0);
      if (Math.abs(this.camera.fov - this.baseCameraFov) > 0.01) {
        this.camera.fov = this.baseCameraFov;
        this.camera.updateProjectionMatrix();
      }
      this.wizard?.setDashState?.(false, 0, 1, 0);
      this.gestureRecognizer.reset();
      this.webcamHandDetected = false;
      this.webcamGesture = 'none';
      this.webcamActiveSpellMode = 'idle';
      this.webcamConfidence = 0;
      this.webcamReason = null;
      this.hasWebcamIndexTip = false;
      this.fireballs?.cancelCharge();
      this.lightning?.cancelCharge();
      this.arcaneRune?.cancelDrawing(true);
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
    this.applyCameraModeVisuals();
    this.emitTelemetry();
  }

  public async enableWebcam(videoElement: HTMLVideoElement): Promise<boolean> {
    if (this.disposed) return false;
    this.webcamEnabled = true;
    this.webcamError = null;
    this.webcamActiveSpellMode = 'idle';
    this.webcamConfidence = 0;
    this.webcamReason = 'Starting camera...';
    this.gestureRecognizer.reset();
    this.lastHandFrameMs = performance.now();
    this.emitTelemetry();
    const ok = await this.handTracker.start(videoElement);
    if (!ok && this.webcamStatus !== 'requesting_camera' && this.webcamStatus !== 'loading_model') {
      this.webcamEnabled = false;
      this.emitTelemetry();
    }
    return ok;
  }

  public disableWebcam(): void {
    this.webcamEnabled = false;
    this.webcamHandDetected = false;
    this.webcamGesture = 'none';
    this.webcamActiveSpellMode = 'idle';
    this.webcamConfidence = 0;
    this.webcamReason = null;
    this.hasWebcamIndexTip = false;
    this.webcamError = null;
    this.webcamCalibrating = false;
    this.gestureRecognizer.reset();
    if (this.arcaneRune?.activeDrawSource === 'webcam') {
      this.pendingRuneCancelReason = 'Webcam disabled — rune cancelled';
      this.spellInput.cancelRuneDraw();
    }
    this.spellInput.triggerWebcamFireballCancel();
    this.spellInput.cancelWebcamLightning();
    this.handTracker.dispose();
    this.emitTelemetry();
  }

  public attachWebcamVideo(videoElement: HTMLVideoElement | null): void {
    this.handTracker.attachVideoElement(videoElement);
  }

  public requestPointerLock(): void {
    if (!this.playing || this.disposed) return;
    try {
      const request = this.renderer.domElement.requestPointerLock();
      void Promise.resolve(request).catch((error: unknown) => {
        console.warn('Could not acquire pointer lock; use the cursor controls or retry.', error);
      });
    } catch (error) {
      console.warn('Could not acquire pointer lock; use the cursor controls or retry.', error);
    }
  }

  private handlePointerLockChange = () => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    // If browser consumes Escape while exiting Pointer Lock during keyboard drawing, cancel safely
    if (wasLocked && !this.pointerLocked && this.spellInput.isRuneKeyboardActive) {
      this.spellInput.cancelRuneDraw();
    }
    this.emitTelemetry();
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (!this.playing || this.modalOpen) return;
    if (e.button === 2 && (this.arcaneRune?.isDrawing || this.spellInput.isRuneHeld)) {
      e.preventDefault();
      this.spellInput.cancelRuneDraw();
    }
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (
      this.playing &&
      !this.modalOpen &&
      (this.pointerLocked || this.arcaneRune?.isDrawing || this.spellInput.isRuneHeld)
    ) {
      e.preventDefault();
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.playing || this.modalOpen) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const width = rect.width || this.container.clientWidth || window.innerWidth || 1280;
    const height = rect.height || this.container.clientHeight || window.innerHeight || 720;

    if (!this.pointerLocked) {
      this.lastUnlockedNormX = THREE.MathUtils.clamp((e.clientX - rect.left) / width, 0.06, 0.94);
      this.lastUnlockedNormY = THREE.MathUtils.clamp((e.clientY - rect.top) / height, 0.06, 0.94);
    }

    // During Keyboard Rune Drawing: record virtual normalized stroke & freeze camera rotation
    if (
      this.arcaneRune?.isDrawing &&
      (this.arcaneRune.activeDrawSource === 'keyboard' ||
        this.arcaneRune.activeDrawSource === 'pointer')
    ) {
      if (this.pointerLocked) {
        this.runeCursorX = THREE.MathUtils.clamp(
          this.runeCursorX + e.movementX / width,
          0.06,
          0.94
        );
        this.runeCursorY = THREE.MathUtils.clamp(
          this.runeCursorY + e.movementY / height,
          0.06,
          0.94
        );
      } else if (e.clientX !== 0 || e.clientY !== 0 || (e.movementX === 0 && e.movementY === 0)) {
        this.runeCursorX = this.lastUnlockedNormX;
        this.runeCursorY = this.lastUnlockedNormY;
      } else {
        this.runeCursorX = THREE.MathUtils.clamp(
          this.runeCursorX + e.movementX / width,
          0.06,
          0.94
        );
        this.runeCursorY = THREE.MathUtils.clamp(
          this.runeCursorY + e.movementY / height,
          0.06,
          0.94
        );
      }
      this.spellInput.feedMouseRunePoint(this.runeCursorX, this.runeCursorY);
      return;
    }

    if (!this.pointerLocked) return;
    const sens = 0.0022 * this.settings.cameraSensitivity;
    this.camYaw -= e.movementX * sens;
    const ySign = this.settings.invertY ? -1 : 1;
    this.camPitch = THREE.MathUtils.clamp(
      this.camPitch + e.movementY * sens * ySign,
      GAME_CONFIG.camera.minPitch,
      GAME_CONFIG.camera.maxPitch
    );
  };

  private getDirectionalInput(): { moveForward: number; moveRight: number } {
    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;
    return { moveForward, moveRight };
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (!this.playing || this.modalOpen) return;
    const code = e.code;

    if (code === 'F5') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) {
        this.toggleCameraMode();
      }
      return;
    }

    this.keys.add(code);
    this.spellInput.handleKeyDown(e);

    if (code === 'KeyQ' && !e.repeat) {
      this.activateAetherstep();
      return;
    }

    if (code === 'KeyE' && !e.repeat && this.wizard && this.gatesAndDoors) {
      const toggled = this.gatesAndDoors.interactNearest(this.wizard.root.position, this.audio);
      if (toggled) {
        const nearest = this.gatesAndDoors.getNearestInteractable(this.wizard.root.position);
        this.nearbyInteractablePrompt = nearest?.prompt ?? null;
        this.emitTelemetry();
      }
      return;
    }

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
    this.gestureRecognizer.reset();
    this.fireballs?.cancelCharge();
    this.lightning?.cancelCharge();
    this.arcaneRune?.cancelDrawing();
    this.emitTelemetry();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.wizard?.setFirstPersonViewport?.(width, height, this.camera.fov);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private scheduleNextFrame(): void {
    if (this.disposed || this.frameScheduled) return;
    this.frameScheduled = true;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    this.frameScheduled = false;
    if (this.disposed) return;

    const frameStartMs = perfMonitor.startTimer();
    const delta = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    let speedRatio = 0;
    let grounded = true;

    try {
      if (this.physics && this.wizard && this.world) {
        if (this.playing) {
        // Camera-relative horizontal forward & right vectors from camYaw
        const forwardX = -Math.sin(this.camYaw);
        const forwardZ = -Math.cos(this.camYaw);
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);

        const { moveForward, moveRight } = this.getDirectionalInput();

        let dirX = forwardX * moveForward + rightX * moveRight;
        let dirZ = forwardZ * moveForward + rightZ * moveRight;
        const mag = Math.hypot(dirX, dirZ);

        const isSprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        const speed = isSprinting ? GAME_CONFIG.player.sprintSpeed : GAME_CONFIG.player.walkSpeed;

        const dashStep = this.aetherstep.step(delta);
        let stepDx = 0;
        let stepDz = 0;

        if (dashStep.active || dashStep.justFinishedDash) {
          stepDx = dashStep.dx;
          stepDz = dashStep.dz;
          speedRatio = dashStep.active ? 1.6 : mag > 0.001 ? (isSprinting ? 1.5 : 1.0) : 0;

          if (this.cameraMode === 'third_person') {
            const targetYaw =
              this.aetherstep.localForward >= -0.1
                ? Math.atan2(this.aetherstep.dirX, this.aetherstep.dirZ)
                : this.camYaw + Math.PI;
            this.wizardYaw = dampAngle(this.wizardYaw, targetYaw, 26, delta);
            this.wizard.root.rotation.y = this.wizardYaw;
          } else {
            this.wizardYaw = this.camYaw + Math.PI;
            this.wizard.root.rotation.y = this.wizardYaw;
          }

          if (dashStep.active) {
            this.aetherstepTrailTimer += delta;
            if (this.aetherstepTrailTimer >= 0.048) {
              this.aetherstepTrailTimer = 0;
              this.debris?.spawnAetherstepTrail(
                this.wizard.root.position,
                this.aetherstep.dirX,
                this.aetherstep.dirZ,
                this.cameraMode === 'first_person'
              );
            }
          }
        } else {
          let vx = 0;
          let vz = 0;
          if (mag > 0.001) {
            dirX /= mag;
            dirZ /= mag;
            vx = dirX * speed;
            vz = dirZ * speed;
            speedRatio = isSprinting ? 1.5 : 1.0;

            if (this.cameraMode === 'third_person') {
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
          }

          if (this.cameraMode === 'first_person') {
            this.wizardYaw = this.camYaw + Math.PI;
            this.wizard.root.rotation.y = this.wizardYaw;
          }

          stepDx = vx * delta;
          stepDz = vz * delta;
        }

        // Gravity & Jump integration (unchanged during airborne dash)
        if (this.physics.isGrounded() && this.verticalVelocity <= 0) {
          this.coyoteTimer = 0.12;
          this.verticalVelocity = -2.0; // gentle ground stick
        } else {
          this.coyoteTimer = Math.max(0, this.coyoteTimer - delta);
          this.verticalVelocity += GAME_CONFIG.world.gravity * delta;
        }

        const result = this.physics.movePlayer(
          stepDx,
          this.verticalVelocity * delta,
          stepDz
        );
        const prevVerticalVel = this.verticalVelocity;
        grounded = result.grounded;
        const justLanded = grounded && !this.prevGrounded;
        this.prevGrounded = grounded;
        if (grounded && this.verticalVelocity < 0) {
          this.verticalVelocity = -2.0;
        }
        const turnRate =
          delta > 0.0001
            ? shortestAngleDiff(this.prevWizardYaw, this.wizardYaw) / delta
            : 0;
        this.prevWizardYaw = this.wizardYaw;

        this.wizard.root.position.set(result.x, result.y, result.z);
        if (grounded && Math.hypot(stepDx, stepDz) > 0.04 && !dashStep.active) {
          this.footstepTimer += delta;
          const interval = isSprinting ? 0.31 : 0.42;
          if (this.footstepTimer >= interval) {
            this.footstepTimer -= interval;
            const onTimber = result.y > 0.18 && this.world.buildings.some(
              (building) => Math.hypot(result.x - building.center.x, result.z - building.center.z) < 5.2
            );
            const surface = getGroundSurfaceMaterial(result.x, result.z);
            this.audio.playFootstep(
              onTimber ? 'wood' : surface === 'stone' ? 'stone' : 'grass'
            );
          }
        } else {
          this.footstepTimer = 0;
        }
        this.wizard.setMovementState(speedRatio, !grounded);
        this.wizard.setMotionDetails?.(
          justLanded ? prevVerticalVel : this.verticalVelocity,
          justLanded,
          turnRate
        );
        this.wizard.setDashState?.(
          dashStep.active,
          dashStep.progress,
          this.aetherstep.localForward,
          this.aetherstep.localRight
        );

        // Orient wizard upper body & staff toward center-screen crosshair while charging/drawing
        if (
          this.fireballs?.isAimingUpperBody ||
          this.lightning?.isCharging ||
          this.arcaneRune?.isDrawing
        ) {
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

        this.wizard.setSpellState?.(
          this.fireballs?.isCharging ?? false,
          this.fireballs?.chargeRatio ?? 0,
          this.arcaneRune?.isDrawing ?? false
        );
        this.wizard.setLightningState?.(
          this.lightning?.isCharging ?? false,
          this.lightning?.chargeRatio ?? 0
        );

        // Passive mana regeneration pauses while a modal/Grimoire is open and slows while charging/drawing.
        if (!this.modalOpen) {
          const regenFactor =
            this.fireballs?.isCharging ||
            this.lightning?.isCharging ||
            this.arcaneRune?.isDrawing
              ? 0.25
              : 1.0;
          this.mana = Math.min(
            GAME_CONFIG.player.maxMana,
            this.mana + GAME_CONFIG.player.manaRegenPerSec * regenFactor * delta
          );
        }

        // Guard against stalled webcam frames mid-rune draw or mid-Stormcall gesture charge
        if (
          this.webcamEnabled &&
          this.webcamStatus === 'ready' &&
          performance.now() - this.lastHandFrameMs > GAME_CONFIG.spells.arcaneRune.lostGraceMs + 120
        ) {
          if (this.arcaneRune?.isDrawing && this.arcaneRune.activeDrawSource === 'webcam') {
            this.pendingRuneCancelReason = 'Tracking lost — rune cancelled';
            this.spellInput.cancelRuneDraw();
            this.gestureRecognizer.syncExternalRuneEnd();
          }
          if (this.spellInput.isLightningWebcamActive) {
            this.spellInput.cancelWebcamLightning();
            this.gestureRecognizer.syncExternalStormcallEnd(200, false);
          }
        }

        // Update Camera & Wizard Viewmodel BEFORE spell effects so wand-tip positions have zero lag
        this.debris?.sampleCameraShake(delta, elapsed, _shakeOffset);

        const impulseDecay = Math.exp(-11 * delta);
        this.dashCamImpulse.multiplyScalar(impulseDecay);

        const dashFovBoost =
          this.cameraMode === 'first_person' && dashStep.active
            ? Math.sin(dashStep.progress * Math.PI) * GAME_CONFIG.player.aetherstep.fovBoostDeg
            : 0;
        const targetFov = this.baseCameraFov + dashFovBoost;
        if (Math.abs(this.camera.fov - targetFov) > 0.01) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 16, delta);
          this.camera.updateProjectionMatrix();
        }

        if (this.cameraMode === 'first_person') {
          this.camera.position.set(
            result.x + _shakeOffset.x * 0.45 + this.dashCamImpulse.x,
            result.y + 1.56 + _shakeOffset.y * 0.45 + this.dashCamImpulse.y,
            result.z + _shakeOffset.z * 0.45 + this.dashCamImpulse.z
          );
          this.camera.rotation.set(
            -this.camPitch + _shakeOffset.y * 0.06,
            this.camYaw + _shakeOffset.x * 0.06,
            0,
            'YXZ'
          );
          this.camCurrentPos.copy(this.camera.position);
        } else {
          // Third-person smooth follow camera behind and slightly above wizard
          const dist = GAME_CONFIG.camera.followDistance;
          const horizDist = Math.cos(this.camPitch) * dist;
          const vertOffset = Math.sin(this.camPitch) * dist + GAME_CONFIG.camera.followHeight;

          const shoulderX = Math.cos(this.camYaw) * GAME_CONFIG.camera.shoulderOffset;
          const shoulderZ = -Math.sin(this.camYaw) * GAME_CONFIG.camera.shoulderOffset;

          _camDesired.set(
            result.x + Math.sin(this.camYaw) * horizDist + shoulderX + this.dashCamImpulse.x,
            Math.max(0.55, result.y + vertOffset + this.dashCamImpulse.y),
            result.z + Math.cos(this.camYaw) * horizDist + shoulderZ + this.dashCamImpulse.z
          );

          const alpha = 1 - Math.exp(-GAME_CONFIG.camera.followSmoothing * delta);
          this.camCurrentPos.lerp(_camDesired, alpha);

          this.camera.position.copy(this.camCurrentPos).add(_shakeOffset);

          _camLook.set(
            result.x + shoulderX * 0.6 + _shakeOffset.x * 0.5,
            result.y + 1.55 + _shakeOffset.y * 0.5,
            result.z + shoulderZ * 0.6 + _shakeOffset.z * 0.5
          );
          this.camera.lookAt(_camLook);
        }

        if (dashStep.phaseChanged) {
          this.emitTelemetry(speedRatio, grounded);
        }

        this.camera.updateMatrixWorld(true);
        this.wizard.update(elapsed, delta);

        // Update spells, debris, smoke & K3 village life using synced camera and wand transforms
        const spellsStartMs = perfMonitor.startTimer();
        this.fireballs?.update(delta, elapsed, this.wizard, this.world);
        this.lightning?.update(delta, elapsed, this.wizard);
        this.arcaneRune?.update(delta, elapsed, this.camera);
        perfMonitor.endTimer('spellsMs', spellsStartMs);

        const expStartMs = perfMonitor.startTimer();
        this.explosions?.update(delta, this.buildExplosionContext());
        perfMonitor.endTimer('explosionUpdateMs', expStartMs);

        const debrisStartMs = perfMonitor.startTimer();
        this.debris?.update(delta);
        updateDamagedBuildingsSmoke(this.world.buildings, delta, this.debris!);
        perfMonitor.endTimer('debrisMs', debrisStartMs);

        this.gatesAndDoors?.update(delta);
        this.villagers?.update(delta, elapsed);
        if (this.guards) {
          const guardRes = this.guards.update(delta, elapsed, this.wizard.root.position);
          this.guardAlert = guardRes.alertMessage;
          if (guardRes.pushbackImpulse && this.physics) {
            this.physics.movePlayer(
              guardRes.pushbackImpulse.x,
              0,
              guardRes.pushbackImpulse.z
            );
          }
        }
        this.interactiveProps?.update(delta, this.wizard.root.position, speedRatio);
        this.nearbyInteractablePrompt =
          this.gatesAndDoors?.getNearestInteractable(this.wizard.root.position)?.prompt ?? null;
      } else {
        // Cinematic dusk title framing: gentle arc along the sunlit south-east ridge,
        // offset left of the village center so the square, cottages, and windmill rest
        // clearly in the open right two-thirds of the viewport.
        this.wizard.setMovementState(0, false);
        this.wizard.setUpperBodyAimYawOffset(0, 0);
        const orbitAngle = 0.52 + Math.sin(elapsed * 0.075) * 0.34;
        const radius = 32.5 + Math.sin(elapsed * 0.05) * 1.4;
        const camX = Math.sin(orbitAngle) * radius;
        const camZ = Math.cos(orbitAngle) * radius;
        const camY = 11.4 + Math.sin(elapsed * 0.16) * 0.7;
        this.camera.position.set(camX, camY, camZ);

        // Shift look target slightly toward camera's local left to give the menu breathing room
        const focalX = 0;
        const focalY = 2.6;
        const focalZ = -3.5;
        const dx = focalX - camX;
        const dz = focalZ - camZ;
        const horizLen = Math.hypot(dx, dz) || 1;
        const leftX = dz / horizLen;
        const leftZ = -dx / horizLen;
        const leftOffset = 6.2;
        this.camera.lookAt(focalX + leftX * leftOffset, focalY, focalZ + leftZ * leftOffset);
        this.wizard.update(elapsed, delta);
      }

        const worldStartMs = perfMonitor.startTimer();
        this.world.update(elapsed, delta);
        perfMonitor.endTimer('worldMs', worldStartMs);
      }

      const renderStartMs = perfMonitor.startTimer();
      this.renderer.render(this.scene, this.camera);
      perfMonitor.endTimer('renderMs', renderStartMs);

      if (perfMonitor.enabled) {
        const physStats = this.physics?.getStats();
        if (physStats) {
          perfMonitor.setCount('rigidBodies', physStats.rigidBodies);
          perfMonitor.setCount('colliders', physStats.colliders);
        }
        perfMonitor.setCount('activeDebris', this.debris?.activeDebrisCount ?? 0);
        perfMonitor.setCount('activeParticles', this.debris?.activeParticleCount ?? 0);
        perfMonitor.setCount('pendingChains', this.explosions?.pendingChainCount ?? 0);
        perfMonitor.setCount('pendingCollapses', this.explosions?.pendingCollapseCount ?? 0);
      }

      const hudInterval =
        this.arcaneRune?.isDrawing ||
        this.lightning?.isCharging ||
        this.aetherstep.phase !== 'ready'
          ? 0.033
          : 0.08;
      if (elapsed - this.lastHudPush > hudInterval) {
        this.lastHudPush = elapsed;
        this.emitTelemetry(speedRatio, grounded);
      }
      this.consecutiveFrameErrors = 0;
    } catch (error) {
      this.consecutiveFrameErrors += 1;
      perfMonitor.recordError();
      const now = performance.now();
      if (this.consecutiveFrameErrors <= 5 || now - this.lastErrorLogMs >= 2000) {
        this.lastErrorLogMs = now;
        console.error(
          `[SandboxEngine] Frame error #${this.consecutiveFrameErrors} (loop kept alive):`,
          error
        );
      }
    } finally {
      perfMonitor.endFrame(perfMonitor.enabled ? performance.now() - frameStartMs : 0);
      this.scheduleNextFrame();
    }
  };

  private emitTelemetry(speedRatio = 0, grounded = true): void {
    const pos = this.wizard
      ? this.wizard.root.position
      : { x: 0, y: 0, z: 0 };
    const zoneName = this.world ? this.world.getZoneName(pos.x, pos.z) : 'Ashen Village';
    const cooldownRatios = {
      fireball: this.fireballs?.getCooldownRemainingRatio() ?? 0,
      lightning: this.lightning?.getCooldownRemainingRatio() ?? 0,
      rune: this.arcaneRune?.getCooldownRemainingRatio() ?? 0,
      aetherstep: this.aetherstep.cooldownRatio,
    };
    let cooldownReady = false;
    if (this.previousCooldownRatios) {
      for (const key of Object.keys(cooldownRatios) as Array<keyof typeof cooldownRatios>) {
        if (this.playing && this.previousCooldownRatios[key] > 0 && cooldownRatios[key] <= 0) {
          cooldownReady = true;
        }
        this.previousCooldownRatios[key] = cooldownRatios[key];
      }
    }
    if (cooldownReady && !this.modalOpen) this.audio?.playCooldownReady();

    this.onTelemetry({
      ready: Boolean(this.physics && this.world && this.wizard),
      playing: this.playing,
      pointerLocked: this.pointerLocked,
      cameraMode: this.cameraMode,
      zoneName,
      speedRatio,
      grounded,
      health: Math.round(this.health),
      mana: Math.round(this.mana),
      fireballCharging: this.fireballs?.isCharging ?? false,
      fireballChargeRatio: this.fireballs?.chargeRatio ?? 0,
      fireballCooldownRatio: cooldownRatios.fireball,
      lightningCharging: this.lightning?.isCharging ?? false,
      lightningChargeRatio: this.lightning?.chargeRatio ?? 0,
      lightningCooldownRatio: cooldownRatios.lightning,
      lightningSource: this.spellInput?.activeLightningSource ?? null,
      lightningFeedback: this.lightning?.feedbackMessage ?? null,
      runeDrawing: this.arcaneRune?.isDrawing ?? false,
      runeSource: this.arcaneRune?.activeDrawSource ?? null,
      runeCursor: { x: this.runeCursorX, y: this.runeCursorY },
      runePointCount: this.arcaneRune?.pointCount ?? 0,
      runeCooldownRatio: cooldownRatios.rune,
      runeFeedback: this.arcaneRune?.feedbackMessage ?? null,
      webcamEnabled: this.webcamEnabled,
      webcamStatus: this.webcamStatus,
      webcamError: this.webcamError,
      webcamHandDetected: this.webcamHandDetected,
      webcamGesture: this.webcamGesture,
      webcamActiveSpellMode: this.webcamActiveSpellMode,
      webcamConfidence: this.webcamConfidence,
      webcamReason: this.webcamReason,
      webcamIndexTip: this.hasWebcamIndexTip
        ? { x: this.webcamIndexTipX, y: this.webcamIndexTipY }
        : null,
      webcamCalibrating: this.webcamCalibrating,
      webcamCalibrationFeedback: this.webcamCalibrationFeedback,
      aetherstepState: this.aetherstep.phase,
      aetherstepCooldownRatio: cooldownRatios.aetherstep,
      nearbyInteractablePrompt: this.nearbyInteractablePrompt,
      guardAlert: this.guardAlert,
      position: { x: pos.x, y: pos.y, z: pos.z },
    });
  }

  private buildExplosionContext(): ExplosionContext {
    return {
      buildings: this.world?.buildings ?? [],
      interactiveProps: this.interactiveProps,
      playerPosition: this.wizard?.root.position,
      onPlayerBlastImpulse: (strength, directionFromBlast) => {
        this.wizard?.triggerHitReaction?.(strength);
        const kick = 0.24 * strength;
        this.dashCamImpulse.x += directionFromBlast.x * kick;
        this.dashCamImpulse.y += 0.08 * strength;
        this.dashCamImpulse.z += directionFromBlast.z * kick;
      },
    };
  }

  private handleSpellWorldReaction(
    point: { x: number; y: number; z: number },
    damagedBuilding: boolean,
    buildingStage: number,
    severity: number,
    propRadius: number,
    propForce: number,
    applyPropImpulse = true
  ): void {
    this.villagers?.notifyHazard(point, severity);
    if (this.wizard) {
      this.guards?.notifySpellImpact(
        point,
        this.wizard.root.position,
        damagedBuilding,
        buildingStage
      );
    }
    if (applyPropImpulse) {
      this.interactiveProps?.applySpellBlastImpulse(point, propRadius, propForce);
    }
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
    this.frameScheduled = false;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    delete (window as unknown as { render_game_to_text?: () => string }).render_game_to_text;
    delete (window as unknown as { __emberfallPerf?: () => unknown }).__emberfallPerf;

    this.handTracker.dispose();
    this.arcaneRune?.dispose();
    this.lightning?.dispose();
    this.fireballs?.dispose();
    this.interactiveProps?.dispose();
    this.guards?.dispose();
    this.villagers?.dispose();
    this.gatesAndDoors?.dispose();
    this.explosions?.dispose();
    this.particleTextures?.dispose();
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
