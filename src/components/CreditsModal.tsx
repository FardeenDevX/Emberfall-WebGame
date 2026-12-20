import { assetUrl } from '../game/AssetPaths';
import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface CreditsModalProps {
  onClose: () => void;
}

interface CreditEntry {
  category: string;
  title: string;
  author: string;
  license: string;
}

const CREDITS: ReadonlyArray<CreditEntry> = [
  {
    category: 'Game & Direction',
    title: 'Emberfall: The Ashen Village',
    author: 'Emberfall Development',
    license: 'Apache-2.0',
  },
  {
    category: '3D Models & World',
    title: 'Medieval Village, Wizard, Fantasy Props MegaKit & Stylized Nature MegaKit',
    author: 'Quaternius',
    license: 'CC0 1.0 Universal',
  },
  {
    category: 'UI Kit & Ornaments',
    title: 'Classic Dark Fantasy RPG UI Kit',
    author: 'Amompharetus',
    license: 'CC0 1.0 Universal',
  },
  {
    category: 'Icons',
    title: 'Skymon Icon Pack Free & Game Icon Pack',
    author: 'Deface Games · Kenney',
    license: 'CC0 1.0 Universal',
  },
  {
    category: 'Typography',
    title: 'Cinzel & Crimson Text',
    author: 'The Cinzel & Crimson Text Project Authors',
    license: 'SIL Open Font License 1.1',
  },
  {
    category: 'Visual Effects',
    title: 'Fireball Burst (Dark Fantasy RPG Free Starter), Spellspark VFX Free & Particle Pack',
    author: 'Khurdbeen · Kenney',
    license: 'CC0 1.0 Universal',
  },
  {
    category: 'Audio',
    title: 'UI SFX Set, RPG Audio & Impact Sounds',
    author: 'Kenney Vleugels (kenney.nl)',
    license: 'CC0 1.0 Universal',
  },
];

export const CreditsModal: React.FC<CreditsModalProps> = ({ onClose }) => {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  return (
    <div
      className="menu-modal-backdrop absolute inset-0 z-30 flex items-center justify-center bg-[#06070c]/78 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credits-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="menu-modal-panel rpg-panel-parchment max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto p-4 shadow-2xl sm:p-5">
        <div className="flex items-center justify-between gap-3 pb-2">
          <div>
            <h2
              id="credits-modal-title"
              className="font-display text-xl font-bold tracking-wide text-[#f2e2be] sm:text-2xl"
            >
              Credits
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="rpg-square-button h-9 w-9 shrink-0"
            aria-label="Close Credits"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <img
          src={assetUrl('/assets/ui/ornaments/divider_ornate_gold.png')}
          alt=""
          aria-hidden="true"
          className="mb-4 h-2 w-full object-fill opacity-80"
        />

        <div className="rpg-panel-inset divide-y divide-[#b89752]/18 px-3.5 py-1 sm:px-4">
          {CREDITS.map((entry) => (
            <div key={entry.category} className="py-2.5 sm:py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d5b763]">
                  {entry.category}
                </span>
                <span className="text-xs text-[#b8aa8f]">{entry.license}</span>
              </div>
              <p className="mt-0.5 text-[15px] leading-snug text-[#efe5cf]">{entry.title}</p>
              <p className="text-xs leading-snug text-[#c8b99c]">{entry.author}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 text-xs text-[#bfb093]">
          <span>Press Esc to return</span>
          <button
            type="button"
            onClick={onClose}
            className="rpg-button min-h-10 px-5 py-1.5 text-xs tracking-wider"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
