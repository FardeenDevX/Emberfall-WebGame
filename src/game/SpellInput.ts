export type SpellInputSource = 'keyboard' | 'webcam';

export interface SpellInputCallbacks {
  onFireballChargeStart: (source: SpellInputSource) => void;
  onFireballRelease: (source: SpellInputSource) => void;
  onRuneDrawStart?: (source: SpellInputSource) => void;
  onRuneDrawCommit?: (source: SpellInputSource) => void;
  onRuneDrawCancel?: () => void;
}

/**
 * Modular spell-input adapter unifying keyboard fallback (1 = Fireball, R = Arcane Rune)
 * and MediaPipe webcam gestures behind the same spell events.
 */
export class SpellInputController {
  private callbacks: SpellInputCallbacks;
  private fireballHeldByKeyboard = false;
  private fireballHeldByWebcam = false;
  private runeHeldByKeyboard = false;
  private runeHeldByWebcam = false;
  private enabled = false;

  constructor(callbacks: SpellInputCallbacks) {
    this.callbacks = callbacks;
  }

  public get isRuneHeld(): boolean {
    return this.runeHeldByKeyboard || this.runeHeldByWebcam;
  }

  public get isRuneKeyboardActive(): boolean {
    return this.runeHeldByKeyboard;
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

    if (e.code === 'Escape' && this.runeHeldByKeyboard) {
      this.runeHeldByKeyboard = false;
      this.callbacks.onRuneDrawCancel?.();
      return;
    }

    if (e.repeat) return;

    if (e.code === 'Digit1' || e.code === 'Numpad1') {
      if (!this.fireballHeldByKeyboard && !this.isRuneHeld) {
        this.fireballHeldByKeyboard = true;
        this.callbacks.onFireballChargeStart('keyboard');
      }
    } else if (e.code === 'KeyR') {
      if (!this.runeHeldByKeyboard && !this.fireballHeldByKeyboard) {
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
    } else if (e.code === 'KeyR') {
      if (this.runeHeldByKeyboard) {
        this.runeHeldByKeyboard = false;
        if (this.enabled) {
          this.callbacks.onRuneDrawCommit?.('keyboard');
        }
      }
    }
  };

  public cancelRuneDraw(): void {
    if (!this.runeHeldByKeyboard && !this.runeHeldByWebcam) return;
    this.runeHeldByKeyboard = false;
    this.runeHeldByWebcam = false;
    this.callbacks.onRuneDrawCancel?.();
  }

  /**
   * External trigger hook for MediaPipe pinch start/release.
   */
  public triggerWebcamFireballPinch(isPinching: boolean): void {
    if (!this.enabled) return;
    if (isPinching && !this.fireballHeldByWebcam && !this.isRuneHeld) {
      this.fireballHeldByWebcam = true;
      this.callbacks.onFireballChargeStart('webcam');
    } else if (!isPinching && this.fireballHeldByWebcam) {
      this.fireballHeldByWebcam = false;
      this.callbacks.onFireballRelease('webcam');
    }
  }

  public triggerWebcamRuneStart(): void {
    if (!this.enabled || this.runeHeldByWebcam || this.runeHeldByKeyboard) return;
    this.runeHeldByWebcam = true;
    this.callbacks.onRuneDrawStart?.('webcam');
  }

  public triggerWebcamRuneCommit(): void {
    if (!this.runeHeldByWebcam) return;
    this.runeHeldByWebcam = false;
    if (this.enabled) {
      this.callbacks.onRuneDrawCommit?.('webcam');
    }
  }

  public resetAll(): void {
    this.fireballHeldByKeyboard = false;
    this.fireballHeldByWebcam = false;
    this.runeHeldByKeyboard = false;
    this.runeHeldByWebcam = false;
  }
}
