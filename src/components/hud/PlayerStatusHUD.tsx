import React, { useEffect, useRef, useState } from 'react';
import { assetUrl } from '../../game/AssetPaths';

interface PlayerStatusHUDProps {
  health: number;
  maxHealth: number;
  mana: number;
  maxMana: number;
  zoneName: string;
}

const LOW_HEALTH_RATIO = 0.3;
const LOW_MANA_RATIO = 0.25;

/**
 * Tracks a delayed trailing ratio so drops in health or mana leave a subtle,
 * readable drain trace without flashy animations or per-frame React state churn.
 */
function useTrailingRatio(targetRatio: number): number {
  const [trailRatio, setTrailRatio] = useState(targetRatio);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (targetRatio >= trailRatio) {
      setTrailRatio(targetRatio);
      return;
    }

    timerRef.current = window.setTimeout(() => {
      setTrailRatio(targetRatio);
      timerRef.current = null;
    }, 280);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [targetRatio, trailRatio]);

  return trailRatio;
}

export const PlayerStatusHUD: React.FC<PlayerStatusHUDProps> = ({
  health,
  maxHealth,
  mana,
  maxMana,
  zoneName,
}) => {
  const safeMaxHealth = Math.max(1, maxHealth);
  const safeMaxMana = Math.max(1, maxMana);

  const clampedHealth = Math.max(0, Math.min(safeMaxHealth, Math.round(health)));
  const clampedMana = Math.max(0, Math.min(safeMaxMana, Math.round(mana)));

  const healthRatio = clampedHealth / safeMaxHealth;
  const manaRatio = clampedMana / safeMaxMana;

  const healthTrail = useTrailingRatio(healthRatio);
  const manaTrail = useTrailingRatio(manaRatio);

  const isLowHealth = healthRatio <= LOW_HEALTH_RATIO;
  const isLowMana = manaRatio <= LOW_MANA_RATIO;

  const manaOrbStyle: React.CSSProperties & { '--mana-fill': string } = {
    '--mana-fill': `${(manaRatio * 100).toFixed(1)}%`,
  };

  return (
    <section
      id="mana-indicator"
      className={`hud-status-cluster pointer-events-auto flex items-center gap-2.5 sm:gap-3 ${
        isLowHealth ? 'is-low-health' : ''
      } ${isLowMana ? 'is-low-mana' : ''}`}
      aria-label={`Health ${clampedHealth} of ${safeMaxHealth}, Mana ${clampedMana} of ${safeMaxMana}`}
    >
      <div
        className={`mana-orb hud-mana-orb ${isLowMana ? 'is-low' : ''}`}
        style={manaOrbStyle}
        aria-hidden="true"
      >
        <img
          src={assetUrl('/assets/ui/mana/globe_socket_back.png')}
          alt=""
          draggable={false}
        />
        <img
          className="mana-orb__liquid"
          src={assetUrl('/assets/ui/mana/globe_liquid_cobalt.png')}
          alt=""
          draggable={false}
        />
        <img
          src={assetUrl('/assets/ui/mana/globe_glass_overlay.png')}
          alt=""
          draggable={false}
        />
        <img
          src={assetUrl('/assets/ui/mana/globe_bezel_ornate.png')}
          alt=""
          draggable={false}
        />
      </div>

      <div className="hud-bars-stack min-w-0 flex-1">
        {/* Health bar */}
        <div className="hud-meter-group">
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`font-display text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isLowHealth ? 'text-[#f29b91]' : 'text-[#dfc995]'
              }`}
            >
              Health{isLowHealth ? ' · Low' : ''}
            </span>
            <span className="font-mono-num text-[11px] font-medium leading-none text-[#f4ead5]">
              {clampedHealth}
              <span className="text-[10px] text-[#b9ab8d]"> / {safeMaxHealth}</span>
            </span>
          </div>
          <div
            className={`hud-resource-bar hud-resource-bar--health ${
              isLowHealth ? 'is-low' : ''
            }`}
            role="progressbar"
            aria-label="Health"
            aria-valuemin={0}
            aria-valuemax={safeMaxHealth}
            aria-valuenow={clampedHealth}
          >
            <img
              className="hud-resource-bar__track"
              src={assetUrl('/assets/ui/mana/bar_track.png')}
              alt=""
              aria-hidden="true"
              draggable={false}
            />
            <div
              className="hud-resource-bar__trail hud-resource-bar__trail--health"
              style={{ transform: `scaleX(${healthTrail.toFixed(4)})` }}
              aria-hidden="true"
            />
            <div
              className="hud-resource-bar__fill hud-resource-bar__fill--health"
              style={{ transform: `scaleX(${healthRatio.toFixed(4)})` }}
              aria-hidden="true"
            />
            <img
              className="hud-resource-bar__frame"
              src={assetUrl('/assets/ui/mana/bar_frame.png')}
              alt=""
              aria-hidden="true"
              draggable={false}
            />
          </div>
        </div>

        {/* Mana bar */}
        <div className="hud-meter-group">
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`font-display text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isLowMana ? 'text-[#efc279]' : 'text-[#9ec7ec]'
              }`}
            >
              Mana{isLowMana ? ' · Low' : ''}
            </span>
            <span className="font-mono-num text-[11px] font-medium leading-none text-[#e7f2ff]">
              {clampedMana}
              <span className="text-[10px] text-[#9fb2c7]"> / {safeMaxMana}</span>
            </span>
          </div>
          <div
            className={`hud-resource-bar hud-resource-bar--mana ${
              isLowMana ? 'is-low' : ''
            }`}
            role="progressbar"
            aria-label="Mana"
            aria-valuemin={0}
            aria-valuemax={safeMaxMana}
            aria-valuenow={clampedMana}
          >
            <img
              className="hud-resource-bar__track"
              src={assetUrl('/assets/ui/mana/bar_track.png')}
              alt=""
              aria-hidden="true"
              draggable={false}
            />
            <div
              className="hud-resource-bar__trail hud-resource-bar__trail--mana"
              style={{ transform: `scaleX(${manaTrail.toFixed(4)})` }}
              aria-hidden="true"
            />
            <div
              className="hud-resource-bar__clip"
              style={
                {
                  '--mana-bar-fill': `${(manaRatio * 100).toFixed(2)}%`,
                } as React.CSSProperties
              }
              aria-hidden="true"
            >
              <img
                className="hud-resource-bar__fill-img"
                src={assetUrl('/assets/ui/mana/bar_fill_mana.png')}
                alt=""
                draggable={false}
              />
            </div>
            <img
              className="hud-resource-bar__frame"
              src={assetUrl('/assets/ui/mana/bar_frame.png')}
              alt=""
              aria-hidden="true"
              draggable={false}
            />
          </div>
        </div>

        {/* Quiet unboxed zone label from existing world telemetry */}
        {zoneName && (
          <div
            id="hud-zone-label"
            className="truncate pt-0.5 font-display text-[10px] tracking-[0.16em] text-[#d6c293]/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
          >
            {zoneName}
          </div>
        )}
      </div>
    </section>
  );
};
