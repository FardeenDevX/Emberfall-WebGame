import {assetUrl} from '../game/AssetPaths';
import React from 'react';
import { Compass, HelpCircle, Settings } from 'lucide-react';

interface MainMenuProps {
  ready: boolean;
  onEnterVillage: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  ready,
  onEnterVillage,
  onOpenHelp,
  onOpenSettings,
}) => {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-4 sm:p-6 md:p-10">
      <div className="flex items-center justify-between">
        <span className="font-display text-xs uppercase tracking-[0.2em] text-[#e6cf99]/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
          3D Fantasy Magic Sandbox
        </span>
      </div>

      <div className="pointer-events-auto mx-auto my-auto w-full max-w-lg text-center">
        <div className="rpg-panel px-5 py-5 shadow-2xl sm:px-7 sm:py-7">
          <p className="mb-1.5 font-display text-[11px] font-semibold uppercase tracking-[0.24em] text-[#d5b763]">
            Golden-Hour Sandbox
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-wide text-[#f6ebd0] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] sm:text-5xl">
            EMBERFALL
          </h1>
          <p className="mt-1 font-display text-xs tracking-[0.24em] text-[#dfb567] sm:text-sm">
            THE ASHEN VILLAGE
          </p>

          <img
            src={assetUrl('/assets/ui/ornaments/divider_ornate_gold.png')}
            alt=""
            aria-hidden="true"
            className="mx-auto my-3 h-2 w-full max-w-xs object-fill opacity-85"
          />

          <div className="rpg-panel-inset mb-5 px-3.5 py-2.5 text-sm leading-relaxed text-[#dfd5bf] sm:mb-6">
            Explore a sunlit-dusk medieval village, cobblestone square, market stalls, and
            northern woods as a wandering wizard with full third-person and first-person combat.
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={!ready}
              onClick={onEnterVillage}
              className="rpg-button min-h-12 w-full gap-2.5 px-6 py-2 text-sm tracking-wider disabled:opacity-60"
            >
              <Compass className="h-4 w-4 text-[#f6d98c]" />
              <span>{ready ? 'Enter Village' : 'Loading 3D World...'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={onOpenHelp}
                className="rpg-button min-h-11 w-full gap-2 px-4 py-1.5 text-xs"
              >
                <HelpCircle className="h-4 w-4 text-[#d5b75f]" />
                <span>Controls</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="rpg-button min-h-11 w-full gap-2 px-4 py-1.5 text-xs"
              >
                <Settings className="h-4 w-4 text-[#93c5d3]" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center text-center text-xs text-[#e5dcc6]/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
        <span>WASD Move · Shift Sprint · Space Jump · F5 First-Person · Mouse Look · Esc Cursor</span>
      </div>
    </div>
  );
};
