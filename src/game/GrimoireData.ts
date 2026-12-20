import {assetUrl} from './AssetPaths';
import { GAME_CONFIG } from './GameConfig';

export type ActiveModalId = 'none' | 'help' | 'settings' | 'credits' | 'grimoire';

export type GrimoirePageId =
  | 'index'
  | 'fireball'
  | 'stormcall'
  | 'arcane_rune'
  | 'aetherstep';

export type GrimoireSpellId = 'fireball' | 'stormcall' | 'arcane_rune' | 'aetherstep';

export type GrimoireLifecycleState = 'closed' | 'opening' | 'open' | 'closing';

export interface GrimoireStatRow {
  label: string;
  value: string;
}

export interface GrimoireControlBinding {
  method: 'Keyboard' | 'Hotbar' | 'Hand Gesture';
  instruction: string;
}

export interface GrimoireSpellEntryData {
  id: GrimoireSpellId;
  chapterRoman: string;
  name: string;
  school: string;
  subtitle: string;
  icon: string;
  iconHue: string;
  accentHex: string;
  inkAccentHex: string;
  glowRgba: string;
  lore: string;
  worldImpact: string;
  tacticalNote: string;
  stats: GrimoireStatRow[];
  controls: GrimoireControlBinding[];
}

export interface GrimoirePageDefinition {
  id: GrimoirePageId;
  kind: 'index' | 'spell';
  tabLabel: string;
  shortLabel: string;
  chapterLabel: string;
  pageNumberLeft: string;
  pageNumberRight: string;
  spell?: GrimoireSpellEntryData;
}

export const GRIMOIRE_PAGE_ORDER: readonly GrimoirePageId[] = [
  'index',
  'fireball',
  'stormcall',
  'arcane_rune',
  'aetherstep',
] as const;

