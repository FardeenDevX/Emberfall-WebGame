import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';

if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = {
    devicePixelRatio: 1,
    performance: globalThis.performance,
  };
}
if (typeof (globalThis as Record<string, unknown>).document === 'undefined') {
  const stubGradient = { addColorStop: () => {} };
  const stubCtx = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
          return () => stubGradient;
        }
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 128,
      height: 128,
      getContext: () => stubCtx,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
}

import { assetUrl } from '../src/game/AssetPaths';
import { DebrisManager } from '../src/game/DebrisManager';
import { ExplosionSystem } from '../src/game/ExplosionSystem';
import { ImpactAudioManager } from '../src/game/ImpactAudio';
import { ParticleTextureLibrary } from '../src/game/ParticleTextureLibrary';
import { PhysicsWorld } from '../src/game/PhysicsWorld';

function getSprites(scene: THREE.Scene): THREE.Sprite[] {
  const sprites: THREE.Sprite[] = [];
  scene.traverse((obj) => {
    if (obj instanceof THREE.Sprite) sprites.push(obj);
  });
  return sprites;
}

function makeTrackedTexture(): { tex: THREE.Texture; getDisposeCount: () => number } {
  const tex = new THREE.Texture();
  let disposes = 0;
  const origDispose = tex.dispose.bind(tex);
  tex.dispose = () => {
    disposes += 1;
    origDispose();
  };
  return { tex, getDisposeCount: () => disposes };
}

test('Fireball burst asset exists with valid PNG dimensions and resolves via assetUrl', () => {
  const assetPath = path.resolve('public/assets/vfx/fireball-burst/fireball_burst_strip_8x1.png');
  assert.ok(fs.existsSync(assetPath), 'fireball_burst_strip_8x1.png exists in public/assets/vfx/fireball-burst/');
  const buf = fs.readFileSync(assetPath);
  // PNG signature + IHDR width/height (big-endian uint32 at offsets 16 and 20)
  assert.equal(buf.readUInt32BE(16), 2048, 'strip width is 2048px (8 frames x 256px)');
  assert.equal(buf.readUInt32BE(20), 256, 'strip height is 256px');
  assert.ok(
    assetUrl('/assets/vfx/fireball-burst/fireball_burst_strip_8x1.png').endsWith(
      'assets/vfx/fireball-burst/fireball_burst_strip_8x1.png'
    )
  );
});

test('ParticleTextureLibrary initializes fireballBurstStrip to null and clears on dispose', () => {
  const lib = new ParticleTextureLibrary();
  assert.equal(lib.textures.fireballBurstStrip, null);
  const { tex, getDisposeCount } = makeTrackedTexture();
  lib.textures.fireballBurstStrip = tex;
  lib.dispose();
  assert.equal(lib.textures.fireballBurstStrip, null);
  assert.equal(getDisposeCount(), 0, 'only internally loaded textures are tracked in loadedList');
});

