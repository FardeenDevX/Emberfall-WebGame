import React, { useState } from 'react';
import { HelpCircle, Settings, LogOut, MousePointerClick, BookOpen, X } from 'lucide-react';
import { assetUrl } from '../game/AssetPaths';
import { GAME_CONFIG } from '../game/GameConfig';
import { SandboxTelemetry } from '../game/SandboxEngine';
import { SpellSlotId } from '../game/SpellInput';
import { WebcamPreview } from './WebcamPreview';
import { PlayerStatusHUD } from './hud/PlayerStatusHUD';
import { SpellAbilityBar } from './hud/SpellAbilityBar';

interface GameHUDProps {
  telemetry: SandboxTelemetry;
  mirrorCamera: boolean;
  onRequestPointerLock: () => void;
  onEnableWebcam: (videoEl: HTMLVideoElement) => void;
  onDisableWebcam: () => void;
  onAttachWebcamVideo: (videoEl: HTMLVideoElement | null) => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
  onOpenGrimoire: () => void;
  grimoireOpen: boolean;
  onExitToMenu: () => void;
  onSpellSlotPointerDown: (slot: SpellSlotId, clientX: number, clientY: number) => void;
  onSpellSlotPointerUp: (slot: SpellSlotId) => void;
  onSpellSlotCancel: (slot: SpellSlotId) => void;
  onSpellSlotActivate: (slot: SpellSlotId) => void;
}

const RETICLE_RADIUS = 16;
const RETICLE_CIRCUMFERENCE = 2 * Math.PI * RETICLE_RADIUS;