export function buildGrimoirePages(
  config: typeof GAME_CONFIG = GAME_CONFIG
): GrimoirePageDefinition[] {
  const { fireball, lightning, arcaneRune } = config.spells;
  const { aetherstep } = config.player;

  const fireballEntry: GrimoireSpellEntryData = {
    id: 'fireball',
    chapterRoman: 'I',
    name: 'Fireball',
    school: 'Pyromancy · Projectile Evocation',
    subtitle: 'Charged Solar Ember Sphere',
    icon: assetUrl('/assets/ui/spell-icons/fireball.png'),
    iconHue: '330deg',
    accentHex: '#f4a064',
    inkAccentHex: '#8d3510',
    glowRgba: 'rgba(249, 115, 22, 0.45)',
    lore:
      'Compresses hearth-cinder and brimstone at the wand tip into a volatile sphere. The longer you hold the channel, the fiercer the detonation upon impact.',
    worldImpact:
      'Travels along your crosshair trajectory and bursts in a fiery shockwave that chars timber, cracks stone masonry, and sends broken debris tumbling.',
    tacticalNote:
      'Even a brief tap releases a fast bolt after the minimum channel window, while a full channel punches deeper blast radius into reinforced cottages.',
    stats: [
      { label: 'Mana Cost', value: `${fireball.manaCost} MP` },
      { label: 'Base Damage', value: `${fireball.damage} (charge scaled)` },
      { label: 'Cooldown', value: `${(fireball.cooldownMs / 1000).toFixed(2)} s` },
      {
        label: 'Charge Window',
        value: `${(fireball.minChargeMs / 1000).toFixed(2)} – ${(fireball.maxChargeMs / 1000).toFixed(2)} s`,
      },
      { label: 'Projectile Speed', value: `${fireball.speed} m/s` },
      { label: 'Blast Radius', value: `${fireball.blastRadius.toFixed(1)} m` },
    ],
    controls: [
      { method: 'Keyboard', instruction: 'Hold 1 to charge · Release 1 to cast' },
      { method: 'Hotbar', instruction: 'Hold slot 1 · Release to fire' },
      { method: 'Hand Gesture', instruction: 'Hold Thumb-Index Pinch · Release pinch to fire' },
    ],
  };

  const stormcallEntry: GrimoireSpellEntryData = {
    id: 'stormcall',
    chapterRoman: 'II',
    name: 'Stormcall',
    school: 'Tempest Conjuration · Instant Arc',
    subtitle: 'Branching Skyward Lightning',
    icon: assetUrl('/assets/ui/spell-icons/stormcall.png'),
    iconHue: '130deg',
    accentHex: '#75d9e7',
    inkAccentHex: '#135568',
    glowRgba: 'rgba(34, 211, 238, 0.45)',
    lore:
      'Draws atmospheric tension into the wand ferrule until azure forks crackle around the wizard’s hand, discharging instantaneously along the line of sight.',
    worldImpact:
      'Strikes the exact crosshair target up to maximum range without projectile drop, shattering upper gables, roof beams, and exposed floorboards.',
    tacticalNote:
      'Requires disciplined focus: release before completion only after gathering sufficient spark, or dispel cleanly with an Open Hand gesture.',
    stats: [
      { label: 'Mana Cost', value: `${lightning.manaCost} MP` },
      { label: 'Impact Damage', value: `${lightning.damage}` },
      { label: 'Cooldown', value: `${(lightning.cooldownMs / 1000).toFixed(2)} s` },
      { label: 'Full Charge', value: `${(lightning.chargeDurationMs / 1000).toFixed(2)} s` },
      { label: 'Strike Range', value: `${lightning.maxRange} m (instant hitscan)` },
    ],
    controls: [
      { method: 'Keyboard', instruction: 'Hold 2 to charge · Release 2 to strike' },
      { method: 'Hotbar', instruction: 'Hold slot 2 · Release to strike' },
      {
        method: 'Hand Gesture',
        instruction: 'Hold Thumbs Up to charge · Thumbs Down Closed Fist to strike · Open Hand cancels',
      },
    ],
  };

  const arcaneRuneEntry: GrimoireSpellEntryData = {
    id: 'arcane_rune',
    chapterRoman: 'III',
    name: 'Arcane Rune',
    school: 'Sacred Geometry · Glyph Detonation',
    subtitle: 'Projected Sigil & Silhouette Blast',
    icon: assetUrl('/assets/ui/spell-icons/rune.png'),
    iconHue: '220deg',
    accentHex: '#c0a3ed',
    inkAccentHex: '#4f297d',
    glowRgba: 'rgba(167, 139, 250, 0.45)',
    lore:
      'Suspends time around your aim while your hand inscribes a luminescent sigil in mid-air. Once sealed, the figure stamps directly onto stone or timber and erupts.',
    worldImpact:
      'Projects the exact drawn figure onto surfaces within range—supporting five-point stars, geometric stars, circles, triangles, and closed outlines—and blasts structural sections along its silhouette.',
    tacticalNote:
      'Larger crisp glyphs scale impact power between minimum and maximum damage multipliers while staying within the maximum blast radius.',
    stats: [
      { label: 'Mana Cost', value: `${arcaneRune.manaCost} MP` },
      {
        label: 'Base Damage',
        value: `${arcaneRune.baseDamage} (${arcaneRune.minScaleDamageFactor}× – ${arcaneRune.maxScaleDamageFactor}× scale)`,
      },
      { label: 'Cooldown', value: `${(arcaneRune.cooldownMs / 1000).toFixed(2)} s` },
      { label: 'Projection Range', value: `${arcaneRune.maxRange} m` },
      { label: 'Max Blast Radius', value: `Up to ${arcaneRune.maxBlastRadius.toFixed(1)} m` },
      { label: 'Stroke Capacity', value: `${arcaneRune.maxPoints} pts` },
    ],
    controls: [
      {
        method: 'Keyboard',
        instruction: 'Hold R + Move Mouse to trace · Release R to cast (Right-Click / Esc cancels)',
      },
      { method: 'Hotbar', instruction: 'Hold slot R · Trace · Release to cast' },
      {
        method: 'Hand Gesture',
        instruction: 'Index Finger Point to draw · Closed Fist to cast · Open Hand cancels',
      },
    ],
  };

  const aetherstepEntry: GrimoireSpellEntryData = {
    id: 'aetherstep',
    chapterRoman: 'IV',
    name: 'Aetherstep',
    school: 'Spatial Translocation · Mobility',
    subtitle: 'Instantaneous Arc-Step Surge',
    icon: assetUrl('/assets/ui/spell-icons/aetherstep.png'),
    iconHue: '0deg',
    accentHex: '#cfb875',
    inkAccentHex: '#6c4f17',
    glowRgba: 'rgba(214, 188, 117, 0.45)',
    lore:
      'Unfolds the wizard’s cloak into golden-violet slipstream sparks, propelling the caster swiftly across flagstones or mid-air gaps without drawing upon reserve mana.',
    worldImpact:
      'Leaves a luminous spark wake behind your cloak and propels along held movement keys—or straight along your camera heading when standing still.',
    tacticalNote:
      'Ideal for repositioning between destructible cottages, leaping across wreckage, or dodging clear of falling masonry.',
    stats: [
      { label: 'Mana Cost', value: `${aetherstep.manaCost} MP` },
      { label: 'Dash Distance', value: `${aetherstep.distanceMeters.toFixed(1)} m` },
      { label: 'Dash Duration', value: `${aetherstep.durationSec.toFixed(2)} s` },
      { label: 'Cooldown', value: `${aetherstep.cooldownSec.toFixed(2)} s` },
      { label: 'Activation', value: 'Instant (ground or mid-air)' },
    ],
    controls: [
      { method: 'Keyboard', instruction: 'Press Q (follows held WASD or camera forward)' },
      { method: 'Hotbar', instruction: 'Click slot Q to dash' },
      { method: 'Hand Gesture', instruction: 'Keyboard or Hotbar only' },
    ],
  };

  return [
    {
      id: 'index',
      kind: 'index',
      tabLabel: 'Index',
      shortLabel: 'Index',
      chapterLabel: 'Index & Quick Reference',
      pageNumberLeft: 'i',
      pageNumberRight: 'ii',
    },
    {
      id: 'fireball',
      kind: 'spell',
      tabLabel: 'I · Fireball',
      shortLabel: 'Fireball',
      chapterLabel: 'Chapter I · Fireball',
      pageNumberLeft: '1',
      pageNumberRight: '2',
      spell: fireballEntry,
    },
    {
      id: 'stormcall',
      kind: 'spell',
      tabLabel: 'II · Stormcall',
      shortLabel: 'Stormcall',
      chapterLabel: 'Chapter II · Stormcall',
      pageNumberLeft: '3',
      pageNumberRight: '4',
      spell: stormcallEntry,
    },
    {
      id: 'arcane_rune',
      kind: 'spell',
      tabLabel: 'III · Arcane Rune',
      shortLabel: 'Rune',
      chapterLabel: 'Chapter III · Arcane Rune',
      pageNumberLeft: '5',
      pageNumberRight: '6',
      spell: arcaneRuneEntry,
    },
    {
      id: 'aetherstep',
      kind: 'spell',
      tabLabel: 'IV · Aetherstep',
      shortLabel: 'Aetherstep',
      chapterLabel: 'Chapter IV · Aetherstep',
      pageNumberLeft: '7',
      pageNumberRight: '8',
      spell: aetherstepEntry,
    },
  ];
}

