import React from 'react';
import { HelpCircle, Settings, LogOut, MousePointerClick } from 'lucide-react';
import { GAME_CONFIG } from '../game/GameConfig';
import { SandboxTelemetry } from '../game/SandboxEngine';

interface GameHUDProps {
  telemetry: SandboxTelemetry;
  onRequestPointerLock: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
  onExitToMenu: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  telemetry,
  onRequestPointerLock,
  onOpenHelp,
  onOpenSettings,
  onExitToMenu,
}) => {
  const hpPct = Math.max(0, Math.min(100, (telemetry.health / GAME_CONFIG.player.maxHealth) * 100));
  const manaPct = Math.max(0, Math.min(100, (telemetry.mana / GAME_CONFIG.player.maxMana) * 100));

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Top Row: Wizard Vitals (Left) & Actions (Right) */}
      <div className="flex items-start justify-between gap-4">
        <div className="hud-panel rounded-lg p-3.5 w-64 pointer-events-auto">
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

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenHelp}
            className="hud-panel px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
            <span>Controls</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="hud-panel px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5 text-sky-400" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={onExitToMenu}
            className="hud-panel px-3 py-2 rounded-lg text-xs font-medium text-rose-200 hover:text-white flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>Title</span>
          </button>
        </div>
      </div>

      {/* Center Aiming Crosshair */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center">
        <div
          className="relative flex items-center justify-center transition-transform duration-75"
          style={{
            width: telemetry.fireballCharging ? '28px' : '20px',
            height: telemetry.fireballCharging ? '28px' : '20px',
          }}
        >
          <span
            className="rounded-full transition-all duration-75"
            style={{
              width: telemetry.fireballCharging ? '8px' : '6px',
              height: telemetry.fireballCharging ? '8px' : '6px',
              backgroundColor: telemetry.fireballCharging ? '#fb923c' : '#fcd34d',
              boxShadow: telemetry.fireballCharging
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

      {/* Pointer Lock Helper Prompt when cursor is unlocked */}
      {!telemetry.pointerLocked && (
        <div className="mx-auto pointer-events-auto">
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="hud-panel px-4 py-2.5 rounded-lg text-xs font-medium text-amber-200 hover:text-white border-amber-400/35 flex items-center gap-2 shadow-lg"
          >
            <MousePointerClick className="w-4 h-4 text-amber-400" />
            <span>Click to Lock Mouse Camera · Press Esc Anytime to Release Cursor</span>
          </button>
        </div>
      )}

      {/* Bottom Dock: Fireball Spell Slot + Controls Strip */}
      <div className="mx-auto flex flex-col items-center gap-2">
        <div className="hud-panel px-3.5 py-2 rounded-lg flex items-center gap-3 min-w-[230px]">
          <div className="w-7 h-7 rounded bg-orange-500/20 border border-orange-400/50 flex items-center justify-center font-mono-num text-xs font-bold text-orange-300">
            1
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-semibold text-amber-200">
                {telemetry.fireballCharging ? 'Charging Fireball' : 'Fireball'}
              </span>
              <span className="font-mono-num text-[10px] text-sky-300">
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

        <div className="hud-panel px-4 py-1.5 rounded-lg text-[11px] text-slate-300">
          WASD Move · Shift Sprint · Space Jump · Hold 1 Fireball · Mouse Look · Esc Release Cursor
        </div>
      </div>
    </div>
  );
};
