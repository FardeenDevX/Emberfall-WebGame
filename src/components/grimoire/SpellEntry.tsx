import React from 'react';
import {
  getGrimoireSpellLiveStatus,
  GrimoireSpellEntryData,
  GrimoireSpellId,
  GrimoireTelemetrySlice,
} from '../../game/GrimoireData';

interface SpellSigilArtworkProps {
  spellId: GrimoireSpellId;
  accentHex: string;
  inkAccentHex: string;
}

export const SpellSigilArtwork: React.FC<SpellSigilArtworkProps> = ({
  spellId,
  accentHex,
  inkAccentHex,
}) => {
  switch (spellId) {
    case 'fireball':
      return (
        <svg viewBox="0 0 180 180" className="grimoire-sigil-svg" aria-hidden="true">
          <circle
            cx="90"
            cy="90"
            r="78"
            fill="none"
            stroke={inkAccentHex}
            strokeWidth="1.2"
            strokeDasharray="4 4"
            opacity="0.6"
          />
          <circle cx="90" cy="90" r="64" fill="none" stroke={inkAccentHex} strokeWidth="1.5" opacity="0.7" />
          <polygon
            points="90,18 106,66 156,54 118,90 156,126 106,114 90,162 74,114 24,126 62,90 24,54 74,66"
            fill={accentHex}
            fillOpacity="0.16"
            stroke={inkAccentHex}
            strokeWidth="1.4"
          />
          <path
            d="M90 38 C110 60 124 78 124 100 C124 122 109 138 90 138 C71 138 56 122 56 100 C56 78 70 60 90 38 Z"
            fill={accentHex}
            fillOpacity="0.22"
            stroke={inkAccentHex}
            strokeWidth="1.6"
          />
          <circle cx="90" cy="100" r="18" fill="none" stroke={inkAccentHex} strokeWidth="1.3" />
          <circle cx="90" cy="100" r="6" fill={inkAccentHex} opacity="0.8" />
        </svg>
      );

    case 'stormcall':
      return (
        <svg viewBox="0 0 180 180" className="grimoire-sigil-svg" aria-hidden="true">
          <circle cx="90" cy="90" r="76" fill="none" stroke={inkAccentHex} strokeWidth="1.2" opacity="0.55" />
          <circle
            cx="90"
            cy="90"
            r="60"
            fill="none"
            stroke={inkAccentHex}
            strokeWidth="1.4"
            strokeDasharray="6 3"
            opacity="0.7"
          />
          <polygon
            points="90,16 154,90 90,164 26,90"
            fill={accentHex}
            fillOpacity="0.14"
            stroke={inkAccentHex}
            strokeWidth="1.4"
          />
          <polyline
            points="98,26 70,84 96,84 74,152 114,94 88,94 108,34"
            fill={accentHex}
            fillOpacity="0.26"
            stroke={inkAccentHex}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M38 66 L64 78 M142 114 L116 102" stroke={inkAccentHex} strokeWidth="1.2" />
          <circle cx="90" cy="24" r="3.5" fill={inkAccentHex} />
          <circle cx="90" cy="156" r="3.5" fill={inkAccentHex} />
        </svg>
      );

    case 'arcane_rune':
      return (
        <svg viewBox="0 0 180 180" className="grimoire-sigil-svg" aria-hidden="true">
          <circle cx="90" cy="90" r="78" fill="none" stroke={inkAccentHex} strokeWidth="1.2" opacity="0.55" />
          <circle cx="90" cy="90" r="66" fill="none" stroke={inkAccentHex} strokeWidth="1.6" opacity="0.78" />
          <polygon
            points="90,26 145,122 35,122"
            fill="none"
            stroke={inkAccentHex}
            strokeWidth="1.2"
            opacity="0.5"
          />
          <polygon
            points="90,28 106,74 154,74 115,103 130,149 90,121 50,149 65,103 26,74 74,74"
            fill={accentHex}
            fillOpacity="0.2"
            stroke={inkAccentHex}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <circle cx="90" cy="92" r="14" fill="none" stroke={inkAccentHex} strokeWidth="1.3" />
          <circle cx="90" cy="28" r="3" fill={inkAccentHex} />
          <circle cx="154" cy="74" r="3" fill={inkAccentHex} />
          <circle cx="130" cy="149" r="3" fill={inkAccentHex} />
          <circle cx="50" cy="149" r="3" fill={inkAccentHex} />
          <circle cx="26" cy="74" r="3" fill={inkAccentHex} />
        </svg>
      );

    case 'aetherstep':
      return (
        <svg viewBox="0 0 180 180" className="grimoire-sigil-svg" aria-hidden="true">
          <circle
            cx="90"
            cy="90"
            r="75"
            fill="none"
            stroke={inkAccentHex}
            strokeWidth="1.2"
            strokeDasharray="3 5"
            opacity="0.6"
          />
          <path
            d="M28 118 C62 114, 90 94, 134 52"
            fill="none"
            stroke={inkAccentHex}
            strokeWidth="1.7"
            opacity="0.7"
          />
          <path
            d="M36 132 C72 124, 102 102, 148 64"
            fill="none"
            stroke={inkAccentHex}
            strokeWidth="1.4"
            strokeDasharray="5 3"
            opacity="0.65"
          />
          <polygon
            points="92,40 144,62 110,114 98,86 70,74"
            fill={accentHex}
            fillOpacity="0.22"
            stroke={inkAccentHex}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="48" cy="116" r="4" fill={inkAccentHex} opacity="0.65" />
          <circle cx="64" cy="108" r="3" fill={inkAccentHex} opacity="0.55" />
          <circle cx="132" cy="58" r="5" fill={inkAccentHex} opacity="0.85" />
        </svg>
      );
  }
};