export const GRIMOIRE_PAGES: GrimoirePageDefinition[] = buildGrimoirePages(GAME_CONFIG);

export interface GrimoireTelemetrySlice {
  mana: number;
  fireballCooldownRatio: number;
  lightningCooldownRatio: number;
  runeCooldownRatio: number;
  aetherstepState: 'ready' | 'dashing' | 'cooldown';
  aetherstepCooldownRatio: number;
}

export interface GrimoireLiveStatus {
  label: string;
  tone: 'ready' | 'cooldown' | 'mana' | 'active';
}

export function getGrimoireSpellLiveStatus(
  spellId: GrimoireSpellId,
  telemetry: GrimoireTelemetrySlice,
  config: typeof GAME_CONFIG = GAME_CONFIG
): GrimoireLiveStatus {
  const manaRounded = Math.round(telemetry.mana);

  if (spellId === 'aetherstep') {
    if (telemetry.aetherstepState === 'dashing') {
      return { label: 'Dashing', tone: 'active' };
    }
    if (
      telemetry.aetherstepState === 'cooldown' &&
      telemetry.aetherstepCooldownRatio > 0.01
    ) {
      return {
        label: `Recharging ${Math.round(telemetry.aetherstepCooldownRatio * 100)}%`,
        tone: 'cooldown',
      };
    }
    return { label: 'Ready', tone: 'ready' };
  }

  const manaCost =
    spellId === 'fireball'
      ? config.spells.fireball.manaCost
      : spellId === 'stormcall'
        ? config.spells.lightning.manaCost
        : config.spells.arcaneRune.manaCost;

  const cooldownRatio =
    spellId === 'fireball'
      ? telemetry.fireballCooldownRatio
      : spellId === 'stormcall'
        ? telemetry.lightningCooldownRatio
        : telemetry.runeCooldownRatio;

  if (cooldownRatio > 0.01) {
    return {
      label: `Recharging ${Math.round(cooldownRatio * 100)}%`,
      tone: 'cooldown',
    };
  }
  if (manaRounded < manaCost) {
    return {
      label: `Need ${manaCost} MP (${manaRounded} MP)`,
      tone: 'mana',
    };
  }
  return { label: 'Ready to Cast', tone: 'ready' };
}