test('ExplosionSystem plays 8-frame fireball burst independently for ordinary and charged fireballs, preserves Spellspark for kegs, falls back cleanly, and disposes clones safely', async () => {
  const physics = await PhysicsWorld.create();
  const scene = new THREE.Scene();
  const debris = new DebrisManager(scene, physics);
  const audio = new ImpactAudioManager();
  const lib = new ParticleTextureLibrary();

  const burstSrc = makeTrackedTexture();
  const spellsparkSrc = makeTrackedTexture();
  lib.textures.fireballBurstStrip = burstSrc.tex;
  lib.textures.spellsparkExplosionStrip = spellsparkSrc.tex;

  const explosions = new ExplosionSystem(scene, physics, debris, audio, lib);
  const ctx = { buildings: [], playerPosition: new THREE.Vector3(0, 1, 20) };

  // 1. Ordinary fireball impact (powerScale = 1.0)
  explosions.triggerExplosion(
    { origin: new THREE.Vector3(0, 1.5, 0), radius: 4.4, maxDamage: 34, powerScale: 1.0, source: 'fireball', spawnDebrisChunks: 0 },
    ctx
  );
  let sprites = getSprites(scene);
  assert.equal(sprites.length, 1, 'ordinary fireball spawns 1 burst sprite');
  const sOrd = sprites[0];
  const mOrd = sOrd.material as THREE.SpriteMaterial;
  const tOrd = mOrd.map!;
  assert.notEqual(tOrd, burstSrc.tex, 'texture is cloned per animation');
  assert.equal(mOrd.transparent, true);
  assert.equal(mOrd.depthWrite, false);
  assert.equal(mOrd.blending, THREE.AdditiveBlending);
  assert.ok(Math.abs(tOrd.repeat.x - 1 / 8) < 1e-5, '8 horizontal frames');
  const ordScale = sOrd.scale.x;

  // Advance ordinary fireball halfway (~0.31s -> frame 4)
  explosions.update(0.31, ctx);
  assert.ok(Math.abs(tOrd.offset.x - 4 / 8) < 1e-5, `halfway frame offset=4/8 (got ${tOrd.offset.x})`);

  // 2. Simultaneous charged fireball impact (powerScale = 1.45)
  explosions.triggerExplosion(
    { origin: new THREE.Vector3(6, 1.5, 0), radius: 7.4, maxDamage: 62, powerScale: 1.45, source: 'fireball', spawnDebrisChunks: 0 },
    ctx
  );
  sprites = getSprites(scene);
  assert.equal(sprites.length, 2, 'two simultaneous fireballs animate together');
  const sChg = sprites[1];
  const tChg = (sChg.material as THREE.SpriteMaterial).map!;
  assert.notEqual(tChg, tOrd, 'each active fireball owns an independent cloned texture');
  assert.equal(tChg.offset.x, 0, 'new charged burst starts at frame 0 while ordinary is at frame 4');
  assert.ok(sChg.scale.x > ordScale, 'charged fireball scales larger than ordinary fireball');

  // Track clone disposal when ordinary finishes (0.31 + 0.32 = 0.63 > 8/13 = 0.615s)
  let ordTexDisposed = 0;
  let ordMatDisposed = 0;
  const origTexDispose = tOrd.dispose.bind(tOrd);
  tOrd.dispose = () => { ordTexDisposed += 1; origTexDispose(); };
  const origMatDispose = mOrd.dispose.bind(mOrd);
  mOrd.dispose = () => { ordMatDisposed += 1; origMatDispose(); };

  explosions.update(0.32, ctx);
  assert.equal(getSprites(scene).length, 1, 'ordinary burst removes itself after playing once (does not loop)');
  assert.equal(ordTexDisposed, 1, 'finished burst disposes its cloned texture');
  assert.equal(ordMatDisposed, 1, 'finished burst disposes its material');
  assert.equal(burstSrc.getDisposeCount(), 0, 'shared source texture is NEVER disposed by individual animation');

  // Finish charged burst
  explosions.update(0.35, ctx);
  assert.equal(getSprites(scene).length, 0, 'charged burst removes itself cleanly after 8/13s');

  // 3. Non-fireball explosion (source: 'keg') uses Spellspark 10-frame strip
  explosions.triggerExplosion(
    { origin: new THREE.Vector3(-4, 1.0, 0), radius: 6.8, maxDamage: 56, powerScale: 1.55, source: 'keg', spawnDebrisChunks: 0 },
    ctx
  );
  sprites = getSprites(scene);
  assert.equal(sprites.length, 1, 'keg blast spawns Spellspark flipbook');
  const tKeg = (sprites[0].material as THREE.SpriteMaterial).map!;
  assert.ok(Math.abs(tKeg.repeat.x - 1 / 10) < 1e-5, 'non-fireball explosion retains 10-frame Spellspark strip');

  // 4. Fallback when fireballBurstStrip is null
  lib.textures.fireballBurstStrip = null;
  explosions.triggerExplosion(
    { origin: new THREE.Vector3(2, 1.0, 0), radius: 7.4, maxDamage: 62, powerScale: 1.45, source: 'fireball', spawnDebrisChunks: 0 },
    ctx
  );
  sprites = getSprites(scene);
  assert.equal(sprites.length, 2, 'missing fireballBurstStrip falls back to Spellspark for charged fireball');
  const tFallback = (sprites[1].material as THREE.SpriteMaterial).map!;
  assert.ok(Math.abs(tFallback.repeat.x - 1 / 10) < 1e-5, 'fallback uses 10-frame Spellspark strip');

  // Ordinary fireball when unavailable should not throw or spawn broken sprite
  explosions.triggerExplosion(
    { origin: new THREE.Vector3(0, 1.0, 2), radius: 4.4, maxDamage: 34, powerScale: 1.0, source: 'fireball', spawnDebrisChunks: 0 },
    ctx
  );

  // 5. System dispose cleans active overlays without disposing shared source textures
  explosions.dispose();
  assert.equal(getSprites(scene).length, 0, 'dispose removes all active flipbook sprites');
  assert.equal(burstSrc.getDisposeCount(), 0, 'shared fireballBurstStrip source texture untouched');
  assert.equal(spellsparkSrc.getDisposeCount(), 0, 'shared spellsparkExplosionStrip source texture untouched');

  debris.dispose();
  physics.dispose();
});
