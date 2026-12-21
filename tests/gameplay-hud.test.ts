import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const HUD_FILES = [
  'src/components/GameHUD.tsx',
  'src/components/WebcamPreview.tsx',
  'src/components/hud/PlayerStatusHUD.tsx',
  'src/components/hud/SpellAbilityBar.tsx',
];

function readHudSources(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rel of HUD_FILES) {
    out[rel] = fs.readFileSync(path.resolve(rel), 'utf8');
  }
  return out;
}

test('Gameplay HUD references only existing UI kit assets on disk', () => {
  const sources = readHudSources();
  const combined = Object.values(sources).join('\n');
  const assetRefs = [...combined.matchAll(/assetUrl\('([^']+)'\)/g)].map((m) => m[1]);

  assert.ok(assetRefs.length >= 12, `Expected at least 12 UI asset refs, found ${assetRefs.length}`);

  for (const rel of new Set(assetRefs)) {
    const diskPath = path.resolve('public', rel.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(diskPath), `Missing UI asset referenced by HUD: ${diskPath}`);
  }
});

test('Gameplay HUD preserves required IDs, abilities, and real telemetry bindings', () => {
  const sources = readHudSources();
  const combined = Object.values(sources).join('\n');

  const requiredIds = [
    'mana-indicator',
    'grimoire-hud-btn',
    'compact-controls-btn',
    'compact-controls-panel',
    'open-full-guide-btn',
    'aiming-crosshair',
    'rune-draw-cursor',
    'guard-alert-banner',
    'interactable-prompt',
    'rune-drawing-status',
    'fireball-charging-status',
    'lightning-charging-status',
    'lightning-feedback-banner',
    'rune-feedback-banner',
    'webcam-stormcall-status',
    'spell-hotbar',
    'fireball-slot',
    'stormcall-slot',
    'arcane-rune-slot',
    'aetherstep-slot',
    'webcam-preview-panel',
    'enable-webcam-btn',
    'disable-webcam-btn',
    'webcam-tip-indicator',
    'webcam-gesture-label',
    'webcam-confidence-label',
    'webcam-mode-label',
    'webcam-error-text',
  ];

  for (const id of requiredIds) {
    assert.ok(
      combined.includes(`id="${id}"`),
      `Expected preserved HUD DOM id="${id}" across HUD components`
    );
  }

  // Real telemetry wiring (no hardcoded placeholder values)
  const gameHud = sources['src/components/GameHUD.tsx'];
  const statusHud = sources['src/components/hud/PlayerStatusHUD.tsx'];
  const abilityBar = sources['src/components/hud/SpellAbilityBar.tsx'];

  assert.ok(gameHud.includes('telemetry.health') && gameHud.includes('GAME_CONFIG.player.maxHealth'));
  assert.ok(gameHud.includes('telemetry.mana') && gameHud.includes('GAME_CONFIG.player.maxMana'));
  assert.ok(gameHud.includes('telemetry.zoneName'));
  assert.ok(gameHud.includes('telemetry.fireballChargeRatio'));
  assert.ok(gameHud.includes('telemetry.lightningChargeRatio'));
  assert.ok(gameHud.includes('telemetry.runeDrawing'));
  assert.ok(gameHud.includes('telemetry.runePointCount'));

  assert.ok(statusHud.includes('role="progressbar"'));
  assert.ok(statusHud.includes('aria-label="Health"'));
  assert.ok(statusHud.includes('aria-label="Mana"'));
  assert.ok(statusHud.includes('bar_frame.png') && statusHud.includes('bar_track.png'));
  assert.ok(statusHud.includes('bar_fill_mana.png'));
  assert.ok(statusHud.includes('globe_liquid_cobalt.png') && statusHud.includes('globe_bezel_ornate.png'));

  // Low-health and low-mana states carry explicit text labels (not color alone)
  assert.ok(statusHud.includes("isLowHealth ? ' · Low' : ''"));
  assert.ok(statusHud.includes("isLowMana ? ' · Low' : ''"));

  // All four abilities with real config mana costs and charge/cooldown wiring
  assert.ok(abilityBar.includes('GAME_CONFIG.spells.fireball.manaCost'));
  assert.ok(abilityBar.includes('GAME_CONFIG.spells.lightning.manaCost'));
  assert.ok(abilityBar.includes('GAME_CONFIG.spells.arcaneRune.manaCost'));
  assert.ok(abilityBar.includes('GAME_CONFIG.player.aetherstep.manaCost'));
  assert.ok(abilityBar.includes('telemetry.fireballChargeRatio'));
  assert.ok(abilityBar.includes('telemetry.lightningChargeRatio'));
  assert.ok(abilityBar.includes('telemetry.aetherstepState'));
});

test('Gameplay HUD CSS defines responsive rules, clip-path mana fill, and reduced-motion overrides', () => {
  const indexCss = fs.readFileSync(path.resolve('src/index.css'), 'utf8');

  assert.ok(indexCss.includes('.hud-status-cluster'));
  assert.ok(indexCss.includes('.hud-resource-bar__clip'));
  assert.ok(indexCss.includes('clip-path: inset(0 calc(100% - var(--mana-bar-fill'));
  assert.ok(indexCss.includes('.hud-hotbar-shell'));
  assert.ok(indexCss.includes('.hud-reticle__arc'));
  assert.ok(indexCss.includes('.hud-charge-banner__fill'));
  assert.ok(indexCss.includes('.spell-slot__charge-fill'));
  assert.ok(indexCss.includes('@media (max-width: 760px)'));
  assert.ok(indexCss.includes('@media (max-width: 680px)'));
  assert.ok(indexCss.includes('@media (max-height: 500px)'));
  assert.ok(/\.hud-status-cluster,\r?\n\s*\.hud-mana-orb/.test(indexCss));
});
