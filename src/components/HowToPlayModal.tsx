import React from 'react';
import { X, Compass, Mouse, Flame, Wand2, Camera, Zap } from 'lucide-react';
import { GAME_CONFIG } from '../game/GameConfig';

interface HowToPlayModalProps {
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ onClose }) => {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#06080f]/75">
      <div className="hud-panel w-full max-w-xl rounded-xl p-6 max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold text-white">Controls & Combat</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Close Controls"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 mt-5 text-sm text-slate-300">
          <div className="p-4 rounded-lg bg-[#090c12]/80 border border-white/10">
            <div className="flex items-center gap-2 font-semibold text-amber-300 mb-2">
              <Compass className="w-4 h-4" />
              <span>Movement &amp; Aetherstep</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
              <p>W / S — Move Forward / Back</p>
              <p>A / D — Strafe Left / Right</p>
              <p>Shift — Sprint</p>
              <p>Space — Jump</p>
              <p className="text-teal-200 col-span-2">Q — Aetherstep (Magical Dash)</p>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Movement is relative to your camera facing. Press <span className="font-mono-num text-teal-200">Q</span>{' '}
              to dash quickly in your held WASD direction (or camera forward if idle) on the ground
              or in mid-air with no mana cost.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#090c12]/80 border border-white/10">
            <div className="flex items-center gap-2 font-semibold text-cyan-300 mb-2">
              <Zap className="w-4 h-4" />
              <span>Stormcall — Lightning</span>
            </div>
            <ul className="text-xs space-y-1.5 text-slate-300">
              <li>
                <span className="font-mono-num text-cyan-200">Hold 2</span> — Raise the wand and
                gather lightning ({(GAME_CONFIG.spells.lightning.chargeDurationMs / 1000).toFixed(2)}s
                to full charge).
              </li>
              <li>
                <span className="font-mono-num text-cyan-200">Release 2</span> — Strike the
                center-crosshair target with a branching beam (up to{' '}
                {GAME_CONFIG.spells.lightning.maxRange}m, {GAME_CONFIG.spells.lightning.manaCost} MP).
              </li>
              <li>
                Lightning stops at solid surfaces and damages supported destructible walls, roofs,
                and floorboards.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-lg bg-[#090c12]/80 border border-white/10">
            <div className="flex items-center gap-2 font-semibold text-orange-300 mb-2">
              <Flame className="w-4 h-4" />
              <span>Fireball Combat & Destruction</span>
            </div>
            <ul className="text-xs space-y-1.5 text-slate-300">
              <li>
                <span className="font-mono-num text-amber-200">Hold 1</span> — Charge a glowing
                Fireball on your staff (longer hold boosts impact power).
              </li>
              <li>
                <span className="font-mono-num text-amber-200">Release 1</span> — Launch toward the
                center crosshair target.
              </li>
              <li>
                Repeated impacts damage walls, roofs, chimneys, and wooden porch floorboards until
                structures collapse into physical rubble.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-lg bg-[#090c12]/80 border border-white/10">
            <div className="flex items-center gap-2 font-semibold text-sky-300 mb-2">
              <Wand2 className="w-4 h-4" />
              <span>Arcane Rune — Glyph Burst</span>
            </div>
            <p className="font-mono-num text-xs text-sky-200 mb-2">
              Hold R → Draw → Release R → Cast
            </p>
            <ul className="text-xs space-y-1.5 text-slate-300">
              <li>
                <span className="font-mono-num text-sky-200">Hold R + Move Mouse</span> — Camera
                locks onto your target while you draw a closed shape (circle, triangle, or star).
              </li>
              <li>
                <span className="font-mono-num text-sky-200">Release R</span> — Projects your 3D
                glyph onto the aimed surface and detonates in a silhouette shockwave.
              </li>
              <li>
                <span className="font-mono-num text-sky-200">Right-Click or Esc</span> — Cancel the
                current rune drawing without spending mana.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-lg bg-[#090c12]/80 border border-white/10">
            <div className="flex items-center gap-2 font-semibold text-emerald-300 mb-2">
              <Camera className="w-4 h-4" />
              <span>Webcam Hand Gestures (Optional)</span>
            </div>
            <ul className="text-xs space-y-1.5 text-slate-300">
              <li>
                <span className="font-mono-num text-emerald-200">Index Finger Extended</span> — Hold
                to start drawing an Arcane Rune, then move your fingertip to trace the glyph.
              </li>
              <li>
                <span className="font-mono-num text-emerald-200">Closed Fist</span> — Commit and
                cast the drawn Arcane Rune onto the aimed surface.
              </li>
              <li>
                <span className="font-mono-num text-emerald-200">Open Hand</span> — Safely cancel
                the current rune drawing without casting.
              </li>
              <li>
                <span className="font-mono-num text-emerald-200">Thumb-Index Pinch</span> — Hold to
                charge Fireball; release pinch to launch.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-lg bg-[#090c12]/80 border border-white/10">
            <div className="flex items-center gap-2 font-semibold text-sky-300 mb-2">
              <Mouse className="w-4 h-4" />
              <span>Mouse Look & Aiming</span>
            </div>
            <ul className="text-xs space-y-1.5 text-slate-300">
              <li>Click inside the 3D world to lock the cursor for 360° camera look.</li>
              <li>Move the mouse to aim the center crosshair and orbit around your wizard.</li>
              <li>
                Press <span className="font-mono-num text-amber-200">F5</span> to switch between
                Third-Person and First-Person wizard view.
              </li>
              <li>Press Escape at any time to release the mouse cursor for menus.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
