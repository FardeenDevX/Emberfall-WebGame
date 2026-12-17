import {assetUrl} from '../game/AssetPaths';
import React from 'react';
import { X } from 'lucide-react';
import { EmberfallSettings } from '../game/GameConfig';

interface SettingsModalProps {
  settings: EmberfallSettings;
  calibrating?: boolean;
  calibrationFeedback?: string | null;
  webcamReady?: boolean;
  onChange: (next: EmberfallSettings) => void;
  onClose: () => void;
  onStartCalibration?: () => void;
  onResetCalibration?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  calibrating = false,
  calibrationFeedback = null,
  webcamReady = false,
  onChange,
  onClose,
  onStartCalibration,
  onResetCalibration,
}) => {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#06080f]/75 p-3 sm:p-4">
      <div className="rpg-panel-parchment max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto p-4 shadow-2xl sm:p-5">
        <div className="flex items-center justify-between pb-2">
          <h2 className="font-display text-xl font-bold text-[#f0dfb8] sm:text-2xl">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="rpg-square-button h-9 w-9 shrink-0 p-0"
            aria-label="Close Settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <img
          src={assetUrl('/assets/ui/ornaments/divider_ornate_gold.png')}
          alt=""
          aria-hidden="true"
          className="mb-3 h-2 w-full object-fill opacity-75"
        />

        <div className="space-y-3.5 text-sm">
          <div className="rpg-panel-inset space-y-3.5 p-3.5">
            <p className="font-display text-xs uppercase tracking-[0.14em] text-[#d5b763]">
              Camera &amp; Rendering
            </p>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-medium text-[#ede3cb]">Camera Sensitivity</span>
                <span className="font-mono-num text-xs text-amber-300">
                  {settings.cameraSensitivity.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.05}
                value={settings.cameraSensitivity}
                onChange={(e) =>
                  onChange({ ...settings, cameraSensitivity: parseFloat(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between border border-[#a58b4f]/25 bg-black/25 px-3 py-2">
              <span className="text-[#ede3cb]">Invert Camera Y-Axis</span>
              <input
                type="checkbox"
                checked={settings.invertY}
                onChange={(e) => onChange({ ...settings, invertY: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-medium text-[#ede3cb]">Rendering Quality</span>
                <span className="text-xs text-slate-400">RTX 2050 Laptop Tuned</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onChange({ ...settings, renderQuality: q })}
                    aria-pressed={settings.renderQuality === q}
                    className={`rpg-button min-h-10 px-2 py-1 text-xs capitalize ${
                      settings.renderQuality === q ? 'is-selected' : 'opacity-80'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rpg-panel-inset space-y-3 p-3.5">
            <p className="font-display text-xs uppercase tracking-[0.14em] text-[#9ecbe0]">
              Webcam &amp; Hand Gestures
            </p>

            <label className="flex cursor-pointer items-center justify-between border border-[#a58b4f]/25 bg-black/25 px-3 py-2">
              <span className="text-[#ede3cb]">Mirror Webcam Preview</span>
              <input
                type="checkbox"
                checked={settings.mirrorCamera}
                onChange={(e) => onChange({ ...settings, mirrorCamera: e.target.checked })}
                className="h-4 w-4 accent-sky-400"
              />
            </label>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-slate-300">Hand Tracking Sensitivity</span>
                <span className="font-mono-num text-sky-300">
                  {settings.handSensitivity.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={settings.handSensitivity}
                onChange={(e) =>
                  onChange({ ...settings, handSensitivity: parseFloat(e.target.value) })
                }
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-slate-300">Drawing Smoothness</span>
                <span className="font-mono-num text-sky-300">
                  {Math.round(settings.drawingSmoothness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.drawingSmoothness}
                onChange={(e) =>
                  onChange({ ...settings, drawingSmoothness: parseFloat(e.target.value) })
                }
                className="w-full accent-sky-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={calibrating}
                onClick={onStartCalibration}
                className="rpg-button min-h-10 px-2 py-1 text-[10px] disabled:opacity-60"
              >
                {calibrating ? 'Calibrating (3s)...' : 'Calibrate Range'}
              </button>
              <button
                type="button"
                onClick={onResetCalibration}
                className="rpg-button min-h-10 px-2 py-1 text-[10px]"
              >
                Reset Calibration
              </button>
            </div>
            {(calibrationFeedback || settings.runeTrackingCalibration || !webcamReady) && (
              <p className="text-[11px] leading-snug text-slate-400">
                {calibrationFeedback
                  ? calibrationFeedback
                  : settings.runeTrackingCalibration
                    ? 'Custom hand range active.'
                    : webcamReady
                      ? 'Default hand range active.'
                      : 'Enable Hand Tracking in the village, then click Calibrate Range.'}
              </p>
            )}
          </div>

          <div className="rpg-panel-inset space-y-3 p-3.5">
            <p className="font-display text-xs uppercase tracking-[0.14em] text-[#d5b763]">
              Audio Levels
            </p>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-slate-300">Master Volume</span>
                <span className="font-mono-num text-amber-200">
                  {Math.round(settings.masterVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) =>
                  onChange({ ...settings, masterVolume: parseFloat(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-slate-300">Music Volume</span>
                <span className="font-mono-num text-amber-200">
                  {Math.round(settings.musicVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                onChange={(e) =>
                  onChange({ ...settings, musicVolume: parseFloat(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
              <p className="mt-1 text-[11px] text-slate-500">No soundtrack is currently playing.</p>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-slate-300">Ambience Volume</span>
                <span className="font-mono-num text-amber-200">
                  {Math.round(settings.ambienceVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.ambienceVolume}
                onChange={(e) =>
                  onChange({ ...settings, ambienceVolume: parseFloat(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-slate-300">Sound Effects Volume</span>
                <span className="font-mono-num text-amber-200">
                  {Math.round(settings.sfxVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                onChange={(e) =>
                  onChange({ ...settings, sfxVolume: parseFloat(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
