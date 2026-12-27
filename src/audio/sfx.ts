import { GRID_SIZE, type AppleColor, type RegularColor } from '../game/constants';
import type { Direction, GameOverReason } from '../game/types';

export interface EatSoundOptions {
  primed?: boolean;
  lastChance?: boolean;
  gridX?: number;
}

export interface MatchReleaseOptions {
  cascadeIndex?: number;
  gridX?: number;
  tailGridX?: number;
}

interface ToneOptions {
  freqStart: number;
  freqEnd?: number;
  durationSec: number;
  type: OscillatorType;
  volume: number;
  delaySec?: number;
  attackSec?: number;
  filterType?: BiquadFilterType;
  filterFreqStart?: number;
  filterFreqEnd?: number;
  filterQ?: number;
  dest?: AudioNode;
}

interface NoiseOptions {
  durationSec: number;
  volume: number;
  filterType: BiquadFilterType;
  filterFreqStart: number;
  filterFreqEnd?: number;
  filterQ?: number;
  delaySec?: number;
  attackSec?: number;
  dest?: AudioNode;
}

const MASTER_GAIN = 0.85;
const MAX_PAN = 0.52;
const NOISE_BUFFER_SEC = 1.0;
const MIN_GAIN = 0.0001;
const SEMITONE_3_RATIO = Math.pow(2, 3 / 12);
const FIFTH_RATIO = Math.pow(2, 7 / 12);

const PENTATONIC_SCALE_HZ = [
  349.23,
  392.0,
  440.0,
  523.25,
  587.33,
  698.46,
  783.99,
  880.0,
  1046.5,
  1174.66,
  1396.91,
  1567.98,
  1760.0,
  2093.0,
  2349.32,
] as const;

const EAT_COLOR_PITCH: Record<RegularColor, number> = {
  red: 293.66,
  cyan: 349.23,
  lime: 392.0,
  violet: 440.0,
};

const TURN_DIRECTION_PITCH: Record<Direction, number> = {
  UP: 1.12,
  RIGHT: 1.06,
  LEFT: 0.94,
  DOWN: 0.88,
};

