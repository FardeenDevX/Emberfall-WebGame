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
  zoneName: 'Ashen Village',
  speedRatio: 0,
  grounded: true,
  health: GAME_CONFIG.player.maxHealth,
  mana: GAME_CONFIG.player.maxMana,
  fireballCharging: false,
  fireballChargeRatio: 0,
  fireballCooldownRatio: 0,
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
    const container = canvasMountRef.current;
    if (!container) return;

    let cancelled = false;
    let mountedEngine: SandboxEngine | null = null;

    SandboxEngine.create(container, settingsRef.current, (next) => {
      if (!cancelled) setTelemetry(next);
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
    <div className="relative w-screen h-screen overflow-hidden bg-[#090c12]">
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
          onRequestPointerLock={() => engineRef.current?.requestPointerLock()}
          onOpenHelp={() => setShowHelp(true)}
          onOpenSettings={() => setShowSettings(true)}
          onExitToMenu={handleExitToMenu}
        />
      )}

      {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
