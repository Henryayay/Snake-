import { GRID_SIZE, type AppleColor } from '../game/constants';
import { DIRECTION_VECTORS } from '../game/engine';
import type { Direction, Point } from '../game/types';
import type { ThemeDefinition } from '../ui/themes';
import type {
  AppleEatenEvent,
  GameOverEvent,
  GrazeEvent,
  StagedMatchRelease,
} from './feel';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  initialSize?: number;
  sizeDecay?: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  ageMs: number;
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
  ageMs: number;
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
  ageMs: number;
}

const REFERENCE_FRAME_MS = 16.6667;
const PARTICLE_DRAG_BASE = 0.91;
const POPUP_DRAG_BASE = 0.95;
const POPUP_POP_IN_MS = 110;
const POPUP_OVERLAP_X = 2.2;
const POPUP_OVERLAP_Y = 0.9;
const POPUP_NUDGE_Y = 0.95;
const POPUP_MIN_Y = 1.1;
const POPUP_MAX_Y = GRID_SIZE - 1.2;
const GRAZE_SPARK_COUNTS = [5, 7, 9, 12] as const;

export class EffectsManager {
  public particles: Particle[] = [];
  public shockwaves: Shockwave[] = [];
  public popups: FloatingText[] = [];
  public flashAlpha = 0;
  public flashColor = '#ffffff';

  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  public clear(): void {
    this.particles = [];
    this.shockwaves = [];
    this.popups = [];
    this.flashAlpha = 0;
  }

  public addFlash(color: string, alpha: number): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  public getPopupScale(popup: FloatingText): number {
    const age = Math.max(0, popup.ageMs);
    if (age >= POPUP_POP_IN_MS) {
      return popup.scale;
    }

    const t = age / POPUP_POP_IN_MS;
    if (t < 0.6) {
      const u = t / 0.6;
      const mult = 0.45 + 0.77 * (1 - (1 - u) * (1 - u));
      return popup.scale * mult;
    }

    const u = (t - 0.6) / 0.4;
    const s = u * u * (3 - 2 * u);
    const mult = 1.22 - 0.22 * s;
    return popup.scale * mult;
  }

  public triggerAppleEat(
    event: AppleEatenEvent,
    direction: Direction,
    theme: ThemeDefinition,
  ): void {
    const token = theme.apples[event.color];
    const dirVec = DIRECTION_VECTORS[direction];
    const isRainbow = event.color === 'rainbow';
    const speed = 4.2;

    this.burst(
      event.pos,
      token.fill,
      isRainbow ? 16 : 10,
      speed,
      isRainbow ? 'diamond' : 'square',
      {
        biasVx: dirVec.x * speed * 0.35,
        biasVy: dirVec.y * speed * 0.35,
        sizeDecay: isRainbow ? 0.35 : 0.45,
      },
    );

    if (isRainbow) {
      this.pushShockwave(event.pos, 0.25, 2.2, theme.ui.ink, 300);
      this.popup(event.pos, `+${event.points}`, theme.ui.ink, 1.0, 'RAINBOW');
    } else {
      this.popup(event.pos, `+${event.points}`, token.fill, 0.85);
    }
  }

