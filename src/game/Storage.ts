import { DEFAULT_SETTINGS, EmberfallSettings } from './GameConfig';

const SETTINGS_KEY = 'emberfall_settings_v1';

export function loadSettings(): EmberfallSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw);
    return {
      cameraSensitivity:
        typeof p.cameraSensitivity === 'number'
          ? Math.max(0.4, Math.min(2.0, p.cameraSensitivity))
          : DEFAULT_SETTINGS.cameraSensitivity,
      invertY: typeof p.invertY === 'boolean' ? p.invertY : DEFAULT_SETTINGS.invertY,
      renderQuality:
        p.renderQuality === 'low' || p.renderQuality === 'medium' || p.renderQuality === 'high'
          ? p.renderQuality
          : DEFAULT_SETTINGS.renderQuality,
      masterVolume:
        typeof p.masterVolume === 'number'
          ? Math.max(0, Math.min(1, p.masterVolume))
          : DEFAULT_SETTINGS.masterVolume,
      musicVolume:
        typeof p.musicVolume === 'number'
          ? Math.max(0, Math.min(1, p.musicVolume))
          : DEFAULT_SETTINGS.musicVolume,
      ambienceVolume:
        typeof p.ambienceVolume === 'number'
          ? Math.max(0, Math.min(1, p.ambienceVolume))
          : DEFAULT_SETTINGS.ambienceVolume,
      sfxVolume:
        typeof p.sfxVolume === 'number'
          ? Math.max(0, Math.min(1, p.sfxVolume))
          : DEFAULT_SETTINGS.sfxVolume,
      muted: typeof p.muted === 'boolean' ? p.muted : DEFAULT_SETTINGS.muted,
      mirrorCamera:
        typeof p.mirrorCamera === 'boolean' ? p.mirrorCamera : DEFAULT_SETTINGS.mirrorCamera,
      gestureSensitivity:
        typeof p.gestureSensitivity === 'number'
          ? Math.max(0.7, Math.min(1.4, p.gestureSensitivity))
          : DEFAULT_SETTINGS.gestureSensitivity,
      handSensitivity:
        typeof p.handSensitivity === 'number'
          ? Math.max(0.5, Math.min(2.0, p.handSensitivity))
          : DEFAULT_SETTINGS.handSensitivity,
      drawingSmoothness:
        typeof p.drawingSmoothness === 'number'
          ? Math.max(0, Math.min(1, p.drawingSmoothness))
          : DEFAULT_SETTINGS.drawingSmoothness,
      runeTrackingCalibration:
        p.runeTrackingCalibration &&
        typeof p.runeTrackingCalibration === 'object' &&
        typeof p.runeTrackingCalibration.anchorX === 'number' &&
        Number.isFinite(p.runeTrackingCalibration.anchorX) &&
        typeof p.runeTrackingCalibration.anchorY === 'number' &&
        Number.isFinite(p.runeTrackingCalibration.anchorY) &&
        typeof p.runeTrackingCalibration.rangeX === 'number' &&
        Number.isFinite(p.runeTrackingCalibration.rangeX) &&
        typeof p.runeTrackingCalibration.rangeY === 'number' &&
        Number.isFinite(p.runeTrackingCalibration.rangeY)
          ? {
              anchorX: Math.max(0.06, Math.min(0.94, p.runeTrackingCalibration.anchorX)),
              anchorY: Math.max(0.06, Math.min(0.94, p.runeTrackingCalibration.anchorY)),
              rangeX: Math.max(0.08, Math.min(0.95, p.runeTrackingCalibration.rangeX)),
              rangeY: Math.max(0.08, Math.min(0.95, p.runeTrackingCalibration.rangeY)),
              ...(typeof p.runeTrackingCalibration.mirrored === 'boolean'
                ? { mirrored: p.runeTrackingCalibration.mirrored }
                : {}),
            }
          : null,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: EmberfallSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}
