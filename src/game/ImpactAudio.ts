export type SurfaceMaterial = 'wood' | 'stone' | 'roof_tile' | 'metal' | 'foliage' | 'ground';

const SOUND_ASSETS = {
  uiClick: '/assets/audio/kenney/ui/click1.ogg',
  spellSelect: '/assets/audio/kenney/ui/click2.ogg',
  uiMouseDown: '/assets/audio/kenney/ui/mouseclick1.ogg',
  uiMouseRelease: '/assets/audio/kenney/ui/mouserelease1.ogg',
  wandEquip: '/assets/audio/kenney/rpg/drawKnife1.ogg',
  castSwipe: '/assets/audio/kenney/rpg/knifeSlice.ogg',
  footsteps: {
    grass: [
      '/assets/audio/kenney/impact/footstep_grass_000.ogg',
      '/assets/audio/kenney/impact/footstep_grass_001.ogg',
      '/assets/audio/kenney/impact/footstep_grass_002.ogg',
    ],
    stone: [
      '/assets/audio/kenney/impact/footstep_concrete_000.ogg',
      '/assets/audio/kenney/impact/footstep_concrete_001.ogg',
      '/assets/audio/kenney/impact/footstep_concrete_002.ogg',
    ],
    wood: [
      '/assets/audio/kenney/impact/footstep_wood_000.ogg',
      '/assets/audio/kenney/impact/footstep_wood_001.ogg',
      '/assets/audio/kenney/impact/footstep_wood_002.ogg',
    ],
  },
  impacts: {
    wood: '/assets/audio/kenney/impact/impactPlank_medium_000.ogg',
    stone: '/assets/audio/kenney/impact/impactGeneric_light_000.ogg',
    roof: '/assets/audio/kenney/impact/impactGeneric_light_000.ogg',
    metal: '/assets/audio/kenney/impact/impactMetal_light_000.ogg',
  },
} as const;

const ALL_SOUND_ASSETS = [
  SOUND_ASSETS.uiClick,
  SOUND_ASSETS.spellSelect,
  SOUND_ASSETS.uiMouseDown,
  SOUND_ASSETS.uiMouseRelease,
  SOUND_ASSETS.wandEquip,
  SOUND_ASSETS.castSwipe,
  ...SOUND_ASSETS.footsteps.grass,
  ...SOUND_ASSETS.footsteps.stone,
  ...SOUND_ASSETS.footsteps.wood,
  ...Object.values(SOUND_ASSETS.impacts),
];