export function stepGrimoirePage(
  current: GrimoirePageId,
  delta: -1 | 1,
  pages: readonly GrimoirePageDefinition[] = GRIMOIRE_PAGES
): GrimoirePageId {
  const index = pages.findIndex((p) => p.id === current);
  if (index === -1) return pages[0]?.id ?? 'index';
  const nextIndex = Math.max(0, Math.min(pages.length - 1, index + delta));
  return pages[nextIndex].id;
}

export interface GrimoireKeyEventLike {
  code: string;
  repeat?: boolean;
  targetTagName?: string;
}

export interface GrimoireKeyDecision {
  nextModal: ActiveModalId;
  nextPageId: GrimoirePageId;
  handled: boolean;
}

/**
 * Pure coordinator for Grimoire keyboard shortcuts and modal mutual exclusion:
 * - Only opens via KeyB during active gameplay when no other modal is open.
 * - KeyB ignores key repeat so holding B will never flicker open/closed.
 * - Escape cleanly closes any open modal (Help, Settings, or Grimoire).
 * - ArrowLeft / ArrowRight navigate pages only while Grimoire is open.
 */
export function resolveGrimoireKeyAction(params: {
  playing: boolean;
  activeModal: ActiveModalId;
  currentPageId: GrimoirePageId;
  event: GrimoireKeyEventLike;
  pages?: readonly GrimoirePageDefinition[];
}): GrimoireKeyDecision {
  const { playing, activeModal, currentPageId, event, pages = GRIMOIRE_PAGES } = params;
  const tag = event.targetTagName?.toUpperCase();
  const isTextInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  if (event.code === 'Escape') {
    if (event.repeat || activeModal === 'none') {
      return { nextModal: activeModal, nextPageId: currentPageId, handled: false };
    }
    return { nextModal: 'none', nextPageId: currentPageId, handled: true };
  }

  if (isTextInput) {
    return { nextModal: activeModal, nextPageId: currentPageId, handled: false };
  }

  if (event.code === 'KeyB') {
    if (!playing) {
      return { nextModal: activeModal, nextPageId: currentPageId, handled: false };
    }
    if (event.repeat) {
      return {
        nextModal: activeModal,
        nextPageId: currentPageId,
        handled: activeModal === 'grimoire',
      };
    }
    if (activeModal === 'grimoire') {
      return { nextModal: 'none', nextPageId: currentPageId, handled: true };
    }
    if (activeModal === 'none') {
      return { nextModal: 'grimoire', nextPageId: currentPageId, handled: true };
    }
    // Mutually exclusive: never overlap Help or Settings with Grimoire
    return { nextModal: activeModal, nextPageId: currentPageId, handled: false };
  }

  if (activeModal === 'grimoire') {
    if (event.code === 'ArrowLeft') {
      return {
        nextModal: activeModal,
        nextPageId: stepGrimoirePage(currentPageId, -1, pages),
        handled: true,
      };
    }
    if (event.code === 'ArrowRight') {
      return {
        nextModal: activeModal,
        nextPageId: stepGrimoirePage(currentPageId, 1, pages),
        handled: true,
      };
    }
  }

  return { nextModal: activeModal, nextPageId: currentPageId, handled: false };
}

export function resolveExclusiveModalOpen(
  requested: Exclude<ActiveModalId, 'none'>,
  current: ActiveModalId
): ActiveModalId {
  if (current === requested) return requested;
  // Mutually exclusive modal opening (e.g. clicking Settings/Help from HUD cannot coexist with Grimoire)
  return requested;
}
