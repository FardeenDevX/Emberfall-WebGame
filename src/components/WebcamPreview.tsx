import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Hand,
  Loader2,
  RefreshCw,
} from 'lucide-react';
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
  thumbs_up: 'Thumbs Up',
  thumbs_down: 'Thumbs Down',
};

const SPELL_MODE_LABELS: Record<ActiveSpellMode, string> = {
  idle: 'Idle',
  rune_drawing: 'Rune Drawing',
  fireball_charging: 'Fireball Charging',
  cooldown: 'Cooldown',
  stormcall_charging: 'Stormcall Charging',
  stormcall_release: 'Stormcall Released',
};

export const WebcamPreview: React.FC<WebcamPreviewProps> = ({
  telemetry,
  mirrorCamera,
  onEnableWebcam,
  onDisableWebcam,
  onAttachVideo,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);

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

  const handleEnableClick = () => {
    if (!videoRef.current) return;
    onEnableWebcam(videoRef.current);
  };

  return (
    <div
      id="webcam-preview-panel"
      className={`fixed bottom-2 left-2 right-auto z-20 pointer-events-auto sm:bottom-4 sm:left-4 ${
        collapsed ? 'w-40 sm:w-44' : 'w-[204px] sm:w-56'
      }`}
    >
      <div className="rpg-panel w-full p-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {telemetry.webcamEnabled ? (
              <Camera className="h-3.5 w-3.5 shrink-0 text-[#d3b86e]" />
            ) : (
              <CameraOff className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <span className="truncate font-display text-[10px] text-[#e2d2ab]">
              {collapsed ? 'Track' : 'Hand Tracking'}
            </span>
            <span
              className={`font-mono-num text-[9px] ${
                telemetry.webcamEnabled ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {telemetry.webcamEnabled ? (isBusy ? '...' : 'On') : 'Off'}
            </span>
          </div>
          <button
            type="button"
            className="rpg-square-button h-7 w-7 shrink-0"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Show webcam preview' : 'Hide webcam preview'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Show webcam preview' : 'Hide webcam preview'}
          >
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div
          className={`relative mt-2 overflow-hidden rounded-sm border border-[#887344]/35 bg-[#08090d] ${
            showVideoFrame && !collapsed ? 'mb-2 aspect-[4/3]' : 'webcam-video-hidden'
          }`}
          aria-hidden={!showVideoFrame || collapsed}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`h-full w-full object-cover ${mirrorCamera ? '-scale-x-100' : ''}`}
          />

          {isReady && !collapsed && telemetry.webcamHandDetected && telemetry.webcamIndexTip && (
            <div
              id="webcam-tip-indicator"
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all duration-75"
              style={{
                left: `${(telemetry.webcamIndexTip.x * 100).toFixed(1)}%`,
                top: `${(telemetry.webcamIndexTip.y * 100).toFixed(1)}%`,
              }}
            >
              <div
                className={`h-3.5 w-3.5 rounded-full border ${
                  telemetry.runeDrawing && telemetry.runeSource === 'webcam'
                    ? 'border-violet-200 bg-violet-300 shadow-[0_0_10px_rgba(167,139,250,0.8)]'
                    : 'border-white bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.75)]'
                }`}
              />
            </div>
          )}

          {showVideoFrame && !collapsed && (
            <div className="absolute left-1.5 right-1.5 top-1.5 flex items-center justify-between gap-1 pointer-events-none">
              <span className="rounded-sm bg-[#111217]/85 px-1.5 py-0.5 font-display text-[9px] text-[#e6d5aa]">
                {isReady
                  ? telemetry.webcamHandDetected
                    ? 'Hand Locked'
                    : 'No Hand'
                  : telemetry.webcamStatus === 'requesting_camera'
                    ? 'Camera...'
                    : 'Loading Model...'}
              </span>
              {telemetry.webcamActiveSpellMode !== 'idle' && (
                <span className="rounded-sm bg-[#111217]/85 px-1.5 py-0.5 font-display text-[9px] text-cyan-100">
                  {SPELL_MODE_LABELS[telemetry.webcamActiveSpellMode]}
                </span>
              )}
            </div>
          )}

          {isBusy && !collapsed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950/70 text-[11px] text-sky-200">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              <span>
                {telemetry.webcamStatus === 'requesting_camera'
                  ? 'Requesting Camera'
                  : 'Loading MediaPipe'}
              </span>
            </div>
          )}
          {telemetry.webcamCalibrating && !collapsed && (
            <div className="absolute inset-x-2 bottom-2 rounded-sm bg-sky-950/85 px-2 py-1 text-center text-[9px] text-sky-100">
              Move index finger through your comfortable range...
            </div>
          )}
        </div>

        {!collapsed && !telemetry.webcamEnabled && !isError && (
          <button
            id="enable-webcam-btn"
            type="button"
            onClick={handleEnableClick}
            className="rpg-button w-full py-1 text-[9px]"
          >
            <Camera className="mr-1.5 h-3.5 w-3.5 text-[#b8dce2]" />
            Enable Hand Tracking
          </button>
        )}

        {!collapsed && isError && (
          <div className="space-y-1.5">
            <p id="webcam-error-text" className="text-[11px] leading-snug text-rose-200">
              {telemetry.webcamError}
            </p>
            <div className="flex gap-1.5">
              <button
                id="enable-webcam-btn"
                type="button"
                onClick={handleEnableClick}
                className="rpg-button min-h-8 flex-1 py-0.5 text-[9px]"
              >
                <RefreshCw className="mr-1 h-3 w-3" />
                Retry
              </button>
              <button
                id="disable-webcam-btn"
                type="button"
                onClick={onDisableWebcam}
                className="rpg-button min-h-8 flex-1 py-0.5 text-[9px]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {!collapsed && telemetry.webcamEnabled && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <span className="flex min-w-0 items-center gap-1 text-slate-300">
                <Hand className="h-3 w-3 shrink-0 text-[#d3b86e]" />
                <span id="webcam-gesture-label" className="truncate font-display text-[#e2d2ab]">
                  {telemetry.webcamHandDetected
                    ? GESTURE_LABELS[telemetry.webcamGesture]
                    : 'Show 1 Hand'}
                </span>
              </span>
              <span id="webcam-confidence-label" className="font-mono-num text-slate-400">
                {telemetry.webcamHandDetected
                  ? `${Math.round(
                      Math.max(0, Math.min(1, telemetry.webcamConfidence)) * 100
                    )}%`
                  : '--'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span
                id="webcam-mode-label"
                className="truncate text-[10px] text-slate-400"
                title={telemetry.webcamReason ?? undefined}
              >
                {SPELL_MODE_LABELS[telemetry.webcamActiveSpellMode]}
              </span>
              <button
                id="disable-webcam-btn"
                type="button"
                onClick={onDisableWebcam}
                className="rpg-button min-h-7 shrink-0 px-2 py-0 text-[8px]"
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