const GRAZE_STREAK_PITCHES = [523.25, 587.33, 698.46, 880.0] as const;
const RAINBOW_TICK_PITCHES = [1174.66, 1046.5, 880.0] as const;
const RAINBOW_ARPEGGIO_HZ = [698.46, 880.0, 1567.98] as const;
const RAINBOW_SPAWN_HZ = [587.33, 698.46, 880.0, 1174.66] as const;
const RAINBOW_EXPIRE_HZ = [1174.66, 880.0, 698.46] as const;
const GOLD_SHATTER_HZ = [1396.91, 1760.0, 2093.0, 2637.02] as const;
const START_CHIME_HZ = [349.23, 440.0, 698.46] as const;
const NEW_BEST_HZ = [698.46, 880.0, 1396.91] as const;
const VICTORY_FANFARE_HZ = [349.23, 440.0, 523.25, 587.33, 698.46] as const;
const SELF_RATTLE_HZ = [540, 410, 300, 210] as const;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private unlocked = false;

  private readonly gameOverHandlers: Record<
    GameOverReason,
    (ctx: AudioContext, dest: AudioNode) => void
  > = {
    wall: (ctx, dest) => this.playWallCrash(ctx, dest),
    self: (ctx, dest) => this.playSelfCrash(ctx, dest),
    victory: (ctx, dest) => this.playVictoryFanfare(ctx, dest),
  };

  constructor(muted = false) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(muted ? 0 : MASTER_GAIN, now);
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }

    this.ensureAudioGraph(this.ctx);

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.unlocked && this.ctx) {
      try {
        const buffer = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {
        return;
      }
    }
  }

  private ensureAudioGraph(ctx: AudioContext): void {
    if (!this.masterGain) {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(this.muted ? 0 : MASTER_GAIN, ctx.currentTime);

      if (typeof ctx.createDynamicsCompressor === 'function') {
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, ctx.currentTime);
        compressor.knee.setValueAtTime(12, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, ctx.currentTime);
        compressor.release.setValueAtTime(0.12, ctx.currentTime);
        masterGain.connect(compressor);
        compressor.connect(ctx.destination);
      } else {
        masterGain.connect(ctx.destination);
      }

      this.masterGain = masterGain;
    }

    if (!this.noiseBuffer) {
      const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * NOISE_BUFFER_SEC));
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return null;
    this.ensureAudioGraph(this.ctx);
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createPanNode(ctx: AudioContext, gridX?: number): AudioNode {
    const master = this.masterGain ?? ctx.destination;
    if (gridX === undefined || typeof ctx.createStereoPanner !== 'function') {
      return master;
    }
    const center = (GRID_SIZE - 1) / 2;
    const normalized = Number.isFinite(gridX) ? (gridX - center) / center : 0;
    const clamped = Math.max(-1, Math.min(1, normalized));
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(clamped * MAX_PAN, ctx.currentTime);
    panner.connect(master);
    return panner;
  }

  private organicDetune(spread: number): number {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  private pentatonicAt(index: number): number {
    const clamped = Math.max(0, Math.min(PENTATONIC_SCALE_HZ.length - 1, Math.floor(index)));
    return PENTATONIC_SCALE_HZ[clamped];
  }

  private clampFrequency(ctx: AudioContext, hz: number): number {
    const nyquistSafe = Math.max(20, ctx.sampleRate * 0.45);
    return Math.max(20, Math.min(nyquistSafe, hz));
  }

  private scheduleTone(ctx: AudioContext, opts: ToneOptions): void {
    const durationSec = Math.max(0.006, opts.durationSec);
    const delaySec = Math.max(0, opts.delaySec ?? 0);
    const attackSec = Math.min(opts.attackSec ?? 0.003, durationSec * 0.45);
    const now = ctx.currentTime + delaySec;

    const osc = ctx.createOscillator();
    osc.type = opts.type;
    const freqStart = this.clampFrequency(ctx, opts.freqStart);
    osc.frequency.setValueAtTime(freqStart, now);
    if (opts.freqEnd !== undefined) {
      const freqEnd = this.clampFrequency(ctx, opts.freqEnd);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, now + durationSec);
      }
    }

    const gain = ctx.createGain();
    const peak = Math.max(MIN_GAIN, opts.volume);
    gain.gain.setValueAtTime(MIN_GAIN, now);
    gain.gain.linearRampToValueAtTime(peak, now + attackSec);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + durationSec);

    const dest = opts.dest ?? this.masterGain ?? ctx.destination;

    if (opts.filterType && opts.filterFreqStart !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType;
      const filterStart = this.clampFrequency(ctx, opts.filterFreqStart);
      filter.frequency.setValueAtTime(filterStart, now);
      if (opts.filterFreqEnd !== undefined) {
        const filterEnd = this.clampFrequency(ctx, opts.filterFreqEnd);
        if (filterEnd !== filterStart) {
          filter.frequency.exponentialRampToValueAtTime(filterEnd, now + durationSec);
        }
      }
      if (opts.filterQ !== undefined) {
        filter.Q.setValueAtTime(opts.filterQ, now);
      }
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(dest);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private scheduleNoise(ctx: AudioContext, opts: NoiseOptions): void {
    const buffer = this.noiseBuffer;
    if (!buffer) return;

    const durationSec = Math.max(0.006, opts.durationSec);
    const delaySec = Math.max(0, opts.delaySec ?? 0);
    const attackSec = Math.min(opts.attackSec ?? 0.003, durationSec * 0.45);
    const now = ctx.currentTime + delaySec;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const needsLoop = durationSec + 0.01 >= buffer.duration;
    let offset = 0;
    if (needsLoop) {
      src.loop = true;
      offset = Math.random() * buffer.duration;
    } else {
      const maxOffset = Math.max(0, buffer.duration - durationSec - 0.01);
      offset = Math.random() * maxOffset;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    const filterStart = this.clampFrequency(ctx, opts.filterFreqStart);
    filter.frequency.setValueAtTime(filterStart, now);
    if (opts.filterFreqEnd !== undefined) {
      const filterEnd = this.clampFrequency(ctx, opts.filterFreqEnd);
      if (filterEnd !== filterStart) {
        filter.frequency.exponentialRampToValueAtTime(filterEnd, now + durationSec);
      }
    }
    if (opts.filterQ !== undefined) {
      filter.Q.setValueAtTime(opts.filterQ, now);
    }

    const gain = ctx.createGain();
    const peak = Math.max(MIN_GAIN, opts.volume);
    gain.gain.setValueAtTime(MIN_GAIN, now);
    gain.gain.linearRampToValueAtTime(peak, now + attackSec);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(opts.dest ?? this.masterGain ?? ctx.destination);

    src.start(now, offset, durationSec + 0.01);
  }

  public playTurn(dir?: Direction, queueDepth?: number, gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const dirMult = dir ? TURN_DIRECTION_PITCH[dir] : 1;
    const basePitch = dirMult * this.organicDetune(0.025);
    const isBufferedDouble = (queueDepth ?? 1) >= 2;
    const dest = this.createPanNode(ctx, gridX);

    this.scheduleNoise(ctx, {
      durationSec: 0.014,
      volume: isBufferedDouble ? 0.065 : 0.055,
      filterType: 'bandpass',
      filterFreqStart: 3100 * basePitch,
      filterFreqEnd: 2300 * basePitch,
      filterQ: 3.2,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: 270 * basePitch,
      freqEnd: 185 * basePitch,
      durationSec: 0.026,
      type: 'triangle',
      volume: isBufferedDouble ? 0.052 : 0.048,
      attackSec: 0.002,
      filterType: 'lowpass',
      filterFreqStart: 1250 * basePitch,
      dest,
    });

    if (isBufferedDouble) {
      const lockPitch = basePitch * SEMITONE_3_RATIO;

      this.scheduleNoise(ctx, {
        durationSec: 0.012,
        volume: 0.08,
        filterType: 'bandpass',
        filterFreqStart: 3900 * lockPitch,
        filterFreqEnd: 2900 * lockPitch,
        filterQ: 3.6,
        delaySec: 0.022,
        attackSec: 0.002,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: 310 * lockPitch,
        freqEnd: 220 * lockPitch,
        durationSec: 0.022,
        type: 'triangle',
        volume: 0.065,
        delaySec: 0.022,
        attackSec: 0.002,
        filterType: 'lowpass',
        filterFreqStart: 1700 * lockPitch,
        dest,
      });
    }
  }

  public playEat(color: AppleColor, options?: EatSoundOptions): void {
    const ctx = this.ready();
    if (!ctx) return;

    const dest = this.createPanNode(ctx, options?.gridX);

    if (color === 'rainbow') {
      this.scheduleNoise(ctx, {
        durationSec: 0.16,
        volume: 0.065,
        filterType: 'highpass',
        filterFreqStart: 2800,
        filterFreqEnd: 7200,
        filterQ: 1.4,
        attackSec: 0.006,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: 220,
        freqEnd: 92,
        durationSec: 0.042,
        type: 'sine',
        volume: 0.095,
        attackSec: 0.002,
        dest,
      });

      RAINBOW_ARPEGGIO_HZ.forEach((hz, index) => {
        this.scheduleTone(ctx, {
          freqStart: hz,
          freqEnd: hz * 1.01,
          durationSec: 0.11 + index * 0.035,
          type: index === 1 ? 'triangle' : 'sine',
          volume: 0.11 - index * 0.008,
          delaySec: index * 0.045,
          attackSec: 0.003,
          dest,
        });
      });

      this.scheduleTone(ctx, {
        freqStart: 1046.5,
        freqEnd: 1054,
        durationSec: 0.15,
        type: 'sine',
        volume: 0.048,
        delaySec: 0.09,
        attackSec: 0.004,
        dest,
      });
    } else {
      const baseHz = EAT_COLOR_PITCH[color];

      this.scheduleNoise(ctx, {
        durationSec: 0.018,
        volume: 0.08,
        filterType: 'bandpass',
        filterFreqStart: 2400,
        filterFreqEnd: 4200,
        filterQ: 1.8,
        attackSec: 0.002,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: 195,
        freqEnd: 78,
        durationSec: 0.045,
        type: 'sine',
        volume: 0.12,
        attackSec: 0.002,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: baseHz * 0.96,
        freqEnd: baseHz,
        durationSec: 0.095,
        type: 'triangle',
        volume: 0.12,
        attackSec: 0.003,
        filterType: 'lowpass',
        filterFreqStart: baseHz * 5,
        filterFreqEnd: baseHz * 2.2,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: baseHz * 2,
        durationSec: 0.058,
        type: 'sine',
        volume: 0.035,
        attackSec: 0.003,
        dest,
      });
    }

    if (options?.primed) {
      const refHz = color === 'rainbow' ? RAINBOW_ARPEGGIO_HZ[0] : EAT_COLOR_PITCH[color];
      const fifthHz = refHz * FIFTH_RATIO;

      this.scheduleTone(ctx, {
        freqStart: fifthHz * 0.985,
        freqEnd: fifthHz * 1.015,
        durationSec: 0.145,
        type: 'sine',
        volume: 0.08,
        delaySec: 0.03,
        attackSec: 0.004,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: fifthHz * 2,
        freqEnd: fifthHz * 2.02,
        durationSec: 0.11,
        type: 'sine',
        volume: 0.038,
        delaySec: 0.042,
        attackSec: 0.005,
        dest,
      });
    }

    if (options?.lastChance) {
      this.scheduleTone(ctx, {
        freqStart: 196.0,
        freqEnd: 174.61,
        durationSec: 0.15,
        type: 'triangle',
        volume: 0.075,
        delaySec: 0.04,
        attackSec: 0.005,
        filterType: 'lowpass',
        filterFreqStart: 620,
        filterFreqEnd: 340,
        dest,
      });
    }
  }

  public playGraze(streak = 1, gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const clampedStreak = Number.isFinite(streak) ? Math.max(1, Math.floor(streak)) : 1;
    const idx = Math.min(GRAZE_STREAK_PITCHES.length - 1, clampedStreak - 1);
    const pitchHz = GRAZE_STREAK_PITCHES[idx];
    const dest = this.createPanNode(ctx, gridX);

    this.scheduleNoise(ctx, {
      durationSec: 0.032,
      volume: 0.055,
      filterType: 'highpass',
      filterFreqStart: 3800 + idx * 600,
      filterFreqEnd: 6500 + idx * 700,
      filterQ: 2.6,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: pitchHz * 0.92,
      freqEnd: pitchHz * 1.06,
      durationSec: 0.065,
      type: 'sine',
      volume: 0.085,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: pitchHz * 1.5,
      freqEnd: pitchHz * 1.54,
      durationSec: 0.045,
      type: 'triangle',
      volume: 0.032,
      attackSec: 0.002,
      dest,
    });

    if (clampedStreak >= 4) {
      this.scheduleTone(ctx, {
        freqStart: pitchHz * 2,
        freqEnd: pitchHz * 2.01,
        durationSec: 0.16,
        type: 'sine',
        volume: 0.075,
        delaySec: 0.02,
        attackSec: 0.003,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: pitchHz * 3,
        freqEnd: pitchHz * 3.01,
        durationSec: 0.1,
        type: 'sine',
        volume: 0.035,
        delaySec: 0.035,
        attackSec: 0.003,
        dest,
      });
    }
  }

  public playMatchAnticipation(combo: number, gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const safeCombo = Number.isFinite(combo) ? Math.max(1, combo) : 1;
    const intensity = Math.min(1, (safeCombo - 1) / 4);
    const dest = this.createPanNode(ctx, gridX);

    this.scheduleTone(ctx, {
      freqStart: 130,
      freqEnd: 55,
      durationSec: 0.07 + intensity * 0.025,
      type: 'sine',
      volume: 0.16 + intensity * 0.06,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: 240 + intensity * 60,
      freqEnd: 520 + intensity * 200,
      durationSec: 0.065 + intensity * 0.02,
      type: 'triangle',
      volume: 0.075 + intensity * 0.035,
      attackSec: 0.004,
      filterType: 'bandpass',
      filterFreqStart: 600,
      filterFreqEnd: 1800 + intensity * 600,
      filterQ: 2.0,
      dest,
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.016,
      volume: 0.07 + intensity * 0.03,
      filterType: 'bandpass',
      filterFreqStart: 2200,
      filterFreqEnd: 3600,
      filterQ: 2.2,
      attackSec: 0.002,
      dest,
    });
  }

  public playMatchRelease(
    combo: number,
    goldAdded: boolean,
    goldShattered: boolean,
    options?: MatchReleaseOptions,
  ): void {
    const ctx = this.ready();
    if (!ctx) return;

    const safeCombo = Number.isFinite(combo) ? Math.max(1, combo) : 1;
    const rawCascade = options?.cascadeIndex ?? 0;
    const cascadeIndex = Number.isFinite(rawCascade) ? Math.max(0, Math.floor(rawCascade)) : 0;
    const baseDelay = cascadeIndex * 0.11;
    const stepIndex = Math.max(0, safeCombo - 1 + cascadeIndex);

    const rootHz = this.pentatonicAt(stepIndex);
    const midHz = this.pentatonicAt(stepIndex + 2);
    const topHz = this.pentatonicAt(stepIndex + 3);
    const brightness = 4 + Math.min(4, safeCombo);
    const dest = this.createPanNode(ctx, options?.gridX);

    this.scheduleTone(ctx, {
      freqStart: 110,
      freqEnd: 42,
      durationSec: 0.15,
      type: 'sine',
      volume: Math.min(0.24, 0.17 + (safeCombo - 1) * 0.018),
      delaySec: baseDelay,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: rootHz * 0.72,
      freqEnd: rootHz * 1.03,
      durationSec: 0.055,
      type: 'sine',
      volume: 0.12,
      delaySec: baseDelay,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: rootHz,
      freqEnd: rootHz * 1.015,
      durationSec: 0.15,
      type: 'triangle',
      volume: 0.13,
      delaySec: baseDelay,
      attackSec: 0.003,
      filterType: 'lowpass',
      filterFreqStart: rootHz * brightness,
      filterFreqEnd: rootHz * 2.5,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: midHz,
      freqEnd: midHz * 1.015,
      durationSec: 0.17,
      type: 'triangle',
      volume: 0.12,
      delaySec: baseDelay + 0.038,
      attackSec: 0.003,
      filterType: 'lowpass',
      filterFreqStart: midHz * brightness,
      filterFreqEnd: midHz * 2.5,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: topHz,
      freqEnd: topHz * 1.02,
      durationSec: 0.22,
      type: 'sine',
      volume: 0.13,
      delaySec: baseDelay + 0.076,
      attackSec: 0.003,
      dest,
    });

    if (safeCombo >= 2) {
      const octaveHz = this.pentatonicAt(stepIndex + 5);
      this.scheduleTone(ctx, {
        freqStart: octaveHz,
        freqEnd: octaveHz * 1.015,
        durationSec: 0.21,
        type: 'sine',
        volume: 0.075,
        delaySec: baseDelay + 0.105,
        attackSec: 0.004,
        dest,
      });
    }

    if (safeCombo >= 3) {
      this.scheduleTone(ctx, {
        freqStart: rootHz * 2,
        freqEnd: rootHz * 2.02,
        durationSec: 0.24,
        type: 'sawtooth',
        volume: 0.055,
        delaySec: baseDelay + 0.06,
        attackSec: 0.006,
        filterType: 'lowpass',
        filterFreqStart: 3600,
        filterFreqEnd: 1100,
        filterQ: 2.2,
        dest,
      });
    }

    if (safeCombo >= 4) {
      const shimmerHz = this.pentatonicAt(stepIndex + 7);
      this.scheduleTone(ctx, {
        freqStart: shimmerHz,
        freqEnd: shimmerHz * 1.02,
        durationSec: 0.25,
        type: 'sine',
        volume: 0.06,
        delaySec: baseDelay + 0.13,
        attackSec: 0.004,
        dest,
      });

      this.scheduleNoise(ctx, {
        durationSec: 0.14,
        volume: 0.04,
        filterType: 'highpass',
        filterFreqStart: 4200,
        filterFreqEnd: 7400,
        delaySec: baseDelay + 0.09,
        attackSec: 0.008,
        dest,
      });
    }

    const tailX = options?.tailGridX ?? options?.gridX;
    const tailDest = tailX === options?.gridX ? dest : this.createPanNode(ctx, tailX);

    if (goldAdded) {
      const goldDelay = baseDelay + 0.09;

      this.scheduleTone(ctx, {
        freqStart: 146.83,
        freqEnd: 98.0,
        durationSec: 0.22,
        type: 'sawtooth',
        volume: 0.1,
        delaySec: goldDelay,
        attackSec: 0.004,
        filterType: 'lowpass',
        filterFreqStart: 680,
        filterFreqEnd: 220,
        filterQ: 2.8,
        dest: tailDest,
      });

      this.scheduleNoise(ctx, {
        durationSec: 0.018,
        volume: 0.07,
        filterType: 'bandpass',
        filterFreqStart: 4200,
        filterFreqEnd: 2800,
        filterQ: 3.5,
        delaySec: goldDelay,
        attackSec: 0.002,
        dest: tailDest,
      });

      this.scheduleTone(ctx, {
        freqStart: 880,
        freqEnd: 874,
        durationSec: 0.22,
        type: 'triangle',
        volume: 0.09,
        delaySec: goldDelay + 0.005,
        attackSec: 0.002,
        dest: tailDest,
      });

      this.scheduleTone(ctx, {
        freqStart: 2428,
        freqEnd: 2410,
        durationSec: 0.15,
        type: 'sine',
        volume: 0.048,
        delaySec: goldDelay + 0.005,
        attackSec: 0.002,
        dest: tailDest,
      });
    }

    if (goldShattered) {
      const shatterDelay = baseDelay + 0.04;

      this.scheduleNoise(ctx, {
        durationSec: 0.2,
        volume: 0.14,
        filterType: 'bandpass',
        filterFreqStart: 3600,
        filterFreqEnd: 6200,
        filterQ: 1.6,
        delaySec: shatterDelay,
        attackSec: 0.002,
        dest: tailDest,
      });

      GOLD_SHATTER_HZ.forEach((hz, index) => {
        this.scheduleTone(ctx, {
          freqStart: hz,
          freqEnd: hz * 1.015,
          durationSec: 0.18,
          type: 'sine',
          volume: 0.078 - index * 0.008,
          delaySec: shatterDelay + 0.02 + index * 0.032,
          attackSec: 0.002,
          dest: tailDest,
        });

        this.scheduleTone(ctx, {
          freqStart: hz * 1.5,
          durationSec: 0.065,
          type: 'triangle',
          volume: 0.028,
          delaySec: shatterDelay + 0.024 + index * 0.032,
          attackSec: 0.002,
          dest: tailDest,
        });
      });
    }
  }

  public playComboPulse(combo: number, beatParity: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const safeCombo = Number.isFinite(combo) ? combo : 2;
    const safeParity = Number.isFinite(beatParity) ? beatParity : 0;
    const isOffbeat = (Math.abs(Math.trunc(safeParity)) % 2) === 1;
    const freqHz = !isOffbeat ? 73.42 : safeCombo >= 3 ? 87.31 : 55.0;
    const scale = Math.max(0, Math.min(1, (safeCombo - 2) / 2));
    const totalVolume = 0.045 + scale * 0.025;

    this.scheduleTone(ctx, {
      freqStart: freqHz,
      durationSec: 0.095,
      type: 'sine',
      volume: totalVolume * 0.65,
      attackSec: 0.008,
      filterType: 'lowpass',
      filterFreqStart: 220,
    });

    this.scheduleTone(ctx, {
      freqStart: freqHz,
      durationSec: 0.095,
      type: 'triangle',
      volume: totalVolume * 0.35,
      attackSec: 0.008,
      filterType: 'lowpass',
      filterFreqStart: 220,
    });
  }

  public playRainbowSpawn(gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const dest = this.createPanNode(ctx, gridX);

    this.scheduleNoise(ctx, {
      durationSec: 0.22,
      volume: 0.04,
      filterType: 'bandpass',
      filterFreqStart: 2200,
      filterFreqEnd: 5600,
      filterQ: 2.0,
      attackSec: 0.015,
      dest,
    });

    RAINBOW_SPAWN_HZ.forEach((hz, index) => {
      const isFinal = index === RAINBOW_SPAWN_HZ.length - 1;
      this.scheduleTone(ctx, {
        freqStart: hz,
        freqEnd: hz * 1.008,
        durationSec: isFinal ? 0.19 : 0.11,
        type: isFinal ? 'triangle' : 'sine',
        volume: isFinal ? 0.1 : 0.08,
        delaySec: index * 0.055,
        attackSec: 0.004,
        dest,
      });
    });
  }

  public playRainbowTick(secondsLeft: number, gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const safeSeconds = Number.isFinite(secondsLeft) ? secondsLeft : 1;
    const clampedIndex = Math.max(
      0,
      Math.min(RAINBOW_TICK_PITCHES.length - 1, Math.ceil(safeSeconds) - 1),
    );
    const pitchHz = RAINBOW_TICK_PITCHES[clampedIndex];
    const dest = this.createPanNode(ctx, gridX);

    this.scheduleTone(ctx, {
      freqStart: pitchHz,
      freqEnd: pitchHz * 1.03,
      durationSec: 0.055,
      type: 'sine',
      volume: 0.055,
      attackSec: 0.002,
      dest,
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.015,
      volume: 0.04,
      filterType: 'bandpass',
      filterFreqStart: pitchHz * 2,
      filterQ: 9.0,
      attackSec: 0.002,
      dest,
    });
  }

  public playRainbowExpire(gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const dest = this.createPanNode(ctx, gridX);

    RAINBOW_EXPIRE_HZ.forEach((hz, index) => {
      this.scheduleTone(ctx, {
        freqStart: hz,
        freqEnd: hz * 0.985,
        durationSec: 0.14,
        type: 'sine',
        volume: 0.065 - index * 0.013,
        delaySec: index * 0.052,
        attackSec: 0.004,
        dest,
      });
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.18,
      volume: 0.035,
      filterType: 'bandpass',
      filterFreqStart: 4800,
      filterFreqEnd: 1600,
      filterQ: 2.2,
      delaySec: 0.02,
      attackSec: 0.01,
      dest,
    });
  }

  public playClutchDodge(gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const dest = this.createPanNode(ctx, gridX);

    this.scheduleNoise(ctx, {
      durationSec: 0.06,
      volume: 0.065,
      filterType: 'bandpass',
      filterFreqStart: 1200,
      filterFreqEnd: 3400,
      filterQ: 2.4,
      attackSec: 0.004,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: 620,
      freqEnd: 880,
      durationSec: 0.028,
      type: 'sine',
      volume: 0.045,
      attackSec: 0.002,
      dest,
    });
  }

  public playComboExpire(): void {
    const ctx = this.ready();
    if (!ctx) return;

    this.scheduleTone(ctx, {
      freqStart: 349.23,
      freqEnd: 320.0,
      durationSec: 0.11,
      type: 'sine',
      volume: 0.055,
      attackSec: 0.008,
      filterType: 'lowpass',
      filterFreqStart: 700,
    });

    this.scheduleTone(ctx, {
      freqStart: 293.66,
      freqEnd: 220.0,
      durationSec: 0.18,
      type: 'triangle',
      volume: 0.05,
      delaySec: 0.085,
      attackSec: 0.01,
      filterType: 'lowpass',
      filterFreqStart: 520,
    });
  }

  public playNewBest(): void {
    const ctx = this.ready();
    if (!ctx) return;

    NEW_BEST_HZ.forEach((hz, index) => {
      const isFinal = index === NEW_BEST_HZ.length - 1;
      this.scheduleTone(ctx, {
        freqStart: hz,
        freqEnd: hz * 1.008,
        durationSec: isFinal ? 0.28 : 0.125,
        type: 'triangle',
        volume: 0.11 + index * 0.01,
        delaySec: index * 0.075,
        attackSec: 0.003,
      });
    });

    this.scheduleTone(ctx, {
      freqStart: 2093.0,
      freqEnd: 2105.0,
      durationSec: 0.24,
      type: 'sine',
      volume: 0.06,
      delaySec: 0.155,
      attackSec: 0.003,
    });

    this.scheduleTone(ctx, {
      freqStart: 2793.83,
      durationSec: 0.18,
      type: 'sine',
      volume: 0.035,
      delaySec: 0.185,
      attackSec: 0.003,
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.16,
      volume: 0.04,
      filterType: 'highpass',
      filterFreqStart: 4500,
      filterFreqEnd: 7500,
      delaySec: 0.15,
      attackSec: 0.008,
    });
  }

  public playGameOver(reason: GameOverReason, gridX?: number): void {
    const ctx = this.ready();
    if (!ctx) return;

    const dest = this.createPanNode(ctx, gridX);
    this.gameOverHandlers[reason](ctx, dest);
  }

  private playWallCrash(ctx: AudioContext, dest: AudioNode): void {
    this.scheduleTone(ctx, {
      freqStart: 120,
      freqEnd: 34,
      durationSec: 0.34,
      type: 'sine',
      volume: 0.24,
      attackSec: 0.002,
      dest,
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.18,
      volume: 0.2,
      filterType: 'lowpass',
      filterFreqStart: 950,
      filterFreqEnd: 180,
      filterQ: 1.5,
      attackSec: 0.002,
      dest,
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.09,
      volume: 0.11,
      filterType: 'bandpass',
      filterFreqStart: 1800,
      filterFreqEnd: 700,
      filterQ: 1.8,
      delaySec: 0.012,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: 165,
      freqEnd: 52,
      durationSec: 0.28,
      type: 'sawtooth',
      volume: 0.11,
      delaySec: 0.01,
      attackSec: 0.003,
      filterType: 'lowpass',
      filterFreqStart: 420,
      filterFreqEnd: 110,
      dest,
    });
  }

  private playSelfCrash(ctx: AudioContext, dest: AudioNode): void {
    this.scheduleNoise(ctx, {
      durationSec: 0.025,
      volume: 0.14,
      filterType: 'bandpass',
      filterFreqStart: 2800,
      filterFreqEnd: 1400,
      filterQ: 2.5,
      attackSec: 0.002,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: 360,
      freqEnd: 92,
      durationSec: 0.32,
      type: 'sawtooth',
      volume: 0.11,
      attackSec: 0.003,
      filterType: 'lowpass',
      filterFreqStart: 1600,
      filterFreqEnd: 260,
      filterQ: 3.0,
      dest,
    });

    SELF_RATTLE_HZ.forEach((hz, index) => {
      const delaySec = 0.045 + index * 0.055;

      this.scheduleTone(ctx, {
        freqStart: hz,
        freqEnd: hz * 0.72,
        durationSec: 0.036,
        type: 'triangle',
        volume: 0.09 - index * 0.012,
        delaySec,
        attackSec: 0.002,
        dest,
      });

      this.scheduleNoise(ctx, {
        durationSec: 0.018,
        volume: 0.075 - index * 0.01,
        filterType: 'bandpass',
        filterFreqStart: hz * 4.5,
        filterFreqEnd: hz * 2.8,
        filterQ: 3.2,
        delaySec,
        attackSec: 0.002,
        dest,
      });
    });
  }

  private playVictoryFanfare(ctx: AudioContext, dest: AudioNode): void {
    VICTORY_FANFARE_HZ.forEach((hz, index) => {
      const isFinal = index === VICTORY_FANFARE_HZ.length - 1;
      const delaySec = index * 0.085;

      this.scheduleTone(ctx, {
        freqStart: hz,
        freqEnd: hz * 1.006,
        durationSec: isFinal ? 0.48 : 0.19,
        type: 'triangle',
        volume: isFinal ? 0.15 : 0.125,
        delaySec,
        attackSec: 0.004,
        filterType: 'lowpass',
        filterFreqStart: hz * 6,
        filterFreqEnd: hz * 3,
        dest,
      });

      this.scheduleTone(ctx, {
        freqStart: hz * 2,
        durationSec: isFinal ? 0.42 : 0.12,
        type: 'sine',
        volume: isFinal ? 0.07 : 0.04,
        delaySec: delaySec + 0.008,
        attackSec: 0.005,
        dest,
      });
    });

    this.scheduleTone(ctx, {
      freqStart: 880.0,
      durationSec: 0.45,
      type: 'sine',
      volume: 0.08,
      delaySec: 0.34,
      attackSec: 0.008,
      dest,
    });

    this.scheduleTone(ctx, {
      freqStart: 1046.5,
      durationSec: 0.45,
      type: 'sine',
      volume: 0.08,
      delaySec: 0.35,
      attackSec: 0.008,
      dest,
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.24,
      volume: 0.04,
      filterType: 'highpass',
      filterFreqStart: 3800,
      filterFreqEnd: 7200,
      delaySec: 0.34,
      attackSec: 0.015,
      dest,
    });
  }

  public playUiClick(): void {
    const ctx = this.ready();
    if (!ctx) return;

    this.scheduleNoise(ctx, {
      durationSec: 0.012,
      volume: 0.045,
      filterType: 'bandpass',
      filterFreqStart: 2800,
      filterQ: 2.5,
      attackSec: 0.002,
    });

    this.scheduleTone(ctx, {
      freqStart: 680,
      freqEnd: 520,
      durationSec: 0.012,
      type: 'triangle',
      volume: 0.04,
      attackSec: 0.002,
    });
  }

  public playStartGame(): void {
    const ctx = this.ready();
    if (!ctx) return;

    START_CHIME_HZ.forEach((hz, index) => {
      const isFinal = index === START_CHIME_HZ.length - 1;
      this.scheduleTone(ctx, {
        freqStart: hz,
        freqEnd: hz * 1.01,
        durationSec: isFinal ? 0.2 : 0.1,
        type: 'triangle',
        volume: 0.1 + index * 0.012,
        delaySec: index * 0.055,
        attackSec: 0.003,
      });
    });

    this.scheduleTone(ctx, {
      freqStart: 1396.91,
      durationSec: 0.18,
      type: 'sine',
      volume: 0.045,
      delaySec: 0.115,
      attackSec: 0.003,
    });
  }

  public playPauseToggle(paused: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;

    this.scheduleTone(ctx, {
      freqStart: paused ? 440 : 293.66,
      freqEnd: paused ? 293.66 : 440,
      durationSec: 0.11,
      type: 'triangle',
      volume: 0.075,
      attackSec: 0.004,
      filterType: 'lowpass',
      filterFreqStart: paused ? 2200 : 280,
      filterFreqEnd: paused ? 280 : 2400,
      filterQ: 1.4,
    });

    this.scheduleNoise(ctx, {
      durationSec: 0.08,
      volume: 0.03,
      filterType: 'lowpass',
      filterFreqStart: paused ? 1600 : 260,
      filterFreqEnd: paused ? 260 : 1800,
      attackSec: 0.005,
    });
  }
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
    }
  }
}
