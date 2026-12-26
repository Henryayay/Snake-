export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private unlocked = false;

  constructor(muted = false) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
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
        // Ignore unlock errors before gesture
      }
    }
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playNoise(durationSec: number, volume: number, highpassHz: number, delaySec = 0): void {
    const ctx = this.ready();
    if (!ctx) return;

    const sampleCount = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpassHz;

    const gain = ctx.createGain();
    const now = ctx.currentTime + delaySec;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
  }

  public playTurn(): void {
    this.playTone(220, 290, 0.035, 'triangle', 0.035);
  }

  public playEat(isRainbow: boolean): void {
    if (isRainbow) {
      this.playTone(523.25, 783.99, 0.11, 'sine', 0.12, 0);
      this.playTone(783.99, 1046.5, 0.14, 'triangle', 0.11, 0.055);
      this.playTone(1046.5, 1318.5, 0.16, 'sine', 0.09, 0.11);
      return;
    }
    this.playTone(392, 587.33, 0.085, 'triangle', 0.11);
  }

  public playGraze(): void {
    this.playTone(920, 1480, 0.045, 'sine', 0.06);
  }

  public playMatch(combo: number, goldAdded: boolean, goldShattered: boolean): void {
    const semitoneBoost = Math.min(12, (combo - 1) * 2);
    const mult = Math.pow(2, semitoneBoost / 12);
    const base = 330 * mult;

    // Bright match chord arpeggio
    this.playTone(base, base * 1.02, 0.13, 'triangle', 0.14, 0);
    this.playTone(base * 1.25, base * 1.27, 0.15, 'triangle', 0.13, 0.045);
    this.playTone(base * 1.5, base * 1.54, 0.2, 'sine', 0.14, 0.09);

    if (goldAdded) {
      // Metallic gold forge thud
      this.playTone(150, 95, 0.18, 'sawtooth', 0.09, 0.04);
      this.playTone(660, 880, 0.14, 'sine', 0.08, 0.1);
    }

    if (goldShattered) {
      // Golden shatter burst + triumphant octave ping
      this.playNoise(0.22, 0.14, 1800, 0.03);
      this.playTone(base * 2, base * 2.1, 0.24, 'triangle', 0.14, 0.12);
    }
  }

  public playRainbowSpawn(): void {
    this.playTone(587.33, 587.33, 0.1, 'sine', 0.08, 0);
    this.playTone(739.99, 739.99, 0.1, 'sine', 0.08, 0.06);
    this.playTone(880, 880, 0.12, 'sine', 0.09, 0.12);
    this.playTone(1174.66, 1174.66, 0.18, 'triangle', 0.1, 0.18);
  }

  public playComboExpire(): void {
    this.playTone(300, 175, 0.14, 'sine', 0.06);
  }

  public playGameOver(victory: boolean): void {
    if (victory) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this.playTone(n, n, 0.22, 'triangle', 0.14, i * 0.09);
      });
      return;
    }
    this.playNoise(0.24, 0.14, 420, 0);
    this.playTone(220, 72, 0.34, 'sawtooth', 0.12, 0.02);
    this.playTone(155, 58, 0.36, 'triangle', 0.1, 0.1);
  }
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported environments
    }
  }
}
