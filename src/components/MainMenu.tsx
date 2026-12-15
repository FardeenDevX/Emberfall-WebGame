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
    <div className="absolute inset-0 z-10 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
      <div className="flex items-center justify-between">
        <span className="text-xs tracking-wider text-amber-200/80">
          3D Fantasy Magic Sandbox
        </span>
      </div>

      <div className="my-auto mx-auto w-full max-w-lg text-center pointer-events-auto">
        <div className="hud-panel rounded-xl px-7 py-8 shadow-2xl border-amber-500/20">
          <p className="text-xs font-medium tracking-[0.22em] text-amber-400/90 mb-2">
            GOLDEN-HOUR SANDBOX
          </p>
          <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-wide text-white text-balance">
            EMBERFALL
          </h1>
          <p className="font-display text-sm md:text-base tracking-[0.2em] text-amber-300 mt-1 mb-6">
            THE ASHEN VILLAGE
          </p>

          <p className="text-sm text-slate-300 leading-relaxed mb-7">
            Explore a sunlit-dusk medieval village, cobblestone square, market stalls, and
            northern woods as a wandering wizard with full third-person movement and physics.
          </p>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              disabled={!ready}
              onClick={onEnterVillage}
              className="w-full py-3.5 px-5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-amber-600 to-orange-600 hover:brightness-110 border border-amber-300/30 flex items-center justify-center gap-2.5 transition-all disabled:opacity-50"
            >
              <Compass className="w-4 h-4" />
              <span>{ready ? 'Enter Village' : 'Loading 3D World...'}</span>
            </button>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenHelp}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center gap-2 transition-colors"
              >
                <HelpCircle className="w-4 h-4 text-amber-400" />
                <span>Controls</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center gap-2 transition-colors"
              >
                <Settings className="w-4 h-4 text-sky-400" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center text-xs text-slate-300/80">
        <span>WASD Move · Shift Sprint · Space Jump · Mouse Look · Esc Release Cursor</span>
      </div>
    </div>
  );
};