export const GameHUD: React.FC<GameHUDProps> = ({
  telemetry,
  mirrorCamera,
  onRequestPointerLock,
  onEnableWebcam,
  onDisableWebcam,
  onAttachWebcamVideo,
  onOpenHelp,
  onOpenSettings,
  onOpenGrimoire,
  grimoireOpen,
  onExitToMenu,
  onSpellSlotPointerDown,
  onSpellSlotPointerUp,
  onSpellSlotCancel,
  onSpellSlotActivate,
}) => {
  const [showCompactControls, setShowCompactControls] = useState(false);

  const isWebcamReady = telemetry.webcamEnabled && telemetry.webcamStatus === 'ready';
  const isChargingAny =
    telemetry.runeDrawing || telemetry.fireballCharging || telemetry.lightningCharging;
  const showWebcamStatusBanner =
    isWebcamReady &&
    !isChargingAny &&
    !telemetry.lightningFeedback &&
    !telemetry.runeFeedback;

  const stormcallReadyForGesture =
    telemetry.lightningCooldownRatio <= 0 &&
    telemetry.mana >= GAME_CONFIG.spells.lightning.manaCost;
  const isReleasedFeedback = telemetry.runeFeedback === 'RUNE RELEASED.';

  const fireballChargePct = Math.round(
    Math.max(0, Math.min(1, telemetry.fireballChargeRatio)) * 100
  );
  const lightningChargePct = Math.round(
    Math.max(0, Math.min(1, telemetry.lightningChargeRatio)) * 100
  );

  const reticleChargeRatio = telemetry.fireballCharging
    ? Math.max(0, Math.min(1, telemetry.fireballChargeRatio))
    : telemetry.lightningCharging
      ? Math.max(0, Math.min(1, telemetry.lightningChargeRatio))
      : 0;
  const reticleAccent = telemetry.runeDrawing
    ? '#c0a3ed'
    : telemetry.lightningCharging
      ? '#75d9e7'
      : telemetry.fireballCharging
        ? '#f4a064'
        : '#d6bc75';
  const reticleDashOffset = RETICLE_CIRCUMFERENCE * (1 - reticleChargeRatio);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-4 md:p-5">
      {/* Top Bar: Player Vitality Cluster (left) & Utility Controls (right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <PlayerStatusHUD
          health={telemetry.health}
          maxHealth={GAME_CONFIG.player.maxHealth}
          mana={telemetry.mana}
          maxMana={GAME_CONFIG.player.maxMana}
          zoneName={telemetry.zoneName}
        />

        <div className="pointer-events-auto relative flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              id="grimoire-hud-btn"
              type="button"
              onClick={onOpenGrimoire}
              aria-expanded={grimoireOpen}
              aria-label="Open Arcane Grimoire (B)"
              title="Arcane Grimoire (B)"
              className="rpg-button hud-util-btn min-h-10 whitespace-nowrap px-2.5 py-1 text-[11px] sm:px-3"
            >
              <img
                src={assetUrl('/assets/ui/spell-icons/grimoire.png')}
                alt=""
                className="h-4 w-4 object-contain sm:mr-1.5"
                draggable={false}
              />
              <span className="hidden sm:inline">Grimoire</span>
              <span className="ml-1 hidden font-mono-num text-[10px] text-[#f0d897]/90 md:inline">
                [B]
              </span>
            </button>
            <button
              id="compact-controls-btn"
              type="button"
              onClick={() => setShowCompactControls((value) => !value)}
              aria-expanded={showCompactControls}
              aria-label="Toggle Quick Controls"
              title="Toggle Quick Controls"
              className={`rpg-button hud-util-btn min-h-10 whitespace-nowrap px-2.5 py-1 text-[11px] sm:px-3 ${
                showCompactControls ? 'is-selected' : ''
              }`}
            >
              <HelpCircle className="h-4 w-4 text-[#d5b75f] sm:mr-1.5" />
              <span className="hidden sm:inline">Controls</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rpg-square-button hud-square-btn h-10 w-10 p-0"
              aria-label="Settings"
              title="Settings"
            >
              <Settings className="h-[17px] w-[17px] text-[#d5e0e4]" />
            </button>
            <button
              type="button"
              onClick={onExitToMenu}
              className="rpg-square-button hud-square-btn h-10 w-10 p-0"
              aria-label="Return to title"
              title="Return to title"
            >
              <LogOut className="h-[17px] w-[17px] text-[#e8ab74]" />
            </button>
          </div>

          {showCompactControls && (
            <div
              id="compact-controls-panel"
              className="hud-iron-panel w-64 p-3.5 text-[13px] text-[#ece2cc] sm:w-72"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-[#e4c66b]">
                  Quick Controls
                </span>
                <button
                  type="button"
                  onClick={() => setShowCompactControls(false)}
                  aria-label="Close Quick Controls"
                  className="rpg-square-button h-8 w-8 p-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <img
                src={assetUrl('/assets/ui/ornaments/divider_ornate_gold.png')}
                alt=""
                aria-hidden="true"
                className="my-2 h-2 w-full object-fill opacity-75"
              />
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[12px] leading-snug">
                <dt className="text-[#cfc1a5]">Move / Sprint</dt>
                <dd className="text-right font-mono-num text-[#f6eedb]">WASD / Shift</dd>
                <dt className="text-[#cfc1a5]">Jump / Camera</dt>
                <dd className="text-right font-mono-num text-[#f6eedb]">Space / F5</dd>
                <dt className="text-[#f4a064]">Fireball</dt>
                <dd className="text-right font-mono-num text-[#f8c79d]">Hold 1 · Release</dd>
                <dt className="text-[#75d9e7]">Stormcall</dt>
                <dd className="text-right font-mono-num text-[#bceef5]">Hold 2 · Release</dd>
                <dt className="text-[#c0a3ed]">Arcane Rune</dt>
                <dd className="text-right font-mono-num text-[#decdf8]">Hold R · Trace</dd>
                <dt className="text-[#dfc57c]">Aetherstep</dt>
                <dd className="text-right font-mono-num text-[#f1e1b2]">Q</dd>
                <dt className="text-[#dfc57c]">Doors / Gates</dt>
                <dd className="text-right font-mono-num text-[#f1e1b2]">E</dd>
                <dt className="text-[#dfc57c]">Grimoire</dt>
                <dd className="text-right font-mono-num text-[#f1e1b2]">B</dd>
              </dl>
              <button
                id="open-full-guide-btn"
                type="button"
                onClick={() => {
                  setShowCompactControls(false);
                  onOpenHelp();
                }}
                className="rpg-button mt-3 min-h-10 w-full whitespace-nowrap px-3 py-1 text-[11px]"
              >
                <BookOpen className="mr-1.5 h-3.5 w-3.5" />
                How to Play
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Rune Drawing Cursor */}
      {telemetry.runeDrawing && (
        <div
          id="rune-draw-cursor"
          className="pointer-events-none fixed z-20 -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${(telemetry.runeCursor.x * 100).toFixed(2)}%`,
            top: `${(telemetry.runeCursor.y * 100).toFixed(2)}%`,
          }}
        >
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-[#c0a3ed]/85 bg-[#c0a3ed]/15 shadow-[0_0_14px_rgba(192,163,237,0.6)]">
            <span className="h-2 w-2 rounded-full bg-[#fef08a] shadow-[0_0_8px_rgba(254,240,138,0.75)]" />
          </div>
        </div>
      )}

      {/* Center Aiming Reticle with feather-thin charge ring */}
      <div
        id="aiming-crosshair"
        className="pointer-events-none fixed left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center"
        aria-hidden="true"
      >
        <div
          className={`hud-reticle relative flex items-center justify-center ${
            isChargingAny ? 'is-charging' : ''
          }`}
        >
          {(telemetry.fireballCharging || telemetry.lightningCharging) && (
            <svg
              className="absolute inset-0 h-10 w-10 -rotate-90"
              viewBox="0 0 40 40"
              fill="none"
            >
              <circle
                cx="20"
                cy="20"
                r={RETICLE_RADIUS}
                stroke="rgba(10, 9, 12, 0.55)"
                strokeWidth="2.5"
              />
              <circle
                cx="20"
                cy="20"
                r={RETICLE_RADIUS}
                stroke={reticleAccent}
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeDasharray={RETICLE_CIRCUMFERENCE}
                strokeDashoffset={reticleDashOffset}
                className="hud-reticle__arc"
              />
            </svg>
          )}
          <span
            className="hud-reticle__dot rounded-full"
            style={{
              backgroundColor: reticleAccent,
              boxShadow: isChargingAny
                ? `0 0 12px ${reticleAccent}`
                : '0 0 4px rgba(0, 0, 0, 0.9), 0 0 6px rgba(214, 188, 117, 0.55)',
            }}
          />
          <span className="hud-reticle__tick hud-reticle__tick--n" />
          <span className="hud-reticle__tick hud-reticle__tick--s" />
          <span className="hud-reticle__tick hud-reticle__tick--w" />
          <span className="hud-reticle__tick hud-reticle__tick--e" />
        </div>
      </div>

      {/* Bottom Center: Contextual Feedback & Spell Ability Bar */}
      <div className="pointer-events-none mx-auto flex max-w-full flex-col items-center gap-1.5">
        {!telemetry.pointerLocked && !isChargingAny && (
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="hud-prompt-chip pointer-events-auto inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap px-3.5 py-1 font-display text-[11px] font-medium tracking-[0.06em] text-[#f0dfb0]"
          >
            <MousePointerClick className="h-3.5 w-3.5 text-[#d5b75f]" />
            <span>Click World to Lock Camera</span>
          </button>
        )}

        {telemetry.guardAlert && (
          <div
            id="guard-alert-banner"
            className="hud-context-banner flex items-center gap-2 border-[#c85e54]/55 text-[#f6dad2]"
          >
            <img
              src={assetUrl('/assets/ui/kenney-icons/warning.png')}
              alt=""
              className="h-3.5 w-3.5 shrink-0 object-contain opacity-90"
              draggable={false}
            />
            <span className="font-display text-[11px] font-semibold tracking-[0.06em]">
              {telemetry.guardAlert}
            </span>
          </div>
        )}

        {telemetry.nearbyInteractablePrompt && !isChargingAny && (
          <div
            id="interactable-prompt"
            className="hud-context-banner flex items-center gap-2 border-[#d7bd70]/50 text-[#f4e2a6]"
          >
            <img
              src={assetUrl('/assets/ui/kenney-icons/door.png')}
              alt=""
              className="h-3.5 w-3.5 shrink-0 object-contain opacity-90"
              draggable={false}
            />
            <span className="font-display text-[11px] font-medium tracking-[0.06em]">
              {telemetry.nearbyInteractablePrompt}
            </span>
          </div>
        )}

        {telemetry.runeDrawing ? (
          <div
            id="rune-drawing-status"
            className="hud-context-banner border-[#c0a3ed]/50 text-[#ebe0fb]"
          >
            <span className="font-display text-[11px] font-semibold tracking-[0.08em] text-[#d5c0f4]">
              Drawing Rune
            </span>
            <span className="mx-1.5 text-[#9384a8]" aria-hidden="true">·</span>
            <span className="font-mono-num text-[11px] text-[#f3dca0]">
              {telemetry.runePointCount} pts
            </span>
            <span className="mx-1.5 text-[#9384a8]" aria-hidden="true">·</span>
            <span className="text-[12px] text-[#dcd3e8]">
              {telemetry.runeSource === 'webcam'
                ? 'Close fist to cast · Open hand cancels'
                : 'Release R to cast · Right-Click / Esc cancels'}
            </span>
          </div>
        ) : telemetry.fireballCharging ? (
          <div
            id="fireball-charging-status"
            className="hud-context-banner hud-charge-banner border-[#f4a064]/55 text-[#fde7d3]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-display text-[11px] font-semibold tracking-[0.08em] text-[#f7b17e]">
                Charging Fireball
              </span>
              <span className="font-mono-num text-[11px] font-medium text-[#fff0d8]">
                {fireballChargePct}%
              </span>
            </div>
            <div
              className="hud-charge-banner__track"
              role="progressbar"
              aria-label="Fireball charge"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={fireballChargePct}
            >
              <div
                className="hud-charge-banner__fill"
                style={{
                  background: 'linear-gradient(90deg, #b84a1b 0%, #f4a064 65%, #ffe09e 100%)',
                  transform: `scaleX(${Math.max(0, Math.min(1, telemetry.fireballChargeRatio)).toFixed(4)})`,
                }}
              />
            </div>
            <div className="text-center text-[11px] leading-none text-[#e5cfb7]">
              {telemetry.webcamActiveSpellMode === 'fireball_charging'
                ? 'Release pinch to launch'
                : 'Release 1 to launch'}
            </div>
          </div>
        ) : telemetry.lightningCharging ? (
          <div
            id="lightning-charging-status"
            className="hud-context-banner hud-charge-banner border-[#75d9e7]/55 text-[#dff8fc]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-display text-[11px] font-semibold tracking-[0.08em] text-[#8be2ee]">
                Stormcall Charging
              </span>
              <span className="font-mono-num text-[11px] font-medium text-[#eefcff]">
                {lightningChargePct}%
              </span>
            </div>
            <div
              className="hud-charge-banner__track"
              role="progressbar"
              aria-label="Stormcall charge"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={lightningChargePct}
            >
              <div
                className="hud-charge-banner__fill"
                style={{
                  background: 'linear-gradient(90deg, #1b7e96 0%, #67d8e8 68%, #daf8ff 100%)',
                  transform: `scaleX(${Math.max(0, Math.min(1, telemetry.lightningChargeRatio)).toFixed(4)})`,
                }}
              />
            </div>
            <div className="text-center text-[11px] leading-none text-[#c6e4ea]">
              {telemetry.lightningSource === 'webcam'
                ? 'Thumbs down fist to strike · Open hand cancels'
                : 'Release 2 to strike'}
            </div>
          </div>
        ) : telemetry.lightningFeedback ? (
          <div
            id="lightning-feedback-banner"
            className="hud-context-banner border-[#75d9e7]/45 font-display text-[11px] font-medium tracking-[0.06em] text-[#c7f2f8]"
          >
            {telemetry.lightningFeedback}
          </div>
        ) : telemetry.runeFeedback ? (
          <div
            id="rune-feedback-banner"
            className={`hud-context-banner font-display text-[11px] font-medium tracking-[0.06em] ${
              isReleasedFeedback
                ? 'border-[#c0a3ed]/45 text-[#dfd0f8]'
                : 'border-[#d7bd70]/45 text-[#f0dca0]'
            }`}
          >
            {telemetry.runeFeedback}
          </div>
        ) : showWebcamStatusBanner ? (
          <div
            id="webcam-stormcall-status"
            className="hud-context-banner flex items-center gap-2 border-[#a58b4f]/35 text-[11px] text-[#ded3bc]"
          >
            {!telemetry.webcamHandDetected ? (
              <span className="font-display text-[10px] tracking-[0.1em] text-[#e8c67d]">
                Hand not detected
              </span>
            ) : (
              <>
                <span
                  className={`font-display text-[10px] tracking-[0.1em] ${
                    stormcallReadyForGesture ? 'text-[#8be2ee]' : 'text-[#aba292]'
                  }`}
                >
                  {stormcallReadyForGesture ? 'Stormcall ready' : 'Stormcall recharging'}
                </span>
                <span className="text-[#877b65]" aria-hidden="true">·</span>
                <span className="text-[#d6c9e8]">Index to draw · Thumbs up Stormcall</span>
              </>
            )}
          </div>
        ) : null}

        <SpellAbilityBar
          telemetry={telemetry}
          onSpellSlotPointerDown={onSpellSlotPointerDown}
          onSpellSlotPointerUp={onSpellSlotPointerUp}
          onSpellSlotCancel={onSpellSlotCancel}
          onSpellSlotActivate={onSpellSlotActivate}
        />
      </div>

      <WebcamPreview
        telemetry={telemetry}
        mirrorCamera={mirrorCamera}
        onEnableWebcam={onEnableWebcam}
        onDisableWebcam={onDisableWebcam}
        onAttachVideo={onAttachWebcamVideo}
      />
    </div>
  );
};
