/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { EmberfallSettings, GAME_CONFIG } from './game/GameConfig';
import {
  ActiveModalId,
  GrimoirePageId,
  resolveExclusiveModalOpen,
  resolveGrimoireKeyAction,
} from './game/GrimoireData';
import { SandboxEngine, SandboxTelemetry } from './game/SandboxEngine';
import { loadSettings, saveSettings } from './game/Storage';
import { MainMenu } from './components/MainMenu';
import { GameHUD } from './components/GameHUD';
import { HowToPlayModal } from './components/HowToPlayModal';
import { SettingsModal } from './components/SettingsModal';
import { CreditsModal } from './components/CreditsModal';
import { GrimoireModal } from './components/grimoire/GrimoireModal';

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
  lightningSource: null,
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
  webcamCalibrationFeedback: null,
  aetherstepState: 'ready',
  aetherstepCooldownRatio: 0,
  nearbyInteractablePrompt: null,
  guardAlert: null,
  position: { ...GAME_CONFIG.world.spawnPosition },
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SandboxEngine | null>(null);

  const [settings, setSettings] = useState<EmberfallSettings>(() => loadSettings());
  const [telemetry, setTelemetry] = useState<SandboxTelemetry>(INITIAL_TELEMETRY);
  const [activeModal, setActiveModal] = useState<ActiveModalId>('none');
  const [grimoirePageId, setGrimoirePageId] = useState<GrimoirePageId>('index');
  const [hasEnteredVillage, setHasEnteredVillage] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const playingRef = useRef(telemetry.playing);
  playingRef.current = telemetry.playing;
  const activeModalRef = useRef(activeModal);
  activeModalRef.current = activeModal;
  const grimoirePageIdRef = useRef(grimoirePageId);
  grimoirePageIdRef.current = grimoirePageId;

  useEffect(() => {
    saveSettings(settings);
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  const prevModalRef = useRef<ActiveModalId>('none');

  useEffect(() => {
    engineRef.current?.setModalOpen(activeModal !== 'none');
    const prevModal = prevModalRef.current;
    prevModalRef.current = activeModal;
    if (prevModal !== 'grimoire' && activeModal === 'grimoire') {
      engineRef.current?.playGrimoireOpen();
    } else if (prevModal === 'grimoire' && activeModal !== 'grimoire') {
      engineRef.current?.playGrimoireClose();
    }
  }, [activeModal]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const decision = resolveGrimoireKeyAction({
        playing: playingRef.current,
        activeModal: activeModalRef.current,
        currentPageId: grimoirePageIdRef.current,
        event: {
          code: event.code,
          repeat: event.repeat,
          targetTagName: target instanceof Element ? target.tagName : undefined,
        },
      });
      if (!decision.handled) return;

      event.preventDefault();
      event.stopPropagation();
      if (
        activeModalRef.current === 'grimoire' &&
        decision.nextModal === 'grimoire' &&
        decision.nextPageId !== grimoirePageIdRef.current
      ) {
        engineRef.current?.playGrimoirePageTurn();
      }
      setActiveModal(decision.nextModal);
      setGrimoirePageId(decision.nextPageId);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let cancelled = false;
    let mountedEngine: SandboxEngine | null = null;

    SandboxEngine.create(
      container,
      settingsRef.current,
      (next) => {
        if (!cancelled) setTelemetry(next);
      },
      (calibration) => {
        setSettings((current) => ({ ...current, runeTrackingCalibration: calibration }));
      }
    ).then((engine) => {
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
    setHasEnteredVillage(true);
    setActiveModal('none');
    engineRef.current?.setPlaying(true);
    engineRef.current?.requestPointerLock();
  };

  const handleExitToMenu = () => {
    setActiveModal('none');
    engineRef.current?.setPlaying(false);
  };

  const openExclusiveModal = (modal: Exclude<ActiveModalId, 'none'>) => {
    setActiveModal((current) => resolveExclusiveModalOpen(modal, current));
  };

  const handleSelectGrimoirePage = (
    pageId: GrimoirePageId,
    reason: 'bookmark' | 'turn'
  ) => {
    if (pageId === grimoirePageId) return;
    if (reason === 'bookmark') {
      engineRef.current?.playGrimoireBookmark();
    } else {
      engineRef.current?.playGrimoirePageTurn();
    }
    setGrimoirePageId(pageId);
  };

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#090c12]"
      onClickCapture={(event) => {
        const target = event.target;
        if (
          !(target instanceof Element) ||
          target.closest('.spell-slot') ||
          target.closest('#grimoire-modal-backdrop') ||
          target.closest('#grimoire-hud-btn')
        ) {
          return;
        }
        if (target.closest('button')) engineRef.current?.playUiClick();
      }}
    >
      <div
        ref={canvasMountRef}
        onClick={() => {
          if (telemetry.playing && activeModal === 'none' && !telemetry.pointerLocked) {
            engineRef.current?.requestPointerLock();
          }
        }}
        className="absolute inset-0 w-full h-full"
      />

      {!telemetry.playing && (
        <MainMenu
          ready={telemetry.ready}
          hasEnteredVillage={hasEnteredVillage}
          modalOpen={activeModal !== 'none'}
          onEnterVillage={handleEnterVillage}
          onOpenHelp={() => openExclusiveModal('help')}
          onOpenSettings={() => openExclusiveModal('settings')}
          onOpenCredits={() => openExclusiveModal('credits')}
          onButtonHover={() => engineRef.current?.playUiHover()}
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
          onOpenHelp={() => openExclusiveModal('help')}
          onOpenSettings={() => openExclusiveModal('settings')}
          onOpenGrimoire={() =>
            setActiveModal((current) => (current === 'grimoire' ? 'none' : 'grimoire'))
          }
          grimoireOpen={activeModal === 'grimoire'}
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

      {activeModal === 'help' && <HowToPlayModal onClose={() => setActiveModal('none')} />}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          calibrating={telemetry.webcamCalibrating}
          calibrationFeedback={telemetry.webcamCalibrationFeedback}
          webcamReady={telemetry.webcamEnabled && telemetry.webcamStatus === 'ready'}
          onChange={setSettings}
          onClose={() => setActiveModal('none')}
          onStartCalibration={() => engineRef.current?.startRuneCalibration()}
          onResetCalibration={() => engineRef.current?.resetRuneCalibration()}
        />
      )}

      {activeModal === 'credits' && <CreditsModal onClose={() => setActiveModal('none')} />}

      <GrimoireModal
        open={activeModal === 'grimoire'}
        currentPageId={grimoirePageId}
        telemetry={{
          mana: telemetry.mana,
          fireballCooldownRatio: telemetry.fireballCooldownRatio,
          lightningCooldownRatio: telemetry.lightningCooldownRatio,
          runeCooldownRatio: telemetry.runeCooldownRatio,
          aetherstepState: telemetry.aetherstepState,
          aetherstepCooldownRatio: telemetry.aetherstepCooldownRatio,
        }}
        onSelectPage={handleSelectGrimoirePage}
        onClose={() => setActiveModal('none')}
      />
    </div>
  );
}
