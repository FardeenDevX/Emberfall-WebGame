export type SpellInputSource = 'keyboard' | 'webcam';

export interface SpellInputCallbacks {
  onFireballChargeStart: (source: SpellInputSource) => void;
  onFireballRelease: (source: SpellInputSource) => void;
}

/**
 * Modular spell-input adapter unifying keyboard fallback (Key 1)
 * and future MediaPipe webcam gestures behind the same spell events.
 */
export class SpellInputController {
  private callbacks: SpellInputCallbacks;
  private fireballHeldByKeyboard = false;
  private fireballHeldByWebcam = false;
  private enabled = false;

  constructor(callbacks: SpellInputCallbacks) {
    this.callbacks = callbacks;
  }

  public setEnabled(active: boolean): void {
    if (this.enabled === active) return;
    this.enabled = active;
    if (!active) {
      this.resetAll();
    }
  }

  public handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || e.repeat) return;
    if (e.code === 'Digit1' || e.code === 'Numpad1') {
      if (!this.fireballHeldByKeyboard) {
        this.fireballHeldByKeyboard = true;
        this.callbacks.onFireballChargeStart('keyboard');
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
    }
  };

  /**
   * External trigger hook for MediaPipe pinch start/release in Milestone 2B.
   */
  public triggerWebcamFireballPinch(isPinching: boolean): void {
    if (!this.enabled) return;
    if (isPinching && !this.fireballHeldByWebcam) {
      this.fireballHeldByWebcam = true;
      this.callbacks.onFireballChargeStart('webcam');
    } else if (!isPinching && this.fireballHeldByWebcam) {
      this.fireballHeldByWebcam = false;
      this.callbacks.onFireballRelease('webcam');
    }
  }

  public resetAll(): void {
    this.fireballHeldByKeyboard = false;
    this.fireballHeldByWebcam = false;
  }
}
