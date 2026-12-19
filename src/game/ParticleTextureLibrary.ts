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
          (tex) => {
            if (this.disposed) {
              tex.dispose();
              resolve();
              return;
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = isStrip ? THREE.ClampToEdgeWrapping : THREE.ClampToEdgeWrapping;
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
