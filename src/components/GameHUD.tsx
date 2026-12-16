import React, { useState } from 'react';
import { HelpCircle, Settings, LogOut, MousePointerClick, BookOpen, X } from 'lucide-react';
import { GAME_CONFIG } from '../game/GameConfig';
import { SandboxTelemetry } from '../game/SandboxEngine';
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
  onExitToMenu: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  telemetry,
  mirrorCamera,
  onRequestPointerLock,
  onEnableWebcam,
  onDisableWebcam,
  onAttachWebcamVideo,
  onOpenHelp,
  onOpenSettings,
  onExitToMenu,
}) => {
  const [showCompactControls, setShowCompactControls] = useState(false);

  const hpPct = Math.max(0, Math.min(100, (telemetry.health / GAME_CONFIG.player.maxHealth) * 100));
  const manaPct = Math.max(0, Math.min(100, (telemetry.mana / GAME_CONFIG.player.maxMana) * 100));

  const isWebcamReady = telemetry.webcamEnabled && telemetry.webcamStatus === 'ready';
  const showShowOneFingerHint =
    isWebcamReady &&
    !telemetry.runeDrawing &&
    !telemetry.fireballCharging &&
    !telemetry.lightningCharging &&
    !telemetry.runeFeedback;

  const isReleasedFeedback = telemetry.runeFeedback === 'RUNE RELEASED.';
  const aetherstepCooldownSec =
    telemetry.aetherstepCooldownRatio * GAME_CONFIG.player.aetherstep.cooldownSec;

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Top Row: Wizard Vitals (Left) & Compact Actions (Right) */}
      <div className="flex items-start justify-between gap-4">
        <div className="hud-panel rounded-lg p-3.5 w-60 pointer-events-auto">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-amber-300">{telemetry.zoneName}</span>
            <span className="font-mono-num text-[11px] text-slate-400">
              {Math.round(telemetry.position.x)}, {Math.round(telemetry.position.z)}
            </span>
          </div>

          <div className="mb-2">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-slate-300">Health</span>
              <span className="font-mono-num text-white">{telemetry.health} / 100</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-emerald-500" style={{ width: `${hpPct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-slate-300">Mana</span>
              <span className="font-mono-num text-sky-300">{telemetry.mana} / 100</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-sky-400" style={{ width: `${manaPct}%` }} />
            </div>
          </div>
        </div>

        <div className="relative flex flex-col items-end gap-2 pointer-events-auto">
          <div className="flex items-center gap-2">
            <button
              id="compact-controls-btn"
              type="button"
              onClick={() => setShowCompactControls((v) => !v)}
              aria-expanded={showCompactControls}
              className={`hud-panel px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                showCompactControls
                  ? 'border-amber-400/60 text-amber-200'
                  : 'text-slate-200 hover:text-white'
              }`}
              title="Toggle Quick Controls"
            >
              <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
              <span>CONTROLS</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="hud-panel px-2.5 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5"
            >
              <Settings className="w-3.5 h-3.5 text-sky-400" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={onExitToMenu}
              className="hud-panel px-2.5 py-2 rounded-lg text-xs font-medium text-rose-200 hover:text-white flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span>Title</span>
            </button>
          </div>

          {/* Compact Toggleable Controls Panel (anchored top-right, clear of crosshair) */}
          {showCompactControls && (
            <div
              id="compact-controls-panel"
              className="hud-panel w-72 rounded-xl p-3.5 shadow-2xl border border-amber-400/30 text-xs text-slate-200 space-y-2.5"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <span className="font-semibold text-amber-300">Quick Controls</span>
                <button
                  type="button"
                  onClick={() => setShowCompactControls(false)}
                  aria-label="Close Quick Controls"
                  className="p-0.5 rounded text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                <span className="text-slate-400">Move / Sprint</span>
                <span className="font-mono-num text-white text-right">WASD / Shift</span>
                <span className="text-slate-400">Jump</span>
                <span className="font-mono-num text-white text-right">Space</span>
                <span className="text-teal-300">Aetherstep</span>
                <span className="font-mono-num text-teal-200 text-right">Q</span>
                <span className="text-slate-400">Camera / Free</span>
                <span className="font-mono-num text-white text-right">Mouse / Esc</span>
                <span className="text-slate-400">Camera View</span>
                <span className="font-mono-num text-amber-200 text-right">F5</span>
                <span className="text-orange-300">Fireball</span>
                <span className="font-mono-num text-amber-200 text-right">Hold 1 · Pinch</span>
                <span className="text-cyan-300">Stormcall</span>
                <span className="font-mono-num text-cyan-200 text-right">Hold 2 · Release</span>
                <span className="text-sky-300">Arcane Rune</span>
                <span className="font-mono-num text-sky-200 text-right">Hold R · 1 Finger</span>
                <span className="text-slate-400">Commit / Cancel</span>
                <span className="font-mono-num text-slate-200 text-right">Fist · Open/R-Clk</span>
              </div>

              <button
                id="open-full-guide-btn"
                type="button"
                onClick={() => {
                  setShowCompactControls(false);
                  onOpenHelp();
                }}
                className="w-full py-1.5 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-medium text-amber-200 flex items-center justify-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Full How To Play Guide</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Virtual Drawing Cursor Indicator while drawing */}
      {telemetry.runeDrawing && (
        <div
          id="rune-draw-cursor"
          className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 z-20"
          style={{
            left: `${(telemetry.runeCursor.x * 100).toFixed(2)}%`,
            top: `${(telemetry.runeCursor.y * 100).toFixed(2)}%`,
          }}
        >
          <div className="w-6 h-6 rounded-full border border-sky-300/80 bg-sky-400/15 shadow-[0_0_16px_rgba(56,189,248,0.85)] flex items-center justify-center">
            <span className="w-2 h-2 rounded-full bg-amber-200 shadow-[0_0_8px_rgba(254,240,138,0.95)]" />
          </div>
        </div>
      )}

      {/* Center Aiming Crosshair */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center">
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
                ? '#38bdf8'
                : telemetry.lightningCharging
                  ? '#67e8f9'
                : telemetry.fireballCharging
                  ? '#fb923c'
                  : '#fcd34d',
              boxShadow: telemetry.runeDrawing
                ? '0 0 14px rgba(56, 189, 248, 0.95)'
                : telemetry.lightningCharging
                  ? '0 0 14px rgba(103, 232, 249, 0.95)'
                : telemetry.fireballCharging
                  ? '0 0 14px rgba(249, 115, 22, 0.95)'
                  : '0 0 6px rgba(251, 191, 36, 0.9)',
            }}
          />
          <span className="absolute top-0 w-[1.5px] h-1.5 bg-white/80" />
          <span className="absolute bottom-0 w-[1.5px] h-1.5 bg-white/80" />
          <span className="absolute left-0 h-[1.5px] w-1.5 bg-white/80" />
          <span className="absolute right-0 h-[1.5px] w-1.5 bg-white/80" />
        </div>
      </div>

      {/* Bottom Dock: Pointer Lock Prompt + Contextual Spell Prompts + Compact Spell Slots */}
      <div className="mx-auto flex flex-col items-center gap-2">
        {!telemetry.pointerLocked &&
          !telemetry.runeDrawing &&
          !telemetry.fireballCharging &&
          !telemetry.lightningCharging && (
          <div className="pointer-events-auto">
            <button
              type="button"
              onClick={onRequestPointerLock}
              className="hud-panel px-3 py-1 rounded-lg text-[11px] font-medium text-amber-200 hover:text-white border-amber-400/35 flex items-center gap-1.5 shadow-lg"
            >
              <MousePointerClick className="w-3.5 h-3.5 text-amber-400" />
              <span>Click World to Lock Camera</span>
            </button>
          </div>
        )}

        {/* Contextual Spell Instruction / Clear 4-Step Rune Feedback */}
        {telemetry.runeDrawing ? (
          <div
            id="rune-drawing-status"
            className="hud-panel px-4 py-1.5 rounded-lg border-sky-400/50 text-xs font-medium text-sky-100 flex items-center gap-2 shadow-lg"
          >
            <span className="font-bold tracking-wide text-sky-300">DRAW YOUR RUNE.</span>
            <span className="text-slate-500">·</span>
            <span className="font-mono-num text-amber-200">{telemetry.runePointCount} pts</span>
            <span className="text-slate-500">·</span>
            <span
              className={
                telemetry.runeSource === 'webcam' && telemetry.webcamGesture === 'closed_fist'
                  ? 'font-semibold text-amber-300'
                  : 'text-slate-200'
              }
            >
              {telemetry.runeSource === 'webcam'
                ? 'Close fist to cast. Open hand cancels.'
                : 'Release R to cast · Right-Click / Esc cancels'}
            </span>
          </div>
        ) : telemetry.fireballCharging ? (
          <div
            id="fireball-charging-status"
            className="hud-panel px-4 py-1.5 rounded-lg border-orange-400/50 text-xs font-medium text-orange-200 flex items-center gap-2 shadow-lg"
          >
            <span className="font-bold tracking-wide text-orange-300">CHARGING FIREBALL</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-200">
              {telemetry.webcamActiveSpellMode === 'fireball_charging'
                ? 'Release pinch to launch'
                : 'Release 1 to launch'}
            </span>
          </div>
        ) : telemetry.lightningCharging ? (
          <div
            id="lightning-charging-status"
            className="hud-panel px-4 py-1.5 rounded-lg border-cyan-300/55 text-xs font-medium text-cyan-100 flex items-center gap-2 shadow-lg"
          >
            <span className="font-bold tracking-wide text-cyan-200">CHARGING STORMCALL</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-200">
              {Math.round(telemetry.lightningChargeRatio * 100)}% · Release 2 to strike
            </span>
          </div>
        ) : telemetry.lightningFeedback ? (
          <div
            id="lightning-feedback-banner"
            className="hud-panel px-4 py-1.5 rounded-lg border-cyan-300/45 text-xs font-semibold text-cyan-100 shadow-lg"
          >
            {telemetry.lightningFeedback}
          </div>
        ) : telemetry.runeFeedback ? (
          <div
            id="rune-feedback-banner"
            className={`hud-panel px-4 py-1.5 rounded-lg text-xs font-semibold shadow-lg ${
              isReleasedFeedback
                ? 'border-sky-400/60 text-sky-200'
                : 'border-amber-400/45 text-amber-200'
            }`}
          >
            {telemetry.runeFeedback}
          </div>
        ) : showShowOneFingerHint ? (
          <div
            id="rune-idle-hint"
            className="hud-panel px-3.5 py-1 rounded-lg border-sky-400/30 text-[11px] font-medium text-sky-200"
          >
            Show one finger to begin.
          </div>
        ) : null}

        <div className="flex flex-wrap justify-center items-stretch gap-2.5 max-w-full">
          {/* Aetherstep Slot [Q] */}
          <div
            id="aetherstep-slot"
            className={`hud-panel px-2.5 py-2 rounded-lg flex items-center gap-2.5 min-w-[152px] transition-colors ${
              telemetry.aetherstepState === 'dashing' ? 'border-teal-300/70' : ''
            }`}
          >
            <div className="w-6 h-6 rounded bg-teal-500/20 border border-teal-400/50 flex items-center justify-center font-mono-num text-xs font-bold text-teal-300 shrink-0">
              Q
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                <span className="font-semibold text-teal-200 truncate">
                  {telemetry.aetherstepState === 'dashing' ? 'Dashing' : 'Aetherstep'}
                </span>
                <span
                  className={`font-mono-num text-[10px] shrink-0 ${
                    telemetry.aetherstepState === 'ready'
                      ? 'text-teal-300'
                      : telemetry.aetherstepState === 'dashing'
                        ? 'text-cyan-200'
                        : 'text-slate-400'
                  }`}
                >
                  {telemetry.aetherstepState === 'ready'
                    ? 'Ready'
                    : telemetry.aetherstepState === 'dashing'
                      ? 'Dash'
                      : `${aetherstepCooldownSec.toFixed(1)}s`}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width:
                      telemetry.aetherstepState === 'dashing'
                        ? '100%'
                        : `${Math.round((1 - telemetry.aetherstepCooldownRatio) * 100)}%`,
                    backgroundColor:
                      telemetry.aetherstepState === 'dashing'
                        ? '#5eead4'
                        : telemetry.aetherstepState === 'cooldown'
                          ? '#64748b'
                          : '#2dd4bf',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Fireball Slot [1] */}
          <div
            className={`hud-panel px-2.5 py-2 rounded-lg flex items-center gap-2.5 min-w-[152px] transition-colors ${
              telemetry.fireballCharging ? 'border-orange-400/60' : ''
            }`}
          >
            <div className="w-6 h-6 rounded bg-orange-500/20 border border-orange-400/50 flex items-center justify-center font-mono-num text-xs font-bold text-orange-300 shrink-0">
              1
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                <span className="font-semibold text-amber-200 truncate">
                  {telemetry.fireballCharging ? 'Charging...' : 'Fireball'}
                </span>
                <span className="font-mono-num text-[10px] text-sky-300 shrink-0">
                  {GAME_CONFIG.spells.fireball.manaCost} MP
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: telemetry.fireballCharging
                      ? `${Math.max(12, Math.round(telemetry.fireballChargeRatio * 100))}%`
                      : `${Math.round((1 - telemetry.fireballCooldownRatio) * 100)}%`,
                    backgroundColor: telemetry.fireballCharging
                      ? '#f97316'
                      : telemetry.fireballCooldownRatio > 0
                        ? '#64748b'
                        : '#f59e0b',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Stormcall Slot [2] */}
          <div
            id="stormcall-slot"
            className={`hud-panel px-2.5 py-2 rounded-lg flex items-center gap-2.5 min-w-[152px] transition-colors ${
              telemetry.lightningCharging ? 'border-cyan-300/60' : ''
            }`}
          >
            <div className="w-6 h-6 rounded bg-cyan-500/20 border border-cyan-300/50 flex items-center justify-center font-mono-num text-xs font-bold text-cyan-200 shrink-0">
              2
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                <span className="font-semibold text-cyan-200 truncate">
                  {telemetry.lightningCharging ? 'Charging...' : 'Stormcall'}
                </span>
                <span className="font-mono-num text-[10px] text-sky-300 shrink-0">
                  {GAME_CONFIG.spells.lightning.manaCost} MP
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: telemetry.lightningCharging
                      ? `${Math.max(12, Math.round(telemetry.lightningChargeRatio * 100))}%`
                      : `${Math.round((1 - telemetry.lightningCooldownRatio) * 100)}%`,
                    backgroundColor: telemetry.lightningCharging
                      ? '#67e8f9'
                      : telemetry.lightningCooldownRatio > 0
                        ? '#64748b'
                        : telemetry.mana < GAME_CONFIG.spells.lightning.manaCost
                          ? '#475569'
                          : '#22d3ee',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Arcane Rune Slot [R] */}
          <div
            id="arcane-rune-slot"
            className={`hud-panel px-2.5 py-2 rounded-lg flex items-center gap-2.5 min-w-[164px] transition-colors ${
              telemetry.runeDrawing ? 'border-sky-400/60' : ''
            }`}
          >
            <div className="w-6 h-6 rounded bg-sky-500/20 border border-sky-400/50 flex items-center justify-center font-mono-num text-xs font-bold text-sky-300 shrink-0">
              R
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-semibold text-sky-200">
                  {telemetry.runeDrawing ? 'DRAW YOUR RUNE.' : 'Arcane Rune'}
                </span>
                <span className="font-mono-num text-[10px] text-sky-300">
                  {telemetry.runeDrawing
                    ? `${telemetry.runePointCount} pts`
                    : `${GAME_CONFIG.spells.arcaneRune.manaCost} MP`}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: telemetry.runeDrawing
                      ? `${Math.min(100, Math.max(12, Math.round((telemetry.runePointCount / 40) * 100)))}%`
                      : `${Math.round((1 - telemetry.runeCooldownRatio) * 100)}%`,
                    backgroundColor: telemetry.runeDrawing
                      ? '#38bdf8'
                      : telemetry.runeCooldownRatio > 0
                        ? '#64748b'
                        : telemetry.mana < GAME_CONFIG.spells.arcaneRune.manaCost
                          ? '#475569'
                          : '#0ea5e9',
                  }}
                />
              </div>
            </div>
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
