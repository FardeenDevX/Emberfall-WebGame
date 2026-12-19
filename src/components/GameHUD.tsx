import {assetUrl} from '../game/AssetPaths';
import React, { useState } from 'react';
import { HelpCircle, Settings, LogOut, MousePointerClick, BookOpen, X } from 'lucide-react';
import { GAME_CONFIG } from '../game/GameConfig';
import { SandboxTelemetry } from '../game/SandboxEngine';
import { SpellSlotId } from '../game/SpellInput';
import { WebcamPreview } from './WebcamPreview';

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

interface SpellSlotProps {
  id: string;
  spellId: SpellSlotId;
  keyLabel: string;
  name: string;
  icon: string;
  accent: string;
  iconHue: string;
  manaCost: number;
  mana: number;
  cooldownRatio: number;
  active: boolean;
  status: string;
  onPointerDown: (slot: SpellSlotId, clientX: number, clientY: number) => void;
  onPointerUp: (slot: SpellSlotId) => void;
  onPointerCancel: (slot: SpellSlotId) => void;
  onActivate: (slot: SpellSlotId) => void;
}

const SpellSlot: React.FC<SpellSlotProps> = ({
  id,
  spellId,
  keyLabel,
  name,
  icon,
  accent,
  iconHue,
  manaCost,
  mana,
  cooldownRatio,
  active,
  status,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onActivate,
}) => {
  const locked = manaCost > 0 && mana < manaCost;
  const slotStyle: React.CSSProperties & { '--spell-glow': string; '--spell-hue': string } = {
    '--spell-glow': accent,
    '--spell-hue': iconHue,
  };
  const cooldownStyle: React.CSSProperties & { '--cooldown-progress': string } = {
    '--cooldown-progress': `${Math.round(cooldownRatio * 100)}%`,
  };

  return (
    <button
      id={id}
      type="button"
      aria-pressed={active}
      aria-label={`${keyLabel}: ${name}${locked ? ', insufficient mana' : ''}`}
      title={`${keyLabel} · ${name} · ${status}${manaCost ? ` · ${manaCost} mana` : ''}`}
      className={`spell-slot ${active ? 'is-selected' : ''} ${
        locked ? 'is-locked' : ''
      }`}
      style={slotStyle}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        onPointerDown(spellId, event.clientX, event.clientY);
      }}
      onPointerUp={() => onPointerUp(spellId)}
      onPointerCancel={() => onPointerCancel(spellId)}
      onClick={(event) => {
        if (event.detail === 0 || spellId === 'aetherstep') onActivate(spellId);
      }}
    >
      <span
        className="absolute left-[8px] top-[5px] z-[2] font-display text-[13px] font-bold"
        style={{ color: accent }}
      >
        {keyLabel}
      </span>
      <img className="spell-icon" src={icon} alt="" draggable={false} />
      <span
        className="mt-0.5 max-w-full truncate font-display text-[11px] leading-none"
        style={{ color: accent }}
      >
        {name}
      </span>
      {cooldownRatio > 0 && !active && (
        <div
          className="spell-cooldown"
          aria-hidden="true"
          style={cooldownStyle}
        >
          <img
            src={assetUrl('/assets/ui/cooldown/cooldown_overlay_radial.png')}
            alt=""
            draggable={false}
          />
        </div>
      )}
    </button>
  );
};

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
  const manaPct = Math.max(
    0,
    Math.min(100, (telemetry.mana / GAME_CONFIG.player.maxMana) * 100)
  );
  const manaOrbStyle: React.CSSProperties & { '--mana-fill': string } = {
    '--mana-fill': `${manaPct}%`,
  };
  const isWebcamReady = telemetry.webcamEnabled && telemetry.webcamStatus === 'ready';
  const showWebcamStatusBanner =
    isWebcamReady &&
    !telemetry.runeDrawing &&
    !telemetry.fireballCharging &&
    !telemetry.lightningCharging &&
    !telemetry.lightningFeedback &&
    !telemetry.runeFeedback;
  const stormcallReadyForGesture =
    telemetry.lightningCooldownRatio <= 0 &&
    telemetry.mana >= GAME_CONFIG.spells.lightning.manaCost;
  const isReleasedFeedback = telemetry.runeFeedback === 'RUNE RELEASED.';
  const aetherstepActive = telemetry.aetherstepState === 'dashing';

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 md:p-6">
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <div
          id="mana-indicator"
          className="rpg-panel pointer-events-auto flex min-w-[178px] items-center gap-2 px-1.5 py-1"
          aria-label={`Mana ${telemetry.mana} of ${GAME_CONFIG.player.maxMana}`}
        >
          <div className="mana-orb" style={manaOrbStyle} aria-hidden="true">
            <img src={assetUrl('/assets/ui/mana/globe_socket_back.png')} alt="" draggable={false} />
            <img
              className="mana-orb__liquid"
              src={assetUrl('/assets/ui/mana/globe_liquid_cobalt.png')}
              alt=""
              draggable={false}
            />
            <img src={assetUrl('/assets/ui/mana/globe_glass_overlay.png')} alt="" draggable={false} />
            <img src={assetUrl('/assets/ui/mana/globe_bezel_ornate.png')} alt="" draggable={false} />
          </div>
          <div className="min-w-0">
            <div className="font-display text-[11px] uppercase tracking-[0.12em] text-[#d7bd70]">
              Mana
            </div>
            <div className="font-mono-num text-base leading-tight text-[#e2efff]">
              {telemetry.mana}
              <span className="text-[12px] text-slate-300">
                {' '}
                / {GAME_CONFIG.player.maxMana}
              </span>
            </div>
            <div className="font-mono-num text-[10px] text-slate-300">
              {Math.round(manaPct)}%
            </div>
          </div>
        </div>

        <div className="relative flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              id="grimoire-hud-btn"
              type="button"
              onClick={onOpenGrimoire}
              aria-expanded={grimoireOpen}
              aria-label="Open Arcane Grimoire (B)"
              title="Arcane Grimoire (B)"
              className="rpg-button min-h-10 px-2.5 py-1 text-[11px] sm:px-3"
            >
              <img
                src={assetUrl('/assets/ui/spell-icons/grimoire.png')}
                alt=""
                className="mr-1 h-4 w-4 object-contain"
                draggable={false}
              />
              <span className="hidden sm:inline">Grimoire</span>
              <span className="ml-1 font-mono-num text-[10px] text-[#f3dca0]">[B]</span>
            </button>
            <button
              id="compact-controls-btn"
              type="button"
              onClick={() => setShowCompactControls((value) => !value)}
              aria-expanded={showCompactControls}
              className="rpg-button min-h-10 px-2.5 py-1 text-[11px] sm:px-3"
              title="Toggle Quick Controls"
            >
              <HelpCircle className="mr-1 h-4 w-4 text-[#d5b75f]" />
              Controls
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rpg-square-button h-10 w-10 p-0"
              aria-label="Settings"
              title="Settings"
            >
              <Settings className="h-[18px] w-[18px] text-[#d5e0e4]" />
            </button>
            <button
              type="button"
              onClick={onExitToMenu}
              className="rpg-square-button h-10 w-10 p-0"
              aria-label="Return to title"
              title="Return to title"
            >
              <LogOut className="h-[18px] w-[18px] text-[#e8ab74]" />
            </button>
          </div>

          {showCompactControls && (
            <div
              id="compact-controls-panel"
              className="rpg-panel w-64 p-3 text-[12px] text-slate-100 sm:w-72"
            >
              <div className="mb-1.5 flex items-center justify-between border-b border-[#a58b4f]/30 pb-1">
                <span className="font-display text-sm text-[#e4c66b]">Quick Controls</span>
                <button
                  type="button"
                  onClick={() => setShowCompactControls(false)}
                  aria-label="Close Quick Controls"
                  className="rpg-square-button h-8 w-8 p-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                <span className="text-slate-300">Move / Sprint</span>
                <span className="text-right font-mono-num text-white">WASD / Shift</span>
                <span className="text-slate-400">Jump / Camera</span>
                <span className="text-right font-mono-num text-white">Space / F5</span>
                <span className="text-orange-300">Fireball</span>
                <span className="text-right font-mono-num text-orange-200">Hold 1 · Release</span>
                <span className="text-cyan-300">Stormcall</span>
                <span className="text-right font-mono-num text-cyan-200">Hold 2 · Release</span>
                <span className="text-violet-300">Arcane Rune</span>
                <span className="text-right font-mono-num text-violet-200">Hold R · Trace</span>
                <span className="text-amber-200">Aetherstep</span>
                <span className="text-right font-mono-num text-amber-100">Q</span>
                <span className="text-amber-200">Doors / Gates</span>
                <span className="text-right font-mono-num text-amber-100">E</span>
                <span className="text-amber-200">Grimoire</span>
                <span className="text-right font-mono-num text-amber-100">B</span>
              </div>
              <button
                id="open-full-guide-btn"
                type="button"
                onClick={() => {
                  setShowCompactControls(false);
                  onOpenHelp();
                }}
                className="rpg-button mt-2 min-h-10 w-full px-3 py-1 text-[11px]"
              >
                <BookOpen className="mr-1.5 h-3.5 w-3.5" />
                How to Play
              </button>
            </div>
          )}
        </div>
      </div>

      {telemetry.runeDrawing && (
        <div
          id="rune-draw-cursor"
          className="fixed z-20 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{
            left: `${(telemetry.runeCursor.x * 100).toFixed(2)}%`,
            top: `${(telemetry.runeCursor.y * 100).toFixed(2)}%`,
          }}
        >
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-violet-300/80 bg-violet-400/15 shadow-[0_0_16px_rgba(167,139,250,0.65)]">
            <span className="h-2 w-2 rounded-full bg-amber-200 shadow-[0_0_8px_rgba(254,240,138,0.75)]" />
          </div>
        </div>
      )}

      <div
        id="aiming-crosshair"
        className="fixed left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center pointer-events-none"
      >
        <div
          className="relative flex items-center justify-center transition-transform duration-75"
          style={{
            width:
              telemetry.fireballCharging || telemetry.lightningCharging || telemetry.runeDrawing
                ? '28px'
                : '20px',
            height:
              telemetry.fireballCharging || telemetry.lightningCharging || telemetry.runeDrawing
                ? '28px'
                : '20px',
          }}
        >
          <span
            className="rounded-full transition-all duration-75"
            style={{
              width:
                telemetry.fireballCharging || telemetry.lightningCharging || telemetry.runeDrawing
                  ? '8px'
                  : '6px',
              height:
                telemetry.fireballCharging || telemetry.lightningCharging || telemetry.runeDrawing
                  ? '8px'
                  : '6px',
              backgroundColor: telemetry.runeDrawing
                ? '#a78bfa'
                : telemetry.lightningCharging
                  ? '#67e8f9'
                  : telemetry.fireballCharging
                    ? '#fb923c'
                    : '#d6bc75',
              boxShadow: telemetry.runeDrawing
                ? '0 0 14px rgba(167, 139, 250, 0.8)'
                : telemetry.lightningCharging
                  ? '0 0 14px rgba(103, 232, 249, 0.85)'
                  : telemetry.fireballCharging
                    ? '0 0 14px rgba(249, 115, 22, 0.8)'
                    : '0 0 6px rgba(214, 188, 117, 0.75)',
            }}
          />
          <span className="absolute top-0 h-1.5 w-px bg-white/80" />
          <span className="absolute bottom-0 h-1.5 w-px bg-white/80" />
          <span className="absolute left-0 h-px w-1.5 bg-white/80" />
          <span className="absolute right-0 h-px w-1.5 bg-white/80" />
        </div>
      </div>

      <div className="mx-auto flex flex-col items-center gap-1.5 pointer-events-auto">
        {!telemetry.pointerLocked &&
          !telemetry.runeDrawing &&
          !telemetry.fireballCharging &&
          !telemetry.lightningCharging && (
            <button
              type="button"
              onClick={onRequestPointerLock}
              className="rpg-button min-h-9 px-3 py-1 text-[10px] shadow-lg"
            >
              <MousePointerClick className="mr-1.5 h-3.5 w-3.5 text-[#d5b75f]" />
              Click World to Lock Camera
            </button>
          )}

        {telemetry.guardAlert && (
          <div
            id="guard-alert-banner"
            className="rpg-panel-inset flex items-center gap-1.5 border border-red-400/50 px-3 py-1 font-display text-[11px] text-amber-100 shadow-lg"
          >
            <img
              src={assetUrl('/assets/ui/kenney-icons/warning.png')}
              alt=""
              className="h-3.5 w-3.5 object-contain opacity-90"
              draggable={false}
            />
            <span>{telemetry.guardAlert}</span>
          </div>
        )}

        {telemetry.nearbyInteractablePrompt &&
          !telemetry.runeDrawing &&
          !telemetry.fireballCharging &&
          !telemetry.lightningCharging && (
            <div
              id="interactable-prompt"
              className="rpg-panel-inset flex items-center gap-1.5 border border-[#d7bd70]/55 px-3 py-1 font-display text-[11px] text-[#f4e2a6] shadow-lg"
            >
              <img
                src={assetUrl('/assets/ui/kenney-icons/door.png')}
                alt=""
                className="h-3.5 w-3.5 object-contain opacity-90"
                draggable={false}
              />
              <span>{telemetry.nearbyInteractablePrompt}</span>
            </div>
          )}

        {telemetry.runeDrawing ? (
          <div
            id="rune-drawing-status"
            className="rpg-panel-inset px-3 py-1 text-[11px] text-violet-100 shadow-lg"
          >
            <span className="font-display font-bold text-violet-300">DRAW YOUR RUNE.</span>
            <span className="mx-1.5 text-slate-500">·</span>
            <span className="font-mono-num text-amber-200">{telemetry.runePointCount} pts</span>
            <span className="mx-1.5 text-slate-500">·</span>
            {telemetry.runeSource === 'webcam'
              ? 'Close fist to cast · Open hand cancels'
              : 'Release R to cast · Right-Click / Esc cancels'}
          </div>
        ) : telemetry.fireballCharging ? (
          <div
            id="fireball-charging-status"
            className="rpg-panel-inset px-3 py-1 text-[11px] text-orange-100 shadow-lg"
          >
            <span className="font-display text-orange-300">CHARGING FIREBALL</span>
            <span className="mx-1.5 text-slate-500">·</span>
            {telemetry.webcamActiveSpellMode === 'fireball_charging'
              ? 'Release pinch to launch'
              : 'Release 1 to launch'}
          </div>
        ) : telemetry.lightningCharging ? (
          <div
            id="lightning-charging-status"
            className="rpg-panel-inset px-3 py-1 text-[11px] text-cyan-100 shadow-lg"
          >
            <span className="font-display text-cyan-200">STORMCALL CHARGING</span>
            <span className="mx-1.5 text-slate-500">·</span>
            <span className="font-mono-num">{Math.round(telemetry.lightningChargeRatio * 100)}%</span>
            <span className="mx-1.5 text-slate-500">·</span>
            {telemetry.lightningSource === 'webcam'
              ? 'Thumbs down fist to strike · Open hand cancels'
              : 'Release 2 to strike'}
          </div>
        ) : telemetry.lightningFeedback ? (
          <div
            id="lightning-feedback-banner"
            className="rpg-panel-inset px-3 py-1 font-display text-[11px] text-cyan-100 shadow-lg"
          >
            {telemetry.lightningFeedback}
          </div>
        ) : telemetry.runeFeedback ? (
          <div
            id="rune-feedback-banner"
            className={`rpg-panel-inset px-3 py-1 font-display text-[11px] shadow-lg ${
              isReleasedFeedback ? 'text-violet-200' : 'text-amber-200'
            }`}
          >
            {telemetry.runeFeedback}
          </div>
        ) : showWebcamStatusBanner ? (
          <div
            id="webcam-stormcall-status"
            className="rpg-panel-inset flex items-center gap-2 px-3 py-1 text-[10px] text-slate-200"
          >
            {!telemetry.webcamHandDetected ? (
              <span className="font-display tracking-wide text-amber-200">HAND NOT DETECTED</span>
            ) : (
              <>
                <span
                  className={`font-display tracking-wide ${
                    stormcallReadyForGesture ? 'text-cyan-200' : 'text-slate-400'
                  }`}
                >
                  {stormcallReadyForGesture ? 'STORMCALL READY' : 'STORMCALL RECHARGING'}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-violet-200">Index to draw · Thumbs up Stormcall</span>
              </>
            )}
          </div>
        ) : null}

        <div
          id="spell-hotbar"
          className="rpg-panel-inset pointer-events-auto rounded-sm p-1.5"
          aria-label="Spell hotbar"
        >
          <div className="spell-dock">
            <SpellSlot
              id="fireball-slot"
              spellId="fireball"
              keyLabel="1"
              name="Fireball"
              icon={assetUrl('/assets/ui/spell-icons/fireball.png')}
              accent="#f4a064"
              iconHue="330deg"
              manaCost={GAME_CONFIG.spells.fireball.manaCost}
              mana={telemetry.mana}
              cooldownRatio={telemetry.fireballCooldownRatio}
              active={telemetry.fireballCharging}
              status={telemetry.fireballCharging ? 'Charging' : 'Cast'}
              onPointerDown={onSpellSlotPointerDown}
              onPointerUp={onSpellSlotPointerUp}
              onPointerCancel={onSpellSlotCancel}
              onActivate={onSpellSlotActivate}
            />
            <SpellSlot
              id="stormcall-slot"
              spellId="stormcall"
              keyLabel="2"
              name="Stormcall"
              icon={assetUrl('/assets/ui/spell-icons/stormcall.png')}
              accent="#75d9e7"
              iconHue="130deg"
              manaCost={GAME_CONFIG.spells.lightning.manaCost}
              mana={telemetry.mana}
              cooldownRatio={telemetry.lightningCooldownRatio}
              active={telemetry.lightningCharging}
              status={telemetry.lightningCharging ? 'Charging' : 'Cast'}
              onPointerDown={onSpellSlotPointerDown}
              onPointerUp={onSpellSlotPointerUp}
              onPointerCancel={onSpellSlotCancel}
              onActivate={onSpellSlotActivate}
            />
            <SpellSlot
              id="arcane-rune-slot"
              spellId="rune"
              keyLabel="R"
              name="Rune"
              icon={assetUrl('/assets/ui/spell-icons/rune.png')}
              accent="#c0a3ed"
              iconHue="220deg"
              manaCost={GAME_CONFIG.spells.arcaneRune.manaCost}
              mana={telemetry.mana}
              cooldownRatio={telemetry.runeCooldownRatio}
              active={telemetry.runeDrawing}
              status={telemetry.runeDrawing ? 'Drawing' : 'Cast'}
              onPointerDown={onSpellSlotPointerDown}
              onPointerUp={onSpellSlotPointerUp}
              onPointerCancel={onSpellSlotCancel}
              onActivate={onSpellSlotActivate}
            />
            <SpellSlot
              id="aetherstep-slot"
              spellId="aetherstep"
              keyLabel="Q"
              name="Aetherstep"
              icon={assetUrl('/assets/ui/spell-icons/aetherstep.png')}
              accent="#cfb875"
              iconHue="0deg"
              manaCost={GAME_CONFIG.player.aetherstep.manaCost}
              mana={telemetry.mana}
              cooldownRatio={
                telemetry.aetherstepState === 'cooldown'
                  ? telemetry.aetherstepCooldownRatio
                  : 0
              }
              active={aetherstepActive}
              status={
                telemetry.aetherstepState === 'dashing'
                  ? 'Dashing'
                  : telemetry.aetherstepState === 'cooldown'
                    ? 'Recharging'
                    : 'Ready'
              }
              onPointerDown={onSpellSlotPointerDown}
              onPointerUp={onSpellSlotPointerUp}
              onPointerCancel={onSpellSlotCancel}
              onActivate={onSpellSlotActivate}
            />
          </div>
        </div>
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