interface SpellEntryProps {
  spell: GrimoireSpellEntryData;
  side: 'left' | 'right';
  telemetry: GrimoireTelemetrySlice;
}

export const SpellEntry: React.FC<SpellEntryProps> = ({ spell, side, telemetry }) => {
  const iconStyle: React.CSSProperties & { '--spell-hue': string; '--spell-glow': string } = {
    '--spell-hue': spell.iconHue,
    '--spell-glow': spell.glowRgba,
  };
  const liveStatus = getGrimoireSpellLiveStatus(spell.id, telemetry);

  if (side === 'left') {
    return (
      <div className="flex h-full flex-col justify-between gap-1.5">
        <div>
          <div className="flex items-center justify-between border-b border-[#6e522d]/35 pb-0.5">
            <span
              className="font-display text-[9.5px] font-bold uppercase tracking-[0.15em]"
              style={{ color: spell.inkAccentHex }}
            >
              Chapter {spell.chapterRoman}
            </span>
            <span className="font-display text-[9.5px] uppercase tracking-[0.08em] text-[#5e4526]">
              {spell.school}
            </span>
          </div>

          <h2
            className="grimoire-heading-lg mt-1 font-display font-bold"
            style={{ color: spell.inkAccentHex }}
          >
            {spell.name}
          </h2>
          <p className="grimoire-subtitle italic text-[#563e22]">{spell.subtitle}</p>
        </div>

        <div className="grimoire-sigil-stage relative mx-auto my-auto flex shrink-0 items-center justify-center">
          <SpellSigilArtwork
            spellId={spell.id}
            accentHex={spell.accentHex}
            inkAccentHex={spell.inkAccentHex}
          />
          <div
            className="grimoire-medallion relative z-[1] flex items-center justify-center rounded-full"
            style={{ borderColor: spell.accentHex }}
          >
            <img
              src={spell.icon}
              alt={`${spell.name} icon`}
              className="spell-icon h-[58%] w-[58%]"
              style={iconStyle}
              draggable={false}
            />
          </div>
        </div>

        <div className="space-y-1 border-t border-[#6e522d]/30 pt-1.5">
          <p className="grimoire-dropcap grimoire-body-text text-[#241a12]">
            {spell.lore}
          </p>
          <p className="grimoire-note-text text-[#46321b]">
            <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#5c4121] lg:text-[10px]">
              Field Note ·{' '}
            </span>
            {spell.tacticalNote}
          </p>
        </div>
      </div>
    );
  }

  const isOddStats = spell.stats.length % 2 === 1;

  return (
    <div className="flex h-full flex-col justify-between gap-1.5">
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-[#6e522d]/35 pb-0.5">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#5e4526]">
            Spell Specifications (Codex)
          </span>
          <span
            id={`grimoire-live-status-${spell.id}`}
            className={`grimoire-status-badge px-1.5 py-0 font-mono-num text-[9px] font-semibold lg:text-[10px] ${
              liveStatus.tone === 'ready' || liveStatus.tone === 'active'
                ? 'is-ready'
                : liveStatus.tone === 'cooldown'
                  ? 'is-cooldown'
                  : 'is-mana'
            }`}
            title="Current availability when gameplay resumes"
          >
            {liveStatus.label}
          </span>
        </div>

        <dl className="grimoire-ledger-group mt-1.5 grid grid-cols-2">
          {spell.stats.map((row, idx) => {
            const isSpanFull = isOddStats && idx === spell.stats.length - 1;
            const isLastRow = isOddStats ? isSpanFull : idx >= spell.stats.length - 2;
            return (
              <div
                key={row.label}
                className={`grimoire-ledger-cell px-2 py-0.5 lg:px-2.5 lg:py-1 ${
                  isSpanFull ? 'col-span-2 is-span-full' : ''
                } ${isLastRow ? 'is-last-row' : ''}`}
              >
                <dt className="font-display text-[8.5px] font-semibold uppercase tracking-[0.07em] text-[#634828] lg:text-[9px]">
                  {row.label}
                </dt>
                <dd className="font-mono-num text-[10.5px] font-semibold leading-tight text-[#241a12] lg:text-[11.5px]">
                  {row.value}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>

      <div className="border-t border-[#6e522d]/28 pt-1">
        <h3 className="font-display text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5e4526]">
          World &amp; Structural Impact
        </h3>
        <p className="grimoire-body-text mt-0.5 text-[#2b1e14]">
          {spell.worldImpact}
        </p>
      </div>

      <div className="border-t border-[#6e522d]/28 pt-1">
        <h3 className="font-display text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5e4526]">
          Invocation Methods
        </h3>
        <div className="grimoire-ledger-group grimoire-ledger-list mt-1">
          {spell.controls.map((binding) => (
            <div
              key={binding.method}
              className="grimoire-ledger-row flex items-baseline justify-between gap-2 px-2 py-0.5 lg:px-2.5 lg:py-1"
            >
              <span className="shrink-0 font-display text-[9px] font-bold uppercase tracking-[0.08em] text-[#5b4020] lg:text-[9.5px]">
                {binding.method}
              </span>
              <span className="grimoire-note-text text-right font-semibold text-[#241a12]">
                {binding.instruction}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
