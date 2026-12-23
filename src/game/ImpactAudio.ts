import {assetUrl} from './AssetPaths';
export type SurfaceMaterial = 'wood' | 'stone' | 'roof_tile' | 'metal' | 'foliage' | 'ground';

const SOUND_ASSETS = {
  uiClick: assetUrl('/assets/audio/kenney/ui/click1.ogg'),
  spellSelect: assetUrl('/assets/audio/kenney/ui/click2.ogg'),
  uiMouseDown: assetUrl('/assets/audio/kenney/ui/mouseclick1.ogg'),
  uiMouseRelease: assetUrl('/assets/audio/kenney/ui/mouserelease1.ogg'),
  footsteps: {
    grass: [
      assetUrl('/assets/audio/kenney/impact/footstep_grass_000.ogg'),
      assetUrl('/assets/audio/kenney/impact/footstep_grass_001.ogg'),
      assetUrl('/assets/audio/kenney/impact/footstep_grass_002.ogg'),
    ],
    stone: [
      assetUrl('/assets/audio/kenney/impact/footstep_concrete_000.ogg'),
      assetUrl('/assets/audio/kenney/impact/footstep_concrete_001.ogg'),
      assetUrl('/assets/audio/kenney/impact/footstep_concrete_002.ogg'),
    ],
    wood: [
      assetUrl('/assets/audio/kenney/impact/footstep_wood_000.ogg'),
      assetUrl('/assets/audio/kenney/impact/footstep_wood_001.ogg'),
      assetUrl('/assets/audio/kenney/impact/footstep_wood_002.ogg'),
    ],
  },
  impacts: {
    wood: assetUrl('/assets/audio/kenney/impact/impactPlank_medium_000.ogg'),
    stone: assetUrl('/assets/audio/kenney/impact/impactGeneric_light_000.ogg'),
    roof: assetUrl('/assets/audio/kenney/impact/impactGeneric_light_000.ogg'),
    metal: assetUrl('/assets/audio/kenney/impact/impactMetal_light_000.ogg'),
  },
} as const;

