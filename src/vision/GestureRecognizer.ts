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

type ReleaseRequirement = 'none' | 'fist_or_point' | 'point' | 'pinch_or_point';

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
    dist2d(lm[tipIdx], lm[mcpIdx]) > palmScale * 0.50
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
    dist2d(lm[tipIdx], lm[mcpIdx]) < palmScale * 0.60
  );
}

function countExtendedFingers(lm: NormalizedLandmark[], palmScale: number): number {
  let extended = 0;
  const fingerTriples: Array<[number, number, number]> = [
    [8, 6, 5],
    [12, 10, 9],
    [16, 14, 13],
    [20, 18, 17],
  ];

  for (const [tip, pip, mcp] of fingerTriples) {
    if (isFingerExtended(lm, tip, pip, mcp, palmScale)) {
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

function isIndexPointPose(lm: NormalizedLandmark[], palmScale: number, pinchRatio: number): boolean {
  if (pinchRatio <= GAME_CONFIG.gestures.pinchRatioExit) return false;
  const indexExt = isFingerExtended(lm, 8, 6, 5, palmScale);
  if (!indexExt) return false;

  const middleCurled = isFingerCurled(lm, 12, 10, 9, palmScale);
  const ringCurled = isFingerCurled(lm, 16, 14, 13, palmScale);
  const pinkyCurled = isFingerCurled(lm, 20, 18, 17, palmScale);
  if (!middleCurled || !ringCurled || !pinkyCurled) return false;

  // Ensure index tip clearly leads curled fingers & separates from thumb
  const indexWrist = dist2d(lm[8], lm[0]);
  const maxOtherWrist = Math.max(
    dist2d(lm[12], lm[0]),
    dist2d(lm[16], lm[0]),
    dist2d(lm[20], lm[0])
  );
  return indexWrist > maxOtherWrist * 1.15;
}

function isClosedFistPose(lm: NormalizedLandmark[], palmScale: number): boolean {
  const indexCurled =
    isFingerCurled(lm, 8, 6, 5, palmScale) && !isFingerExtended(lm, 8, 6, 5, palmScale);
  const middleCurled =
    isFingerCurled(lm, 12, 10, 9, palmScale) && !isFingerExtended(lm, 12, 10, 9, palmScale);
  const ringCurled =
    isFingerCurled(lm, 16, 14, 13, palmScale) && !isFingerExtended(lm, 16, 14, 13, palmScale);
  const pinkyCurled =
    isFingerCurled(lm, 20, 18, 17, palmScale) && !isFingerExtended(lm, 20, 18, 17, palmScale);

  if (!indexCurled || !middleCurled || !ringCurled || !pinkyCurled) {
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

  // Distinguish a deliberate pinch from a closing fist:
  // Either middle/ring/pinky are not all tightly curled against the palm,
  // or thumb+index meet forward of the index knuckle (not tucked into the palm).
  const middleOpen = !isFingerCurled(lm, 12, 10, 9, palmScale) || dist2d(lm[12], lm[9]) > palmScale * 0.74;
  const ringOpen = !isFingerCurled(lm, 16, 14, 13, palmScale) || dist2d(lm[16], lm[13]) > palmScale * 0.74;
  const pinkyOpen = !isFingerCurled(lm, 20, 18, 17, palmScale) || dist2d(lm[20], lm[17]) > palmScale * 0.72;
  const forwardPinch = dist2d(lm[8], lm[5]) > palmScale * 0.56;

  return middleOpen || ringOpen || pinkyOpen || forwardPinch;
}

function isThumbsUpPose(lm: NormalizedLandmark[], palmScale: number): boolean {
  const fingersCurled =
    isFingerCurled(lm, 8, 6, 5, palmScale) &&
    isFingerCurled(lm, 12, 10, 9, palmScale) &&
    isFingerCurled(lm, 16, 14, 13, palmScale) &&
    isFingerCurled(lm, 20, 18, 17, palmScale);
  const thumbUp = lm[4].y < lm[3].y - palmScale * 0.12 && lm[4].y < lm[9].y;
  return fingersCurled && thumbUp;
}

function isThumbsDownPose(lm: NormalizedLandmark[], palmScale: number): boolean {
  const fingersCurled =
    isFingerCurled(lm, 8, 6, 5, palmScale) &&
    isFingerCurled(lm, 12, 10, 9, palmScale) &&
    isFingerCurled(lm, 16, 14, 13, palmScale) &&
    isFingerCurled(lm, 20, 18, 17, palmScale);
  const thumbDown = lm[4].y > lm[3].y + palmScale * 0.12 && lm[4].y > lm[9].y;
  return fingersCurled && thumbDown;
}

export function mapRuneTrackingCoordinate(
  rawX: number,
  rawY: number,
  sensitivity: number,
  mirrorCamera: boolean,
  calibration: RuneTrackingCalibration | null = null
): { x: number; y: number } {
  const mirroredX = mirrorCamera ? 1 - rawX : rawX;
  let x = mirroredX;
  let y = rawY;

  if (calibration) {
    const safeRangeX = Math.max(0.08, calibration.rangeX);
    const safeRangeY = Math.max(0.08, calibration.rangeY);
    x = 0.5 + ((mirroredX - calibration.anchorX) / safeRangeX) * 0.88;
    y = 0.5 + ((rawY - calibration.anchorY) / safeRangeY) * 0.88;
  }

  x = 0.5 + (x - 0.5) * clamp01(sensitivity, 0.5, 2);
  y = 0.5 + (y - 0.5) * clamp01(sensitivity, 0.5, 2);
  return {
    x: clamp01(x, 0.06, 0.94),
    y: clamp01(y, 0.06, 0.94),
  };
}

export class OneEuroFilter {
  private first = true;
  private lastTime = 0;
  private filtered = 0;
  private derivative = 0;

  constructor(
    private minCutoff = 1.2,
    private beta = 0.03,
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
    const derivativeAlpha =
      (2 * Math.PI * this.derivativeCutoff * dt) /
      (1 + 2 * Math.PI * this.derivativeCutoff * dt);
    this.derivative =
      derivativeAlpha * this.derivative +
      (1 - derivativeAlpha) * rawDerivative;

    const cutoff =
      this.minCutoff * (1.45 - smoothness * 0.85) +
      this.beta * smoothness * Math.abs(this.derivative);
    const alpha =
      (2 * Math.PI * cutoff * dt) /
      (1 + 2 * Math.PI * cutoff * dt);
    this.filtered = alpha * this.filtered + (1 - alpha) * value;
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
  private lostGraceMs = 0;
  private thumbUpHoldMs = 0;
  private thumbDownHoldMs = 0;
  private thumbNeutralHoldMs = 0;

  private cooldownUntilMs = -10000;
  private requireReleaseKind: ReleaseRequirement = 'none';
  private lastReason: string | null = 'Ready: show one finger or pinch';

  private smoothedTip: { x: number; y: number } | null = null;
  private pendingOutlierTip: { x: number; y: number } | null = null;
  private filterX = new OneEuroFilter();
  private filterY = new OneEuroFilter();

  public reset(): void {
    this.prevTimestampMs = 0;
    this.mode = 'idle';
    this.indexPoseHoldMs = 0;
    this.pinchHoldMs = 0;
    this.fistPoseHoldMs = 0;
    this.openCancelHoldMs = 0;
    this.lostGraceMs = 0;
    this.thumbUpHoldMs = 0;
    this.thumbDownHoldMs = 0;
    this.thumbNeutralHoldMs = 0;
    this.filterX.reset();
    this.filterY.reset();
    this.thumbUpHoldMs = 0;
    this.thumbDownHoldMs = 0;
    this.thumbNeutralHoldMs = 0;
    this.cooldownUntilMs = -10000;
    this.requireReleaseKind = 'none';
    this.lastReason = 'Ready: show one finger or pinch';
    this.smoothedTip = null;
    this.pendingOutlierTip = null;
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

  private mapTip(
    lm: NormalizedLandmark,
    mirrorCamera: boolean,
    sensitivity: number,
    smoothness: number,
    calibration: RuneTrackingCalibration | null,
    timestampMs: number
  ): { x: number; y: number } {
    const mapped = mapRuneTrackingCoordinate(
      lm.x,
      lm.y,
      sensitivity,
      mirrorCamera,
      calibration
    );
    mapped.x = this.filterX.filter(mapped.x, timestampMs, smoothness);
    mapped.y = this.filterY.filter(mapped.y, timestampMs, smoothness);
    mapped.x = clamp01(mapped.x, 0.06, 0.94);
    mapped.y = clamp01(mapped.y, 0.06, 0.94);
    this.smoothedTip = mapped;
    return { ...mapped };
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
      this.pendingOutlierTip = null;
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
          this.smoothedTip = null;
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
          this.smoothedTip = null;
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
        this.smoothedTip = null;
        this.lostGraceMs = 0;
        if (this.mode === 'cooldown') {
          this.requireReleaseKind = 'none';
          if (timestampMs >= this.cooldownUntilMs) {
            this.mode = 'idle';
            this.lastReason = 'Ready: show one finger or pinch';
          }
        } else {
          this.lastReason = 'No hand in view';
        }
      }

      return {
        gesture: 'none',
        activeSpellMode: this.mode,
        confidence,
        reason: this.lastReason,
        triggerLightning: false,
        cancelLightning: Boolean(typeof cancelLightningLost !== 'undefined' && cancelLightningLost),
        startFireballCharge: false,
        releaseFireball: false,
        cancelFireball,
        shieldActive: false,
        startRuneDraw: false,
        runeDrawPoint: null,
        commitRuneDraw: false,
        cancelRuneDraw,
        indexTip: null,
        handDetected: false,
      };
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
    const tip = this.mapTip(
      landmarks[8],
      mirrorCamera,
      sensitivity,
      smoothness,
      calibration,
      timestampMs
    );

    // -------------------------------------------------------------------------
    // MODE: STORMCALL CHARGING (Thumbs up -> charge, thumbs down -> release)
    // -------------------------------------------------------------------------
    if (this.mode === 'stormcall_charging') {
      this.lostGraceMs = 0;
      this.thumbUpHoldMs = 0;

      if (thumbsDown) {
        this.thumbDownHoldMs += dtMs;
        this.thumbNeutralHoldMs = 0;
        if (this.thumbDownHoldMs >= 120) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + 420;
          this.requireReleaseKind = 'none';
          this.thumbDownHoldMs = 0;
          this.lastReason = 'Thumbs down — stormcall released';
          return {
            gesture: 'thumbs_down',
            activeSpellMode: 'stormcall_release',
            confidence: 1,
            reason: this.lastReason,
            triggerLightning: true,
            startFireballCharge: false,
            releaseFireball: false,
            cancelFireball: false,
            shieldActive: false,
            startRuneDraw: false,
            runeDrawPoint: null,
            commitRuneDraw: false,
            cancelRuneDraw: false,
            indexTip: tip,
            handDetected: true,
          };
        }
        return {
          gesture: 'thumbs_down',
          activeSpellMode: this.mode,
          confidence: clamp01(this.thumbDownHoldMs / 120),
          reason: 'Confirming stormcall release...',
          triggerLightning: false,
          startFireballCharge: false,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: null,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }

      this.thumbDownHoldMs = Math.max(0, this.thumbDownHoldMs - dtMs * 1.5);
      if (!thumbsUp) {
        this.thumbNeutralHoldMs += dtMs;
        if (this.thumbNeutralHoldMs >= 180) {
          this.mode = 'cooldown';
          this.cooldownUntilMs = timestampMs + 260;
          this.requireReleaseKind = 'none';
          this.thumbNeutralHoldMs = 0;
          this.lastReason = 'Neutral pose — stormcall cancelled';
          return {
            gesture: 'none',
            activeSpellMode: 'cooldown',
            confidence: 0.8,
            reason: this.lastReason,
            triggerLightning: false,
            cancelLightning: true,
            startFireballCharge: false,
            releaseFireball: false,
            cancelFireball: false,
            shieldActive: false,
            startRuneDraw: false,
            runeDrawPoint: null,
            commitRuneDraw: false,
            cancelRuneDraw: false,
            indexTip: tip,
            handDetected: true,
          };
        }
      } else {
        this.thumbNeutralHoldMs = 0;
      }

      return {
        gesture: 'thumbs_up',
        activeSpellMode: this.mode,
        confidence: 0.98,
        reason: 'Thumbs up — stormcall charging',
        triggerLightning: false,
        startFireballCharge: false,
        releaseFireball: false,
        cancelFireball: false,
        shieldActive: false,
        startRuneDraw: false,
        runeDrawPoint: null,
        commitRuneDraw: false,
        cancelRuneDraw: false,
        indexTip: tip,
        handDetected: true,
      };
    }

    // -------------------------------------------------------------------------
    // MODE B: RUNE DRAWING (Only index tip draws; Fist commits; Open hand cancels)
    // Suppresses Fireball pinch and swipe/slash completely.
    // -------------------------------------------------------------------------
    if (this.mode === 'rune_drawing') {
      this.pinchHoldMs = 0;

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
          return {
            gesture: 'closed_fist',
            activeSpellMode: this.mode,
            confidence: 1,
            reason: this.lastReason,
            triggerLightning: false,
            startFireballCharge: false,
            releaseFireball: false,
            cancelFireball: false,
            shieldActive: false,
            startRuneDraw: false,
            runeDrawPoint: null,
            commitRuneDraw: true,
            cancelRuneDraw: false,
            indexTip: tip,
            handDetected: true,
          };
        }

        return {
          gesture: 'closed_fist',
          activeSpellMode: this.mode,
          confidence: 0.55 + 0.45 * progress,
          reason: 'Confirming closed fist...',
          triggerLightning: false,
          startFireballCharge: false,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: null,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }

      this.fistPoseHoldMs = Math.max(0, this.fistPoseHoldMs - dtMs * 1.6);

      // Keep drawing across rotated/downward strokes when index remains extended/leading
      const indexStillExtended = isFingerExtended(landmarks, 8, 6, 5, palmScale);
      const indexLeadingCurled =
        extendedFingers <= 2 && dist2d(landmarks[8], landmarks[5]) > palmScale * 0.42;

      if (indexPoint || ((indexStillExtended || indexLeadingCurled) && extendedFingers <= 2)) {
        this.lostGraceMs = 0;
        this.openCancelHoldMs = Math.max(0, this.openCancelHoldMs - dtMs * 2);
        this.lastReason = 'Drawing rune with index finger';
        return {
          gesture: 'index_point',
          activeSpellMode: this.mode,
          confidence: indexPoint ? 0.95 : 0.82,
          reason: this.lastReason,
          triggerLightning: false,
          startFireballCharge: false,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: tip,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }

      // Open hand or transitional non-pointing pose: NEVER accidentally commit; cancel safely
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
        return {
          gesture: isOpen ? 'open_palm' : 'none',
          activeSpellMode: this.mode,
          confidence: isOpen ? 0.9 : 0.35,
          reason: this.lastReason,
          triggerLightning: false,
          startFireballCharge: false,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: null,
          commitRuneDraw: false,
          cancelRuneDraw: true,
          indexTip: tip,
          handDetected: true,
        };
      }

      return {
        gesture: openPalm || extendedFingers >= 3 ? 'open_palm' : 'none',
        activeSpellMode: this.mode,
        confidence: 0.45,
        reason: openPalm || extendedFingers >= 3 ? 'Open hand cancelling...' : 'Holding grace...',
        triggerLightning: false,
        startFireballCharge: false,
        releaseFireball: false,
        cancelFireball: false,
        shieldActive: false,
        startRuneDraw: false,
        runeDrawPoint: null,
        commitRuneDraw: false,
        cancelRuneDraw: false,
        indexTip: tip,
        handDetected: true,
      };
    }

    // -------------------------------------------------------------------------
    // MODE C: FIREBALL CHARGING (Deliberate Pinch -> Release launches Fireball)
    // Rune drawing and swipe are suppressed completely.
    // -------------------------------------------------------------------------
    if (this.mode === 'fireball_charging') {
      this.indexPoseHoldMs = 0;
      this.fistPoseHoldMs = 0;
      this.openCancelHoldMs = 0;
      this.lostGraceMs = 0;

      if (pinchRatio >= exitThreshold) {
        this.mode = 'cooldown';
        this.cooldownUntilMs = timestampMs + 320;
        this.requireReleaseKind = 'pinch_or_point';
        this.pinchHoldMs = 0;
        this.lastReason = 'Pinch released — fireball launched';
        return {
          gesture: openPalm ? 'open_palm' : 'none',
          activeSpellMode: this.mode,
          confidence: 0.92,
          reason: this.lastReason,
          triggerLightning: false,
          startFireballCharge: false,
          releaseFireball: true,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: null,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }

      const pinchStrength = clamp01(1 - pinchRatio / exitThreshold, 0.55, 0.99);
      this.lastReason = 'Charging fireball (release pinch to fire)';
      return {
        gesture: 'pinch',
        activeSpellMode: this.mode,
        confidence: pinchStrength,
        reason: this.lastReason,
        triggerLightning: false,
        startFireballCharge: false,
        releaseFireball: false,
        cancelFireball: false,
        shieldActive: false,
        startRuneDraw: false,
        runeDrawPoint: null,
        commitRuneDraw: false,
        cancelRuneDraw: false,
        indexTip: tip,
        handDetected: true,
      };
    }

    // -------------------------------------------------------------------------
    // MODE D: POST-CAST COOLDOWN / NEUTRAL RELEASE GATE
    // Prevents one physical gesture from firing multiple spells or chaining into pinch/rune.
    // -------------------------------------------------------------------------
    if (this.mode === 'cooldown') {
      this.indexPoseHoldMs = 0;
      this.pinchHoldMs = 0;
      this.fistPoseHoldMs = 0;
      this.openCancelHoldMs = 0;

      let released = true;
      if (this.requireReleaseKind === 'fist_or_point') {
        released = !closedFist && !indexPoint && pinchRatio >= exitThreshold;
      } else if (this.requireReleaseKind === 'point') {
        released = !indexPoint;
      } else if (this.requireReleaseKind === 'pinch_or_point') {
        released = pinchRatio >= exitThreshold && !indexPoint;
      }

      if (released) {
        this.requireReleaseKind = 'none';
      }

      const detectedGesture: GestureType = closedFist
        ? 'closed_fist'
        : thumbsUp
          ? 'thumbs_up'
        : thumbsDown
          ? 'thumbs_down'
        : indexPoint
          ? 'index_point'
          : deliberatePinch
            ? 'pinch'
            : openPalm
              ? 'open_palm'
              : 'none';

      if (this.requireReleaseKind === 'none' && timestampMs >= this.cooldownUntilMs) {
        this.mode = 'idle';
        this.lastReason = 'Ready: show one finger or pinch';
      } else {
        this.lastReason =
          this.requireReleaseKind !== 'none'
            ? 'Relax hand to neutral before next cast'
            : 'Spell cooldown...';
        return {
          gesture: detectedGesture,
          activeSpellMode: 'cooldown',
          confidence: 0.75,
          reason: this.lastReason,
          triggerLightning: false,
          startFireballCharge: false,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: null,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }
    }

    // -------------------------------------------------------------------------
    // MODE A: IDLE (Mutually exclusive Index-Point -> Rune vs Pinch -> Fireball)
    // Swipe/slash attack recognition suppressed so straight movements never fire attacks.
    // -------------------------------------------------------------------------
    if (
      thumbsUp &&
      !indexPoint &&
      !deliberatePinch &&
      this.indexPoseHoldMs <= 20 &&
      this.pinchHoldMs <= 20
    ) {
      this.indexPoseHoldMs = 0;
      this.pinchHoldMs = 0;
      this.thumbUpHoldMs += dtMs;
      const progress = clamp01(this.thumbUpHoldMs / 180);
      if (this.thumbUpHoldMs >= 180) {
        this.mode = 'stormcall_charging';
        this.thumbUpHoldMs = 0;
        this.lastReason = 'Thumbs up — stormcall charging';
        return {
          gesture: 'thumbs_up',
          activeSpellMode: this.mode,
          confidence: 1,
          reason: this.lastReason,
          triggerLightning: true,
          startFireballCharge: false,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: null,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }
      return {
        gesture: 'thumbs_up',
        activeSpellMode: 'idle',
        confidence: 0.45 + 0.55 * progress,
        reason: 'Stabilizing thumbs up...',
        triggerLightning: false,
        startFireballCharge: false,
        releaseFireball: false,
        cancelFireball: false,
        shieldActive: false,
        startRuneDraw: false,
        runeDrawPoint: null,
        commitRuneDraw: false,
        cancelRuneDraw: false,
        indexTip: tip,
        handDetected: true,
      };
    }

    this.thumbUpHoldMs = Math.max(0, this.thumbUpHoldMs - dtMs * 2);

    if (indexPoint && !deliberatePinch && !closedFist && this.pinchHoldMs <= 20) {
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
        return {
          gesture: 'index_point',
          activeSpellMode: this.mode,
          confidence: 0.96,
          reason: this.lastReason,
          triggerLightning: false,
          startFireballCharge: false,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: true,
          runeDrawPoint: tip,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }

      this.lastReason = 'Stabilizing index point...';
      return {
        gesture: 'index_point',
        activeSpellMode: 'idle',
        confidence: 0.45 + 0.5 * progress,
        reason: this.lastReason,
        triggerLightning: false,
        startFireballCharge: false,
        releaseFireball: false,
        cancelFireball: false,
        shieldActive: false,
        startRuneDraw: false,
        runeDrawPoint: null,
        commitRuneDraw: false,
        cancelRuneDraw: false,
        indexTip: tip,
        handDetected: true,
      };
    }

    if (deliberatePinch && !indexPoint && !closedFist && this.indexPoseHoldMs <= 20) {
      this.indexPoseHoldMs = 0;
      this.pinchHoldMs += dtMs;
      const progress = clamp01(this.pinchHoldMs / GAME_CONFIG.gestures.pinchConfirmMs);

      if (this.pinchHoldMs >= GAME_CONFIG.gestures.pinchConfirmMs) {
        this.mode = 'fireball_charging';
        this.pinchHoldMs = 0;
        this.lostGraceMs = 0;
        this.lastReason = 'Pinch held — charging fireball';
        return {
          gesture: 'pinch',
          activeSpellMode: this.mode,
          confidence: 0.94,
          reason: this.lastReason,
          triggerLightning: false,
          startFireballCharge: true,
          releaseFireball: false,
          cancelFireball: false,
          shieldActive: false,
          startRuneDraw: false,
          runeDrawPoint: null,
          commitRuneDraw: false,
          cancelRuneDraw: false,
          indexTip: tip,
          handDetected: true,
        };
      }

      this.lastReason = 'Stabilizing pinch...';
      return {
        gesture: 'pinch',
        activeSpellMode: 'idle',
        confidence: 0.45 + 0.45 * progress,
        reason: this.lastReason,
        triggerLightning: false,
        startFireballCharge: false,
        releaseFireball: false,
        cancelFireball: false,
        shieldActive: false,
        startRuneDraw: false,
        runeDrawPoint: null,
        commitRuneDraw: false,
        cancelRuneDraw: false,
        indexTip: tip,
        handDetected: true,
      };
    }

    this.indexPoseHoldMs = Math.max(0, this.indexPoseHoldMs - dtMs * 2.5);
    this.pinchHoldMs = Math.max(0, this.pinchHoldMs - dtMs * 2.5);

    const idleGesture: GestureType = closedFist
      ? 'closed_fist'
      : thumbsUp
        ? 'thumbs_up'
      : thumbsDown
        ? 'thumbs_down'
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
        : idleGesture === 'open_palm'
          ? 'Open hand idle'
          : 'Ready: show one finger or pinch';

    return {
      gesture: idleGesture,
      activeSpellMode: 'idle',
      confidence: idleGesture === 'none' ? 0.5 : 0.85,
      reason: this.lastReason,
      triggerLightning: false,
      startFireballCharge: false,
      releaseFireball: false,
      cancelFireball: false,
      shieldActive: false,
      startRuneDraw: false,
      runeDrawPoint: null,
      commitRuneDraw: false,
      cancelRuneDraw: false,
      indexTip: tip,
      handDetected: true,
    };
  }
}
