import type { AppleColor } from '../game/constants';
import type { GameEvent, Point } from '../game/types';
import type { ThemeDefinition } from '../ui/themes';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'square' | 'diamond';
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
    shape: Particle['shape'] = 'square',
  ): void {
    const cx = pos.x + 0.5;
    const cy = pos.y + 0.5;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const spd = speed * (0.45 + Math.random() * 0.85);
      const maxLife = 240 + Math.random() * 240;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 0.1 + Math.random() * 0.12,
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
      x: Math.max(2.3, Math.min(13.7, pos.x + 0.5)),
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

  public handleEvent(event: GameEvent, theme: ThemeDefinition): void {
    switch (event.type) {
      case 'apple_eaten': {
        const token = theme.apples[event.color];
        this.burst(
          event.pos,
          token.fill,
          event.color === 'rainbow' ? 16 : 10,
          4.2,
          event.color === 'rainbow' ? 'diamond' : 'square',
        );
        if (event.color === 'rainbow') {
          this.shockwaves.push({
            x: event.pos.x + 0.5,
            y: event.pos.y + 0.5,
            radius: 0.25,
            maxRadius: 2.2,
            color: theme.ui.ink,
            life: 300,
            maxLife: 300,
          });
          this.popup(event.pos, `+${event.points}`, theme.ui.ink, 1.0, 'RAINBOW');
        } else {
          this.popup(event.pos, `+${event.points}`, token.fill, 0.85);
        }
        break;
      }

      case 'graze': {
        const mid: Point = {
          x: (event.headPos.x + event.bodyPos.x) / 2,
          y: (event.headPos.y + event.bodyPos.y) / 2,
        };
        this.burst(mid, theme.ui.gold, 6, 3.0, 'diamond');
        this.popup(mid, `GRAZE +${event.points}`, theme.ui.gold, 0.78);
        break;
      }

      case 'match_pop': {
        const colorHex = theme.apples[event.resolvedColor as AppleColor].fill;
        for (const p of event.positions) {
          this.burst(p, colorHex, 12, 5.2, 'square');
          this.shockwaves.push({
            x: p.x + 0.5,
            y: p.y + 0.5,
            radius: 0.2,
            maxRadius: event.combo >= 2 ? 2.6 : 2.0,
            color: colorHex,
            life: 320,
            maxLife: 320,
          });
        }

        const anchor = event.positions[0] ?? { x: 8, y: 8 };
        if (event.combo >= 2) {
          this.addShake(7.0, 200);
          this.addFlash(theme.ui.gold, 0.2);
          this.popup(
            anchor,
            `${event.combo}X +${event.points}`,
            theme.ui.gold,
            1.2,
            event.goldShatteredPos ? 'SHATTER!' : undefined,
          );
        } else {
          this.addShake(4.0, 130);
          this.addFlash(colorHex, 0.14);
          this.popup(anchor, `MATCH +${event.points}`, colorHex, 1.05, '+1 GOLD');
        }

        if (event.goldAdded && event.goldTailPos) {
          this.burst(event.goldTailPos, theme.board.goldMid, 12, 3.8, 'diamond');
        }

        if (event.goldShatteredPos) {
          this.burst(event.goldShatteredPos, theme.board.goldLight, 20, 6.0, 'diamond');
          this.shockwaves.push({
            x: event.goldShatteredPos.x + 0.5,
            y: event.goldShatteredPos.y + 0.5,
            radius: 0.25,
            maxRadius: 3.0,
            color: theme.board.goldMid,
            life: 380,
            maxLife: 380,
          });
        }
        break;
      }

      case 'rainbow_spawned': {
        this.burst(event.pos, theme.ui.ink, 14, 4.2, 'diamond');
        this.shockwaves.push({
          x: event.pos.x + 0.5,
          y: event.pos.y + 0.5,
          radius: 0.2,
          maxRadius: 2.5,
          color: theme.ui.accent,
          life: 360,
          maxLife: 360,
        });
        this.popup(event.pos, 'RAINBOW', theme.ui.accent, 0.96);
        break;
      }

      case 'rainbow_expired': {
        this.burst(event.pos, theme.ui.inkMuted, 8, 2.4, 'square');
        break;
      }

      case 'game_over': {
        if (event.reason === 'victory') {
          this.addFlash(theme.ui.gold, 0.3);
          this.burst(event.headPos, theme.ui.gold, 34, 6.8, 'diamond');
        } else {
          this.addShake(9, 240);
          this.addFlash(theme.ui.danger, 0.26);
          this.burst(event.headPos, theme.ui.danger, 24, 6.0, 'square');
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
      this.flashAlpha = Math.max(0, this.flashAlpha - dtSec * 1.45);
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
      p.vx *= 0.91;
      p.vy *= 0.91;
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
