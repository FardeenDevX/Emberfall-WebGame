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
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#06080f]/75">
      <div className="hud-panel max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl p-4 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold text-white">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5 mt-5 text-sm">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-slate-200 font-medium">Camera Sensitivity</span>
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

          <label className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/10 cursor-pointer">
            <span className="text-slate-200">Invert Camera Y-Axis</span>
            <input
              type="checkbox"
              checked={settings.invertY}
              onChange={(e) => onChange({ ...settings, invertY: e.target.checked })}
              className="w-4 h-4 accent-amber-400"
            />
          </label>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-slate-200 font-medium">Rendering Quality</span>
              <span className="text-xs text-slate-400">RTX 2050 Laptop Tuned</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onChange({ ...settings, renderQuality: q })}
                  className={`py-2 px-3 rounded-lg text-xs font-medium capitalize border transition-colors ${
                    settings.renderQuality === q
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 space-y-3">
            <p className="text-xs font-medium text-slate-400">Webcam & Hand Gestures</p>

            <label className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/10 cursor-pointer">
              <span className="text-slate-200">Mirror Webcam Preview</span>
              <input
                type="checkbox"
                checked={settings.mirrorCamera}
                onChange={(e) => onChange({ ...settings, mirrorCamera: e.target.checked })}
                className="w-4 h-4 accent-sky-400"
              />
            </label>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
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
              <div className="flex items-center justify-between text-xs mb-1">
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
                className="rpg-button py-2 text-[10px] disabled:opacity-60"
              >
                {calibrating ? 'Calibrating (3s)...' : 'Calibrate Range'}
              </button>
              <button
                type="button"
                onClick={onResetCalibration}
                className="rpg-button py-2 text-[10px]"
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

          <div className="pt-2 border-t border-white/10 space-y-3">
            <p className="text-xs font-medium text-slate-400">Audio Levels</p>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-300">Master Volume</span>
                <span className="font-mono-num text-sky-300">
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
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-300">Music Volume</span>
                <span className="font-mono-num text-sky-300">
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
                className="w-full accent-sky-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">No soundtrack is currently playing.</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-300">Ambience Volume</span>
                <span className="font-mono-num text-sky-300">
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
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-300">Sound Effects Volume</span>
                <span className="font-mono-num text-sky-300">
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
                className="w-full accent-sky-500"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
