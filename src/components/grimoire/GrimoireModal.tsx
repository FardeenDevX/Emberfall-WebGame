import React, { useEffect, useRef, useState } from 'react';
import {
  GRIMOIRE_PAGES,
  GrimoireLifecycleState,
  GrimoirePageId,
  GrimoireTelemetrySlice,
} from '../../game/GrimoireData';
import { GrimoireBook } from './GrimoireBook';

interface GrimoireModalProps {
  open: boolean;
  currentPageId: GrimoirePageId;
  telemetry: GrimoireTelemetrySlice;
  onSelectPage: (pageId: GrimoirePageId, reason: 'bookmark' | 'turn') => void;
  onClose: () => void;
}

function getPageIndex(pageId: GrimoirePageId): number {
  const idx = GRIMOIRE_PAGES.findIndex((p) => p.id === pageId);
  return idx === -1 ? 0 : idx;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const GrimoireModal: React.FC<GrimoireModalProps> = ({
  open,
  currentPageId,
  telemetry,
  onSelectPage,
  onClose,
}) => {
  const [lifecycle, setLifecycle] = useState<GrimoireLifecycleState>(
    open ? 'opening' : 'closed'
  );
  const [pageTurnDirection, setPageTurnDirection] = useState<'idle' | 'prev' | 'next' | 'jump'>('idle');
  const prevPageRef = useRef<GrimoirePageId>(currentPageId);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const lifecycleTimerRef = useRef<number | null>(null);
  const pageTurnTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevPageRef.current === currentPageId) return;
    const prevIdx = getPageIndex(prevPageRef.current);
    const nextIdx = getPageIndex(currentPageId);
    const nextDir: 'prev' | 'next' | 'jump' =
      Math.abs(nextIdx - prevIdx) === 1 ? (nextIdx > prevIdx ? 'next' : 'prev') : 'jump';
    prevPageRef.current = currentPageId;

    if (pageTurnTimerRef.current !== null) {
      window.clearTimeout(pageTurnTimerRef.current);
      pageTurnTimerRef.current = null;
    }
    setPageTurnDirection(nextDir);
    pageTurnTimerRef.current = window.setTimeout(() => {
      pageTurnTimerRef.current = null;
      setPageTurnDirection('idle');
    }, 200);
  }, [currentPageId]);

  useEffect(() => {
    return () => {
      if (pageTurnTimerRef.current !== null) {
        window.clearTimeout(pageTurnTimerRef.current);
        pageTurnTimerRef.current = null;
      }
      if (lifecycleTimerRef.current !== null) {
        window.clearTimeout(lifecycleTimerRef.current);
        lifecycleTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (lifecycleTimerRef.current !== null) {
      window.clearTimeout(lifecycleTimerRef.current);
      lifecycleTimerRef.current = null;
    }

    if (open) {
      if (document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      if (reducedMotion) {
        setLifecycle('open');
      } else {
        setLifecycle('opening');
        lifecycleTimerRef.current = window.setTimeout(() => {
          lifecycleTimerRef.current = null;
          setLifecycle('open');
        }, 340);
      }
      return;
    }

    if (lifecycle !== 'closed') {
      if (reducedMotion) {
        setLifecycle('closed');
      } else {
        setLifecycle('closing');
        lifecycleTimerRef.current = window.setTimeout(() => {
          lifecycleTimerRef.current = null;
          setLifecycle('closed');
        }, 220);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Focus entry on open and focus restoration when fully closed
  useEffect(() => {
    if (lifecycle === 'opening' || lifecycle === 'open') {
      const targetBtn = closeButtonRef.current;
      if (targetBtn && !dialogRef.current?.contains(document.activeElement)) {
        targetBtn.focus();
      }
    } else if (lifecycle === 'closed' && previousFocusRef.current) {
      const prevEl = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prevEl.isConnected) {
        try {
          prevEl.focus();
        } catch {
          // ignore if element is no longer focusable
        }
      }
    }
  }, [lifecycle]);

  if (lifecycle === 'closed' && !open) {
    return null;
  }

  const handleKeyDownTrap = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusables = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    );
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || !dialogRef.current.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialogRef.current.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={dialogRef}
      id="grimoire-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grimoire-title"
      data-lifecycle={lifecycle}
      className={`grimoire-backdrop fixed inset-0 z-40 flex items-center justify-center p-2 lg:p-4 is-${lifecycle}`}
      onClick={onClose}
      onKeyDown={handleKeyDownTrap}
    >
      <div className="grimoire-stage flex w-full items-center justify-center">
        <GrimoireBook
          lifecycle={lifecycle}
          currentPageId={currentPageId}
          telemetry={telemetry}
          onSelectPage={onSelectPage}
          onClose={onClose}
          pageTurnDirection={pageTurnDirection}
          closeButtonRef={closeButtonRef}
        />
      </div>
    </div>
  );
};
