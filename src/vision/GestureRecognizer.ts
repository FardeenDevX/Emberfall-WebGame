import { GAME_CONFIG, GestureType, RuneTrackingCalibration } from '../game/GameConfig';
import { NormalizedLandmark } from './HandTracker';

export type ActiveSpellMode =
  | 'idle'
  | 'rune_drawing'
  | 'fireball_charging'
  | 'stormcall_charging'
  | 'stormcall_release'
  | 'cooldown';

export interface GestureEvents {
  gesture: GestureType;
  activeSpellMode: ActiveSpellMode;
  confidence: number;
  reason: string | null;
  triggerLightning: boolean;
  cancelLightning?: boolean;
  startFireballCharge: boolean;
  releaseFireball: boolean;
  cancelFireball: boolean;
  shieldActive: boolean;
  startRuneDraw: boolean;
  runeDrawPoint: { x: number; y: number } | null;
  commitRuneDraw: boolean;
  cancelRuneDraw: boolean;
  indexTip: { x: number; y: number } | null;
  handDetected: boolean;
}

type ReleaseRequirement =
  | 'none'
  | 'fist_or_point'
  | 'point'
  | 'pinch_or_point'
  | 'thumb_neutral';

const FINGER_TRIPLES: ReadonlyArray<readonly [number, number, number]> = [
  [8, 6, 5],
  [12, 10, 9],
  [16, 14, 13],
  [20, 18, 17],
];

const THUMBS_UP_HOLD_MS = 180;
const THUMBS_DOWN_CONFIRM_MS = 90;
const STORMCALL_ROTATION_GRACE_MS = 1100;
const STORMCALL_OPEN_CANCEL_MS = 200;

