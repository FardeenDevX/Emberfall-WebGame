import React from 'react';
import { assetUrl } from '../../game/AssetPaths';
import { GAME_CONFIG } from '../../game/GameConfig';
import { SandboxTelemetry } from '../../game/SandboxEngine';
import { SpellSlotId } from '../../game/SpellInput';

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
  chargeRatio?: number;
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
  chargeRatio = 0,
  active,
  status,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onActivate,
}) => {
  const locked = manaCost > 0 && mana < manaCost;
  const clampedCooldown = Math.max(0, Math.min(1, cooldownRatio));
  const clampedCharge = Math.max(0, Math.min(1, chargeRatio));
  const onCooldown = clampedCooldown > 0 && !active;

  const slotStyle: React.CSSProperties & { '--spell-glow': string; '--spell-hue': string } = {
    '--spell-glow': accent,
    '--spell-hue': iconHue,
  };
  const cooldownStyle: React.CSSProperties & { '--cooldown-progress': string } = {
    '--cooldown-progress': `${Math.round(clampedCooldown * 100)}%`,
  };

  return (
    <button
      id={id}
      type="button"
      aria-pressed={active}
      aria-label={`${keyLabel}: ${name}, ${status}${
        locked ? ', insufficient mana' : ''
      }${manaCost > 0 ? `, ${manaCost} mana` : ''}`}
      title={`${keyLabel} · ${name} · ${status}${manaCost > 0 ? ` · ${manaCost} mana` : ''}`}
      className={`spell-slot ${active ? 'is-selected' : ''} ${
        locked ? 'is-locked' : ''
      } ${onCooldown ? 'is-cooldown' : ''}`}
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
        className="spell-slot__key font-display text-[11px] font-bold leading-none"
        style={{ color: locked ? '#9c927d' : accent }}
        aria-hidden="true"
      >
        {keyLabel}
      </span>

      {manaCost > 0 && (
        <span
          className={`spell-slot__cost font-mono-num text-[9px] font-medium leading-none ${
            locked ? 'text-[#f29b91]' : 'text-[#cfc1a1]/80'
          }`}
          aria-hidden="true"
        >
          {manaCost}
        </span>
      )}

      <img className="spell-icon" src={icon} alt="" draggable={false} />

      <span
        className="spell-slot__name max-w-full truncate font-display text-[10px] font-semibold leading-none tracking-[0.04em]"
        style={{ color: locked ? '#a99f8c' : active ? '#fff1cf' : accent }}
      >
        {name}
      </span>

      {active && clampedCharge > 0 && (
        <div
          className="spell-slot__charge-track"
          aria-hidden="true"
        >
          <div
            className="spell-slot__charge-fill"
            style={{
              backgroundColor: accent,
              transform: `scaleX(${clampedCharge.toFixed(4)})`,
              boxShadow: `0 0 6px ${accent}`,
            }}
          />
        </div>
      )}

      {active && clampedCharge <= 0 && (
        <div
          className="spell-slot__active-bar"
          style={{ backgroundColor: accent }}
          aria-hidden="true"
        />
      )}

      {onCooldown && (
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

interface SpellAbilityBarProps {
  telemetry: SandboxTelemetry;
  onSpellSlotPointerDown: (slot: SpellSlotId, clientX: number, clientY: number) => void;
  onSpellSlotPointerUp: (slot: SpellSlotId) => void;
  onSpellSlotCancel: (slot: SpellSlotId) => void;
  onSpellSlotActivate: (slot: SpellSlotId) => void;
}

export const SpellAbilityBar: React.FC<SpellAbilityBarProps> = ({
  telemetry,
  onSpellSlotPointerDown,
  onSpellSlotPointerUp,
  onSpellSlotCancel,
  onSpellSlotActivate,
}) => {
  const aetherstepActive = telemetry.aetherstepState === 'dashing';

  return (
    <div
      id="spell-hotbar"
      className="hud-hotbar-shell pointer-events-auto"
      role="toolbar"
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
          chargeRatio={telemetry.fireballCharging ? telemetry.fireballChargeRatio : 0}
          active={telemetry.fireballCharging}
          status={
            telemetry.fireballCharging
              ? `Charging ${Math.round(telemetry.fireballChargeRatio * 100)}%`
              : telemetry.fireballCooldownRatio > 0
                ? 'Recharging'
                : 'Ready'
          }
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
          chargeRatio={telemetry.lightningCharging ? telemetry.lightningChargeRatio : 0}
          active={telemetry.lightningCharging}
          status={
            telemetry.lightningCharging
              ? `Charging ${Math.round(telemetry.lightningChargeRatio * 100)}%`
              : telemetry.lightningCooldownRatio > 0
                ? 'Recharging'
                : 'Ready'
          }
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
          status={
            telemetry.runeDrawing
              ? 'Drawing'
              : telemetry.runeCooldownRatio > 0
                ? 'Recharging'
                : 'Ready'
          }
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
  );
};
