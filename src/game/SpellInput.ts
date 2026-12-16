export type SpellInputSource = 'keyboard' | 'webcam';

export interface SpellInputCallbacks {
  onFireballChargeStart: (source: SpellInputSource) => void;
  onFireballRelease: (source: SpellInputSource) => void;
  onFireballCancel?: (source: SpellInputSource) => void;
  onLightningChargeStart?: () => void;
  onLightningRelease?: () => void;
  onLightningCancel?: () => void;
  onRuneDrawStart?: (source: SpellInputSource) => void;
  onRuneDrawPoint?: (normX: number, normY: number, source: SpellInputSource) => void;
  onRuneDrawCommit?: (source: SpellInputSource) => void;
  onRuneDrawCancel?: () => void;
}

/**
 * Modular spell-input adapter unifying keyboard fallback (1 = Fireball, 2 = Stormcall, R = Arcane Rune)
 * and MediaPipe webcam gestures behind strictly mutually exclusive spell triggers.
 */
export class SpellInputController {
  private callbacks: SpellInputCallbacks;
  private fireballHeldByKeyboard = false;
  private fireballHeldByWebcam = false;
  private lightningHeldByKeyboard = false;
  private runeHeldByKeyboard = false;
  private runeHeldByWebcam = false;
  private enabled = false;

  constructor(callbacks: SpellInputCallbacks) {
    this.callbacks = callbacks;
  }

  public get isFireballHeld(): boolean {
    return this.fireballHeldByKeyboard || this.fireballHeldByWebcam;
  }

  public get isFireballWebcamActive(): boolean {
    return this.fireballHeldByWebcam;
  }

  public get isLightningHeld(): boolean {
    return this.lightningHeldByKeyboard;
  }

  public get isRuneHeld(): boolean {
    return this.runeHeldByKeyboard || this.runeHeldByWebcam;
  }

  public get isRuneKeyboardActive(): boolean {
    return this.runeHeldByKeyboard;
  }

  public get isRuneWebcamActive(): boolean {
    return this.runeHeldByWebcam;
  }

  public setEnabled(active: boolean): void {
    if (this.enabled === active) return;
    this.enabled = active;
    if (!active) {
      this.resetAll();
    }
  }

  public handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;

    if (e.code === 'Escape') {
      if (this.runeHeldByKeyboard) {
        this.runeHeldByKeyboard = false;
        this.callbacks.onRuneDrawCancel?.();
        return;
      }
      if (this.lightningHeldByKeyboard) {
        this.cancelLightningCharge();
        return;
      }
    }

    if (e.repeat) return;

    if (e.code === 'Digit1' || e.code === 'Numpad1') {
      if (!this.isFireballHeld && !this.isRuneHeld && !this.isLightningHeld) {
        this.fireballHeldByKeyboard = true;
        this.callbacks.onFireballChargeStart('keyboard');
      }
    } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
      if (!this.isFireballHeld && !this.isRuneHeld && !this.isLightningHeld) {
        this.lightningHeldByKeyboard = true;
        this.callbacks.onLightningChargeStart?.();
      }
    } else if (e.code === 'KeyR') {
      if (!this.isRuneHeld && !this.isFireballHeld && !this.isLightningHeld) {
        this.runeHeldByKeyboard = true;
        this.callbacks.onRuneDrawStart?.('keyboard');
      }
    }
  };

  public handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Digit1' || e.code === 'Numpad1') {
      if (this.fireballHeldByKeyboard) {
        this.fireballHeldByKeyboard = false;
        if (this.enabled) {
          this.callbacks.onFireballRelease('keyboard');
        }
      }
    } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
      if (this.lightningHeldByKeyboard) {
        this.lightningHeldByKeyboard = false;
        if (this.enabled) {
          this.callbacks.onLightningRelease?.();
        } else {
          this.callbacks.onLightningCancel?.();
        }
      }
    } else if (e.code === 'KeyR') {
      if (this.runeHeldByKeyboard) {
        this.runeHeldByKeyboard = false;
        if (this.enabled) {
          this.callbacks.onRuneDrawCommit?.('keyboard');
        }
      }
    }
  };

  public feedMouseRunePoint(normX: number, normY: number): void {
    if (!this.enabled || !this.runeHeldByKeyboard) return;
    this.callbacks.onRuneDrawPoint?.(normX, normY, 'keyboard');
  }

  public cancelRuneDraw(): void {
    if (!this.runeHeldByKeyboard && !this.runeHeldByWebcam) return;
    this.runeHeldByKeyboard = false;
    this.runeHeldByWebcam = false;
    this.callbacks.onRuneDrawCancel?.();
  }

  private cancelLightningCharge(): void {
    if (!this.lightningHeldByKeyboard) return;
    this.lightningHeldByKeyboard = false;
    this.callbacks.onLightningCancel?.();
  }

  /**
   * External trigger hook for MediaPipe pinch start/release.
   * Mutually exclusive with active Rune drawing.
   */
  public triggerWebcamFireballPinch(isPinching: boolean): void {
    if (!this.enabled) return;
    if (isPinching) {
      if (!this.isFireballHeld && !this.isRuneHeld && !this.isLightningHeld) {
        this.fireballHeldByWebcam = true;
        this.callbacks.onFireballChargeStart('webcam');
      }
    } else if (this.fireballHeldByWebcam) {
      this.fireballHeldByWebcam = false;
      this.callbacks.onFireballRelease('webcam');
    }
  }

  public triggerWebcamFireballCancel(): void {
    if (!this.fireballHeldByWebcam) return;
    this.fireballHeldByWebcam = false;
    this.callbacks.onFireballCancel?.('webcam');
  }

  public triggerWebcamRuneStart(): void {
    if (!this.enabled || this.isRuneHeld || this.isFireballHeld || this.isLightningHeld) return;
    this.runeHeldByWebcam = true;
    this.callbacks.onRuneDrawStart?.('webcam');
  }

  public triggerWebcamRunePoint(normX: number, normY: number): void {
    if (!this.enabled || !this.runeHeldByWebcam) return;
    this.callbacks.onRuneDrawPoint?.(normX, normY, 'webcam');
  }

  public triggerWebcamRuneCommit(): void {
    if (!this.runeHeldByWebcam) return;
    this.runeHeldByWebcam = false;
    if (this.enabled) {
      this.callbacks.onRuneDrawCommit?.('webcam');
    }
  }

  public resetAll(): void {
    if (this.lightningHeldByKeyboard) {
      this.cancelLightningCharge();
    }
    this.fireballHeldByKeyboard = false;
    this.fireballHeldByWebcam = false;
    this.runeHeldByKeyboard = false;
    this.runeHeldByWebcam = false;
  }
}
