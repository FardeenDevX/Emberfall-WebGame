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
      className={`hud-webcam-panel pointer-events-auto fixed bottom-2.5 left-2.5 right-auto z-20 sm:bottom-4 sm:left-4 md:bottom-5 md:left-5 ${
        collapsed ? 'w-[148px] sm:w-[164px]' : 'w-[188px] sm:w-[216px]'
      }`}
    >
      <div className="hud-iron-panel w-full p-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {telemetry.webcamEnabled ? (
              <Camera className="h-3.5 w-3.5 shrink-0 text-[#d7bd70]" aria-hidden="true" />
            ) : (
              <CameraOff className="h-3.5 w-3.5 shrink-0 text-[#9c927d]" aria-hidden="true" />
            )}
            <span className="truncate font-display text-[10px] font-semibold tracking-[0.1em] text-[#e6d6b0]">
              {collapsed ? 'Tracking' : 'Hand Tracking'}
            </span>
            <span aria-hidden="true" className="text-[10px] text-[#7a6f59]">
              ·
            </span>
            <span
              className={`font-mono-num text-[9px] font-medium ${
                telemetry.webcamEnabled ? 'text-[#e5c87e]' : 'text-[#a39883]'
              }`}
            >
              {telemetry.webcamEnabled ? (isBusy ? 'Init' : 'On') : 'Off'}
            </span>
          </div>
          <button
            type="button"
            className="rpg-square-button h-7 w-7 shrink-0 p-0"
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
          className={`relative mt-2 overflow-hidden rounded-[2px] border border-[#a58b4f]/35 bg-[#08090d] ${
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
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${(telemetry.webcamIndexTip.x * 100).toFixed(1)}%`,
                top: `${(telemetry.webcamIndexTip.y * 100).toFixed(1)}%`,
              }}
            >
              <div
                className={`h-3.5 w-3.5 rounded-full border ${
                  telemetry.runeDrawing && telemetry.runeSource === 'webcam'
                    ? 'border-[#e5d5fb] bg-[#c0a3ed] shadow-[0_0_10px_rgba(192,163,237,0.8)]'
                    : 'border-white bg-[#f4c66b] shadow-[0_0_8px_rgba(244,198,107,0.75)]'
                }`}
              />
            </div>
          )}

          {showVideoFrame && !collapsed && (
            <div className="pointer-events-none absolute left-1.5 right-1.5 top-1.5 flex items-center justify-between gap-1 text-[9px]">
              <span className="rounded-[2px] bg-[#0d0b0e]/85 px-1.5 py-0.5 font-display text-[#e6d5aa]">
                {isReady
                  ? telemetry.webcamHandDetected
                    ? 'Hand Locked'
                    : 'No Hand'
                  : telemetry.webcamStatus === 'requesting_camera'
                    ? 'Camera...'
                    : 'Loading Model...'}
              </span>
              {telemetry.webcamActiveSpellMode !== 'idle' && (
                <span className="rounded-[2px] bg-[#0d0b0e]/85 px-1.5 py-0.5 font-display text-[#9ce5ef]">
                  {SPELL_MODE_LABELS[telemetry.webcamActiveSpellMode]}
                </span>
              )}
            </div>
          )}

          {isBusy && !collapsed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#0a090d]/75 text-[11px] text-[#e6d6b0]">
              <Loader2 className="h-4 w-4 animate-spin text-[#d7bd70]" />
              <span>
                {telemetry.webcamStatus === 'requesting_camera'
                  ? 'Requesting Camera'
                  : 'Loading MediaPipe'}
              </span>
            </div>
          )}
          {telemetry.webcamCalibrating && !collapsed && (
            <div className="absolute inset-x-2 bottom-2 rounded-[2px] bg-[#0e1922]/90 px-2 py-1 text-center text-[10px] text-[#bceef5]">
              Move index finger through your comfortable range...
            </div>
          )}
        </div>

        {!collapsed && !telemetry.webcamEnabled && !isError && (
          <button
            id="enable-webcam-btn"
            type="button"
            onClick={handleEnableClick}
            className="rpg-button mt-2 min-h-9 w-full whitespace-nowrap px-2 py-1 text-[10px] tracking-[0.06em]"
          >
            <Camera className="mr-1.5 h-3.5 w-3.5 text-[#d7bd70]" />
            <span>Enable Hand Tracking</span>
          </button>
        )}

        {!collapsed && isError && (
          <div className="mt-2 space-y-1.5">
            <p id="webcam-error-text" className="text-[11px] leading-snug text-[#f2a8a0]">
              {telemetry.webcamError}
            </p>
            <div className="flex gap-1.5">
              <button
                id="enable-webcam-btn"
                type="button"
                onClick={handleEnableClick}
                className="rpg-button min-h-8 flex-1 whitespace-nowrap py-0.5 text-[10px]"
              >
                <RefreshCw className="mr-1 h-3 w-3" />
                Retry
              </button>
              <button
                id="disable-webcam-btn"
                type="button"
                onClick={onDisableWebcam}
                className="rpg-button min-h-8 flex-1 whitespace-nowrap py-0.5 text-[10px]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {!collapsed && telemetry.webcamEnabled && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="flex min-w-0 items-center gap-1 text-[#d4c8b0]">
                <Hand className="h-3 w-3 shrink-0 text-[#d3b86e]" />
                <span id="webcam-gesture-label" className="truncate font-display text-[10px] text-[#e6d6b0]">
                  {telemetry.webcamHandDetected
                    ? GESTURE_LABELS[telemetry.webcamGesture]
                    : 'Show 1 Hand'}
                </span>
              </span>
              <span id="webcam-confidence-label" className="font-mono-num text-[10px] text-[#b4a78c]">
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
                className="truncate text-[10px] text-[#b4a78c]"
                title={telemetry.webcamReason ?? undefined}
              >
                {SPELL_MODE_LABELS[telemetry.webcamActiveSpellMode]}
              </span>
              <button
                id="disable-webcam-btn"
                type="button"
                onClick={onDisableWebcam}
                className="rpg-button min-h-8 shrink-0 whitespace-nowrap px-2.5 py-0.5 text-[10px]"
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