function clamp01(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function dist2d(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function isFingerExtended(
  lm: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx: number,
  palmScale: number
): boolean {
  const wrist = lm[0];
  return (
    dist2d(lm[tipIdx], wrist) > dist2d(lm[pipIdx], wrist) * 1.12 &&
    dist2d(lm[tipIdx], lm[mcpIdx]) > palmScale * 0.5
  );
}

function isFingerCurled(
  lm: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx: number,
  palmScale: number
): boolean {
  const wrist = lm[0];
  return (
    dist2d(lm[tipIdx], wrist) < dist2d(lm[pipIdx], wrist) * 1.08 ||
    dist2d(lm[tipIdx], lm[mcpIdx]) < palmScale * 0.6
  );
}

function countExtendedFingers(lm: NormalizedLandmark[], palmScale: number): number {
  let extended = 0;
  for (let i = 0; i < FINGER_TRIPLES.length; i++) {
    const triple = FINGER_TRIPLES[i];
    if (isFingerExtended(lm, triple[0], triple[1], triple[2], palmScale)) {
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

function areFourFingersCurled(lm: NormalizedLandmark[], palmScale: number): boolean {
  for (let i = 0; i < FINGER_TRIPLES.length; i++) {
    const triple = FINGER_TRIPLES[i];
    if (
      !isFingerCurled(lm, triple[0], triple[1], triple[2], palmScale) ||
      isFingerExtended(lm, triple[0], triple[1], triple[2], palmScale)
    ) {
      return false;
    }
  }
  return true;
}

function isIndexPointPose(lm: NormalizedLandmark[], palmScale: number, pinchRatio: number): boolean {
  if (pinchRatio <= GAME_CONFIG.gestures.pinchRatioExit) return false;
  const indexExt = isFingerExtended(lm, 8, 6, 5, palmScale);
  if (!indexExt) return false;

  const middleCurled = isFingerCurled(lm, 12, 10, 9, palmScale);
  const ringCurled = isFingerCurled(lm, 16, 14, 13, palmScale);
  const pinkyCurled = isFingerCurled(lm, 20, 18, 17, palmScale);
  if (!middleCurled || !ringCurled || !pinkyCurled) return false;

  const indexWrist = dist2d(lm[8], lm[0]);
  const maxOtherWrist = Math.max(
    dist2d(lm[12], lm[0]),
    dist2d(lm[16], lm[0]),
    dist2d(lm[20], lm[0])
  );
  return indexWrist > maxOtherWrist * 1.15;
}

function isClosedFistPose(lm: NormalizedLandmark[], palmScale: number): boolean {
  if (!areFourFingersCurled(lm, palmScale)) {
    return false;
  }

  // Verify index & middle tips are folded near palm rather than pinching forward
  return (
    dist2d(lm[8], lm[5]) < palmScale * 0.72 &&
    dist2d(lm[12], lm[9]) < palmScale * 0.72
  );
}

function isDeliberatePinchPose(
  lm: NormalizedLandmark[],
  palmScale: number,
  pinchRatio: number,
  enterThreshold: number,
  closedFist: boolean,
  indexPoint: boolean
): boolean {
  if (closedFist || indexPoint) return false;
  if (pinchRatio > enterThreshold) return false;

  const middleOpen = !isFingerCurled(lm, 12, 10, 9, palmScale) || dist2d(lm[12], lm[9]) > palmScale * 0.74;
  const ringOpen = !isFingerCurled(lm, 16, 14, 13, palmScale) || dist2d(lm[16], lm[13]) > palmScale * 0.74;
  const pinkyOpen = !isFingerCurled(lm, 20, 18, 17, palmScale) || dist2d(lm[20], lm[17]) > palmScale * 0.72;
  const forwardPinch = dist2d(lm[8], lm[5]) > palmScale * 0.56;

  return middleOpen || ringOpen || pinkyOpen || forwardPinch;
}

function isThumbExtendedAwayFromFist(lm: NormalizedLandmark[], palmScale: number): boolean {
  if (!areFourFingersCurled(lm, palmScale)) return false;

  const thumbLen = dist2d(lm[4], lm[2]);
  if (thumbLen <= palmScale * 0.42) return false;

  // Separate deliberate thumbs-up/down from an ordinary closed fist or thumb-index pinch
  if (dist2d(lm[4], lm[5]) <= palmScale * 0.36) return false;
  if (dist2d(lm[4], lm[9]) <= palmScale * 0.38) return false;
  if (dist2d(lm[4], lm[8]) <= palmScale * 0.36) return false;
  return true;
}

function isThumbsUpPose(lm: NormalizedLandmark[], palmScale: number): boolean {
  if (!isThumbExtendedAwayFromFist(lm, palmScale)) return false;
  const dx = lm[4].x - lm[2].x;
  const dy = lm[4].y - lm[2].y;
  const thumbLen = Math.hypot(dx, dy);
  if (thumbLen <= 1e-5) return false;
  return (
    -dy > palmScale * 0.30 &&
    -dy / thumbLen >= 0.52 &&
    lm[4].y < lm[3].y - palmScale * 0.08
  );
}

function isThumbsDownPose(lm: NormalizedLandmark[], palmScale: number): boolean {
  if (!isThumbExtendedAwayFromFist(lm, palmScale)) return false;
  const dx = lm[4].x - lm[2].x;
  const dy = lm[4].y - lm[2].y;
  const thumbLen = Math.hypot(dx, dy);
  if (thumbLen <= 1e-5) return false;
  return (
    dy > palmScale * 0.30 &&
    dy / thumbLen >= 0.52 &&
    lm[4].y > lm[3].y + palmScale * 0.08
  );
}

function mapRuneTrackingCoordinateInto(
  rawX: number,
  rawY: number,
  sensitivity: number,
  mirrorCamera: boolean,
  calibration: RuneTrackingCalibration | null,
  out: { x: number; y: number }
): { x: number; y: number } {
  const mirroredX = mirrorCamera ? 1 - rawX : rawX;
  let x = mirroredX;
  let y = rawY;

  if (calibration) {
    const safeRangeX = Math.max(0.08, calibration.rangeX);
    const safeRangeY = Math.max(0.08, calibration.rangeY);
    const anchorX =
      calibration.mirrored !== undefined && calibration.mirrored !== mirrorCamera
        ? 1 - calibration.anchorX
        : calibration.anchorX;
    x = 0.5 + ((mirroredX - anchorX) / safeRangeX) * 0.88;
    y = 0.5 + ((rawY - calibration.anchorY) / safeRangeY) * 0.88;
  }

  const sens = clamp01(sensitivity, 0.5, 2.0);
  x = 0.5 + (x - 0.5) * sens;
  y = 0.5 + (y - 0.5) * sens;
  out.x = clamp01(x, 0.06, 0.94);
  out.y = clamp01(y, 0.06, 0.94);
  return out;
}

export function mapRuneTrackingCoordinate(
  rawX: number,
  rawY: number,
  sensitivity: number,
  mirrorCamera: boolean,
  calibration: RuneTrackingCalibration | null = null
): { x: number; y: number } {
  return mapRuneTrackingCoordinateInto(rawX, rawY, sensitivity, mirrorCamera, calibration, {
    x: 0.5,
    y: 0.5,
  });
}

export class OneEuroFilter {
  private first = true;
  private lastTime = 0;
  private filtered = 0;
  private derivative = 0;

  constructor(
    private minCutoff = 1.35,
    private beta = 4.8,
    private derivativeCutoff = 1.0
  ) {}

  public reset(): void {
    this.first = true;
    this.lastTime = 0;
    this.filtered = 0;
    this.derivative = 0;
  }

  public filter(value: number, timestampMs: number, smoothness = 0.55): number {
    if (this.first) {
      this.first = false;
      this.lastTime = timestampMs;
      this.filtered = value;
      this.derivative = 0;
      return value;
    }

    const dt = clamp01((timestampMs - this.lastTime) / 1000, 0.001, 0.1);
    this.lastTime = timestampMs;
    const rawDerivative = (value - this.filtered) / dt;
    const derivativeTau = 2 * Math.PI * this.derivativeCutoff * dt;
    const derivativeAlpha = derivativeTau / (1 + derivativeTau);
    this.derivative =
      derivativeAlpha * rawDerivative +
      (1 - derivativeAlpha) * this.derivative;

    const s = clamp01(smoothness, 0, 1);
    if (s <= 0.001) {
      this.filtered = value;
      return value;
    }

    // Standard Casiez One Euro Filter: alpha * value + (1 - alpha) * prevFiltered
    // Low smoothness boosts minCutoff; high speed boosts cutoff via beta * |dValue/dt|
    const minCutoffEffective = this.minCutoff * (0.85 + Math.pow(1 - s, 1.6) * 7.8);
    const speedScale = 1.25 - 0.55 * s;
    const cutoff = minCutoffEffective + this.beta * speedScale * Math.abs(this.derivative);
    const tau = 2 * Math.PI * cutoff * dt;
    const alpha = tau / (1 + tau);
    this.filtered = alpha * value + (1 - alpha) * this.filtered;
    return this.filtered;
  }
}

export class PlayerGestureRecognizer {
  private prevTimestampMs = 0;

  private mode: ActiveSpellMode = 'idle';
  private indexPoseHoldMs = 0;
  private pinchHoldMs = 0;
  private fistPoseHoldMs = 0;
  private openCancelHoldMs = 0;
  private stormOpenCancelHoldMs = 0;
  private lostGraceMs = 0;
  private thumbUpHoldMs = 0;
  private thumbDownHoldMs = 0;
  private thumbNeutralHoldMs = 0;

  private cooldownUntilMs = -10000;
  private requireReleaseKind: ReleaseRequirement = 'none';
  private lastReason: string | null = 'Ready: show one finger, pinch, or thumbs up';

  private filterX = new OneEuroFilter();
  private filterY = new OneEuroFilter();
  private tipScratch = { x: 0.5, y: 0.5 };

  public reset(): void {
    this.prevTimestampMs = 0;
    this.mode = 'idle';
    this.indexPoseHoldMs = 0;
    this.pinchHoldMs = 0;
    this.fistPoseHoldMs = 0;
    this.openCancelHoldMs = 0;
    this.stormOpenCancelHoldMs = 0;
    this.lostGraceMs = 0;
    this.thumbUpHoldMs = 0;
    this.thumbDownHoldMs = 0;
    this.thumbNeutralHoldMs = 0;
    this.cooldownUntilMs = -10000;
    this.requireReleaseKind = 'none';
    this.lastReason = 'Ready: show one finger, pinch, or thumbs up';
    this.filterX.reset();
    this.filterY.reset();
  }

  public syncExternalRuneEnd(): void {
    if (this.mode === 'rune_drawing') {
      this.mode = 'cooldown';
      this.cooldownUntilMs = this.prevTimestampMs + GAME_CONFIG.spells.arcaneRune.postCastCooldownMs;
      this.requireReleaseKind = 'point';
      this.lastReason = 'Rune ended externally';
    }
    this.indexPoseHoldMs = 0;
    this.fistPoseHoldMs = 0;
    this.openCancelHoldMs = 0;
    this.lostGraceMs = 0;
  }

  public syncExternalStormcallEnd(
    cooldownMs: number = GAME_CONFIG.spells.lightning.cooldownMs,
    requireNeutral = true
  ): void {
    if (this.mode === 'stormcall_charging') {
      this.mode = cooldownMs > 0 || requireNeutral ? 'cooldown' : 'idle';
      this.cooldownUntilMs = Math.max(this.cooldownUntilMs, this.prevTimestampMs + cooldownMs);
      this.requireReleaseKind = requireNeutral ? 'thumb_neutral' : 'none';
      this.lastReason = 'Stormcall ended';
    }
    this.thumbUpHoldMs = 0;
    this.thumbDownHoldMs = 0;
    this.thumbNeutralHoldMs = 0;
    this.stormOpenCancelHoldMs = 0;
    this.lostGraceMs = 0;
  }

  public syncExternalSpellCooldown(cooldownMs: number): void {
    if (cooldownMs <= 0) return;
    const until = this.prevTimestampMs + cooldownMs;
    if (until > this.cooldownUntilMs) {
      this.cooldownUntilMs = until;
    }
    if (this.mode === 'idle') {
      this.mode = 'cooldown';
      this.requireReleaseKind = 'none';
    }
    this.thumbUpHoldMs = 0;
    this.pinchHoldMs = 0;
    this.indexPoseHoldMs = 0;
  }

  private emit(
    gesture: GestureType,
    activeSpellMode: ActiveSpellMode,
    confidence: number,
    reason: string | null,
    handDetected: boolean,
    indexTip: { x: number; y: number } | null
  ): GestureEvents {
    return {
      gesture,
      activeSpellMode,
      confidence,
      reason,
      triggerLightning: false,
      cancelLightning: false,
      startFireballCharge: false,
      releaseFireball: false,
      cancelFireball: false,
      shieldActive: false,
      startRuneDraw: false,
      runeDrawPoint: null,
      commitRuneDraw: false,
      cancelRuneDraw: false,
      indexTip: indexTip ? { x: indexTip.x, y: indexTip.y } : null,
      handDetected,
    };
  }

  private mapTipInPlace(
    lm: NormalizedLandmark,
    mirrorCamera: boolean,
    sensitivity: number,
    smoothness: number,
    calibration: RuneTrackingCalibration | null,
    timestampMs: number
  ): { x: number; y: number } {
    mapRuneTrackingCoordinateInto(
      lm.x,
      lm.y,
      sensitivity,
      mirrorCamera,
      calibration,
      this.tipScratch
    );
    this.tipScratch.x = clamp01(
      this.filterX.filter(this.tipScratch.x, timestampMs, smoothness),
      0.06,
      0.94
    );
    this.tipScratch.y = clamp01(
      this.filterY.filter(this.tipScratch.y, timestampMs, smoothness),
      0.06,
      0.94
    );
    return this.tipScratch;
  }

  public update(
    landmarks: NormalizedLandmark[] | null,
    visualCenter: { x: number; y: number } | null,
    timestampMs: number,
    sensitivity: number,
    mirrorCamera = true,
    smoothness = 0.55,
    calibration: RuneTrackingCalibration | null = null
  ): GestureEvents {
    const dtSec =
      this.prevTimestampMs > 0
        ? Math.max(0.008, Math.min(0.15, (timestampMs - this.prevTimestampMs) / 1000))
        : 0.016;
    const dtMs = dtSec * 1000;
    this.prevTimestampMs = timestampMs;

    // 1. No hand detected in current frame
    if (!landmarks || !visualCenter) {
      this.indexPoseHoldMs = 0;
      this.pinchHoldMs = 0;
      this.fistPoseHoldMs = 0;
      this.openCancelHoldMs = 0;
      this.stormOpenCancelHoldMs = 0;
      this.thumbUpHoldMs = 0;
      this.thumbDownHoldMs = 0;
      this.thumbNeutralHoldMs = 0;
      this.filterX.reset();
      this.filterY.reset();

      let cancelRuneDraw = false;
      let cancelFireball = false;
      let cancelLightningLost = false;
      let confidence = 0;

      if (this.mode === 'rune_drawing') {
        this.lostGraceMs += dtMs;
        confidence = clamp01(1 - this.lostGraceMs / GAME_CONFIG.spells.arcaneRune.lostGraceMs);
        if (this.lostGraceMs >= GAME_CONFIG.spells.arcaneRune.lostGraceMs) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + 280;
          this.requireReleaseKind = 'none';
          this.lostGraceMs = 0;
          this.lastReason = 'Tracking lost — rune cancelled';
          cancelRuneDraw = true;
        }
      } else if (this.mode === 'fireball_charging') {
        this.lostGraceMs += dtMs;
        confidence = clamp01(1 - this.lostGraceMs / GAME_CONFIG.spells.arcaneRune.lostGraceMs);
        if (this.lostGraceMs >= GAME_CONFIG.spells.arcaneRune.lostGraceMs) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + 260;
          this.requireReleaseKind = 'none';
          this.lostGraceMs = 0;
          this.lastReason = 'Tracking lost — fireball cancelled';
          cancelFireball = true;
        }
      } else if (this.mode === 'stormcall_charging') {
        this.lostGraceMs += dtMs;
        confidence = clamp01(1 - this.lostGraceMs / GAME_CONFIG.spells.arcaneRune.lostGraceMs);
        if (this.lostGraceMs >= GAME_CONFIG.spells.arcaneRune.lostGraceMs) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + 280;
          this.requireReleaseKind = 'none';
          this.lostGraceMs = 0;
          this.lastReason = 'Tracking lost — stormcall cancelled';
          cancelLightningLost = true;
        }
      } else {
        this.lostGraceMs = 0;
        if (this.mode === 'cooldown') {
          this.requireReleaseKind = 'none';
          if (timestampMs >= this.cooldownUntilMs) {
            this.mode = 'idle';
            this.lastReason = 'Ready: show one finger, pinch, or thumbs up';
          }
        } else {
          this.lastReason = 'No hand in view';
        }
      }

      const ev = this.emit('none', this.mode, confidence, this.lastReason, false, null);
      ev.cancelRuneDraw = cancelRuneDraw;
      ev.cancelFireball = cancelFireball;
      ev.cancelLightning = cancelLightningLost;
      return ev;
    }

    // 2. Compute scale-invariant hand kinematics
    const palmScale = Math.max(0.04, dist2d(landmarks[0], landmarks[9]));
    const pinchRatio = dist2d(landmarks[4], landmarks[8]) / palmScale;
    const enterThreshold = GAME_CONFIG.gestures.pinchRatioEnter * (0.9 + 0.1 * sensitivity);
    const exitThreshold = GAME_CONFIG.gestures.pinchRatioExit;

    const extendedFingers = countExtendedFingers(landmarks, palmScale);
    const indexPoint = isIndexPointPose(landmarks, palmScale, pinchRatio);
    const closedFist = isClosedFistPose(landmarks, palmScale);
    const deliberatePinch = isDeliberatePinchPose(
      landmarks,
      palmScale,
      pinchRatio,
      enterThreshold,
      closedFist,
      indexPoint
    );
    const openPalm =
      !closedFist &&
      !indexPoint &&
      extendedFingers >= GAME_CONFIG.gestures.openPalmMinExtended;
    const thumbsUp = isThumbsUpPose(landmarks, palmScale);
    const thumbsDown = isThumbsDownPose(landmarks, palmScale);
    const tip = this.mapTipInPlace(
      landmarks[8],
      mirrorCamera,
      sensitivity,
      smoothness,
      calibration,
      timestampMs
    );

    // -------------------------------------------------------------------------
    // MODE: STORMCALL CHARGING (Thumbs up -> hold -> thumbs down fist -> release once)
    // Allows natural wrist rotation through sideways thumb without premature drop;
    // Open palm cancels intentionally. Never triggers Rune or Fireball.
    // -------------------------------------------------------------------------
    if (this.mode === 'stormcall_charging') {
      this.lostGraceMs = 0;
      this.thumbUpHoldMs = 0;

      if (thumbsDown) {
        this.thumbDownHoldMs += dtMs;
        this.thumbNeutralHoldMs = 0;
        this.stormOpenCancelHoldMs = 0;
        if (this.thumbDownHoldMs >= THUMBS_DOWN_CONFIRM_MS) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + GAME_CONFIG.spells.lightning.cooldownMs;
          this.requireReleaseKind = 'thumb_neutral';
          this.thumbDownHoldMs = 0;
          this.lastReason = 'Thumbs down fist — stormcall released';
          const ev = this.emit(
            'thumbs_down',
            'stormcall_release',
            1,
            this.lastReason,
            true,
            tip
          );
          ev.triggerLightning = true;
          return ev;
        }
        return this.emit(
          'thumbs_down',
          this.mode,
          clamp01(this.thumbDownHoldMs / THUMBS_DOWN_CONFIRM_MS),
          'Confirming stormcall release...',
          true,
          tip
        );
      }

      this.thumbDownHoldMs = Math.max(0, this.thumbDownHoldMs - dtMs * 1.5);

      if (openPalm || extendedFingers >= 4) {
        this.stormOpenCancelHoldMs += dtMs;
        if (this.stormOpenCancelHoldMs >= STORMCALL_OPEN_CANCEL_MS) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + 260;
          this.requireReleaseKind = 'thumb_neutral';
          this.stormOpenCancelHoldMs = 0;
          this.thumbNeutralHoldMs = 0;
          this.lastReason = 'Open hand — stormcall cancelled';
          const ev = this.emit('open_palm', 'cooldown', 0.9, this.lastReason, true, tip);
          ev.cancelLightning = true;
          return ev;
        }
      } else {
        this.stormOpenCancelHoldMs = Math.max(0, this.stormOpenCancelHoldMs - dtMs * 1.5);
      }

      if (!thumbsUp) {
        this.thumbNeutralHoldMs += dtMs;
        if (this.thumbNeutralHoldMs >= STORMCALL_ROTATION_GRACE_MS) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + 260;
          this.requireReleaseKind = 'none';
          this.thumbNeutralHoldMs = 0;
          this.stormOpenCancelHoldMs = 0;
          this.lastReason = 'Neutral pose — stormcall cancelled';
          const ev = this.emit('none', 'cooldown', 0.8, this.lastReason, true, tip);
          ev.cancelLightning = true;
          return ev;
        }
      } else {
        this.thumbNeutralHoldMs = 0;
      }

      return this.emit(
        thumbsUp ? 'thumbs_up' : closedFist ? 'closed_fist' : 'none',
        this.mode,
        thumbsUp ? 0.98 : 0.78,
        'Thumbs up — charging Stormcall (thumbs down fist to strike)',
        true,
        tip
      );
    }

    // -------------------------------------------------------------------------
    // MODE B: RUNE DRAWING (Only index tip draws; Fist commits; Open hand cancels)
    // Suppresses Fireball pinch and Stormcall completely.
    // -------------------------------------------------------------------------
    if (this.mode === 'rune_drawing') {
      this.pinchHoldMs = 0;
      this.thumbUpHoldMs = 0;
      this.thumbDownHoldMs = 0;

      if (closedFist) {
        this.fistPoseHoldMs += dtMs;
        this.openCancelHoldMs = 0;
        this.lostGraceMs = 0;
        const progress = clamp01(this.fistPoseHoldMs / GAME_CONFIG.spells.arcaneRune.fistConfirmMs);

        if (this.fistPoseHoldMs >= GAME_CONFIG.spells.arcaneRune.fistConfirmMs) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + GAME_CONFIG.spells.arcaneRune.postCastCooldownMs;
          this.requireReleaseKind = 'fist_or_point';
          this.fistPoseHoldMs = 0;
          this.indexPoseHoldMs = 0;
          this.openCancelHoldMs = 0;
          this.lostGraceMs = 0;
          this.lastReason = 'Closed fist — rune committed';
          const ev = this.emit('closed_fist', this.mode, 1, this.lastReason, true, tip);
          ev.commitRuneDraw = true;
          return ev;
        }

        return this.emit(
          'closed_fist',
          this.mode,
          0.55 + 0.45 * progress,
          'Confirming closed fist...',
          true,
          tip
        );
      }

      this.fistPoseHoldMs = Math.max(0, this.fistPoseHoldMs - dtMs * 1.6);

      const indexStillExtended = isFingerExtended(landmarks, 8, 6, 5, palmScale);
      const indexLeadingCurled =
        extendedFingers <= 2 && dist2d(landmarks[8], landmarks[5]) > palmScale * 0.42;

      if (indexPoint || ((indexStillExtended || indexLeadingCurled) && extendedFingers <= 2)) {
        this.lostGraceMs = 0;
        this.openCancelHoldMs = Math.max(0, this.openCancelHoldMs - dtMs * 2);
        this.lastReason = 'Drawing rune with index finger';
        const ev = this.emit(
          'index_point',
          this.mode,
          indexPoint ? 0.95 : 0.82,
          this.lastReason,
          true,
          tip
        );
        ev.runeDrawPoint = { x: tip.x, y: tip.y };
        return ev;
      }

      if (openPalm || extendedFingers >= 3) {
        this.openCancelHoldMs += dtMs;
      } else {
        this.openCancelHoldMs = Math.max(0, this.openCancelHoldMs - dtMs);
      }
      this.lostGraceMs += dtMs;

      if (
        this.openCancelHoldMs >= GAME_CONFIG.spells.arcaneRune.openCancelMs ||
        this.lostGraceMs >= GAME_CONFIG.spells.arcaneRune.lostGraceMs
      ) {
        const isOpen = openPalm || extendedFingers >= 3;
        this.mode = 'cooldown';
        this.cooldownUntilMs = timestampMs + GAME_CONFIG.spells.arcaneRune.postCastCooldownMs;
        this.requireReleaseKind = 'point';
        this.openCancelHoldMs = 0;
        this.lostGraceMs = 0;
        this.indexPoseHoldMs = 0;
        this.lastReason = isOpen
          ? 'Open hand — rune cancelled'
          : 'Point pose lost — rune cancelled';
        const ev = this.emit(
          isOpen ? 'open_palm' : 'none',
          this.mode,
          isOpen ? 0.9 : 0.35,
          this.lastReason,
          true,
          tip
        );
        ev.cancelRuneDraw = true;
        return ev;
      }

      return this.emit(
        openPalm || extendedFingers >= 3 ? 'open_palm' : 'none',
        this.mode,
        0.45,
        openPalm || extendedFingers >= 3 ? 'Open hand cancelling...' : 'Holding grace...',
        true,
        tip
      );
    }

    // -------------------------------------------------------------------------
    // MODE C: FIREBALL CHARGING (Deliberate Pinch -> Release launches Fireball)
    // Rune drawing and Stormcall are suppressed completely.
    // -------------------------------------------------------------------------
    if (this.mode === 'fireball_charging') {
      this.indexPoseHoldMs = 0;
      this.fistPoseHoldMs = 0;
      this.openCancelHoldMs = 0;
      this.lostGraceMs = 0;
      this.thumbUpHoldMs = 0;
      this.thumbDownHoldMs = 0;

      if (pinchRatio >= exitThreshold) {
        this.mode = 'cooldown';
        this.cooldownUntilMs = timestampMs + GAME_CONFIG.spells.fireball.cooldownMs * 0.76;
        this.requireReleaseKind = 'pinch_or_point';
        this.pinchHoldMs = 0;
        this.lastReason = 'Pinch released — fireball launched';
        const ev = this.emit(
          openPalm ? 'open_palm' : 'none',
          this.mode,
          0.92,
          this.lastReason,
          true,
          tip
        );
        ev.releaseFireball = true;
        return ev;
      }

      const pinchStrength = clamp01(1 - pinchRatio / exitThreshold, 0.55, 0.99);
      this.lastReason = 'Charging fireball (release pinch to fire)';
      return this.emit('pinch', this.mode, pinchStrength, this.lastReason, true, tip);
    }

    // -------------------------------------------------------------------------
    // MODE D: POST-CAST COOLDOWN / NEUTRAL RELEASE GATE
    // Prevents one physical gesture from firing multiple spells or chaining spells.
    // -------------------------------------------------------------------------
    if (this.mode === 'cooldown') {
      this.indexPoseHoldMs = 0;
      this.pinchHoldMs = 0;
      this.fistPoseHoldMs = 0;
      this.openCancelHoldMs = 0;
      this.thumbUpHoldMs = 0;
      this.thumbDownHoldMs = 0;
      this.thumbNeutralHoldMs = 0;
      this.stormOpenCancelHoldMs = 0;

      let released = true;
      if (this.requireReleaseKind === 'fist_or_point') {
        released = !closedFist && !indexPoint && pinchRatio >= exitThreshold;
      } else if (this.requireReleaseKind === 'point') {
        released = !indexPoint;
      } else if (this.requireReleaseKind === 'pinch_or_point') {
        released = pinchRatio >= exitThreshold && !indexPoint;
      } else if (this.requireReleaseKind === 'thumb_neutral') {
        released =
          !thumbsUp &&
          !thumbsDown &&
          !closedFist &&
          !indexPoint &&
          pinchRatio >= exitThreshold;
      }

      if (released) {
        this.requireReleaseKind = 'none';
      }

      const detectedGesture: GestureType = thumbsUp
        ? 'thumbs_up'
        : thumbsDown
          ? 'thumbs_down'
          : closedFist
            ? 'closed_fist'
            : indexPoint
              ? 'index_point'
              : deliberatePinch
                ? 'pinch'
                : openPalm
                  ? 'open_palm'
                  : 'none';

      if (this.requireReleaseKind === 'none' && timestampMs >= this.cooldownUntilMs) {
        this.mode = 'idle';
        this.lastReason = 'Ready: show one finger, pinch, or thumbs up';
      } else {
        this.lastReason =
          this.requireReleaseKind !== 'none'
            ? 'Relax hand to neutral before next cast'
            : 'Spell cooldown...';
        return this.emit(detectedGesture, 'cooldown', 0.75, this.lastReason, true, tip);
      }
    }

    // -------------------------------------------------------------------------
    // MODE A: IDLE (Mutually exclusive ThumbsUp -> Stormcall vs Index -> Rune vs Pinch -> Fireball)
    // Closed fist and Thumbs Down do nothing in idle.
    // -------------------------------------------------------------------------
    if (
      thumbsUp &&
      !indexPoint &&
      !deliberatePinch &&
      !openPalm &&
      this.indexPoseHoldMs <= 20 &&
      this.pinchHoldMs <= 20
    ) {
      this.indexPoseHoldMs = 0;
      this.pinchHoldMs = 0;
      this.thumbUpHoldMs += dtMs;
      const progress = clamp01(this.thumbUpHoldMs / THUMBS_UP_HOLD_MS);
      if (this.thumbUpHoldMs >= THUMBS_UP_HOLD_MS) {
        this.mode = 'stormcall_charging';
        this.thumbUpHoldMs = 0;
        this.thumbDownHoldMs = 0;
        this.thumbNeutralHoldMs = 0;
        this.stormOpenCancelHoldMs = 0;
        this.lastReason = 'Thumbs up — stormcall charging';
        const ev = this.emit('thumbs_up', this.mode, 1, this.lastReason, true, tip);
        ev.triggerLightning = true;
        return ev;
      }
      return this.emit(
        'thumbs_up',
        'idle',
        0.45 + 0.55 * progress,
        'Stabilizing thumbs up...',
        true,
        tip
      );
    }

    this.thumbUpHoldMs = Math.max(0, this.thumbUpHoldMs - dtMs * 2);

    if (indexPoint && !deliberatePinch && !closedFist && !thumbsUp && this.pinchHoldMs <= 20) {
      this.pinchHoldMs = 0;
      this.indexPoseHoldMs += dtMs;
      const progress = clamp01(this.indexPoseHoldMs / GAME_CONFIG.spells.arcaneRune.poseHoldMs);

      if (this.indexPoseHoldMs >= GAME_CONFIG.spells.arcaneRune.poseHoldMs) {
        this.mode = 'rune_drawing';
        this.indexPoseHoldMs = 0;
        this.fistPoseHoldMs = 0;
        this.openCancelHoldMs = 0;
        this.lostGraceMs = 0;
        this.lastReason = 'Index point held — drawing rune';
        const ev = this.emit('index_point', this.mode, 0.96, this.lastReason, true, tip);
        ev.startRuneDraw = true;
        ev.runeDrawPoint = { x: tip.x, y: tip.y };
        return ev;
      }

      this.lastReason = 'Stabilizing index point...';
      return this.emit('index_point', 'idle', 0.45 + 0.5 * progress, this.lastReason, true, tip);
    }

    if (deliberatePinch && !indexPoint && !closedFist && !thumbsUp && this.indexPoseHoldMs <= 20) {
      this.indexPoseHoldMs = 0;
      this.pinchHoldMs += dtMs;
      const progress = clamp01(this.pinchHoldMs / GAME_CONFIG.gestures.pinchConfirmMs);

      if (this.pinchHoldMs >= GAME_CONFIG.gestures.pinchConfirmMs) {
        this.mode = 'fireball_charging';
        this.pinchHoldMs = 0;
        this.lostGraceMs = 0;
        this.lastReason = 'Pinch held — charging fireball';
        const ev = this.emit('pinch', this.mode, 0.94, this.lastReason, true, tip);
        ev.startFireballCharge = true;
        return ev;
      }

      this.lastReason = 'Stabilizing pinch...';
      return this.emit('pinch', 'idle', 0.45 + 0.45 * progress, this.lastReason, true, tip);
    }

    this.indexPoseHoldMs = Math.max(0, this.indexPoseHoldMs - dtMs * 2.5);
    this.pinchHoldMs = Math.max(0, this.pinchHoldMs - dtMs * 2.5);

    const idleGesture: GestureType = thumbsUp
      ? 'thumbs_up'
      : thumbsDown
        ? 'thumbs_down'
        : closedFist
          ? 'closed_fist'
          : openPalm
            ? 'open_palm'
            : indexPoint
              ? 'index_point'
              : deliberatePinch
                ? 'pinch'
                : 'none';

    this.lastReason =
      idleGesture === 'closed_fist'
        ? 'Closed fist idle (ignored until drawing)'
        : idleGesture === 'thumbs_down'
          ? 'Thumbs down idle (charge with thumbs up first)'
          : idleGesture === 'open_palm'
            ? 'Open hand idle'
            : 'Ready: show one finger, pinch, or thumbs up';

    return this.emit(
      idleGesture,
      'idle',
      idleGesture === 'none' ? 0.5 : 0.85,
      this.lastReason,
      true,
      tip
    );
  }
}