const ALL_SOUND_ASSETS = [
  SOUND_ASSETS.uiClick,
  SOUND_ASSETS.spellSelect,
  SOUND_ASSETS.uiMouseDown,
  SOUND_ASSETS.uiMouseRelease,
  ...SOUND_ASSETS.footsteps.grass,
  ...SOUND_ASSETS.footsteps.stone,
  ...SOUND_ASSETS.footsteps.wood,
  ...Object.values(SOUND_ASSETS.impacts),
];

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export class ImpactAudioManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private warmNoiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private sfxCompressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private environmentBus: GainNode | null = null;
  private assetBuffers = new Map<string, AudioBuffer>();

  // Fireball continuous charge bed (warm low sub + filtered combustion roar)
  private chargeSubOsc: OscillatorNode | null = null;
  private chargeHarmonicOsc: OscillatorNode | null = null;
  private chargeFlameNoise: AudioBufferSourceNode | null = null;
  private chargeFilter: BiquadFilterNode | null = null;
  private chargeGain: GainNode | null = null;

  // Stormcall continuous charge bed (high-frequency electric static crackle + crystalline ion tone)
  private lightningChargeOsc: OscillatorNode | null = null;
  private lightningCrackleNoise: AudioBufferSourceNode | null = null;
  private lightningCrackleFilter: BiquadFilterNode | null = null;
  private lightningCrackleLfo: OscillatorNode | null = null;
  private lightningCrackleLfoGain: GainNode | null = null;
  private lightningChargeGain: GainNode | null = null;

  // Environment bed
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windLfoGain: GainNode | null = null;
  private hearthSource: AudioBufferSourceNode | null = null;
  private hearthGain: GainNode | null = null;

  private muted = false;
  private volume = 0.8;
  private masterVolume = 1;
  private musicVolume = 0.65;
  private ambienceVolume = 0.7;

  private lastGrimoireToggleMs = 0;
  private lastGrimoirePageTurnMs = 0;
  private lastUiHoverMs = 0;
  private lastImpactMs = 0;
  private lastCollapseMs = 0;
  private lastCreakMs = 0;
  private lastLandingGlobalMs = 0;
  private lastLandingByMaterial = new Map<SurfaceMaterial, number>();

  public updateSettings(
    muted: boolean,
    sfxVolume: number,
    masterVolume = 1,
    musicVolume = 0.65,
    ambienceVolume = 0.7
  ): void {
    this.muted = muted;
    this.masterVolume = Math.max(0, Math.min(1, masterVolume));
    this.musicVolume = Math.max(0, Math.min(1, musicVolume));
    this.ambienceVolume = Math.max(0, Math.min(1, ambienceVolume));
    this.volume = Math.max(0, Math.min(1, sfxVolume));
    this.updateBusVolumes();
    if ((this.muted || this.volume <= 0.01) && this.ctx) {
      if (this.chargeGain) {
        this.chargeGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      if (this.lightningChargeGain) {
        this.lightningChargeGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
    }
  }

  private ensureContext(resume = true): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const sampleRate = this.ctx.sampleRate;

      // Pre-build 1 second of white noise and 1.5 seconds of warm 1/f pink noise
      const whiteBuf = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const whiteData = whiteBuf.getChannelData(0);
      for (let i = 0; i < sampleRate; i++) {
        whiteData[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = whiteBuf;

      const pinkLength = Math.floor(sampleRate * 1.5);
      const pinkBuf = this.ctx.createBuffer(1, pinkLength, sampleRate);
      const pinkData = pinkBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < pinkLength; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pinkData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.12));
        b6 = white * 0.115926;
      }
      this.warmNoiseBuffer = pinkBuf;

      this.masterGain = this.ctx.createGain();
      this.sfxCompressor = this.ctx.createDynamicsCompressor();
      this.sfxCompressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.sfxCompressor.knee.setValueAtTime(12, this.ctx.currentTime);
      this.sfxCompressor.ratio.setValueAtTime(4.5, this.ctx.currentTime);
      this.sfxCompressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.sfxCompressor.release.setValueAtTime(0.16, this.ctx.currentTime);

      this.sfxBus = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.environmentBus = this.ctx.createGain();

      this.sfxBus.connect(this.sfxCompressor);
      this.sfxCompressor.connect(this.masterGain);
      this.musicBus.connect(this.masterGain);
      this.environmentBus.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.updateBusVolumes();
    }

    if (resume && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch((error: unknown) => {
        console.warn('Audio playback could not resume until the next user interaction.', error);
      });
    }
    return this.ctx;
  }

  private updateBusVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, now, 0.04);
    this.sfxBus?.gain.setTargetAtTime(1, now, 0.04);
    this.musicBus?.gain.setTargetAtTime(this.musicVolume, now, 0.04);
    this.environmentBus?.gain.setTargetAtTime(this.ambienceVolume, now, 0.04);
  }

  public async loadAssets(): Promise<void> {
    const ctx = this.ensureContext(false);
    if (!ctx) return;
    await Promise.all(
      [...new Set(ALL_SOUND_ASSETS)].map(async (url) => {
        if (this.assetBuffers.has(url)) return;
        try {
          const response = await fetch(url);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status} ${response.statusText}`);
          }
          const data = await response.arrayBuffer();
          this.assetBuffers.set(url, await ctx.decodeAudioData(data));
        } catch (error) {
          console.error(`Failed to load sound asset ${url}`, error);
        }
      })
    );
  }

  private playAsset(url: string, gainLevel: number, playbackRate = 1): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    const buffer = this.assetBuffers.get(url);
    if (!ctx || !buffer || !this.sfxBus) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
    gain.gain.setValueAtTime(gainLevel * this.volume, ctx.currentTime);
    source.connect(gain);
    gain.connect(this.sfxBus);
    source.addEventListener(
      'ended',
      () => {
        source.disconnect();
        gain.disconnect();
      },
      { once: true }
    );
    source.start();
  }

  public playUiClick(): void {
    this.playAsset(SOUND_ASSETS.uiClick, 0.18, 0.96 + Math.random() * 0.08);
  }

  public playUiHover(): void {
    if (this.muted || this.volume <= 0.01) return;
    const t = nowMs();
    if (t - this.lastUiHoverMs < 70) return;
    this.lastUiHoverMs = t;
    this.playAsset(SOUND_ASSETS.uiMouseRelease, 0.048, 1.2 + Math.random() * 0.08);
  }

  public playSpellSelection(): void {
    this.playAsset(SOUND_ASSETS.spellSelect, 0.2, 0.96 + Math.random() * 0.08);
  }

  public playGrimoireOpen(): void {
    if (this.muted || this.volume <= 0.01) return;
    const t = nowMs();
    if (t - this.lastGrimoireToggleMs < 60) return;
    this.lastGrimoireToggleMs = t;

    this.playAsset(SOUND_ASSETS.uiMouseRelease, 0.15, 0.84);
    const ctx = this.ensureContext();
    if (ctx && this.noiseBuffer) {
      this.playNoiseBurst(ctx, ctx.currentTime, 920, 1.4, 0.14, 0.045 * this.volume);
    }
  }

  public playGrimoireClose(): void {
    if (this.muted || this.volume <= 0.01) return;
    const t = nowMs();
    if (t - this.lastGrimoireToggleMs < 60) return;
    this.lastGrimoireToggleMs = t;

    this.playAsset(SOUND_ASSETS.uiMouseDown, 0.16, 0.86);
  }

  public playGrimoirePageTurn(): void {
    if (this.muted || this.volume <= 0.01) return;
    const t = nowMs();
    if (t - this.lastGrimoirePageTurnMs < 70) return;
    this.lastGrimoirePageTurnMs = t;

    this.playAsset(SOUND_ASSETS.uiMouseRelease, 0.1, 1.18 + Math.random() * 0.08);
    const ctx = this.ensureContext();
    if (ctx && this.noiseBuffer) {
      this.playNoiseBurst(ctx, ctx.currentTime, 1450, 1.8, 0.09, 0.035 * this.volume);
    }
  }

  public playGrimoireBookmark(): void {
    if (this.muted || this.volume <= 0.01) return;
    this.playAsset(SOUND_ASSETS.spellSelect, 0.14, 1.04 + Math.random() * 0.06);
  }

  public playDoorToggle(opening: boolean, isGate = false): void {
    if (this.muted || this.volume <= 0.01) return;
    this.playAsset(
      SOUND_ASSETS.impacts.wood,
      isGate ? 0.28 : 0.2,
      opening ? 0.92 : 0.76
    );
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = (isGate ? 0.14 : 0.1) * this.volume;
    if (opening) {
      this.playTonePing(ctx, now, 210, 295, 0.18, 'triangle', vol * 0.45);
      this.playNoiseBurst(ctx, now + 0.02, isGate ? 520 : 680, 2.1, 0.22, vol * 0.65, true);
    } else {
      this.playNoiseBurst(ctx, now, isGate ? 440 : 600, 1.8, 0.16, vol * 0.6, true);
      this.playTonePing(ctx, now + 0.08, 130, 56, 0.14, 'sine', vol * 0.8);
    }
  }

  public playWandEquip(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = 0.12 * this.volume;
    this.playNoiseBurst(ctx, now, 780, 1.1, 0.1, vol * 0.6, true);
    this.playTonePing(ctx, now, 340, 520, 0.11, 'sine', vol * 0.55);
  }

  public playInsufficientMana(): void {
    this.playAsset(SOUND_ASSETS.uiClick, 0.24, 0.68);
  }

  public playCooldownReady(): void {
    this.playAsset(SOUND_ASSETS.spellSelect, 0.16, 1.18);
  }

  public playFootstep(surface: 'grass' | 'stone' | 'wood'): void {
    const choices = SOUND_ASSETS.footsteps[surface];
    const url = choices[Math.floor(Math.random() * choices.length)];
    this.playAsset(url, 0.34, 0.94 + Math.random() * 0.12);
  }

  private playMaterialImpact(material: SurfaceMaterial, attenuation: number): void {
    const url =
      material === 'wood'
        ? SOUND_ASSETS.impacts.wood
        : material === 'metal'
          ? SOUND_ASSETS.impacts.metal
          : material === 'roof_tile'
            ? SOUND_ASSETS.impacts.roof
            : SOUND_ASSETS.impacts.stone;
    this.playAsset(url, 0.22 * attenuation, 0.88 + Math.random() * 0.24);
  }

  public startEnvironment(): void {
    if (this.windSource) return;
    const ctx = this.ensureContext();
    if (!ctx || (!this.warmNoiseBuffer && !this.noiseBuffer) || !this.environmentBus) return;
    const source = ctx.createBufferSource();
    const lowpass = ctx.createBiquadFilter();
    const highpass = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    source.buffer = this.warmNoiseBuffer ?? this.noiseBuffer;
    source.loop = true;
    highpass.type = 'highpass';
    highpass.frequency.value = 68;
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 460;
    gain.gain.value = 0.016;
    lfo.frequency.value = 0.075;
    lfoGain.gain.value = 0.005;
    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(this.environmentBus);
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    source.start();
    lfo.start();
    this.windSource = source;
    this.windGain = gain;
    this.windLfo = lfo;
    this.windLfoGain = lfoGain;

    // Gentle distant bonfire / village hearth warmth bed
    if (this.noiseBuffer) {
      const hearth = ctx.createBufferSource();
      const hearthBand = ctx.createBiquadFilter();
      const hearthGain = ctx.createGain();
      hearth.buffer = this.noiseBuffer;
      hearth.loop = true;
      hearthBand.type = 'bandpass';
      hearthBand.frequency.value = 1850;
      hearthBand.Q.value = 2.4;
      hearthGain.gain.value = 0.0035;
      hearth.connect(hearthBand);
      hearthBand.connect(hearthGain);
      hearthGain.connect(this.environmentBus);
      hearth.start();
      this.hearthSource = hearth;
      this.hearthGain = hearthGain;
    }
  }

  public stopEnvironment(): void {
    if (!this.ctx) return;
    try {
      this.windSource?.stop();
      this.windLfo?.stop();
      this.hearthSource?.stop();
    } catch {
      // already stopped
    }
    this.windSource?.disconnect();
    this.windGain?.disconnect();
    this.windLfo?.disconnect();
    this.windLfoGain?.disconnect();
    this.hearthSource?.disconnect();
    this.hearthGain?.disconnect();
    this.windSource = null;
    this.windGain = null;
    this.windLfo = null;
    this.windLfoGain = null;
    this.hearthSource = null;
    this.hearthGain = null;
  }

  public startChargeHum(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopChargeHum();
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(175, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.085 * this.volume, now + 0.14);

    // Warm resonant combustion core
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(84, now);

    const harmonicOsc = ctx.createOscillator();
    harmonicOsc.type = 'triangle';
    harmonicOsc.frequency.setValueAtTime(126, now);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.45, now);

    subOsc.connect(filter);
    harmonicOsc.connect(harmGain);
    harmGain.connect(filter);

    if (this.warmNoiseBuffer) {
      const flameNoise = ctx.createBufferSource();
      flameNoise.buffer = this.warmNoiseBuffer;
      flameNoise.loop = true;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.85, now);
      flameNoise.connect(noiseGain);
      noiseGain.connect(filter);
      flameNoise.start(now);
      this.chargeFlameNoise = flameNoise;
    }

    filter.connect(gain);
    gain.connect(this.sfxBus ?? ctx.destination);

    subOsc.start(now);
    harmonicOsc.start(now);

    this.chargeSubOsc = subOsc;
    this.chargeHarmonicOsc = harmonicOsc;
    this.chargeFilter = filter;
    this.chargeGain = gain;
  }

  public updateChargeHum(chargeRatio: number): void {
    if (!this.ctx || !this.chargeGain || !this.chargeFilter) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, chargeRatio));
    this.chargeSubOsc?.frequency.setTargetAtTime(84 + clamped * 56, now, 0.045);
    this.chargeHarmonicOsc?.frequency.setTargetAtTime(126 + clamped * 92, now, 0.045);
    this.chargeFilter.frequency.setTargetAtTime(175 + clamped * 290, now, 0.05);
    const targetVol = this.muted || this.volume <= 0.01 ? 0 : (0.068 + clamped * 0.072) * this.volume;
    this.chargeGain.gain.setTargetAtTime(targetVol, now, 0.045);
  }

  public stopChargeHum(): void {
    if (this.chargeGain && this.ctx) {
      const now = this.ctx.currentTime;
      const subOsc = this.chargeSubOsc;
      const harmOsc = this.chargeHarmonicOsc;
      const noise = this.chargeFlameNoise;
      const filter = this.chargeFilter;
      const gain = this.chargeGain;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, 0.03);
      const timerId = setTimeout(() => {
        this.cleanupTimers.delete(timerId);
        try {
          subOsc?.stop();
          subOsc?.disconnect();
          harmOsc?.stop();
          harmOsc?.disconnect();
          noise?.stop();
          noise?.disconnect();
          filter?.disconnect();
          gain.disconnect();
        } catch {
          // ignore cleanup
        }
      }, 85);
      this.cleanupTimers.add(timerId);
    }
    this.chargeSubOsc = null;
    this.chargeHarmonicOsc = null;
    this.chargeFlameNoise = null;
    this.chargeFilter = null;
    this.chargeGain = null;
  }

  public startLightningCharge(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopLightningCharge();
    const now = ctx.currentTime;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.055 * this.volume, now + 0.09);

    // High-voltage crystalline carrier
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.38, now);
    osc.connect(oscGain);
    oscGain.connect(gain);

    // Crisp electrical static sizzle & arc crackle
    if (this.noiseBuffer) {
      const crackleNoise = ctx.createBufferSource();
      crackleNoise.buffer = this.noiseBuffer;
      crackleNoise.loop = true;

      const crackleFilter = ctx.createBiquadFilter();
      crackleFilter.type = 'bandpass';
      crackleFilter.frequency.setValueAtTime(2400, now);
      crackleFilter.Q.setValueAtTime(2.8, now);

      const crackleGain = ctx.createGain();
      crackleGain.gain.setValueAtTime(0.9, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(24, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0.32, now);
      lfo.connect(lfoGain);
      lfoGain.connect(crackleGain.gain);

      crackleNoise.connect(crackleFilter);
      crackleFilter.connect(crackleGain);
      crackleGain.connect(gain);

      crackleNoise.start(now);
      lfo.start(now);
      this.lightningCrackleNoise = crackleNoise;
      this.lightningCrackleFilter = crackleFilter;
      this.lightningCrackleLfo = lfo;
      this.lightningCrackleLfoGain = lfoGain;
    }

    gain.connect(this.sfxBus ?? ctx.destination);
    osc.start(now);

    this.lightningChargeOsc = osc;
    this.lightningChargeGain = gain;
  }

  public updateLightningCharge(chargeRatio: number): void {
    if (!this.ctx || !this.lightningChargeGain) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, chargeRatio));
    this.lightningChargeOsc?.frequency.setTargetAtTime(360 + clamped * 460, now, 0.035);
    this.lightningCrackleFilter?.frequency.setTargetAtTime(2400 + clamped * 2200, now, 0.04);
    this.lightningCrackleLfo?.frequency.setTargetAtTime(24 + clamped * 22, now, 0.04);
    const targetVol = this.muted || this.volume <= 0.01 ? 0 : (0.042 + clamped * 0.055) * this.volume;
    this.lightningChargeGain.gain.setTargetAtTime(targetVol, now, 0.035);
  }

  public stopLightningCharge(): void {
    if (this.lightningChargeGain && this.ctx) {
      const now = this.ctx.currentTime;
      const osc = this.lightningChargeOsc;
      const noise = this.lightningCrackleNoise;
      const filter = this.lightningCrackleFilter;
      const lfo = this.lightningCrackleLfo;
      const lfoGain = this.lightningCrackleLfoGain;
      const gain = this.lightningChargeGain;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, 0.025);
      const timerId = setTimeout(() => {
        this.cleanupTimers.delete(timerId);
        try {
          osc?.stop();
          osc?.disconnect();
          noise?.stop();
          noise?.disconnect();
          lfo?.stop();
          lfo?.disconnect();
          lfoGain?.disconnect();
          filter?.disconnect();
          gain.disconnect();
        } catch {
          // ignore cleanup
        }
      }, 75);
      this.cleanupTimers.add(timerId);
    }
    this.lightningChargeOsc = null;
    this.lightningCrackleNoise = null;
    this.lightningCrackleFilter = null;
    this.lightningCrackleLfo = null;
    this.lightningCrackleLfoGain = null;
    this.lightningChargeGain = null;
  }

  public playLightningDischarge(chargeRatio: number): void {
    this.stopLightningCharge();
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const c = Math.max(0, Math.min(1, chargeRatio));
    const strength = (0.24 + c * 0.1) * this.volume;

    // 1. Razor-sharp electrical arc snap + high-voltage tear
    this.playNoiseBurst(ctx, now, 3800, 2.4, 0.09, strength * 0.95);
    this.playFilteredToneSweep(ctx, now, 1720, 125, 0.16, 'sawtooth', 2200, 420, strength * 0.34);

    // 2. Crisp thunder crack + deep rolling thunder tail
    this.playNoiseBurst(ctx, now + 0.016, 1450, 1.3, 0.16, strength * 0.65);
    this.playLowpassNoiseSweep(ctx, now + 0.03, 340, 88, 0.56, strength * 0.88, true);
    this.playTonePing(ctx, now + 0.01, 108, 30, 0.32, 'sine', strength * 0.58);
  }

  public playLightningReject(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTonePing(ctx, ctx.currentTime, 320, 190, 0.12, 'triangle', 0.1 * this.volume);
  }

  public playFireballLaunch(chargeRatio: number): void {
    this.stopChargeHum();
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const c = Math.max(0, Math.min(1, chargeRatio));
    const masterLevel = (0.28 + c * 0.14) * this.volume;

    // 1. Deep warm ignition thump
    this.playTonePing(ctx, now, 195 + c * 65, 48, 0.25, 'sine', masterLevel * 0.92);

    // 2. Warm swirling flame propulsion whoosh (1/f pink noise sweep)
    this.playLowpassNoiseSweep(ctx, now, 980 + c * 320, 185, 0.38, masterLevel * 0.95, true);

    // 3. Subtle ember snap pop
    this.playNoiseBurst(ctx, now + 0.012, 2400, 1.8, 0.06, masterLevel * 0.22);
  }

  public playImpact(material: SurfaceMaterial, distance = 8): void {
    if (this.muted || this.volume <= 0.01) return;
    const t = nowMs();
    if (t - this.lastImpactMs < 55) return;
    this.lastImpactMs = t;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const atten = Math.max(0.18, Math.min(1, 14 / Math.max(4, distance)));
    const gainLevel = 0.32 * this.volume * atten;
    this.playMaterialImpact(material, atten);

    // Core warm explosion boom + lowpass roar tail
    this.playTonePing(ctx, now, 138, 32, 0.32, 'sine', gainLevel);
    this.playLowpassNoiseSweep(ctx, now, 540, 120, 0.36, gainLevel * 0.72, true);

    // Material-specific texture layer
    if (material === 'wood') {
      this.playNoiseBurst(ctx, now, 1250, 1.7, 0.16, gainLevel * 0.75);
      this.playTonePing(ctx, now + 0.028, 360, 135, 0.1, 'triangle', gainLevel * 0.24);
    } else if (material === 'stone') {
      this.playNoiseBurst(ctx, now, 400, 0.9, 0.32, gainLevel * 0.85, true);
      this.playNoiseBurst(ctx, now + 0.045, 1750, 1.4, 0.22, gainLevel * 0.3);
    } else if (material === 'roof_tile') {
      this.playNoiseBurst(ctx, now, 2500, 2.1, 0.14, gainLevel * 0.72);
      this.playTonePing(ctx, now + 0.02, 1420, 740, 0.08, 'triangle', gainLevel * 0.28);
      this.playTonePing(ctx, now + 0.065, 1720, 880, 0.07, 'triangle', gainLevel * 0.22);
    } else if (material === 'metal') {
      this.playTonePing(ctx, now, 1120, 1080, 0.38, 'sine', gainLevel * 0.38);
      this.playTonePing(ctx, now, 1690, 1620, 0.3, 'triangle', gainLevel * 0.24);
      this.playNoiseBurst(ctx, now, 3800, 2.4, 0.16, gainLevel * 0.28);
    } else {
      this.playNoiseBurst(ctx, now, 580, 0.9, 0.26, gainLevel * 0.68, true);
    }
  }

  public playBuildingCollapse(): void {
    if (this.muted || this.volume <= 0.01) return;
    const t = nowMs();
    if (t - this.lastCollapseMs < 140) return;
    this.lastCollapseMs = t;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const vol = 0.38 * this.volume;
    this.playAsset(SOUND_ASSETS.impacts.wood, 0.26, 0.85);

    this.playNoiseBurst(ctx, now, 260, 0.8, 0.85, vol, true);
    this.playNoiseBurst(ctx, now + 0.14, 1050, 1.5, 0.34, vol * 0.55);
    this.playNoiseBurst(ctx, now + 0.3, 640, 1.1, 0.5, vol * 0.65, true);
    this.playTonePing(ctx, now, 88, 30, 0.62, 'triangle', vol * 0.36);
  }

  /**
   * Subtle pre-collapse structural stress groan / masonry crack emitted right before
   * an unsupported roof, upper wall, or chimney detaches under gravity.
   */
  public playStructuralCreak(material: SurfaceMaterial, distance = 12): void {
    if (this.muted || this.volume <= 0.01) return;
    const t = nowMs();
    if (t - this.lastCreakMs < 220) return;
    this.lastCreakMs = t;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const atten = Math.max(0.14, Math.min(1, 18 / Math.max(5, distance)));
    const vol = 0.14 * this.volume * atten;

    if (material === 'stone') {
      this.playNoiseBurst(ctx, now, 520, 1.3, 0.18, vol * 0.85, true);
      this.playTonePing(ctx, now, 118, 64, 0.14, 'triangle', vol * 0.45);
    } else if (material === 'roof_tile') {
      this.playNoiseBurst(ctx, now, 2100, 2.2, 0.11, vol * 0.62);
    } else {
      // Timber strain creak
      this.playFilteredToneSweep(ctx, now, 165, 92, 0.24, 'sawtooth', 420, 220, vol * 0.55);
      this.playNoiseBurst(ctx, now + 0.02, 860, 1.9, 0.14, vol * 0.45, true);
    }
  }

  /**
   * Throttled material-specific impact audio when falling debris or structural
   * sections strike the ground/plinth. Never spams tiny duplicate collisions.
   */
  public playDebrisLanding(
    material: SurfaceMaterial,
    impactSpeed: number,
    distance = 14,
    isHeavyStructural = false
  ): void {
    if (this.muted || this.volume <= 0.01) return;
    if (!isHeavyStructural && impactSpeed < 2.6) return;

    const t = nowMs();
    if (t - this.lastLandingGlobalMs < 95) return;
    const lastMat = this.lastLandingByMaterial.get(material) ?? 0;
    const matCooldown = isHeavyStructural ? 150 : 210;
    if (t - lastMat < matCooldown) return;
    this.lastLandingGlobalMs = t;
    this.lastLandingByMaterial.set(material, t);

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const atten = Math.max(0.12, Math.min(1, 20 / Math.max(5, distance)));
    const speedNorm = Math.max(0.25, Math.min(1.0, impactSpeed / 9.5));
    const heavyMult = isHeavyStructural ? 1.35 : 0.72;
    const vol = 0.24 * speedNorm * heavyMult * this.volume * atten;

    const assetUrlKey =
      material === 'wood'
        ? SOUND_ASSETS.impacts.wood
        : material === 'metal'
          ? SOUND_ASSETS.impacts.metal
          : material === 'roof_tile'
            ? SOUND_ASSETS.impacts.roof
            : SOUND_ASSETS.impacts.stone;
    const pitch = isHeavyStructural ? 0.72 + Math.random() * 0.12 : 0.92 + Math.random() * 0.26;
    this.playAsset(assetUrlKey, Math.min(0.32, vol * 0.85), pitch);

    if (material === 'stone') {
      this.playTonePing(ctx, now, isHeavyStructural ? 96 : 124, 34, isHeavyStructural ? 0.28 : 0.14, 'sine', vol * 0.85);
      this.playNoiseBurst(ctx, now, 340, 0.9, isHeavyStructural ? 0.34 : 0.18, vol * 0.78, true);
    } else if (material === 'wood') {
      this.playTonePing(ctx, now, isHeavyStructural ? 148 : 240, 72, 0.14, 'triangle', vol * 0.45);
      this.playNoiseBurst(ctx, now, 980, 1.5, 0.16, vol * 0.65);
    } else if (material === 'roof_tile') {
      this.playNoiseBurst(ctx, now, 2650, 2.3, 0.1, vol * 0.7);
      this.playTonePing(ctx, now + 0.015, 1480, 820, 0.06, 'triangle', vol * 0.32);
    } else if (material === 'metal') {
      this.playTonePing(ctx, now, 1180, 1120, 0.26, 'sine', vol * 0.4);
      this.playTonePing(ctx, now, 1740, 1690, 0.18, 'triangle', vol * 0.24);
    } else {
      this.playNoiseBurst(ctx, now, 480, 0.9, 0.2, vol * 0.62, true);
    }
  }

  public playExplosionBlast(power = 1.0, distance = 10): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const atten = Math.max(0.18, Math.min(1.0, 22 / Math.max(5, distance)));
    const p = Math.max(0.75, Math.min(1.85, power));
    const vol = 0.36 * p * this.volume * atten;

    // 1. Sub-bass shockwave boom
    this.playTonePing(ctx, now, 118, 24, 0.54, 'sine', Math.min(0.65, vol * 1.15));
    // 2. Concussive roar sweeping down through low-mid frequencies
    this.playLowpassNoiseSweep(ctx, now, 860, 92, 0.72, Math.min(0.6, vol * 0.92), true);
    // 3. Secondary debris crackle tail
    this.playNoiseBurst(ctx, now + 0.08, 1950, 1.8, 0.24, vol * 0.32);
    this.playNoiseBurst(ctx, now + 0.22, 1180, 1.4, 0.32, vol * 0.24, true);
  }

  public playChainBlast(distance = 10): void {
    this.playExplosionBlast(1.55, distance);
    this.playAsset(SOUND_ASSETS.impacts.wood, 0.28, 0.72);
  }

  public playRuneDrawStart(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = 0.16 * this.volume;
    this.playTonePing(ctx, now, 420, 680, 0.14, 'sine', vol);
  }

  public playRuneCommit(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = 0.22 * this.volume;
    this.playTonePing(ctx, now, 520, 880, 0.18, 'triangle', vol);
    this.playTonePing(ctx, now + 0.04, 780, 1180, 0.16, 'sine', vol * 0.65);
  }

  public playRuneBurst(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = 0.32 * this.volume;
    this.playTonePing(ctx, now, 180, 44, 0.34, 'sine', vol);
    this.playTonePing(ctx, now, 940, 320, 0.28, 'triangle', vol * 0.5);
    this.playNoiseBurst(ctx, now, 1600, 1.4, 0.26, vol * 0.68);
  }

  public playRuneReject(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTonePing(ctx, now, 280, 160, 0.16, 'triangle', 0.14 * this.volume);
  }

  public playAetherstep(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = 0.2 * this.volume;
    this.playNoiseBurst(ctx, now, 1150, 1.3, 0.2, vol * 0.72, true);
    this.playTonePing(ctx, now, 340, 720, 0.14, 'sine', vol * 0.42);
    this.playTonePing(ctx, now + 0.03, 620, 310, 0.16, 'triangle', vol * 0.3);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    q: number,
    duration: number,
    gainVal: number,
    useWarmNoise = false
  ): void {
    const buffer = useWarmNoise ? this.warmNoiseBuffer ?? this.noiseBuffer : this.noiseBuffer;
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainVal), startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus ?? ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private playLowpassNoiseSweep(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
    useWarmNoise = false
  ): void {
    const buffer = useWarmNoise ? this.warmNoiseBuffer ?? this.noiseBuffer : this.noiseBuffer;
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(30, startFreq), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), startTime + duration);
    filter.Q.value = 0.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainVal), startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus ?? ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private playTonePing(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainVal: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    g.gain.setValueAtTime(Math.max(0.001, gainVal), startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(g);
    g.connect(this.sfxBus ?? ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playFilteredToneSweep(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    filterStart: number,
    filterEnd: number,
    gainVal: number
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.max(40, filterStart), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), startTime + duration);
    filter.Q.value = 1.6;
    g.gain.setValueAtTime(Math.max(0.001, gainVal), startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus ?? ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

  public dispose(): void {
    this.stopChargeHum();
    this.stopLightningCharge();
    for (const timerId of this.cleanupTimers) {
      clearTimeout(timerId);
    }
    this.cleanupTimers.clear();
    this.stopEnvironment();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.noiseBuffer = null;
    this.warmNoiseBuffer = null;
    this.masterGain = null;
    this.sfxCompressor = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.environmentBus = null;
    this.assetBuffers.clear();
  }
}
