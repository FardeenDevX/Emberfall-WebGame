import { assetUrl } from '../game/AssetPaths';
import React, { useEffect, useRef } from 'react';
import { ChevronRight, Compass, HelpCircle, ScrollText, Settings } from 'lucide-react';

interface MainMenuProps {
  ready: boolean;
  hasEnteredVillage: boolean;
  modalOpen: boolean;
  onEnterVillage: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
  onOpenCredits: () => void;
  onButtonHover?: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  ready,
  hasEnteredVillage,
  modalOpen,
  onEnterVillage,
  onOpenHelp,
  onOpenSettings,
  onOpenCredits,
  onButtonHover,
}) => {
  const navRef = useRef<HTMLElement | null>(null);
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null);
  const hadModalOpenRef = useRef(false);

  // Restore focus cleanly to the primary menu button after closing a modal
  useEffect(() => {
    if (hadModalOpenRef.current && !modalOpen && ready) {
      primaryButtonRef.current?.focus();
    }
    hadModalOpenRef.current = modalOpen;
  }, [modalOpen, ready]);

  // Arrow-key / Home / End keyboard navigation across enabled menu buttons
  const handleNavKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (modalOpen) return;
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;

    const buttons = Array.from(
      navRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []
    );
    if (buttons.length === 0) return;

    event.preventDefault();
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);

    let nextIndex = 0;
    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % buttons.length;
    } else if (event.key === 'ArrowUp') {
      nextIndex = currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1;
    } else if (event.key === 'End') {
      nextIndex = buttons.length - 1;
    }

    buttons[nextIndex]?.focus();
  };

  const primaryLabel = !ready
    ? 'Loading World...'
    : hasEnteredVillage
      ? 'Resume'
      : 'Enter Village';

  return (
    <div
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-hidden={modalOpen ? true : undefined}
    >
      {/* Asymmetric dark dusk scrim preserving full visibility of the live village on the right */}
      <div className="menu-scrim absolute inset-0" aria-hidden="true" />

      <div
        className={`menu-stage relative flex h-full w-full flex-col justify-between p-5 sm:p-8 md:px-12 md:py-10 lg:px-16 xl:px-20 ${
          modalOpen ? 'is-receded' : ''
        }`}
      >
        {/* Top quiet genre marker */}
        <header className="menu-reveal flex items-center justify-center md:justify-start">
          <span className="font-display text-[11px] font-medium uppercase tracking-[0.26em] text-[#dec796]/85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            Medieval Fantasy Magic Sandbox
          </span>
        </header>

        {/* Asymmetric left-anchored title lockup & primary navigation */}
        <main className="pointer-events-auto mx-auto flex w-full max-w-md flex-col items-center text-center md:mx-0 md:items-start md:text-left">
          <div className="menu-reveal menu-reveal-delay-1 w-full">
            <h1 className="menu-title-emberfall font-display text-[clamp(2.45rem,4.9vw,4.6rem)] font-extrabold leading-[1.02] tracking-[0.06em]">
              EMBERFALL
            </h1>
            <p className="menu-subtitle-glow mt-1.5 font-display text-[clamp(0.76rem,1.2vw,1.02rem)] font-semibold uppercase tracking-[0.3em] text-[#e2bc70]">
              The Ashen Village
            </p>

            <img
              src={assetUrl('/assets/ui/ornaments/divider_ornate_gold.png')}
              alt=""
              aria-hidden="true"
              className="mx-auto my-4 h-2.5 w-full max-w-[18rem] object-fill opacity-85 md:mx-0 md:max-w-[20rem]"
            />

            <p className="mx-auto max-w-[34ch] text-[clamp(0.95rem,1.15vw,1.08rem)] leading-relaxed text-[#e6dac2]/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] md:mx-0">
              {hasEnteredVillage
                ? 'The village awaits where you left it beneath the dusk sky.'
                : 'Wander a lantern-lit medieval square and unleash arcane magic across stone and timber.'}
            </p>
          </div>

          <nav
            ref={navRef}
            onKeyDown={handleNavKeyDown}
            aria-label="Main Menu"
            className="menu-reveal menu-reveal-delay-2 mt-6 flex w-full max-w-[18.5rem] flex-col gap-2.5 sm:mt-7 md:max-w-[19.5rem]"
          >
            <button
              ref={primaryButtonRef}
              type="button"
              disabled={!ready}
              aria-busy={!ready}
              onClick={onEnterVillage}
              onMouseEnter={() => {
                if (ready) onButtonHover?.();
              }}
              onFocus={() => {
                if (ready) onButtonHover?.();
              }}
              className="rpg-button menu-primary-btn min-h-12 w-full gap-2.5 whitespace-nowrap px-6 py-2.5 text-sm tracking-[0.14em] disabled:cursor-wait disabled:opacity-75"
            >
              <Compass className="h-4 w-4 text-[#fae096]" aria-hidden="true" />
              <span>{primaryLabel}</span>
            </button>

            <div className="mt-1 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={onOpenHelp}
                onMouseEnter={onButtonHover}
                onFocus={onButtonHover}
                className="menu-secondary-btn min-h-11 w-full whitespace-nowrap px-4 py-2 text-xs tracking-[0.16em]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <HelpCircle className="h-4 w-4 text-[#d5b763]" aria-hidden="true" />
                  <span>Controls</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[#c8a85f]/70" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                onMouseEnter={onButtonHover}
                onFocus={onButtonHover}
                className="menu-secondary-btn min-h-11 w-full whitespace-nowrap px-4 py-2 text-xs tracking-[0.16em]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Settings className="h-4 w-4 text-[#d5b763]" aria-hidden="true" />
                  <span>Settings</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[#c8a85f]/70" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenCredits}
                onMouseEnter={onButtonHover}
                onFocus={onButtonHover}
                className="menu-secondary-btn min-h-11 w-full whitespace-nowrap px-4 py-2 text-xs tracking-[0.16em]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <ScrollText className="h-4 w-4 text-[#d5b763]" aria-hidden="true" />
                  <span>Credits</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[#c8a85f]/70" aria-hidden="true" />
              </button>
            </div>
          </nav>
        </main>

        {/* Quiet unboxed keybind legend */}
        <footer className="menu-reveal menu-reveal-delay-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-[#ddd0b7]/82 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] md:justify-start md:text-left">
          <span>WASD Move</span>
          <span aria-hidden="true" className="text-[#c9a35a]/70">·</span>
          <span>Shift Sprint</span>
          <span aria-hidden="true" className="text-[#c9a35a]/70">·</span>
          <span>Space Jump</span>
          <span aria-hidden="true" className="text-[#c9a35a]/70">·</span>
          <span>F5 Camera</span>
          <span aria-hidden="true" className="text-[#c9a35a]/70">·</span>
          <span>B Grimoire</span>
          <span aria-hidden="true" className="text-[#c9a35a]/70">·</span>
          <span>Esc Cursor</span>
        </footer>
      </div>
    </div>
  );
};
