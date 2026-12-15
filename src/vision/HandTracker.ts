import { GAME_CONFIG } from '../game/GameConfig';

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface HandDetectionFrame {
  hands: NormalizedLandmark[][];
  timestampMs: number;
}

export type HandTrackerStatus = 'idle' | 'loading_model' | 'requesting_camera' | 'ready' | 'error';

export class HandTracker {
  private handLandmarker: {
    detectForVideo: (
      video: HTMLVideoElement,
      timestampMs: number
    ) => { landmarks?: NormalizedLandmark[][] };
    close: () => void;
  } | null = null;
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private rafId = 0;
  private running = false;
  private lastVideoTime = -1;
  private status: HandTrackerStatus = 'idle';
  private errorMessage: string | null = null;

  private onFrameCallback: ((frame: HandDetectionFrame) => void) | null = null;
  private onStatusCallback: ((status: HandTrackerStatus, error: string | null) => void) | null =
    null;
  private sessionId = 0;

  public setCallbacks(
    onFrame: (frame: HandDetectionFrame) => void,
    onStatus: (status: HandTrackerStatus, error: string | null) => void
  ): void {
    this.onFrameCallback = onFrame;
    this.onStatusCallback = onStatus;
  }

  private setStatus(status: HandTrackerStatus, error: string | null = null): void {
    this.status = status;
    this.errorMessage = error;
    this.onStatusCallback?.(status, error);
  }

  public getStatus(): { status: HandTrackerStatus; error: string | null } {
    return { status: this.status, error: this.errorMessage };
  }

  public getStream(): MediaStream | null {
    return this.stream;
  }

  public attachVideoElement(video: HTMLVideoElement | null): void {
    this.videoElement = video;
    if (video && this.stream) {
      if (video.srcObject !== this.stream) {
        video.srcObject = this.stream;
      }
      video.play().catch(() => {});
    }
  }

  public async start(videoElement: HTMLVideoElement): Promise<boolean> {
    if (this.status === 'requesting_camera' || this.status === 'loading_model') {
      return false;
    }
    this.videoElement = videoElement;
    if (this.status === 'ready' && this.stream && this.handLandmarker) {
      this.attachVideoElement(videoElement);
      this.startLoop();
      return true;
    }

    const sid = ++this.sessionId;

    try {
      this.setStatus('requesting_camera', null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Webcam API is not available in this browser or context.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      if (sid !== this.sessionId) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }

      this.stream = stream;
      videoElement.srcObject = stream;
      await videoElement.play();

      if (sid !== this.sessionId) {
        this.stopCameraTracks();
        return false;
      }

      this.setStatus('loading_model', null);

      const vision = await import('@mediapipe/tasks-vision');
      const { FilesetResolver, HandLandmarker } = vision;
      const filesetResolver = await FilesetResolver.forVisionTasks(GAME_CONFIG.mediapipe.wasmUrl);

      if (sid !== this.sessionId) {
        this.stopCameraTracks();
        return false;
      }

      const createLandmarker = async (delegate: 'GPU' | 'CPU') =>
        HandLandmarker.createFromOptions(filesetResolver, {
          baseOptions: {
            modelAssetPath: GAME_CONFIG.mediapipe.modelUrl,
            delegate,
          },
          runningMode: 'VIDEO',
          numHands: GAME_CONFIG.mediapipe.numHands,
          minHandDetectionConfidence: GAME_CONFIG.mediapipe.minHandDetectionConfidence,
          minHandPresenceConfidence: GAME_CONFIG.mediapipe.minHandPresenceConfidence,
          minTrackingConfidence: GAME_CONFIG.mediapipe.minTrackingConfidence,
        });

      let landmarker: typeof this.handLandmarker = null;
      try {
        landmarker = await createLandmarker('GPU');
      } catch {
        // Fallback to CPU delegate on devices without WebGL2 MediaPipe GPU support
        landmarker = await createLandmarker('CPU');
      }

      if (sid !== this.sessionId) {
        try {
          landmarker?.close();
        } catch {
          // ignore
        }
        this.stopCameraTracks();
        return false;
      }

      this.handLandmarker = landmarker;
      this.lastVideoTime = -1;
      this.setStatus('ready', null);
      this.startLoop();
      return true;
    } catch (err) {
      if (sid !== this.sessionId) return false;
      this.stopCameraTracks();
      const rawMsg = err instanceof Error ? err.message : 'Unable to initialize camera tracking.';
      let friendly = rawMsg;
      if (/NotAllowedError|Permission|denied/i.test(rawMsg)) {
        friendly = 'Camera permission denied. Allow camera access or use Keyboard Mode.';
      } else if (/NotFoundError|Requested device not found/i.test(rawMsg)) {
        friendly = 'No webcam detected. Connect a camera or use Keyboard Mode.';
      }
      this.setStatus('error', friendly);
      return false;
    }
  }

  private startLoop(): void {
    if (this.running) return;
    this.running = true;

    const loop = () => {
      if (!this.running) return;
      const video = this.videoElement;
      if (
        this.status === 'ready' &&
        this.handLandmarker &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0
      ) {
        if (video.currentTime !== this.lastVideoTime) {
          this.lastVideoTime = video.currentTime;
          const now = performance.now();
          try {
            const result = this.handLandmarker.detectForVideo(video, now);
            this.onFrameCallback?.({
              hands: result.landmarks ?? [],
              timestampMs: now,
            });
          } catch {
            // Skip transient frame error
          }
        }
      }
      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  public stopLoop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private stopCameraTracks(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
    }
  }

  public dispose(): void {
    this.sessionId++;
    this.stopLoop();
    this.stopCameraTracks();
    if (this.handLandmarker) {
      try {
        this.handLandmarker.close();
      } catch {
        // ignore
      }
      this.handLandmarker = null;
    }
    this.setStatus('idle', null);
  }
}
