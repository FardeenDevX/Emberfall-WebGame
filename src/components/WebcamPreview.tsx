import React, { useEffect, useRef } from 'react';
import { Camera, CameraOff, Hand, Loader2, RefreshCw } from 'lucide-react';
import { GestureType } from '../game/GameConfig';
import { SandboxTelemetry } from '../game/SandboxEngine';
import { ActiveSpellMode } from '../vision/GestureRecognizer';

interface WebcamPreviewProps {
  telemetry: SandboxTelemetry;
  mirrorCamera: boolean;
  onEnableWebcam: (videoEl: HTMLVideoElement) => void;
  onDisableWebcam: () => void;
  onAttachVideo: (videoEl: HTMLVideoElement | null) => void;
}

const GESTURE_LABELS: Record<GestureType, string> = {
  none: 'Neutral',
  index_point: 'Index Point',
  closed_fist: 'Closed Fist',
  pinch: 'Pinch',
  open_palm: 'Open Hand',
  swipe: 'Swipe',
};

const SPELL_MODE_LABELS: Record<ActiveSpellMode, string> = {
  idle: 'Idle',
  rune_drawing: 'Rune Drawing',
  fireball_charging: 'Fireball Charging',
  cooldown: 'Cooldown',
};

export const WebcamPreview: React.FC<WebcamPreviewProps> = ({
  telemetry,
  mirrorCamera,
  onEnableWebcam,
  onDisableWebcam,
  onAttachVideo,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (telemetry.webcamEnabled) {
      onAttachVideo(videoRef.current);
    }
  }, [telemetry.webcamEnabled, telemetry.webcamStatus, onAttachVideo]);

  const isBusy =
    telemetry.webcamStatus === 'requesting_camera' ||
    telemetry.webcamStatus === 'loading_model';
  const isReady = telemetry.webcamEnabled && telemetry.webcamStatus === 'ready';
  const isError = telemetry.webcamStatus === 'error' && Boolean(telemetry.webcamError);
  const showVideoFrame = telemetry.webcamEnabled && (isReady || isBusy);
  const confidencePct = Math.round(Math.max(0, Math.min(1, telemetry.webcamConfidence)) * 100);

  const handleEnableClick = () => {
    if (!videoRef.current) return;
    onEnableWebcam(videoRef.current);
  };

  return (
    <div
      id="webcam-preview-panel"
      className="fixed right-4 bottom-4 md:right-6 md:bottom-6 z-20 pointer-events-auto"
    >
      <div className="hud-panel rounded-xl p-2.5 w-56 shadow-2xl border border-white/10">
        {/* Always-mounted video element so ref is ready immediately on Enable click */}
        <div
          className={`relative rounded-lg overflow-hidden bg-slate-950/90 border border-white/10 ${
            showVideoFrame ? 'aspect-[4/3] mb-2' : 'w-0 h-0 overflow-hidden'
          }`}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`w-full h-full object-cover ${mirrorCamera ? '-scale-x-100' : ''}`}
          />

          {/* Index fingertip tracking overlay */}
          {isReady && telemetry.webcamHandDetected && telemetry.webcamIndexTip && (
            <div
              id="webcam-tip-indicator"
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all duration-75"
              style={{
                left: `${(telemetry.webcamIndexTip.x * 100).toFixed(1)}%`,
                top: `${(telemetry.webcamIndexTip.y * 100).toFixed(1)}%`,
              }}
            >
              <div
                className={`w-3.5 h-3.5 rounded-full border ${
                  telemetry.runeDrawing && telemetry.runeSource === 'webcam'
                    ? 'bg-sky-300 border-amber-200 shadow-[0_0_10px_rgba(56,189,248,0.95)]'
                    : 'bg-amber-300/90 border-white shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                }`}
              />
            </div>
          )}

          {/* Top overlay badges */}
          {showVideoFrame && (
            <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1 pointer-events-none">
              <span
                id="webcam-tracking-status"
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-1 ${
                  isReady
                    ? telemetry.webcamHandDetected
                      ? 'bg-emerald-950/85 text-emerald-300 border border-emerald-400/40'
                      : 'bg-slate-900/85 text-amber-200 border border-amber-400/30'
                    : 'bg-slate-900/85 text-sky-200 border border-sky-400/30'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isReady
                      ? telemetry.webcamHandDetected
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                      : 'bg-sky-400 animate-pulse'
                  }`}
                />
                {isReady
                  ? telemetry.webcamHandDetected
                    ? 'Hand Locked'
                    : 'No Hand'
                  : telemetry.webcamStatus === 'requesting_camera'
                    ? 'Camera...'
                    : 'Loading Model...'}
              </span>

              {telemetry.webcamActiveSpellMode !== 'idle' && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-950/90 text-sky-200 border border-sky-400/50">
                  {SPELL_MODE_LABELS[telemetry.webcamActiveSpellMode]}
                </span>
              )}
            </div>
          )}

          {/* Loading overlay */}
          {isBusy && (
            <div className="absolute inset-0 bg-slate-950/70 flex flex-col items-center justify-center gap-1 text-[11px] text-sky-200">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              <span>
                {telemetry.webcamStatus === 'requesting_camera'
                  ? 'Requesting Camera'
                  : 'Loading MediaPipe'}
              </span>
            </div>
          )}
        </div>

        {/* Inactive State */}
        {!telemetry.webcamEnabled && !isError && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                <CameraOff className="w-3.5 h-3.5 text-slate-400" />
                <span>Hand Tracking</span>
              </span>
              <span className="text-[10px] text-slate-400">Off</span>
            </div>
            <button
              id="enable-webcam-btn"
              type="button"
              onClick={handleEnableClick}
              className="w-full py-1.5 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-medium text-sky-100 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Camera className="w-3.5 h-3.5 text-sky-300" />
              <span>Enable Webcam</span>
            </button>
          </div>
        )}

        {/* Error State */}
        {isError && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-rose-300 font-medium">
                <CameraOff className="w-3.5 h-3.5 text-rose-400" />
                <span>Camera Unavailable</span>
              </span>
            </div>
            <p id="webcam-error-text" className="text-[11px] leading-snug text-slate-300">
              {telemetry.webcamError}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                id="enable-webcam-btn"
                type="button"
                onClick={handleEnableClick}
                className="flex-1 py-1 px-2 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-[11px] font-medium text-sky-100 flex items-center justify-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
              <button
                id="disable-webcam-btn"
                type="button"
                onClick={onDisableWebcam}
                className="py-1 px-2 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-300"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Active / Diagnostic Telemetry Footer */}
        {(telemetry.webcamEnabled || isBusy) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] gap-1">
              <span className="flex items-center gap-1 text-slate-300 truncate">
                <Hand className="w-3 h-3 text-amber-300 shrink-0" />
                <span id="webcam-gesture-label" className="font-medium text-amber-100 truncate">
                  {telemetry.webcamHandDetected
                    ? GESTURE_LABELS[telemetry.webcamGesture]
                    : 'Show 1 Hand'}
                </span>
              </span>
              <span
                id="webcam-confidence-label"
                className="font-mono-num text-[10px] text-sky-300 shrink-0"
              >
                {telemetry.webcamHandDetected ? `${confidencePct}%` : '--'}
              </span>
            </div>

            <div className="flex items-center justify-between text-[10px] gap-1 text-slate-300">
              <span>Mode:</span>
              <span id="webcam-mode-label" className="font-semibold text-sky-200">
                {SPELL_MODE_LABELS[telemetry.webcamActiveSpellMode]}
              </span>
            </div>

            {telemetry.webcamReason && (
              <p
                id="webcam-reason-label"
                title={telemetry.webcamReason}
                className="text-[10px] text-slate-400 truncate leading-tight"
              >
                {telemetry.webcamReason}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-slate-400 truncate">
                {telemetry.runeDrawing && telemetry.runeSource === 'webcam'
                  ? 'Close fist to cast'
                  : '1 finger: Rune · Pinch: Fire'}
              </span>
              <button
                id="disable-webcam-btn"
                type="button"
                onClick={onDisableWebcam}
                className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[10px] font-medium text-rose-200 shrink-0"
              >
                Disable
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