  public triggerAppleSpawn(pos: Point, color: AppleColor, theme: ThemeDefinition): void {
    const token = theme.apples[color];
    const cx = pos.x + 0.5;
    const cy = pos.y + 0.5;
    for (let i = 0; i < 4; i++) {
      const angle = Math.PI * 0.25 + (Math.PI * 0.5 * i) + (this.rng() - 0.5) * 0.25;
      const spd = 1.5 + this.rng() * 0.6;
      const maxLife = 180 + this.rng() * 70;
      const initialSize = 0.08 + this.rng() * 0.03;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: initialSize,
        initialSize,
        sizeDecay: 0.6,
        color: token.highlight,
        alpha: 0.9,
        life: maxLife,
        maxLife,
        ageMs: 0,
        shape: 'square',
      });
    }
  }

  public triggerGraze(event: GrazeEvent, direction: Direction, theme: ThemeDefinition): void {
    const mid: Point = {
      x: (event.headPos.x + event.bodyPos.x) / 2,
      y: (event.headPos.y + event.bodyPos.y) / 2,
    };
    const countIndex = Math.max(
      0,
      Math.min(GRAZE_SPARK_COUNTS.length - 1, event.grazesSinceApple - 1),
    );
    const count = GRAZE_SPARK_COUNTS[countIndex];
    const dirVec = DIRECTION_VECTORS[direction];
    const backAngle = Math.atan2(-dirVec.y, -dirVec.x);
    const baseSpeed = 3.4 + countIndex * 0.45;

    this.coneBurst(
      mid.x + 0.5,
      mid.y + 0.5,
      backAngle,
      0.42,
      theme.ui.gold,
      count,
      baseSpeed,
      'diamond',
      0.55,
    );

    const isMax = event.grazesSinceApple >= 4;
    const label = isMax ? `MAX GRAZE +${event.points}` : `GRAZE +${event.points}`;
    this.popup(mid, label, theme.ui.gold, isMax ? 0.9 : 0.78);
  }

  public triggerMatchRelease(staged: StagedMatchRelease, theme: ThemeDefinition): void {
    const resolvedHex = theme.apples[staged.resolvedColor as AppleColor].fill;

    for (let i = 0; i < staged.positions.length; i++) {
      const p = staged.positions[i];
      const tileColor = staged.preColors[i] ?? staged.resolvedColor;
      const particleHex =
        tileColor === 'rainbow' ? theme.apples.rainbow.fill : theme.apples[tileColor].fill;
      this.burst(p, particleHex, 12, 5.2, 'square', { sizeDecay: 0.45 });
      this.pushShockwave(p, 0.2, staged.combo >= 2 ? 2.6 : 2.0, resolvedHex, 320);
    }

    const anchor = staged.positions[0] ?? { x: 8, y: 8 };
    if (staged.combo >= 2) {
      this.addFlash(theme.ui.gold, 0.2);
      this.popup(
        anchor,
        `${staged.combo}X +${staged.points}`,
        theme.ui.gold,
        1.2,
        staged.goldShatteredPos ? 'SHATTER!' : undefined,
      );
    } else {
      this.addFlash(resolvedHex, 0.14);
      this.popup(
        anchor,
        `MATCH +${staged.points}`,
        resolvedHex,
        1.05,
        staged.goldAdded ? '+1 GOLD' : undefined,
      );
    }

    if (staged.goldAdded && staged.goldTailPos) {
      this.burst(staged.goldTailPos, theme.board.goldMid, 12, 3.8, 'diamond', { sizeDecay: 0.4 });
    }

    if (staged.goldShatteredPos) {
      this.burst(staged.goldShatteredPos, theme.board.goldLight, 20, 6.0, 'diamond', {
        sizeDecay: 0.35,
      });
      this.pushShockwave(staged.goldShatteredPos, 0.25, 3.0, theme.board.goldMid, 380);
    }
  }

  public triggerRainbowSpawn(pos: Point, theme: ThemeDefinition): void {
    this.burst(pos, theme.ui.ink, 14, 4.2, 'diamond', { sizeDecay: 0.35 });
    this.pushShockwave(pos, 0.2, 2.5, theme.ui.accent, 360);
    this.popup(pos, 'RAINBOW', theme.ui.accent, 0.96);
  }

  public triggerRainbowExpire(pos: Point, theme: ThemeDefinition): void {
    this.burst(pos, theme.ui.inkMuted, 8, 2.4, 'square', { sizeDecay: 0.55 });
  }

  public triggerClutchDodge(
    pos: Point,
    prevDir: Direction,
    newDir: Direction,
    theme: ThemeDefinition,
  ): void {
    const prevVec = DIRECTION_VECTORS[prevDir];
    const newVec = DIRECTION_VECTORS[newDir];
    const flickAngle = Math.atan2(prevVec.y - newVec.y * 0.35, prevVec.x - newVec.x * 0.35);
    const originX = pos.x + 0.5 + prevVec.x * 0.3;
    const originY = pos.y + 0.5 + prevVec.y * 0.3;

    this.coneBurst(originX, originY, flickAngle, 0.45, theme.ui.accent, 4, 3.2, 'diamond', 0.55);
  }

  public triggerCrash(event: GameOverEvent, direction: Direction, theme: ThemeDefinition): void {
    if (event.reason === 'victory') {
      this.addFlash(theme.ui.gold, 0.3);
      this.burst(event.headPos, theme.ui.gold, 34, 6.8, 'diamond', { sizeDecay: 0.3 });
      this.pushShockwave(event.headPos, 0.25, 3.6, theme.board.goldLight, 420);
      return;
    }

    this.addFlash(theme.ui.danger, 0.26);
    const dirVec = DIRECTION_VECTORS[direction];

    if (event.reason === 'wall') {
      const originX = event.headPos.x + 0.5 + dirVec.x * 0.45;
      const originY = event.headPos.y + 0.5 + dirVec.y * 0.45;
      const bounceAngle = Math.atan2(-dirVec.y, -dirVec.x);
      this.coneBurst(originX, originY, bounceAngle, 1.25, theme.ui.danger, 24, 5.6, 'square', 0.4);
      this.coneBurst(originX, originY, bounceAngle, 1.1, theme.ui.ink, 6, 4.4, 'diamond', 0.5);
      return;
    }

    this.burst(event.headPos, theme.ui.danger, 24, 6.0, 'square', {
      biasVx: -dirVec.x * 1.5,
      biasVy: -dirVec.y * 1.5,
      sizeDecay: 0.4,
    });
  }

  public update(dtMs: number): void {
    if (!Number.isFinite(dtMs) || dtMs <= 0) return;

    const clampedDt = Math.min(dtMs, 50);
    const dtSec = clampedDt / 1000;
    const particleDrag = Math.pow(PARTICLE_DRAG_BASE, clampedDt / REFERENCE_FRAME_MS);
    const popupDrag = Math.pow(POPUP_DRAG_BASE, clampedDt / REFERENCE_FRAME_MS);

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dtSec * 1.45);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= clampedDt;
      p.ageMs += clampedDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      const nextVx = p.vx * particleDrag;
      const nextVy = p.vy * particleDrag;
      p.x += (p.vx + nextVx) * 0.5 * dtSec;
      p.y += (p.vy + nextVy) * 0.5 * dtSec;
      p.vx = nextVx;
      p.vy = nextVy;
      p.alpha = Math.max(0, p.life / p.maxLife);

      if (p.sizeDecay && p.sizeDecay > 0) {
        const progress = Math.min(1, p.ageMs / Math.max(1, p.maxLife));
        if (p.initialSize !== undefined) {
          p.size = p.initialSize * Math.max(0.15, 1 - p.sizeDecay * progress);
        } else {
          p.size *= Math.pow(1 - p.sizeDecay, clampedDt / Math.max(1, p.maxLife));
        }
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= clampedDt;
      s.ageMs += clampedDt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - s.life / s.maxLife;
      s.radius = 0.2 + (s.maxRadius - 0.2) * (1 - Math.pow(1 - progress, 3));
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const t = this.popups[i];
      t.life -= clampedDt;
      t.ageMs += clampedDt;
      if (t.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      const nextVy = t.vy * popupDrag;
      t.y += (t.vy + nextVy) * 0.5 * dtSec;
      t.vy = nextVy;
    }
  }

  private pushShockwave(
    pos: Point,
    radius: number,
    maxRadius: number,
    color: string,
    maxLife: number,
  ): void {
    this.shockwaves.push({
      x: pos.x + 0.5,
      y: pos.y + 0.5,
      radius,
      maxRadius,
      color,
      life: maxLife,
      maxLife,
      ageMs: 0,
    });
  }

  private burst(
    pos: Point,
    color: string,
    count: number,
    speed: number,
    shape: Particle['shape'] = 'square',
    options: { biasVx?: number; biasVy?: number; sizeDecay?: number } = {},
  ): void {
    const cx = pos.x + 0.5;
    const cy = pos.y + 0.5;
    const biasVx = options.biasVx ?? 0;
    const biasVy = options.biasVy ?? 0;
    const sizeDecay = options.sizeDecay ?? 0.4;

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (this.rng() - 0.5) * 0.55;
      const spd = speed * (0.45 + this.rng() * 0.85);
      const maxLife = 240 + this.rng() * 240;
      const initialSize = 0.1 + this.rng() * 0.12;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * spd + biasVx,
        vy: Math.sin(angle) * spd + biasVy,
        size: initialSize,
        initialSize,
        sizeDecay,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        ageMs: 0,
        shape,
      });
    }
  }

  private coneBurst(
    originX: number,
    originY: number,
    centerAngle: number,
    halfSpread: number,
    color: string,
    count: number,
    speed: number,
    shape: Particle['shape'],
    sizeDecay: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const jitter = (this.rng() - 0.5) * (halfSpread * 0.45);
      const angle = centerAngle + frac * halfSpread * 1.8 + jitter;
      const spd = speed * (0.65 + this.rng() * 0.65);
      const maxLife = 200 + this.rng() * 180;
      const initialSize = 0.08 + this.rng() * 0.09;
      this.particles.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: initialSize,
        initialSize,
        sizeDecay,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        ageMs: 0,
        shape,
      });
    }
  }

  private hasPopupOverlap(x: number, y: number): boolean {
    return this.popups.some(
      (other) =>
        Math.abs(other.x - x) < POPUP_OVERLAP_X && Math.abs(other.y - y) < POPUP_OVERLAP_Y,
    );
  }

  private popup(pos: Point, text: string, color: string, scale = 1, subtext?: string): void {
    const x = Math.max(2.3, Math.min(GRID_SIZE - 2.3, pos.x + 0.5));
    let y = Math.max(1.4, Math.min(POPUP_MAX_Y, pos.y + 0.3));

    for (let attempt = 0; attempt < 6 && this.hasPopupOverlap(x, y); attempt++) {
      const nextY = y - POPUP_NUDGE_Y;
      if (nextY >= POPUP_MIN_Y) {
        y = nextY;
      } else {
        break;
      }
    }

    if (this.hasPopupOverlap(x, y)) {
      let downY = Math.max(1.4, Math.min(POPUP_MAX_Y, pos.y + 0.3));
      for (let attempt = 0; attempt < 6 && this.hasPopupOverlap(x, downY); attempt++) {
        downY = Math.min(POPUP_MAX_Y, downY + POPUP_NUDGE_Y);
      }
      y = downY;
    }

    this.popups.push({
      x,
      y,
      vy: -1.65,
      text,
      subtext,
      color,
      scale,
      life: 860,
      maxLife: 860,
      ageMs: 0,
    });
  }
}
