import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  resolveExclusiveModalOpen,
  resolveGrimoireKeyAction,
} from '../src/game/GrimoireData';
import { ImpactAudioManager } from '../src/game/ImpactAudio';

test('credits modal participates in mutual exclusion and Escape closes it cleanly', () => {
  assert.equal(resolveExclusiveModalOpen('credits', 'none'), 'credits');
  assert.equal(resolveExclusiveModalOpen('credits', 'settings'), 'credits');
  assert.equal(resolveExclusiveModalOpen('settings', 'credits'), 'settings');
  assert.equal(resolveExclusiveModalOpen('help', 'credits'), 'help');

  // Escape closes credits cleanly
  const esc = resolveGrimoireKeyAction({
    playing: false,
    activeModal: 'credits',
    currentPageId: 'index',
    event: { code: 'Escape', repeat: false },
  });
  assert.deepEqual(esc, { nextModal: 'none', nextPageId: 'index', handled: true });

  // KeyB does not open Grimoire over menu/credits
  const keyB = resolveGrimoireKeyAction({
    playing: false,
    activeModal: 'credits',
    currentPageId: 'index',
    event: { code: 'KeyB', repeat: false },
  });
  assert.deepEqual(keyB, { nextModal: 'credits', nextPageId: 'index', handled: false });
});

test('ImpactAudioManager.playUiHover is safe in headless environments', () => {
  const audio = new ImpactAudioManager();
  assert.doesNotThrow(() => {
    audio.playUiHover();
    audio.playUiHover();
  });
});

test('MainMenu and CreditsModal reference only existing UI kit assets and reduced-motion styles', () => {
  const mainMenuSrc = fs.readFileSync(path.resolve('src/components/MainMenu.tsx'), 'utf8');
  const creditsSrc = fs.readFileSync(path.resolve('src/components/CreditsModal.tsx'), 'utf8');
  const indexCss = fs.readFileSync(path.resolve('src/index.css'), 'utf8');

  // Ensure every assetUrl('/assets/...') referenced in menu components exists on disk
  const assetRefs = [...`${mainMenuSrc}\n${creditsSrc}`.matchAll(/assetUrl\('([^']+)'\)/g)].map(
    (m) => m[1]
  );
  assert.ok(assetRefs.length >= 2, 'Expected ornate divider asset references in menu & credits');
  for (const rel of assetRefs) {
    const diskPath = path.resolve('public', rel.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(diskPath), `Missing UI asset referenced by menu: ${diskPath}`);
  }

  // Verify no fake New Game / Exit buttons were invented
  assert.equal(mainMenuSrc.includes('New Game'), false, 'Should not include unsupported New Game action');
  assert.equal(mainMenuSrc.includes('Exit'), false, 'Should not include unsupported browser Exit action');

  // Verify preserved actions + Credits + Resume state + keyboard navigation
  assert.ok(mainMenuSrc.includes('Enter Village'));
  assert.ok(mainMenuSrc.includes('Resume'));
  assert.ok(mainMenuSrc.includes('Controls'));
  assert.ok(mainMenuSrc.includes('Settings'));
  assert.ok(mainMenuSrc.includes('Credits'));
  assert.ok(mainMenuSrc.includes('ArrowDown') && mainMenuSrc.includes('ArrowUp'));

  // Verify CSS defines scrim, title gradient, and reduced-motion overrides
  assert.ok(indexCss.includes('.menu-scrim'));
  assert.ok(indexCss.includes('.menu-title-emberfall'));
  assert.ok(indexCss.includes('.menu-reveal'));
  assert.ok(indexCss.includes('prefers-reduced-motion: reduce'));
});
