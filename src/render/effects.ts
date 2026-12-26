import { COLOR_META, type AppleColor } from '../game/constants';
import type { GameEvent, Point } from '../game/types';

export interface Particle {
  x: number; // grid units (0..16)
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'square' | 'diamond';
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export class EffectsManager {
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public popups: FloatingText[] = [];
  public shakeTimeMs = 0;
  public shakeMagnitude = 0;
  public flashAlpha = 0;
  public flashColor = '#ffffff';

  public clear(): void {
    this.particles = [];
    this.shockwaves = [];
    this.popups = [];
    this.shakeTimeMs = 0;
    this.shakeMagnitude = 0;
    this.flashAlpha = 0;
  }

  public addShake(magnitude: number, durationMs: number): void {
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
    this.shakeTimeMs = Math.max(this.shakeTimeMs, durationMs);
  }

  public addFlash(color: string, alpha: number): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  private burst(
    pos: Point,
    color: string,
    count: number,
    speed: number,
    shape: Particle['shape'] = 'circle',
  ): void {
    const cx = pos.x + 0.5;
    const cy = pos.y + 0.5;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const spd = speed * (0.45 + Math.random() * 0.85);
      const maxLife = 260 + Math.random() * 260;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 0.1 + Math.random() * 0.14,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        shape,
      });
    }
  }

  private popup(pos: Point, text: string, color: string, scale = 1, subtext?: string): void {
    this.popups.push({
      x: Math.max(2.1, Math.min(13.9, pos.x + 0.5)),
      y: Math.max(1.4, pos.y + 0.3),
      vy: -1.65,
      text,
      subtext,
      color,
      scale,
      life: 860,
      maxLife: 860,
    });
  }

  public handleEvent(event: GameEvent): void {
    switch (event.type) {
      case 'apple_eaten': {
        const meta = COLOR_META[event.color];
        this.burst(event.pos, meta.hex, event.color === 'rainbow' ? 18 : 10, 4.2, 'circle');
        if (event.color === 'rainbow') {
          this.shockwaves.push({
            x: event.pos.x + 0.5,
            y: event.pos.y + 0.5,
            radius: 0.25,
            maxRadius: 2.3,
            color: '#ffffff',
            life: 320,
            maxLife: 320,
          });
          this.popup(event.pos, `+${event.points}`, '#ffffff', 1.05, 'RAINBOW!');
        } else {
          this.popup(event.pos, `+${event.points}`, meta.hex, 0.85);
        }
        break;
      }

      case 'graze': {
        const mid: Point = {
          x: (event.headPos.x + event.bodyPos.x) / 2,
          y: (event.headPos.y + event.bodyPos.y) / 2,
        };
        this.burst(mid, '#ffe57f', 6, 3.0, 'diamond');
        this.popup(mid, `GRAZE +${event.points}`, '#ffe57f', 0.78);
        break;
      }

      case 'match_pop': {
        const colorHex = COLOR_META[event.resolvedColor as AppleColor].hex;
        for (const p of event.positions) {
          this.burst(p, colorHex, 12, 5.2, 'square');
          this.shockwaves.push({
            x: p.x + 0.5,
            y: p.y + 0.5,
            radius: 0.2,
            maxRadius: event.combo >= 2 ? 2.8 : 2.1,
            color: colorHex,
            life: 340,
            maxLife: 340,
          });
        }

        const anchor = event.positions[0] ?? { x: 8, y: 8 };
        if (event.combo >= 2) {
          this.addShake(7.5, 200);
          this.addFlash('#ffd54f', 0.22);
          this.popup(
            anchor,
            `${event.combo}x COMBO! +${event.points}`,
            '#ffe57f',
            1.28,
            event.goldShatteredPos ? 'GOLD TAIL SHATTERED!' : undefined,
          );
        } else {
          this.addShake(4.2, 130);
          this.addFlash(colorHex, 0.14);
          this.popup(anchor, `MATCH! +${event.points}`, colorHex, 1.08, '+1 GOLD TAIL');
        }

        if (event.goldAdded && event.goldTailPos) {
          this.burst(event.goldTailPos, '#ffc107', 12, 3.8, 'diamond');
        }

        if (event.goldShatteredPos) {
          this.burst(event.goldShatteredPos, '#ffe57f', 22, 6.2, 'diamond');
          this.shockwaves.push({
            x: event.goldShatteredPos.x + 0.5,
            y: event.goldShatteredPos.y + 0.5,
            radius: 0.25,
            maxRadius: 3.2,
            color: '#ffc107',
            life: 400,
            maxLife: 400,
          });
        }
        break;
      }

      case 'rainbow_spawned': {
        this.burst(event.pos, '#ffffff', 16, 4.4, 'diamond');
        this.shockwaves.push({
          x: event.pos.x + 0.5,
          y: event.pos.y + 0.5,
          radius: 0.2,
          maxRadius: 2.6,
          color: '#00e5ff',
          life: 380,
          maxLife: 380,
        });
        this.popup(event.pos, 'RAINBOW!', '#ffffff', 1.0);
        break;
      }

      case 'rainbow_expired': {
        this.burst(event.pos, 'rgba(255,255,255,0.6)', 10, 2.4, 'circle');
        break;
      }

      case 'game_over': {
        if (event.reason === 'victory') {
          this.addFlash('#ffe57f', 0.35);
          this.burst(event.headPos, '#ffe57f', 36, 7.0, 'diamond');
        } else {
          this.addShake(10, 260);
          this.addFlash('#ff3b5c', 0.28);
          this.burst(event.headPos, '#ff3b5c', 26, 6.2, 'square');
        }
        break;
      }

      default:
        break;
    }
  }

  public update(dtMs: number): void {
    const dtSec = Math.min(dtMs, 50) / 1000;

    if (this.shakeTimeMs > 0) {
      this.shakeTimeMs = Math.max(0, this.shakeTimeMs - dtMs);
      if (this.shakeTimeMs === 0) this.shakeMagnitude = 0;
    }

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dtSec * 1.4);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtMs;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.alpha = Math.max(0, p.life / p.maxLife);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dtMs;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - s.life / s.maxLife;
      s.radius = 0.2 + (s.maxRadius - 0.2) * (1 - Math.pow(1 - progress, 3));
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const t = this.popups[i];
      t.life -= dtMs;
      if (t.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      t.y += t.vy * dtSec;
      t.vy *= 0.95;
    }
  }
}
