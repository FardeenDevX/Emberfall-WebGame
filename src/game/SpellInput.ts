export type SpellInputSource = 'keyboard' | 'webcam' | 'pointer';
export type SpellSlotId = 'fireball' | 'stormcall' | 'rune' | 'aetherstep';

export interface SpellInputCallbacks {
  onFireballChargeStart: (source: SpellInputSource) => void;
  onFireballRelease: (source: SpellInputSource) => void;
  onFireballCancel?: (source: SpellInputSource) => void;
  onLightningChargeStart?: (source: SpellInputSource) => void;
  onLightningRelease?: (source: SpellInputSource) => void;
  onLightningCancel?: (source: SpellInputSource) => void;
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
  private fireballHeldByPointer = false;
  private lightningHeldByKeyboard = false;
  private lightningHeldByPointer = false;
  private lightningHeldByWebcam = false;
  private runeHeldByKeyboard = false;
  private runeHeldByWebcam = false;
  private runeHeldByPointer = false;
  private enabled = false;

  constructor(callbacks: SpellInputCallbacks) {
    this.callbacks = callbacks;
  }

  public get isFireballHeld(): boolean {
    return (
      this.fireballHeldByKeyboard ||
      this.fireballHeldByWebcam ||
      this.fireballHeldByPointer
    );
  }

  public get isFireballWebcamActive(): boolean {
    return this.fireballHeldByWebcam;
  }

  public get isLightningHeld(): boolean {
    return (
      this.lightningHeldByKeyboard ||
      this.lightningHeldByPointer ||
      this.lightningHeldByWebcam
    );
  }

  public get isLightningWebcamActive(): boolean {
    return this.lightningHeldByWebcam;
  }

  public get isLightningKeyboardActive(): boolean {
    return this.lightningHeldByKeyboard;
  }

  public get activeLightningSource(): SpellInputSource | null {
    if (this.lightningHeldByWebcam) return 'webcam';
    if (this.lightningHeldByKeyboard) return 'keyboard';
    if (this.lightningHeldByPointer) return 'pointer';
    return null;
  }

  public get isRuneHeld(): boolean {
    return this.runeHeldByKeyboard || this.runeHeldByWebcam || this.runeHeldByPointer;
  }

  public get isRuneKeyboardActive(): boolean {
    return this.runeHeldByKeyboard;
  }

  public get isRuneWebcamActive(): boolean {
    return this.runeHeldByWebcam;
  }

  public get isRunePointerActive(): boolean {
    return this.runeHeldByPointer;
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
        this.callbacks.onLightningChargeStart?.('keyboard');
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
          this.callbacks.onLightningRelease?.('keyboard');
        } else {
          this.callbacks.onLightningCancel?.('keyboard');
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
    if (!this.enabled) return;
    if (this.runeHeldByPointer) {
      this.callbacks.onRuneDrawPoint?.(normX, normY, 'pointer');
    } else if (this.runeHeldByKeyboard) {
      this.callbacks.onRuneDrawPoint?.(normX, normY, 'keyboard');
    }
  }

  public cancelRuneDraw(): void {
    if (!this.runeHeldByKeyboard && !this.runeHeldByWebcam && !this.runeHeldByPointer) return;
    this.runeHeldByKeyboard = false;
    this.runeHeldByWebcam = false;
    this.runeHeldByPointer = false;
    this.callbacks.onRuneDrawCancel?.();
  }

  private cancelLightningCharge(): void {
    if (!this.lightningHeldByKeyboard) return;
    this.lightningHeldByKeyboard = false;
    this.callbacks.onLightningCancel?.('keyboard');
  }

  public abortFireballStart(source: SpellInputSource): void {
    if (source === 'keyboard') this.fireballHeldByKeyboard = false;
    else if (source === 'webcam') this.fireballHeldByWebcam = false;
    else if (source === 'pointer') this.fireballHeldByPointer = false;
  }

  public abortLightningStart(source: SpellInputSource): void {
    if (source === 'keyboard') this.lightningHeldByKeyboard = false;
    else if (source === 'webcam') this.lightningHeldByWebcam = false;
    else if (source === 'pointer') this.lightningHeldByPointer = false;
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

  public triggerPointerFireball(isPressed: boolean): void {
    if (!this.enabled) return;
    if (isPressed) {
      if (!this.isFireballHeld && !this.isRuneHeld && !this.isLightningHeld) {
        this.fireballHeldByPointer = true;
        this.callbacks.onFireballChargeStart('pointer');
      }
    } else if (this.fireballHeldByPointer) {
      this.fireballHeldByPointer = false;
      this.callbacks.onFireballRelease('pointer');
    }
  }

  public cancelPointerFireball(): void {
    if (!this.fireballHeldByPointer) return;
    this.fireballHeldByPointer = false;
    this.callbacks.onFireballCancel?.('pointer');
  }

  public triggerPointerLightning(isPressed: boolean): void {
    if (!this.enabled) return;
    if (isPressed) {
      if (!this.isFireballHeld && !this.isRuneHeld && !this.isLightningHeld) {
        this.lightningHeldByPointer = true;
        this.callbacks.onLightningChargeStart?.('pointer');
      }
    } else if (this.lightningHeldByPointer) {
      this.lightningHeldByPointer = false;
      this.callbacks.onLightningRelease?.('pointer');
    }
  }

  public cancelPointerLightning(): void {
    if (!this.lightningHeldByPointer) return;
    this.lightningHeldByPointer = false;
    this.callbacks.onLightningCancel?.('pointer');
  }

  public triggerWebcamLightning(isCharging: boolean): void {
    if (!this.enabled) return;
    if (isCharging) {
      if (!this.isFireballHeld && !this.isRuneHeld && !this.isLightningHeld) {
        this.lightningHeldByWebcam = true;
        this.callbacks.onLightningChargeStart?.('webcam');
      }
    } else if (this.lightningHeldByWebcam) {
      this.lightningHeldByWebcam = false;
      this.callbacks.onLightningRelease?.('webcam');
    }
  }

  public cancelWebcamLightning(): void {
    if (!this.lightningHeldByWebcam) return;
    this.lightningHeldByWebcam = false;
    this.callbacks.onLightningCancel?.('webcam');
  }

  public triggerPointerRuneStart(): void {
    if (!this.enabled || this.isRuneHeld || this.isFireballHeld || this.isLightningHeld) return;
    this.runeHeldByPointer = true;
    this.callbacks.onRuneDrawStart?.('pointer');
  }

  public triggerPointerRuneCommit(): void {
    if (!this.runeHeldByPointer) return;
    this.runeHeldByPointer = false;
    if (this.enabled) {
      this.callbacks.onRuneDrawCommit?.('pointer');
    }
  }

  public resetAll(): void {
    if (
      this.lightningHeldByKeyboard ||
      this.lightningHeldByPointer ||
      this.lightningHeldByWebcam
    ) {
      if (this.lightningHeldByPointer) this.cancelPointerLightning();
      else if (this.lightningHeldByWebcam) this.cancelWebcamLightning();
      else this.cancelLightningCharge();
    }
    this.cancelPointerFireball();
    this.fireballHeldByKeyboard = false;
    this.fireballHeldByWebcam = false;
    this.fireballHeldByPointer = false;
    this.runeHeldByKeyboard = false;
    this.runeHeldByWebcam = false;
    if (this.runeHeldByPointer) {
      this.runeHeldByPointer = false;
      this.callbacks.onRuneDrawCancel?.();
    }
  }
}
