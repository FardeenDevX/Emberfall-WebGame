import * as THREE from 'three';
import { assetUrl } from './AssetPaths';

export interface ParticleTextureAssets {
  fire: THREE.Texture | null;
  flame: THREE.Texture | null;
  smokeLight: THREE.Texture | null;
  smokeHeavy: THREE.Texture | null;
  spark: THREE.Texture | null;
  circle: THREE.Texture | null;
  scorch: THREE.Texture | null;
  dirt: THREE.Texture | null;
  flare: THREE.Texture | null;
  magic: THREE.Texture | null;
  spellsparkExplosionStrip: THREE.Texture | null;
  spellsparkHitSparkStrip: THREE.Texture | null;
  spellsparkMagicCircleStrip: THREE.Texture | null;
  fireballBurstStrip: THREE.Texture | null;
}

const KENNEY_URLS = {
  fire: '/assets/vfx/kenney-particles/fire_01.png',
  flame: '/assets/vfx/kenney-particles/flame_02.png',
  smokeLight: '/assets/vfx/kenney-particles/smoke_04.png',
  smokeHeavy: '/assets/vfx/kenney-particles/smoke_07.png',
  spark: '/assets/vfx/kenney-particles/spark_04.png',
  circle: '/assets/vfx/kenney-particles/circle_05.png',
  scorch: '/assets/vfx/kenney-particles/scorch_02.png',
  dirt: '/assets/vfx/kenney-particles/dirt_02.png',
  flare: '/assets/vfx/kenney-particles/flare_01.png',
  magic: '/assets/vfx/kenney-particles/magic_05.png',
} as const;

const SPELLSPARK_URLS = {
  spellsparkExplosionStrip: '/assets/vfx/spellspark/explosion_small_strip10.png',
  spellsparkHitSparkStrip: '/assets/vfx/spellspark/hit_spark_strip8.png',
  spellsparkMagicCircleStrip: '/assets/vfx/spellspark/magic_circle_strip12.png',
} as const;

const FIREBALL_BURST_URLS = {
  fireballBurstStrip: '/assets/vfx/fireball-burst/fireball_burst_strip_8x1.png',
} as const;

/**
 * Converts Kenney indexed-palette PNGs (which encode soft alpha with dark premultiplied-like RGB)
 * into clean straight-alpha white RGB so NormalBlending and AdditiveBlending never draw dark halos.
 * Safely returns the original texture in headless Node tests without Canvas 2D getImageData.
 */
function normalizeKenneyStraightAlpha(tex: THREE.Texture): THREE.Texture {
  if (typeof document === 'undefined') return tex;
  const img = tex.image as HTMLImageElement | HTMLCanvasElement | undefined;
  const w = img && 'width' in img ? img.width : 0;
  const h = img && 'height' in img ? img.height : 0;
  if (!img || w <= 0 || h <= 0) return tex;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.drawImage !== 'function' || typeof ctx.getImageData !== 'function') {
      return tex;
    }
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) {
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      } else {
        const lum = Math.max(d[i], d[i + 1], d[i + 2]);
        const alpha = Math.min(255, Math.round((a * lum) / 255));
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = alpha;
      }
    }
    ctx.putImageData(imageData, 0, 0);
    const normalized = new THREE.CanvasTexture(canvas);
    normalized.colorSpace = THREE.SRGBColorSpace;
    normalized.wrapS = THREE.ClampToEdgeWrapping;
    normalized.wrapT = THREE.ClampToEdgeWrapping;
    normalized.needsUpdate = true;
    tex.dispose();
    return normalized;
  } catch {
    return tex;
  }
}

/**
 * Lazy CC0 VFX texture loader for Kenney Particle Pack and Spellspark overlays.
 * Safe in headless/Node test environments where DOM Image loading is unavailable.
 */
export class ParticleTextureLibrary {
  public readonly textures: ParticleTextureAssets = {
    fire: null,
    flame: null,
    smokeLight: null,
    smokeHeavy: null,
    spark: null,
    circle: null,
    scorch: null,
    dirt: null,
    flare: null,
    magic: null,
    spellsparkExplosionStrip: null,
    spellsparkHitSparkStrip: null,
    spellsparkMagicCircleStrip: null,
    fireballBurstStrip: null,
  };

  private loadedList: THREE.Texture[] = [];
  private disposed = false;
  private startPromise: Promise<void> | null = null;

  public loadAll(): Promise<void> {
    if (this.startPromise) return this.startPromise;
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      this.startPromise = Promise.resolve();
      return this.startPromise;
    }

    const loader = new THREE.TextureLoader();
    const tasks: Array<Promise<void>> = [];

    const loadKey = <K extends keyof ParticleTextureAssets>(
      key: K,
      relPath: string,
      isStrip = false
    ) => {
      const p = new Promise<void>((resolve) => {
        loader.load(
          assetUrl(relPath),
          (rawTex) => {
            if (this.disposed) {
              rawTex.dispose();
              resolve();
              return;
            }
            const tex = isStrip ? rawTex : normalizeKenneyStraightAlpha(rawTex);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            if (isStrip) {
              tex.magFilter = THREE.LinearFilter;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
            }
            tex.needsUpdate = true;
            this.textures[key] = tex;
            this.loadedList.push(tex);
            resolve();
          },
          undefined,
          () => {
            resolve();
          }
        );
      });
      tasks.push(p);
    };

    (Object.keys(KENNEY_URLS) as Array<keyof typeof KENNEY_URLS>).forEach((k) => {
      loadKey(k, KENNEY_URLS[k], false);
    });
    (Object.keys(SPELLSPARK_URLS) as Array<keyof typeof SPELLSPARK_URLS>).forEach((k) => {
      loadKey(k, SPELLSPARK_URLS[k], true);
    });
    (Object.keys(FIREBALL_BURST_URLS) as Array<keyof typeof FIREBALL_BURST_URLS>).forEach((k) => {
      loadKey(k, FIREBALL_BURST_URLS[k], true);
    });

    this.startPromise = Promise.all(tasks).then(() => undefined);
    return this.startPromise;
  }

  public dispose(): void {
    this.disposed = true;
    for (const tex of this.loadedList) {
      tex.dispose();
    }
    this.loadedList = [];
    (Object.keys(this.textures) as Array<keyof ParticleTextureAssets>).forEach((k) => {
      this.textures[k] = null;
    });
  }
}
