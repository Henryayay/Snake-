import {
  COLOR_META,
  GRID_SIZE,
  RAINBOW_LIFETIME_MS,
  type AppleColor,
  type ShapeKind,
} from '../game/constants';
import type { Apple, Direction, GameState, Point } from '../game/types';
import type { ThemePalette } from '../ui/storage';
import type { EffectsManager } from './effects';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawColorblindShape(
  ctx: CanvasRenderingContext2D,
  shape: ShapeKind,
  cx: number,
  cy: number,
  r: number,
  fill: string,
): void {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();

  switch (shape) {
    case 'diamond': {
      ctx.moveTo(cx, cy - r * 1.08);
      ctx.lineTo(cx + r * 0.96, cy);
      ctx.lineTo(cx, cy + r * 1.08);
      ctx.lineTo(cx - r * 0.96, cy);
      ctx.closePath();
      break;
    }
    case 'circle': {
      ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
      break;
    }
    case 'triangle': {
      ctx.moveTo(cx, cy - r * 1.0);
      ctx.lineTo(cx + r * 0.98, cy + r * 0.82);
      ctx.lineTo(cx - r * 0.98, cy + r * 0.82);
      ctx.closePath();
      break;
    }
    case 'square': {
      const s = r * 1.48;
      drawRoundedRect(ctx, cx - s / 2, cy - s / 2, s, s, r * 0.22);
      break;
    }
    case 'star': {
      const spikes = 5;
      const outerR = r * 1.12;
      const innerR = r * 0.5;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? outerR : innerR;
        const angle = (Math.PI * i) / spikes - Math.PI / 2;
        const px = cx + Math.cos(angle) * rad;
        const py = cy + Math.sin(angle) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
  }

  ctx.fill();
  ctx.restore();
}

export class BoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cssSize = 320;
  private dpr = 1;
  private resizeObserver: ResizeObserver | null = null;
  private resizeHandler: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
  }

  public observe(container: HTMLElement): void {
    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const target = Math.max(180, Math.floor(Math.min(rect.width, rect.height)));
      if (target <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const frame = this.canvas.parentElement;
      if (frame) {
        frame.style.width = `${target}px`;
        frame.style.height = `${target}px`;
      }
      if (target === this.cssSize && dpr === this.dpr) return;

      this.cssSize = target;
      this.dpr = dpr;

      this.canvas.style.width = `${target}px`;
      this.canvas.style.height = `${target}px`;
      this.canvas.width = Math.round(target * dpr);
      this.canvas.height = Math.round(target * dpr);
    };

    this.resizeHandler = syncSize;
    syncSize();
    this.resizeObserver = new ResizeObserver(() => syncSize());
    this.resizeObserver.observe(container);
    window.addEventListener('resize', syncSize);
  }

  public syncNow(): void {
    this.resizeHandler?.();
  }

  public destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }
  }

  public render(
    state: GameState,
    effects: EffectsManager,
    theme: ThemePalette,
    nowMs: number,
  ): void {
    const ctx = this.ctx;
    const size = this.cssSize;
    const tile = size / GRID_SIZE;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Subtle screen shake
    if (effects.shakeTimeMs > 0 && effects.shakeMagnitude > 0) {
      const ratio = effects.shakeTimeMs / 220;
      const amp = effects.shakeMagnitude * Math.min(1, ratio);
      const sx = (Math.random() * 2 - 1) * amp;
      const sy = (Math.random() * 2 - 1) * amp;
      ctx.translate(sx, sy);
    }

    // 1. Background checkerboard + grid
    this.drawBoard(ctx, size, tile, theme, state, nowMs);

    // 2. Apples
    for (const apple of state.apples) {
      this.drawApple(ctx, apple, tile, nowMs);
    }

    // 3. Snake (interpolated for silky 60-120fps movement)
    const interp =
      state.status === 'playing' && state.hitstopMs <= 0
        ? Math.min(1, state.tickAccumulatorMs / Math.max(1, state.tickMs))
        : 1;
    this.drawSnake(ctx, state, tile, theme, interp, nowMs);

    // 4. Shockwaves & Particles
    this.drawEffects(ctx, effects, tile);

    // 5. Impact flash
    if (effects.flashAlpha > 0) {
      ctx.fillStyle = effects.flashColor;
      ctx.globalAlpha = effects.flashAlpha;
      ctx.fillRect(0, 0, size, size);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private drawBoard(
    ctx: CanvasRenderingContext2D,
    size: number,
    tile: number,
    theme: ThemePalette,
    state: GameState,
    nowMs: number,
  ): void {
    ctx.fillStyle = theme.boardBg;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = theme.boardAlt;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if ((x + y) % 2 === 1) {
          ctx.fillRect(x * tile, y * tile, tile, tile);
        }
      }
    }

    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < GRID_SIZE; i++) {
      const pos = Math.round(i * tile) + 0.5;
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
    }
    ctx.stroke();

    // Combo aura rim when a Combo Streak is active
    if (state.combo > 0 && state.comboTimerMs > 0) {
      const pulse = 0.55 + 0.45 * Math.sin(nowMs * 0.01);
      const borderColor = state.combo >= 2 ? `rgba(255, 213, 79, ${0.28 + pulse * 0.25})` : `rgba(0, 229, 255, ${0.18 + pulse * 0.18})`;
      ctx.save();
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = state.combo >= 2 ? 4 : 2.5;
      ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
      ctx.restore();
    }
  }

  private drawApple(
    ctx: CanvasRenderingContext2D,
    apple: Apple,
    tile: number,
    nowMs: number,
  ): void {
    const cx = (apple.pos.x + 0.5) * tile;
    const cy = (apple.pos.y + 0.5) * tile;
    const pulse = 1 + 0.065 * Math.sin(nowMs * 0.007 + apple.id);
    const radius = tile * 0.37 * pulse;
    const meta = COLOR_META[apple.color];

    ctx.save();

    if (apple.color === 'rainbow') {
      const hue = (nowMs * 0.18) % 360;
      const rainbowGlow = `hsla(${hue}, 100%, 68%, 0.85)`;
      const urgent = apple.remainingMs !== null && apple.remainingMs <= 3000;
      const blink = urgent ? 0.72 + 0.28 * Math.sin(nowMs * 0.025) : 1;

      ctx.globalAlpha = blink;
      ctx.shadowColor = rainbowGlow;
      ctx.shadowBlur = tile * 0.55;

      // Prismatic halo ring
      ctx.beginPath();
      ctx.arc(cx, cy, tile * 0.43 * pulse, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${hue}, 95%, 60%, 0.22)`;
      ctx.fill();

      // White star emblem
      drawColorblindShape(ctx, 'star', cx, cy, radius * 1.15, '#ffffff');
      drawColorblindShape(ctx, 'star', cx, cy, radius * 0.52, `hsl(${(hue + 180) % 360}, 100%, 65%)`);

      // 12-second circular countdown ring around Rainbow apple
      if (apple.remainingMs !== null) {
        const frac = Math.max(0, Math.min(1, apple.remainingMs / RAINBOW_LIFETIME_MS));
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(
          cx,
          cy,
          tile * 0.45,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * frac,
        );
        ctx.strokeStyle = urgent ? '#ff3b5c' : '#ffffff';
        ctx.lineWidth = Math.max(2, tile * 0.09);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    } else {
      // Regular apple: glowing orb + distinct colorblind shape inside
      ctx.shadowColor = meta.glow;
      ctx.shadowBlur = tile * 0.42;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = meta.hex;
      ctx.fill();

      // Crisp inner highlight rim
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1.2, tile * 0.06);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.stroke();

      // Distinct colorblind emblem
      drawColorblindShape(ctx, meta.shape, cx, cy, radius * 0.56, meta.ink);
    }

    ctx.restore();
  }

  private getInterpolatedPositions(state: GameState, interp: number): Point[] {
    const out: Point[] = [];
    const cur = state.segments;
    const prev = state.prevSegments;

    for (let i = 0; i < cur.length; i++) {
      const c = cur[i];
      const p = prev[Math.min(i, prev.length - 1)] ?? c;
      const manhattan = Math.abs(c.x - p.x) + Math.abs(c.y - p.y);
      if (manhattan > 1) {
        out.push({ x: c.x, y: c.y });
      } else {
        out.push({
          x: p.x + (c.x - p.x) * interp,
          y: p.y + (c.y - p.y) * interp,
        });
      }
    }
    return out;
  }

  private drawSnake(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    tile: number,
    theme: ThemePalette,
    interp: number,
    nowMs: number,
  ): void {
    const positions = this.getInterpolatedPositions(state, interp);
    if (positions.length === 0) return;

    // Check if front 2 belly segments are primed (1 apple away from Match-3!)
    const frontPrimed =
      state.belly.length >= 2 &&
      (state.belly[0] === state.belly[1] ||
        state.belly[0] === 'rainbow' ||
        state.belly[1] === 'rainbow');

    // Draw from tail to head so head overlaps cleanly
    for (let i = positions.length - 1; i >= 1; i--) {
      const pos = positions[i];
      const nextPos = positions[i - 1];
      const cx = (pos.x + 0.5) * tile;
      const cy = (pos.y + 0.5) * tile;
      const ncx = (nextPos.x + 0.5) * tile;
      const ncy = (nextPos.y + 0.5) * tile;

      const bellyIndex = i - 1;
      const isBelly = bellyIndex < state.belly.length;
      const segSize = tile * 0.84;
      const half = segSize / 2;
      const corner = tile * 0.24;

      if (isBelly) {
        const colorKey: AppleColor = state.belly[bellyIndex];
        const meta = COLOR_META[colorKey];
        const hue = (nowMs * 0.22 + i * 25) % 360;
        const fill = colorKey === 'rainbow' ? `hsl(${hue}, 95%, 72%)` : meta.hex;

        // Connector bridge to previous segment so turns look seamless
        ctx.save();
        ctx.strokeStyle = fill;
        ctx.lineWidth = segSize * 0.72;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo((cx + ncx) / 2, (cy + ncy) / 2);
        ctx.stroke();

        // Main rounded belly block
        drawRoundedRect(ctx, cx - half, cy - half, segSize, segSize, corner);
        ctx.fillStyle = fill;
        ctx.fill();

        // Subtle primed shimmer on front 2 matching segments
        if (frontPrimed && bellyIndex < 2) {
          const glowAlpha = 0.45 + 0.45 * Math.sin(nowMs * 0.012);
          ctx.lineWidth = Math.max(1.8, tile * 0.08);
          ctx.strokeStyle = `rgba(255, 255, 255, ${glowAlpha})`;
          ctx.stroke();
        } else {
          ctx.lineWidth = Math.max(1, tile * 0.045);
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.26)';
          ctx.stroke();
        }

        // Colorblind shape emblem right on each belly segment!
        drawColorblindShape(ctx, meta.shape, cx, cy, tile * 0.21, meta.ink);
        ctx.restore();
      } else {
        // Permanent Armored Gold Tail scale
        ctx.save();
        const grad = ctx.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
        grad.addColorStop(0, '#fff3b0');
        grad.addColorStop(0.45, '#ffc107');
        grad.addColorStop(1, '#d97706');

        ctx.strokeStyle = '#e6a100';
        ctx.lineWidth = segSize * 0.64;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo((cx + ncx) / 2, (cy + ncy) / 2);
        ctx.stroke();

        const goldSize = tile * 0.8;
        const gHalf = goldSize / 2;
        drawRoundedRect(ctx, cx - gHalf, cy - gHalf, goldSize, goldSize, tile * 0.2);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.lineWidth = Math.max(1.4, tile * 0.06);
        ctx.strokeStyle = 'rgba(255, 248, 220, 0.72)';
        ctx.stroke();

        // Metallic armor diamond rivet
        drawColorblindShape(ctx, 'diamond', cx, cy, tile * 0.16, 'rgba(120, 53, 15, 0.55)');
        ctx.restore();
      }
    }

    // Draw Snake Head
    this.drawHead(ctx, positions[0], state.direction, state, tile, theme);
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    headPos: Point,
    dir: Direction,
    state: GameState,
    tile: number,
    theme: ThemePalette,
  ): void {
    const cx = (headPos.x + 0.5) * tile;
    const cy = (headPos.y + 0.5) * tile;
    const headSize = tile * 0.92;
    const half = headSize / 2;

    // Check if an apple is within 2 tiles for excited eyes!
    const nearApple = state.apples.some(
      (a) => Math.abs(a.pos.x - state.segments[0].x) + Math.abs(a.pos.y - state.segments[0].y) <= 2,
    );

    ctx.save();
    ctx.shadowColor = theme.borderGlow;
    ctx.shadowBlur = tile * 0.32;

    drawRoundedRect(ctx, cx - half, cy - half, headSize, headSize, tile * 0.3);
    ctx.fillStyle = theme.headFill;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.8, tile * 0.08);
    ctx.strokeStyle = state.belly[0] ? COLOR_META[state.belly[0]].hex : theme.headStroke;
    ctx.stroke();

    // Directional eyes
    const forward = tile * 0.17;
    const side = tile * 0.19;
    let e1x = cx;
    let e1y = cy;
    let e2x = cx;
    let e2y = cy;

    if (dir === 'RIGHT') {
      e1x = cx + forward;
      e1y = cy - side;
      e2x = cx + forward;
      e2y = cy + side;
    } else if (dir === 'LEFT') {
      e1x = cx - forward;
      e1y = cy - side;
      e2x = cx - forward;
      e2y = cy + side;
    } else if (dir === 'UP') {
      e1x = cx - side;
      e1y = cy - forward;
      e2x = cx + side;
      e2y = cy - forward;
    } else {
      e1x = cx - side;
      e1y = cy + forward;
      e2x = cx + side;
      e2y = cy + forward;
    }

    const eyeR = tile * (nearApple ? 0.115 : 0.095);
    if (state.status === 'gameover') {
      ctx.strokeStyle = theme.eyeColor;
      ctx.lineWidth = Math.max(1.8, tile * 0.07);
      ctx.lineCap = 'round';
      for (const [ex, ey] of [
        [e1x, e1y],
        [e2x, e2y],
      ]) {
        const d = tile * 0.085;
        ctx.beginPath();
        ctx.moveTo(ex - d, ey - d);
        ctx.lineTo(ex + d, ey + d);
        ctx.moveTo(ex + d, ey - d);
        ctx.lineTo(ex - d, ey + d);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = theme.eyeColor;
      ctx.beginPath();
      ctx.arc(e1x, e1y, eyeR, 0, Math.PI * 2);
      ctx.arc(e2x, e2y, eyeR, 0, Math.PI * 2);
      ctx.fill();

      // Tiny specular eye glint
      ctx.fillStyle = '#ffffff';
      const glintR = eyeR * 0.36;
      ctx.beginPath();
      ctx.arc(e1x - eyeR * 0.25, e1y - eyeR * 0.25, glintR, 0, Math.PI * 2);
      ctx.arc(e2x - eyeR * 0.25, e2y - eyeR * 0.25, glintR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D, effects: EffectsManager, tile: number): void {
    // Shockwaves
    for (const s of effects.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(2, tile * 0.1 * alpha);
      ctx.beginPath();
      ctx.arc(s.x * tile, s.y * tile, s.radius * tile, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of effects.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      const px = p.x * tile;
      const py = p.y * tile;
      const r = p.size * tile;
      if (p.shape === 'circle') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        drawColorblindShape(ctx, p.shape, px, py, r, p.color);
      }
      ctx.restore();
    }

    // Floating score popups
    for (const t of effects.popups) {
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.45);
      const fontSize = Math.max(12, Math.round(tile * 0.52 * t.scale));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, fontSize * 0.22);
      ctx.strokeStyle = 'rgba(7, 10, 18, 0.9)';
      ctx.strokeText(t.text, t.x * tile, t.y * tile);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x * tile, t.y * tile);

      if (t.subtext) {
        const subSize = Math.max(10, Math.round(tile * 0.34));
        ctx.font = `800 ${subSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.lineWidth = Math.max(2.5, subSize * 0.22);
        ctx.strokeText(t.subtext, t.x * tile, t.y * tile + fontSize * 0.85);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(t.subtext, t.x * tile, t.y * tile + fontSize * 0.85);
      }
      ctx.restore();
    }
  }
}