export class ImpactAudioManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private environmentBus: GainNode | null = null;
  private assetBuffers = new Map<string, AudioBuffer>();
  private chargeOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;
  private lightningChargeOsc: OscillatorNode | null = null;
  private lightningChargeGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windLfoGain: GainNode | null = null;
  private muted = false;
  private volume = 0.8;
  private masterVolume = 1;
  private musicVolume = 0.65;
  private ambienceVolume = 0.7;
  private lastGrimoireToggleMs = 0;
  private lastGrimoirePageTurnMs = 0;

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
    if (this.muted && this.chargeGain && this.ctx) {
      this.chargeGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
    if (this.muted && this.lightningChargeGain && this.ctx) {
      this.lightningChargeGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  private ensureContext(resume = true): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      // Pre-build 1 second of white noise for crisp explosions, cracks & gravel bursts
      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < sampleRate; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
      this.masterGain = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.environmentBus = this.ctx.createGain();
      this.sfxBus.connect(this.masterGain);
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
    this.masterGain?.gain.setTargetAtTime(
      this.muted ? 0 : this.masterVolume,
      now,
      0.04
    );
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

  public playSpellSelection(): void {
    this.playAsset(SOUND_ASSETS.spellSelect, 0.22, 0.96 + Math.random() * 0.08);
  }

  public playGrimoireOpen(): void {
    if (this.muted || this.volume <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastGrimoireToggleMs < 60) return;
    this.lastGrimoireToggleMs = nowMs;

    this.playAsset(SOUND_ASSETS.uiMouseRelease, 0.15, 0.84);
    const ctx = this.ensureContext();
    if (ctx && this.noiseBuffer) {
      this.playNoiseBurst(ctx, ctx.currentTime, 920, 1.4, 0.14, 0.045 * this.volume);
    }
  }

  public playGrimoireClose(): void {
    if (this.muted || this.volume <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastGrimoireToggleMs < 60) return;
    this.lastGrimoireToggleMs = nowMs;

    this.playAsset(SOUND_ASSETS.uiMouseDown, 0.16, 0.86);
  }

  public playGrimoirePageTurn(): void {
    if (this.muted || this.volume <= 0.01) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastGrimoirePageTurnMs < 70) return;
    this.lastGrimoirePageTurnMs = nowMs;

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

  public playWandEquip(): void {
    this.playAsset(SOUND_ASSETS.wandEquip, 0.22, 0.94 + Math.random() * 0.1);
  }

  public playSpellCharge(): void {
    this.playAsset(SOUND_ASSETS.wandEquip, 0.16, 1.08 + Math.random() * 0.12);
  }

  public playSpellCast(): void {
    this.playAsset(SOUND_ASSETS.castSwipe, 0.24, 0.94 + Math.random() * 0.12);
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
    this.playAsset(url, 0.36, 0.94 + Math.random() * 0.12);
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
    this.playAsset(url, 0.24 * attenuation, 0.92 + Math.random() * 0.16);
  }

  public startEnvironment(): void {
    if (this.windSource) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.environmentBus) return;
    const source = ctx.createBufferSource();
    const lowpass = ctx.createBiquadFilter();
    const highpass = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    highpass.type = 'highpass';
    highpass.frequency.value = 70;
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 520;
    gain.gain.value = 0.018;
    lfo.frequency.value = 0.075;
    lfoGain.gain.value = 0.006;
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
  }

  public stopEnvironment(): void {
    if (!this.ctx) return;
    this.windSource?.stop();
    this.windSource?.disconnect();
    this.windGain?.disconnect();
    this.windLfo?.stop();
    this.windLfo?.disconnect();
    this.windLfoGain?.disconnect();
    this.windSource = null;
    this.windGain = null;
    this.windLfo = null;
    this.windLfoGain = null;
  }

  public startChargeHum(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopChargeHum();

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, ctx.currentTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08 * this.volume, ctx.currentTime + 0.12);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus ?? ctx.destination);
    osc.start();

    this.chargeOsc = osc;
    this.chargeGain = gain;
  }

  public updateChargeHum(chargeRatio: number): void {
    if (!this.ctx || !this.chargeOsc || !this.chargeGain) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, chargeRatio));
    this.chargeOsc.frequency.setTargetAtTime(95 + clamped * 165, now, 0.04);
    const targetVol = this.muted ? 0 : (0.06 + clamped * 0.07) * this.volume;
    this.chargeGain.gain.setTargetAtTime(targetVol, now, 0.04);
  }

  public stopChargeHum(): void {
    if (this.chargeOsc && this.chargeGain && this.ctx) {
      const now = this.ctx.currentTime;
      const osc = this.chargeOsc;
      const gain = this.chargeGain;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, 0.03);
      setTimeout(() => {
        try {
          osc.stop();
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore cleanup
        }
      }, 80);
    }
    this.chargeOsc = null;
    this.chargeGain = null;
  }

  public startLightningCharge(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopLightningCharge();

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(640, ctx.currentTime);
    filter.Q.value = 1.4;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045 * this.volume, ctx.currentTime + 0.09);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus ?? ctx.destination);
    osc.start();
    this.lightningChargeOsc = osc;
    this.lightningChargeGain = gain;
  }

  public updateLightningCharge(chargeRatio: number): void {
    if (!this.ctx || !this.lightningChargeOsc || !this.lightningChargeGain) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, chargeRatio));
    this.lightningChargeOsc.frequency.setTargetAtTime(220 + clamped * 420, now, 0.035);
    const targetVol = this.muted ? 0 : (0.035 + clamped * 0.045) * this.volume;
    this.lightningChargeGain.gain.setTargetAtTime(targetVol, now, 0.035);
  }

  public stopLightningCharge(): void {
    if (this.lightningChargeOsc && this.lightningChargeGain && this.ctx) {
      const now = this.ctx.currentTime;
      const osc = this.lightningChargeOsc;
      const gain = this.lightningChargeGain;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, 0.025);
      setTimeout(() => {
        try {
          osc.stop();
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Oscillator may already be stopped while the audio context is closing.
        }
      }, 75);
    }
    this.lightningChargeOsc = null;
    this.lightningChargeGain = null;
  }

  public playLightningDischarge(chargeRatio: number): void {
    this.stopLightningCharge();
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const strength = (0.22 + Math.max(0, Math.min(1, chargeRatio)) * 0.08) * this.volume;
    this.playNoiseBurst(ctx, now, 3200, 2.2, 0.13, strength);
    this.playTonePing(ctx, now, 1480, 110, 0.2, 'sawtooth', strength * 0.52);
    this.playTonePing(ctx, now + 0.018, 920, 420, 0.11, 'triangle', strength * 0.34);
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
    const masterGain = (0.28 + chargeRatio * 0.14) * this.volume;

    // Ignition thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220 + chargeRatio * 80, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.24);
    oscGain.gain.setValueAtTime(masterGain, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(oscGain);
    oscGain.connect(this.sfxBus ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);

    // Filtered flame whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(260, now + 0.34);
    bp.Q.value = 1.2;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(masterGain * 0.85, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.sfxBus ?? ctx.destination);
    noise.start(now);
    noise.stop(now + 0.36);
  }

  public playImpact(material: SurfaceMaterial, distance = 8): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const atten = Math.max(0.18, Math.min(1, 14 / Math.max(4, distance)));
    const gainLevel = 0.34 * this.volume * atten;
    this.playMaterialImpact(material, atten);

    // Core explosion bass punch shared across impacts
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(145, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.32);
    boomGain.gain.setValueAtTime(gainLevel, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    boom.connect(boomGain);
    boomGain.connect(this.sfxBus ?? ctx.destination);
    boom.start(now);
    boom.stop(now + 0.35);

    // Material-specific texture layer
    if (material === 'wood') {
      // Sharp wood snap + splinter crackle
      this.playNoiseBurst(ctx, now, 1350, 1.8, 0.16, gainLevel * 0.9);
      this.playTonePing(ctx, now + 0.03, 380, 140, 0.11, 'square', gainLevel * 0.25);
    } else if (material === 'stone') {
      // Heavy stone thud + gritty dust crumble
      this.playNoiseBurst(ctx, now, 420, 0.9, 0.34, gainLevel * 0.95);
      this.playNoiseBurst(ctx, now + 0.05, 1900, 1.4, 0.24, gainLevel * 0.35);
    } else if (material === 'roof_tile') {
      // Brittle terracotta tile shatter clicks
      this.playNoiseBurst(ctx, now, 2600, 2.2, 0.14, gainLevel * 0.85);
      this.playTonePing(ctx, now + 0.02, 1450, 780, 0.08, 'triangle', gainLevel * 0.35);
      this.playTonePing(ctx, now + 0.07, 1780, 920, 0.07, 'triangle', gainLevel * 0.28);
    } else if (material === 'metal') {
      // Bright metallic ring + sizzling sparks
      this.playTonePing(ctx, now, 1120, 1080, 0.42, 'sine', gainLevel * 0.45);
      this.playTonePing(ctx, now, 1690, 1620, 0.34, 'triangle', gainLevel * 0.28);
      this.playNoiseBurst(ctx, now, 4200, 2.5, 0.18, gainLevel * 0.35);
    } else {
      // Ground / foliage blast
      this.playNoiseBurst(ctx, now, 620, 0.9, 0.28, gainLevel * 0.75);
    }
  }

  public playBuildingCollapse(): void {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const vol = 0.42 * this.volume;
    this.playAsset(SOUND_ASSETS.impacts.wood, 0.28);

    // Deep structural rumble + cascading timber cracks
    this.playNoiseBurst(ctx, now, 280, 0.8, 0.9, vol);
    this.playNoiseBurst(ctx, now + 0.14, 1100, 1.5, 0.35, vol * 0.6);
    this.playNoiseBurst(ctx, now + 0.32, 680, 1.1, 0.55, vol * 0.7);
    this.playTonePing(ctx, now, 92, 32, 0.65, 'sawtooth', vol * 0.35);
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
    const vol = 0.34 * this.volume;
    this.playTonePing(ctx, now, 180, 44, 0.34, 'sine', vol);
    this.playTonePing(ctx, now, 940, 320, 0.28, 'triangle', vol * 0.5);
    this.playNoiseBurst(ctx, now, 1600, 1.4, 0.26, vol * 0.7);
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
    this.playNoiseBurst(ctx, now, 1150, 1.3, 0.2, vol * 0.72);
    this.playTonePing(ctx, now, 340, 720, 0.14, 'sine', vol * 0.42);
    this.playTonePing(ctx, now + 0.03, 620, 310, 0.16, 'triangle', vol * 0.3);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    q: number,
    duration: number,
    gainVal: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, startTime);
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
    g.gain.setValueAtTime(gainVal, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(g);
    g.connect(this.sfxBus ?? ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  public dispose(): void {
    this.stopChargeHum();
    this.stopLightningCharge();
    this.stopEnvironment();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.noiseBuffer = null;
    this.masterGain = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.environmentBus = null;
    this.assetBuffers.clear();
  }
}
