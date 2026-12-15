import { GAME_CONFIG, GestureType } from '../game/GameConfig';
import { NormalizedLandmark } from './HandTracker';

export interface GestureEvents {
  gesture: GestureType;
  triggerLightning: boolean;
  startFireballCharge: boolean;
  releaseFireball: boolean;
  shieldActive: boolean;
}

function dist2d(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function countExtendedFingers(lm: NormalizedLandmark[]): number {
  const wrist = lm[0];
  let extended = 0;

  // Index (8 vs 6), Middle (12 vs 10), Ring (16 vs 14), Pinky (20 vs 18)
  const fingerPairs: Array<[number, number]> = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ];

  for (const [tipIdx, pipIdx] of fingerPairs) {
    const tipDist = dist2d(lm[tipIdx], wrist);
    const pipDist = dist2d(lm[pipIdx], wrist);
    if (tipDist > pipDist * 1.1) {
      extended++;
    }
  }

  // Thumb check: thumb tip (4) away from pinky MCP (17) relative to thumb IP (3)
  const thumbTipDist = dist2d(lm[4], lm[17]);
  const thumbIpDist = dist2d(lm[3], lm[17]);
  if (thumbTipDist > thumbIpDist * 1.08) {
    extended++;
  }

  return extended;
}

export class PlayerGestureRecognizer {
  private prevCenter: { x: number; y: number } | null = null;
  private prevTimestampMs = 0;

  private isPinching = false;
  private lastSwipeMs = -10000;
  private openPalmHoldMs = 0;
  private shieldOn = false;

  public reset(): void {
    this.prevCenter = null;
    this.prevTimestampMs = 0;
    this.isPinching = false;
    this.lastSwipeMs = -10000;
    this.openPalmHoldMs = 0;
    this.shieldOn = false;
  }

  public update(
    landmarks: NormalizedLandmark[] | null,
    visualCenter: { x: number; y: number } | null,
    timestampMs: number,
    sensitivity: number
  ): GestureEvents {
    if (!landmarks || !visualCenter) {
      // Hand disappeared: safely clear state without releasing random spells
      this.prevCenter = null;
      this.isPinching = false;
      this.openPalmHoldMs = 0;
      this.shieldOn = false;
      return {
        gesture: 'none',
        triggerLightning: false,
        startFireballCharge: false,
        releaseFireball: false,
        shieldActive: false,
      };
    }

    const dtSec =
      this.prevTimestampMs > 0 ? Math.max(0.008, Math.min(0.15, (timestampMs - this.prevTimestampMs) / 1000)) : 0.016;
    const dtMs = dtSec * 1000;

    // Velocity calculation in visual normalized screen coords
    let speedX = 0;
    let totalSpeed = 0;
    if (this.prevCenter) {
      const dx = visualCenter.x - this.prevCenter.x;
      const dy = visualCenter.y - this.prevCenter.y;
      speedX = Math.abs(dx) / dtSec;
      totalSpeed = Math.sqrt(dx * dx + dy * dy) / dtSec;
    }

    this.prevCenter = { ...visualCenter };
    this.prevTimestampMs = timestampMs;

    // Scale-invariant palm size (wrist 0 to middle MCP 9)
    const palmScale = Math.max(0.04, dist2d(landmarks[0], landmarks[9]));
    const pinchRatio = dist2d(landmarks[4], landmarks[8]) / palmScale;
    const extendedFingers = countExtendedFingers(landmarks);

    let triggerLightning = false;
    let startFireballCharge = false;
    let releaseFireball = false;
    let gesture: GestureType = 'none';

    // PRIORITY 1: Fast horizontal swipe -> Lightning (with refractory lockout)
    const swipeThreshold = GAME_CONFIG.gestures.swipeVelocityBase / sensitivity;
    const offRefractory = timestampMs - this.lastSwipeMs >= GAME_CONFIG.gestures.swipeRefractoryMs;

    if (!this.isPinching && speedX >= swipeThreshold && offRefractory) {
      this.lastSwipeMs = timestampMs;
      this.openPalmHoldMs = 0;
      this.shieldOn = false;
      triggerLightning = true;
      gesture = 'swipe';
      return {
        gesture,
        triggerLightning,
        startFireballCharge: false,
        releaseFireball: false,
        shieldActive: false,
      };
    }

    // PRIORITY 2: Thumb-index pinch -> Fireball charge & release (with hysteresis)
    const enterThreshold = GAME_CONFIG.gestures.pinchRatioEnter * (0.9 + 0.1 * sensitivity);
    const exitThreshold = GAME_CONFIG.gestures.pinchRatioExit;

    if (!this.isPinching && pinchRatio <= enterThreshold) {
      this.isPinching = true;
      this.openPalmHoldMs = 0;
      this.shieldOn = false;
      startFireballCharge = true;
      gesture = 'pinch';
    } else if (this.isPinching) {
      if (pinchRatio >= exitThreshold) {
        this.isPinching = false;
        releaseFireball = true;
        gesture = 'none';
      } else {
        gesture = 'pinch';
      }
    }

    // PRIORITY 3: Stationary open palm -> Magical Shield (only if not pinching/swiping)
    if (!this.isPinching && !triggerLightning) {
      const isStationaryOpenPalm =
        extendedFingers >= GAME_CONFIG.gestures.openPalmMinExtended &&
        totalSpeed <= GAME_CONFIG.gestures.openPalmMaxSpeed;

      if (isStationaryOpenPalm) {
        this.openPalmHoldMs = Math.min(500, this.openPalmHoldMs + dtMs);
        if (this.openPalmHoldMs >= GAME_CONFIG.spells.shield.activationDelayMs) {
          this.shieldOn = true;
          gesture = 'open_palm';
        }
      } else {
        this.openPalmHoldMs = Math.max(0, this.openPalmHoldMs - dtMs * 2);
        if (this.openPalmHoldMs <= 0) {
          this.shieldOn = false;
        }
      }
    } else {
      this.openPalmHoldMs = 0;
      this.shieldOn = false;
    }

    return {
      gesture,
      triggerLightning,
      startFireballCharge,
      releaseFireball,
      shieldActive: this.shieldOn,
    };
  }
}
