import React from 'react';
import {
  getGrimoireSpellLiveStatus,
  GrimoirePageDefinition,
  GrimoirePageId,
  GrimoireTelemetrySlice,
} from '../../game/GrimoireData';
import { SpellEntry } from './SpellEntry';

interface GrimoirePageProps {
  page: GrimoirePageDefinition;
  allPages: readonly GrimoirePageDefinition[];
  telemetry: GrimoireTelemetrySlice;
  onSelectPage: (pageId: GrimoirePageId) => void;
}

const IndexArcanaCrest: React.FC = () => (
  <svg viewBox="0 0 180 180" className="grimoire-index-crest shrink-0" aria-hidden="true">
    <circle cx="90" cy="90" r="76" fill="none" stroke="#624621" strokeWidth="1.3" opacity="0.7" />
    <circle
      cx="90"
      cy="90"
      r="64"
      fill="none"
      stroke="#624621"
      strokeWidth="1.1"
      strokeDasharray="4 4"
      opacity="0.65"
    />
    <polygon
      points="90,22 104,76 158,90 104,104 90,158 76,104 22,90 76,76"
      fill="#8e6a32"
      fillOpacity="0.16"
      stroke="#5c411e"
      strokeWidth="1.5"
    />
    <circle cx="90" cy="90" r="18" fill="none" stroke="#5c411e" strokeWidth="1.4" />
    <circle cx="90" cy="22" r="4" fill="#8d3510" />
    <circle cx="158" cy="90" r="4" fill="#135568" />
    <circle cx="90" cy="158" r="4" fill="#4f297d" />
    <circle cx="22" cy="90" r="4" fill="#6c4f17" />
  </svg>
);

