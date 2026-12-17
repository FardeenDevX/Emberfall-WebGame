import {assetUrl} from '../../game/AssetPaths';
import React from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { GAME_CONFIG } from '../../game/GameConfig';
import {
  GRIMOIRE_PAGES,
  GrimoireLifecycleState,
  GrimoirePageId,
  GrimoireTelemetrySlice,
  stepGrimoirePage,
} from '../../game/GrimoireData';
import { GrimoirePage } from './GrimoirePage';

interface GrimoireBookProps {
  lifecycle: GrimoireLifecycleState;
  currentPageId: GrimoirePageId;
  telemetry: GrimoireTelemetrySlice;
  onSelectPage: (pageId: GrimoirePageId, reason: 'bookmark' | 'turn') => void;
  onClose: () => void;
  pageTurnDirection: 'idle' | 'prev' | 'next' | 'jump';
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
}

export const GrimoireBook: React.FC<GrimoireBookProps> = ({
  lifecycle,
  currentPageId,
  telemetry,
  onSelectPage,
  onClose,
  pageTurnDirection,
  closeButtonRef,
}) => {
  const pages = GRIMOIRE_PAGES;
  const currentIndex = Math.max(
    0,
    pages.findIndex((p) => p.id === currentPageId)
  );
  const currentPage = pages[currentIndex] ?? pages[0];
  const canPrev = currentIndex > 0;
  const canNext = currentIndex < pages.length - 1;
  const showCoverFlap = lifecycle === 'opening' || lifecycle === 'closing';

  return (
    <div
      className="grimoire-book-shell relative flex flex-col"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Binding & Chapter Bookmark Ribbon */}
      <div className="relative flex flex-wrap items-center justify-between gap-1.5 pb-1.5 md:flex-nowrap">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="grimoire-MiniSeal flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#c6a355]/45 bg-[#16131a] lg:h-8 lg:w-8">
            <img
              src={assetUrl('/assets/ui/spell-icons/grimoire.png')}
              alt=""
              className="h-4 w-4 object-contain lg:h-5 lg:w-5"
              draggable={false}
            />
          </div>
          <div className="min-w-0">
            <div className="grimoire-header-ribbon flex items-center px-2 py-0.5 lg:px-3">
              <h1
                id="grimoire-title"
                className="truncate font-display text-[11px] font-bold uppercase tracking-[0.12em] text-[#fae096] lg:text-xs lg:tracking-[0.15em]"
              >
                The Arcane Grimoire
              </h1>
            </div>
          </div>
        </div>

        <nav
          aria-label="Grimoire chapters"
          className="order-3 flex w-full flex-wrap items-center gap-1 md:order-2 md:w-auto md:flex-nowrap md:justify-center"
        >
          {pages.map((p) => {
            const active = p.id === currentPage.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPage(p.id, 'bookmark')}
                aria-current={active ? 'page' : undefined}
                className={`grimoire-bookmark-tab whitespace-nowrap px-1.5 py-0.5 font-display text-[9.5px] tracking-[0.04em] lg:px-2.5 lg:py-1 lg:text-[10.5px] lg:tracking-[0.06em] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e8c66a] ${
                  active ? 'is-active' : ''
                }`}
              >
                <span className="hidden sm:inline">{p.tabLabel}</span>
                <span className="sm:hidden">{p.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <button
          ref={closeButtonRef}
          id="grimoire-close-btn"
          type="button"
          onClick={onClose}
          className="rpg-square-button order-2 h-7 w-7 shrink-0 md:order-3 lg:h-8 lg:w-8"
          aria-label="Close Arcane Grimoire (Escape or B)"
          title="Close Grimoire (Esc / B)"
        >
          <X className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
        </button>
      </div>

      {/* Full-Page Two-Page Parchment Spread with Central Spine & Staged Front Cover Flap */}
      <div className="grimoire-spread-frame relative min-h-0 flex-1">
        <div className="grimoire-spine-crease pointer-events-none hidden sm:block" aria-hidden="true">
          <div className="grimoire-spine-stitch" />
        </div>
        <div
          className={`grimoire-page-content h-full ${
            pageTurnDirection !== 'idle' ? `grimoire-page-turn-${pageTurnDirection}` : ''
          }`}
        >
          <GrimoirePage
            page={currentPage}
            allPages={pages}
            telemetry={telemetry}
            onSelectPage={(id) => onSelectPage(id, 'bookmark')}
          />
        </div>

        {showCoverFlap && (
          <div
            className="grimoire-cover-flap pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3"
            aria-hidden="true"
          >
            <div className="grimoire-cover-emblem flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#deba6a]/70 bg-[#141118]/90 shadow-[0_0_28px_rgba(222,186,106,0.28)]">
              <img
                src={assetUrl('/assets/ui/spell-icons/grimoire.png')}
                alt=""
                className="h-12 w-12 object-contain"
                draggable={false}
              />
            </div>
            <span className="font-display text-sm uppercase tracking-[0.22em] text-[#fae096]">
              The Arcane Grimoire
            </span>
          </div>
        )}
      </div>

      {/* Bottom Book Navigation Footer */}
      <div className="mt-1.5 flex items-center justify-between gap-2 pt-0.5">
        <button
          id="grimoire-prev-btn"
          type="button"
          disabled={!canPrev}
          onClick={() => onSelectPage(stepGrimoirePage(currentPage.id, -1, pages), 'turn')}
          className="rpg-button min-h-7 px-2.5 py-0.5 text-[10px] lg:min-h-8 lg:px-3 lg:text-[11px] disabled:opacity-45"
        >
          <ChevronLeft className="mr-1 h-3.5 w-3.5" />
          Prev
        </button>

        <div className="min-w-0 text-center leading-tight">
          <div
            id="grimoire-page-indicator"
            className="truncate font-display text-[10.5px] font-semibold tracking-[0.08em] text-[#ecd59a] lg:text-xs"
          >
            Spread {currentIndex + 1} of {pages.length} · {currentPage.chapterLabel}
          </div>
          <div className="hidden font-display text-[9px] tracking-[0.07em] text-[#b4a688] sm:block lg:text-[9.5px]">
            <span className="font-mono-num text-[#a6ccf2]">
              Reserve {Math.round(telemetry.mana)}/{GAME_CONFIG.player.maxMana} MP
            </span>
            <span className="mx-1.5 text-[#756649]">·</span>
            Left / Right Arrows to turn · B or Esc to close
          </div>
        </div>

        <button
          id="grimoire-next-btn"
          type="button"
          disabled={!canNext}
          onClick={() => onSelectPage(stepGrimoirePage(currentPage.id, 1, pages), 'turn')}
          className="rpg-button min-h-7 px-2.5 py-0.5 text-[10px] lg:min-h-8 lg:px-3 lg:text-[11px] disabled:opacity-45"
        >
          Next
          <ChevronRight className="ml-1 h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
