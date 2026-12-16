import { GAME_CONFIG } from './GameConfig';

export type AetherstepPhase = 'ready' | 'dashing' | 'cooldown';

export interface AetherstepConfig {
  durationSec: number;
  distanceMeters: number;
  cooldownSec: number;
  manaCost: number;
}

export interface AetherstepActivationContext {
  playing: boolean;
  modalOpen: boolean;
  runeDrawing: boolean;
  camYaw: number;
  moveForward: number;
  moveRight: number;
}

export interface AetherstepStepResult {
  dx: number;
  dz: number;
  active: boolean;
  progress: number;
  phaseChanged: boolean;
  justFinishedDash: boolean;
}

/**
 * Normalized smoothstep-like displacement curve S(u) for u in [0, 1].
 * - S(0) = 0, S(1) = 1
 * - S'(0) = 0, S'(1) = 0 (smooth acceleration & deceleration)
 * - Fast-attack skew (u^0.78) so the dodge feels crisp right on key press
 *   while guaranteeing exact total travel distance across variable frame deltas.
 */
export function evalAetherstepProgressCurve(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  const warped = Math.pow(c, 0.78);
  return warped * warped * (3 - 2 * warped);
}

/**
 * Computes camera-relative normalized horizontal dash direction from WASD intent.
 * Defaults to camera forward when no directional movement input is active.
 */
export function computeCameraRelativeDashDirection(
  camYaw: number,
  moveForward: number,
  moveRight: number
): {
  dirX: number;
  dirZ: number;
  localForward: number;
  localRight: number;
} {
  let lf = Math.sign(moveForward);
  let lr = Math.sign(moveRight);
  if (lf === 0 && lr === 0) {
    lf = 1;
    lr = 0;
  } else {
    const localMag = Math.hypot(lf, lr);
    lf /= localMag;
    lr /= localMag;
  }

  const forwardX = -Math.sin(camYaw);
  const forwardZ = -Math.cos(camYaw);
  const rightX = Math.cos(camYaw);
  const rightZ = -Math.sin(camYaw);

  let dirX = forwardX * lf + rightX * lr;
  let dirZ = forwardZ * lf + rightZ * lr;
  const mag = Math.hypot(dirX, dirZ) || 1;
  dirX /= mag;
  dirZ /= mag;

  return {
    dirX,
    dirZ,
    localForward: lf,
    localRight: lr,
  };
}

/**
 * Clean single-source-of-truth state machine for Aetherstep:
 * READY -> DASHING -> COOLDOWN -> READY
 */
export class AetherstepController {
  private readonly cfg: AetherstepConfig;
  private _phase: AetherstepPhase = 'ready';
  private _dashElapsed = 0;
  private _cooldownRemaining = 0;
  private _dirX = 0;
  private _dirZ = -1;
  private _localForward = 1;
  private _localRight = 0;

  constructor(config: AetherstepConfig = GAME_CONFIG.player.aetherstep) {
    this.cfg = config;
  }

  public get phase(): AetherstepPhase {
    return this._phase;
  }

  public get isDashing(): boolean {
    return this._phase === 'dashing';
  }

  public get dashProgress(): number {
    if (this._phase !== 'dashing' || this.cfg.durationSec <= 0) return 0;
    return Math.max(0, Math.min(1, this._dashElapsed / this.cfg.durationSec));
  }

  public get cooldownRemaining(): number {
    return this._phase === 'cooldown' ? this._cooldownRemaining : 0;
  }

  public get cooldownRatio(): number {
    if (this._phase === 'dashing') return 1;
    if (this._phase === 'cooldown' && this.cfg.cooldownSec > 0) {
      return Math.max(0, Math.min(1, this._cooldownRemaining / this.cfg.cooldownSec));
    }
    return 0;
  }

  public get dirX(): number {
    return this._dirX;
  }

  public get dirZ(): number {
    return this._dirZ;
  }

  public get localForward(): number {
    return this._localForward;
  }

  public get localRight(): number {
    return this._localRight;
  }

  public tryActivate(ctx: AetherstepActivationContext): boolean {
    if (!ctx.playing || ctx.modalOpen || ctx.runeDrawing) {
      return false;
    }
    if (this._phase !== 'ready') {
      return false;
    }

    const dir = computeCameraRelativeDashDirection(ctx.camYaw, ctx.moveForward, ctx.moveRight);
    this._dirX = dir.dirX;
    this._dirZ = dir.dirZ;
    this._localForward = dir.localForward;
    this._localRight = dir.localRight;
    this._dashElapsed = 0;
    this._cooldownRemaining = 0;
    this._phase = 'dashing';
    return true;
  }

  public step(deltaSec: number): AetherstepStepResult {
    const dt = Math.max(0, deltaSec);
    if (this._phase === 'ready') {
      return {
        dx: 0,
        dz: 0,
        active: false,
        progress: 0,
        phaseChanged: false,
        justFinishedDash: false,
      };
    }

    if (this._phase === 'dashing') {
      const prevU = Math.min(1, this._dashElapsed / this.cfg.durationSec);
      const nextElapsed = this._dashElapsed + dt;
      const nextU = Math.min(1, nextElapsed / this.cfg.durationSec);

      const s0 = evalAetherstepProgressCurve(prevU);
      const s1 = evalAetherstepProgressCurve(nextU);
      const stepDist = this.cfg.distanceMeters * (s1 - s0);
      const dx = this._dirX * stepDist;
      const dz = this._dirZ * stepDist;

      this._dashElapsed = nextElapsed;

      if (nextElapsed >= this.cfg.durationSec - 1e-6) {
        const overflow = Math.max(0, nextElapsed - this.cfg.durationSec);
        this._dashElapsed = this.cfg.durationSec;
        this._cooldownRemaining = Math.max(0, this.cfg.cooldownSec - overflow);
        this._phase = this._cooldownRemaining > 0 ? 'cooldown' : 'ready';
        return {
          dx,
          dz,
          active: false,
          progress: 1,
          phaseChanged: true,
          justFinishedDash: true,
        };
      }

      return {
        dx,
        dz,
        active: true,
        progress: nextU,
        phaseChanged: false,
        justFinishedDash: false,
      };
    }

    // phase === 'cooldown'
    this._cooldownRemaining = Math.max(0, this._cooldownRemaining - dt);
    if (this._cooldownRemaining <= 0) {
      this._cooldownRemaining = 0;
      this._phase = 'ready';
      return {
        dx: 0,
        dz: 0,
        active: false,
        progress: 0,
        phaseChanged: true,
        justFinishedDash: false,
      };
    }

    return {
      dx: 0,
      dz: 0,
      active: false,
      progress: 0,
      phaseChanged: false,
      justFinishedDash: false,
    };
  }

  public reset(): void {
    this._phase = 'ready';
    this._dashElapsed = 0;
    this._cooldownRemaining = 0;
  }
}