export const GrimoirePage: React.FC<GrimoirePageProps> = ({
  page,
  allPages,
  telemetry,
  onSelectPage,
}) => {
  const spellPages = allPages.filter((p) => p.kind === 'spell' && p.spell);

  return (
    <div className="grimoire-spread grid">
      <section className="grimoire-parchment-page grimoire-page-left relative flex min-h-0 flex-col justify-between">
        <div className="grimoire-inner-border" aria-hidden="true" />
        <div className="relative z-[1] min-h-0 flex-1">
          {page.kind === 'index' ? (
            <div className="flex h-full flex-col justify-between gap-1.5">
              <div>
                <div className="border-b border-[#6e522d]/35 pb-0.5 font-display text-[9.5px] font-bold uppercase tracking-[0.15em] text-[#5e4526]">
                  Liber Arcana · Ashen Village
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <h2 className="grimoire-heading-lg font-display font-bold text-[#2e1e0f]">
                      The Arcane Grimoire
                    </h2>
                    <p className="grimoire-subtitle mt-0.5 italic text-[#563e22]">
                      Codex of the Four Practised Disciplines
                    </p>
                  </div>
                  <IndexArcanaCrest />
                </div>
              </div>

              <p className="grimoire-dropcap grimoire-body-text text-[#241a12]">
                Within these vellum leaves stand only the four arts bound to your wand and stance.
                Select a chapter seal to inspect its specifications, blast geometry, and spoken hand-signs.
              </p>

              <div className="grid grid-cols-2 gap-1.5">
                {spellPages.map((sp) => {
                  const spell = sp.spell!;
                  const iconStyle: React.CSSProperties & {
                    '--spell-hue': string;
                    '--spell-glow': string;
                  } = {
                    '--spell-hue': spell.iconHue,
                    '--spell-glow': spell.glowRgba,
                  };
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onSelectPage(sp.id)}
                      aria-label={`Read ${spell.chapterRoman}. ${spell.name}`}
                      className="grimoire-chapter-card flex items-center gap-2 px-2 py-1 text-left transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6e4e18]"
                    >
                      <span className="grimoire-mini-medallion flex h-7 w-7 shrink-0 items-center justify-center rounded-full lg:h-8 lg:w-8">
                        <img
                          src={spell.icon}
                          alt=""
                          className="spell-icon h-4 w-4 lg:h-5 lg:w-5"
                          style={iconStyle}
                          draggable={false}
                        />
                      </span>
                      <span className="min-w-0">
                        <span
                          className="block truncate font-display text-[10.5px] font-bold leading-tight lg:text-[11.5px]"
                          style={{ color: spell.inkAccentHex }}
                        >
                          {spell.chapterRoman}. {spell.name}
                        </span>
                        <span className="block truncate font-mono-num text-[9.5px] text-[#4e381e] lg:text-[10px]">
                          {spell.stats[0]?.value}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            page.spell && <SpellEntry spell={page.spell} side="left" telemetry={telemetry} />
          )}
        </div>

        <div className="relative z-[1] mt-1.5 flex items-center justify-between border-t border-[#6e522d]/25 pt-0.5 font-display text-[9.5px] text-[#5e4526]">
          <span>Emberfall Codex</span>
          <span className="font-mono-num font-semibold">{page.pageNumberLeft}</span>
        </div>
      </section>

      <section className="grimoire-parchment-page grimoire-page-right relative flex min-h-0 flex-col justify-between">
        <div className="grimoire-inner-border" aria-hidden="true" />
        <div className="relative z-[1] min-h-0 flex-1">
          {page.kind === 'index' ? (
            <div className="flex h-full flex-col justify-between gap-1.5">
              <div>
                <div className="flex items-center justify-between border-b border-[#6e522d]/35 pb-0.5">
                  <span className="font-display text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5e4526]">
                    Quick Invocation Reference
                  </span>
                  <span className="font-display text-[9px] uppercase tracking-[0.1em] text-[#5e4526]">
                    Read-Only Codex
                  </span>
                </div>
                <div className="grimoire-ledger-group grimoire-ledger-list mt-1.5">
                  {spellPages.map((sp) => {
                    const spell = sp.spell!;
                    const status = getGrimoireSpellLiveStatus(spell.id, telemetry);
                    return (
                      <div
                        key={sp.id}
                        className="grimoire-ledger-row flex items-center justify-between gap-2 px-2 py-1 lg:px-2.5 lg:py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="font-display text-[11px] font-bold leading-tight lg:text-xs"
                              style={{ color: spell.inkAccentHex }}
                            >
                              {spell.name}
                            </span>
                            <span
                              className={`grimoire-status-badge px-1 py-0 font-mono-num text-[8.5px] font-semibold lg:text-[9px] ${
                                status.tone === 'ready' || status.tone === 'active'
                                  ? 'is-ready'
                                  : status.tone === 'cooldown'
                                    ? 'is-cooldown'
                                    : 'is-mana'
                              }`}
                            >
                              {status.label}
                            </span>
                          </div>
                          <div className="grimoire-note-text text-[#46321b]">
                            {spell.controls[0]?.instruction}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectPage(sp.id)}
                          aria-label={`Read ${spell.name} chapter`}
                          className="shrink-0 border border-[#6e522d]/50 bg-[#c9b183]/60 px-2 py-0.5 font-display text-[9px] font-bold uppercase tracking-wider text-[#2e1e0f] hover:bg-[#dfc99b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6e4e18]"
                        >
                          Read
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#6e522d]/28 pt-1.5">
                <h3 className="font-display text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#5e4526]">
                  Practice &amp; Sanctuary Notes
                </h3>
                <ul className="grimoire-note-text mt-0.5 space-y-0.5 text-[#2c1f14]">
                  <li>
                    <strong className="font-display text-[9.5px] text-[#4e381e] lg:text-[10.5px]">
                      Viewpoint:{' '}
                    </strong>
                    Press <span className="font-mono-num font-semibold">F5</span> during play to
                    toggle Third-Person and First-Person Wand view.
                  </li>
                  <li>
                    <strong className="font-display text-[9.5px] text-[#4e381e] lg:text-[10.5px]">
                      Webcam Signs:{' '}
                    </strong>
                    Enable Hand Tracking from the corner widget and calibrate your reach inside
                    Settings for crisp rune strokes.
                  </li>
                  <li>
                    <strong className="font-display text-[9.5px] text-[#4e381e] lg:text-[10.5px]">
                      Sanctuary Pause:{' '}
                    </strong>
                    Selecting a chapter here is strictly informational; close the tome to cast
                    using <span className="font-mono-num font-semibold">1 · 2 · R · Q</span> or hand gestures.
                  </li>
                </ul>
              </div>
            </div>
          ) : (
            page.spell && <SpellEntry spell={page.spell} side="right" telemetry={telemetry} />
          )}
        </div>

        <div className="relative z-[1] mt-1.5 flex items-center justify-between border-t border-[#6e522d]/25 pt-0.5 font-display text-[9.5px] text-[#5e4526]">
          <span className="font-mono-num font-semibold">{page.pageNumberRight}</span>
          <span>{page.chapterLabel}</span>
        </div>
      </section>
    </div>
  );
};
