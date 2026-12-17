/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { EmberfallSettings, GAME_CONFIG } from './game/GameConfig';
import { SandboxEngine, SandboxTelemetry } from './game/SandboxEngine';
import { loadSettings, saveSettings } from './game/Storage';
import { MainMenu } from './components/MainMenu';
import { GameHUD } from './components/GameHUD';
import { HowToPlayModal } from './components/HowToPlayModal';
import { SettingsModal } from './components/SettingsModal';

const INITIAL_TELEMETRY: SandboxTelemetry = {
  ready: false,
  playing: false,
  pointerLocked: false,
  cameraMode: 'third_person',
  zoneName: 'Ashen Village',
  speedRatio: 0,
  grounded: true,
  health: GAME_CONFIG.player.maxHealth,
  mana: GAME_CONFIG.player.maxMana,
  fireballCharging: false,
  fireballChargeRatio: 0,
  fireballCooldownRatio: 0,
  lightningCharging: false,
  lightningChargeRatio: 0,
  lightningCooldownRatio: 0,
  lightningFeedback: null,
  runeDrawing: false,
  runeSource: null,
  runeCursor: { x: 0.5, y: 0.5 },
  runePointCount: 0,
  runeCooldownRatio: 0,
  runeFeedback: null,
  webcamEnabled: false,
  webcamStatus: 'idle',
  webcamError: null,
  webcamHandDetected: false,
  webcamGesture: 'none',
  webcamActiveSpellMode: 'idle',
  webcamConfidence: 0,
  webcamReason: null,
  webcamIndexTip: null,
  webcamCalibrating: false,
  aetherstepState: 'ready',
  aetherstepCooldownRatio: 0,
  position: { ...GAME_CONFIG.world.spawnPosition },
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SandboxEngine | null>(null);

  const [settings, setSettings] = useState<EmberfallSettings>(() => loadSettings());
  const [telemetry, setTelemetry] = useState<SandboxTelemetry>(INITIAL_TELEMETRY);
  const [showHelp, setShowHelp] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    saveSettings(settings);
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    engineRef.current?.setModalOpen(showHelp || showSettings);
  }, [showHelp, showSettings]);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let cancelled = false;
    let mountedEngine: SandboxEngine | null = null;

    SandboxEngine.create(container, settingsRef.current, (next) => {
      if (!cancelled) setTelemetry(next);
    }, (calibration) => {
      setSettings((current) => ({ ...current, runeTrackingCalibration: calibration }));
    }).then((engine) => {
      if (cancelled) {
        engine.dispose();
        return;
      }
      mountedEngine = engine;
      engineRef.current = engine;
    });

    return () => {
      cancelled = true;
      mountedEngine?.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleEnterVillage = () => {
    engineRef.current?.setPlaying(true);
    engineRef.current?.requestPointerLock();
  };

  const handleExitToMenu = () => {
    engineRef.current?.setPlaying(false);
  };

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#090c12]"
      onClickCapture={(event) => {
        const target = event.target;
        if (!(target instanceof Element) || target.closest('.spell-slot')) return;
        if (target.closest('button')) engineRef.current?.playUiClick();
      }}
    >
      <div
        ref={canvasMountRef}
        onClick={() => {
          if (telemetry.playing && !showHelp && !showSettings && !telemetry.pointerLocked) {
            engineRef.current?.requestPointerLock();
          }
        }}
        className="absolute inset-0 w-full h-full"
      />

      {!telemetry.playing && (
        <MainMenu
          ready={telemetry.ready}
          onEnterVillage={handleEnterVillage}
          onOpenHelp={() => setShowHelp(true)}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {telemetry.playing && (
        <GameHUD
          telemetry={telemetry}
          mirrorCamera={settings.mirrorCamera}
          onRequestPointerLock={() => engineRef.current?.requestPointerLock()}
          onEnableWebcam={(videoEl) => {
            void engineRef.current?.enableWebcam(videoEl);
          }}
          onDisableWebcam={() => engineRef.current?.disableWebcam()}
          onAttachWebcamVideo={(videoEl) => engineRef.current?.attachWebcamVideo(videoEl)}
          onOpenHelp={() => setShowHelp(true)}
          onOpenSettings={() => setShowSettings(true)}
          onExitToMenu={handleExitToMenu}
          onSpellSlotPointerDown={(slot, clientX, clientY) =>
            engineRef.current?.handleSpellSlotPointerDown(slot, clientX, clientY)
          }
          onSpellSlotPointerUp={(slot) =>
            engineRef.current?.handleSpellSlotPointerUp(slot)
          }
          onSpellSlotCancel={(slot) =>
            engineRef.current?.cancelSpellSlotPointer(slot)
          }
          onSpellSlotActivate={(slot) =>
            engineRef.current?.activateSpellSlot(slot)
          }
        />
      )}

      {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettings(false)}
          onStartCalibration={() => engineRef.current?.startRuneCalibration()}
          onResetCalibration={() => engineRef.current?.resetRuneCalibration()}
        />
      )}
    </div>
  );
}
