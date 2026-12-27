import {
  COLOR_META,
  GRID_SIZE,
  RAINBOW_LIFETIME_MS,
  REGULAR_COLORS,
  type AppleColor,
  type ShapeKind,
} from '../game/constants';
import type { Apple, GameState } from '../game/types';
import type { AppleVisualToken, ThemeDefinition } from '../ui/themes';
import type { EffectsManager } from './effects';
import {
  computeSegmentPoses,
  directionToAngle,
  isCardinalAngle,
  shortestAngleDelta,
  snapNearCardinal,
  type SegmentPose,
} from './motion';

export interface BoardLayoutRefs {
  shellEl: HTMLElement;
  hudTopEl: HTMLElement;
  cabinetEl: HTMLElement;
  bezelTopEl: HTMLElement;
  hintEl: HTMLElement;
  boardStageEl: HTMLElement;
}

const QUADRANT_TICKS = [4, 8, 12] as const;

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

  switch (shape) {
    case 'diamond': {
      ctx.beginPath();
      ctx.moveTo(Math.round(cx), Math.round(cy - r * 1.05));
      ctx.lineTo(Math.round(cx + r * 0.95), Math.round(cy));
      ctx.lineTo(Math.round(cx), Math.round(cy + r * 1.05));
      ctx.lineTo(Math.round(cx - r * 0.95), Math.round(cy));
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'circle': {
      const u = Math.max(1, Math.round(r * 0.45));
      const x = Math.round(cx);
      const y = Math.round(cy);
      ctx.fillRect(x - u, y - u * 2, u * 2, u * 4);
      ctx.fillRect(x - u * 2, y - u, u * 4, u * 2);
      break;
    }
    case 'triangle': {
      ctx.beginPath();
      ctx.moveTo(Math.round(cx), Math.round(cy - r * 0.96));
      ctx.lineTo(Math.round(cx + r * 0.96), Math.round(cy + r * 0.84));
      ctx.lineTo(Math.round(cx - r * 0.96), Math.round(cy + r * 0.84));
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'square': {
      const s = Math.max(2, Math.round(r * 1.48));
      ctx.fillRect(Math.round(cx - s / 2), Math.round(cy - s / 2), s, s);
      break;
    }
    case 'star': {
      const arm = Math.max(2, Math.round(r * 1.15));
      const thick = Math.max(2, Math.round(r * 0.46));
      const core = Math.max(2, Math.round(r * 0.84));
      const x = Math.round(cx);
      const y = Math.round(cy);
      ctx.fillRect(x - Math.floor(thick / 2), y - arm, thick, arm * 2);
      ctx.fillRect(x - arm, y - Math.floor(thick / 2), arm * 2, thick);
      ctx.fillRect(x - Math.floor(core / 2), y - Math.floor(core / 2), core, core);
      break;
    }
  }

  ctx.restore();
}

export class BoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cssSize = 320;
  private dpr = 1;
  private visualHeadAngle: number | null = null;
  private lastRenderMs = 0;
  private lastElapsedMs = -1;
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

  public observe(measureEl: HTMLElement, layout?: BoardLayoutRefs): void {
    const syncSize = () => {
      let target = 0;

      if (layout) {
        const isLandscapeSplit = window.getComputedStyle(layout.cabinetEl).display === 'contents';
        if (isLandscapeSplit) {
          layout.cabinetEl.style.width = '';
          layout.shellEl.style.removeProperty('--cabinet-w');
          const stageRect = layout.boardStageEl.getBoundingClientRect();
          const raw = Math.floor(Math.min(stageRect.width - 4, stageRect.height - 4));
          target = Math.max(192, Math.floor(raw / GRID_SIZE) * GRID_SIZE);
        } else {
          const shellRect = layout.shellEl.getBoundingClientRect();
          const availW = shellRect.width - 4;
          const availH =
            shellRect.height -
            layout.hudTopEl.offsetHeight -
            layout.bezelTopEl.offsetHeight -
            layout.hintEl.offsetHeight -
            28;
          const snapped = Math.max(
            192,
            Math.floor(Math.min(availW, availH) / GRID_SIZE) * GRID_SIZE,
          );
          const cabinetW = snapped + 4;
          layout.cabinetEl.style.width = `${cabinetW}px`;
          layout.shellEl.style.setProperty('--cabinet-w', `${cabinetW}px`);
          target = snapped;
        }
      } else {
        const rect = measureEl.getBoundingClientRect();
        const raw = Math.floor(Math.min(rect.width, rect.height));
        target = Math.max(192, Math.floor(raw / GRID_SIZE) * GRID_SIZE);
      }

      target = Math.max(192, target);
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
    if (layout) {
      this.resizeObserver.observe(layout.shellEl);
      this.resizeObserver.observe(layout.boardStageEl);
    } else {
      this.resizeObserver.observe(measureEl);
    }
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
    theme: ThemeDefinition,
    nowMs: number,
  ): void {
    const ctx = this.ctx;
    const size = this.cssSize;
    const tile = size / GRID_SIZE;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    if (effects.shakeTimeMs > 0 && effects.shakeMagnitude > 0) {
      const ratio = effects.shakeTimeMs / 220;
      const amp = effects.shakeMagnitude * Math.min(1, ratio);
      const sx = Math.round((Math.random() * 2 - 1) * amp);
      const sy = Math.round((Math.random() * 2 - 1) * amp);
      ctx.translate(sx, sy);
    }

    this.drawBoard(ctx, size, tile, theme, state, nowMs);

    for (const apple of state.apples) {
      this.drawApple(ctx, apple, tile, theme, nowMs);
    }

    const dtMs = this.lastRenderMs > 0 ? Math.min(50, Math.max(0, nowMs - this.lastRenderMs)) : 16;
    this.lastRenderMs = nowMs;

    if (state.status === 'title' || state.elapsedMs < this.lastElapsedMs) {
      this.visualHeadAngle = directionToAngle(state.direction);
    }
    this.lastElapsedMs = state.elapsedMs;

    const interp =
      (state.status === 'playing' || state.status === 'paused') && state.hitstopMs <= 0
        ? Math.min(1, state.tickAccumulatorMs / Math.max(1, state.tickMs))
        : 1;
    this.drawSnake(ctx, state, tile, theme, interp, nowMs, dtMs);
    this.drawEffects(ctx, effects, tile, theme);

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
    theme: ThemeDefinition,
    state: GameState,
    nowMs: number,
  ): void {
    ctx.fillStyle = theme.board.bg;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = theme.board.alt;
    for (let y = 0; y < GRID_SIZE; y++) {
      const y0 = Math.floor(y * tile);
      const y1 = Math.floor((y + 1) * tile);
      for (let x = 0; x < GRID_SIZE; x++) {
        if ((x + y) % 2 === 1) {
          const x0 = Math.floor(x * tile);
          const x1 = Math.floor((x + 1) * tile);
          ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
      }
    }

    ctx.fillStyle = theme.board.gridTick;
    for (const gx of QUADRANT_TICKS) {
      const px = Math.round(gx * tile);
      for (const gy of QUADRANT_TICKS) {
        const py = Math.round(gy * tile);
        ctx.fillRect(px - 2, py, 5, 1);
        ctx.fillRect(px, py - 2, 1, 5);
      }
    }

    if (state.combo > 0) {
      const pulseOn = Math.floor(nowMs / 180) % 2 === 0;
      const borderColor = state.combo >= 2 ? theme.board.comboHot : theme.board.combo1;
      const borderW = state.combo >= 2 ? 3 : 2;
      ctx.save();
      ctx.fillStyle = borderColor;
      ctx.globalAlpha = pulseOn ? 0.95 : 0.45;
      ctx.fillRect(0, 0, size, borderW);
      ctx.fillRect(0, size - borderW, size, borderW);
      ctx.fillRect(0, 0, borderW, size);
      ctx.fillRect(size - borderW, 0, borderW, size);
      ctx.restore();
    }
  }

  private resolveAppleToken(color: AppleColor, theme: ThemeDefinition, nowMs: number, offset = 0): AppleVisualToken {
    if (color !== 'rainbow') {
      return theme.apples[color];
    }
    const idx = Math.floor(nowMs / 140 + offset) % REGULAR_COLORS.length;
    return theme.apples[REGULAR_COLORS[idx]];
  }

  private drawPixelGemBlock(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    px: number,
    outlineColor: string,
    token: AppleVisualToken,
  ): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rs = Math.round(size);

    ctx.fillStyle = outlineColor;
    ctx.fillRect(rx, ry, rs, rs);

    const innerX = rx + px;
    const innerY = ry + px;
    const innerS = Math.max(2, rs - px * 2);

    ctx.fillStyle = token.fill;
    ctx.fillRect(innerX, innerY, innerS, innerS);

    ctx.fillStyle = token.highlight;
    ctx.fillRect(innerX, innerY, innerS, px);
    ctx.fillRect(innerX, innerY, px, innerS);

    ctx.fillStyle = token.shadow;
    ctx.fillRect(innerX, innerY + innerS - px, innerS, px);
    ctx.fillRect(innerX + innerS - px, innerY + px, px, innerS - px);
  }

  private drawApple(
    ctx: CanvasRenderingContext2D,
    apple: Apple,
    tile: number,
    theme: ThemeDefinition,
    nowMs: number,
  ): void {
    const px = Math.max(1, Math.round(tile / 12));
    const cx = (apple.pos.x + 0.5) * tile;
    const cy = (apple.pos.y + 0.5) * tile;
    const meta = COLOR_META[apple.color];

    ctx.save();

    if (apple.color === 'rainbow') {
      const urgent = apple.remainingMs !== null && apple.remainingMs <= 3000;
      const visible = !urgent || Math.floor(nowMs / 120) % 2 === 0;
      if (visible) {
        const cycleToken = this.resolveAppleToken('rainbow', theme, nowMs);
        const stepAngle = (Math.floor(nowMs / 160) % 8) * (Math.PI / 4);
        const r = tile * 0.34;

        ctx.save();
        ctx.translate(Math.round(cx), Math.round(cy));
        ctx.rotate(stepAngle);
        drawColorblindShape(ctx, 'star', 0, 0, r * 1.05, theme.ui.shadow);
        drawColorblindShape(ctx, 'star', 0, 0, r * 0.88, theme.apples.rainbow.fill);
        drawColorblindShape(ctx, 'star', 0, 0, r * 0.48, cycleToken.fill);
        ctx.restore();
      }

      if (apple.remainingMs !== null) {
        const frac = Math.max(0, Math.min(1, apple.remainingMs / RAINBOW_LIFETIME_MS));
        const totalPips = 12;
        const activePips = Math.ceil(frac * totalPips);
        const ringR = tile * 0.44;
        const pipSize = Math.max(2, px);
        ctx.fillStyle = urgent ? theme.ui.danger : theme.ui.ink;

        for (let i = 0; i < activePips; i++) {
          const angle = -Math.PI / 2 + (Math.PI * 2 * i) / totalPips;
          const pxPos = Math.round(cx + Math.cos(angle) * ringR - pipSize / 2);
          const pyPos = Math.round(cy + Math.sin(angle) * ringR - pipSize / 2);
          ctx.fillRect(pxPos, pyPos, pipSize, pipSize);
        }
      }
    } else {
      const token = theme.apples[apple.color];
      const bob = Math.floor((nowMs + apple.id * 190) / 360) % 2 === 0 ? 0 : -px;
      const boxSize = Math.round(tile * 0.78);
      const bx = Math.round(cx - boxSize / 2);
      const by = Math.round(cy - boxSize / 2) + bob;

      this.drawPixelGemBlock(ctx, bx, by, boxSize, px, theme.ui.shadow, token);
      drawColorblindShape(ctx, meta.shape, cx, cy + bob, tile * 0.19, token.ink);
    }

    ctx.restore();
  }

  private drawOrientedJoint(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    fill: string,
    outline: string,
    px: number,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.5) return;

    const angle = snapNearCardinal(Math.atan2(dy, dx));
    const halfT = thickness / 2;
    const reach = dist * 0.5 + halfT;

    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(angle);
    ctx.fillStyle = outline;
    ctx.fillRect(
      Math.round(-halfT - px),
      Math.round(-halfT - px),
      Math.round(reach + halfT + px * 2),
      Math.round(thickness + px * 2),
    );
    ctx.fillStyle = fill;
    ctx.fillRect(
      Math.round(-halfT),
      Math.round(-halfT),
      Math.round(reach + halfT),
      Math.round(thickness),
    );
    ctx.restore();
  }

  private drawSegmentBlock(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    angle: number,
    size: number,
    px: number,
    outlineColor: string,
    token: AppleVisualToken,
  ): void {
    const snappedAngle = snapNearCardinal(angle);
    if (isCardinalAngle(snappedAngle)) {
      this.drawPixelGemBlock(
        ctx,
        Math.round(cx - size / 2),
        Math.round(cy - size / 2),
        size,
        px,
        outlineColor,
        token,
      );
      return;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(snappedAngle);
    this.drawPixelGemBlock(ctx, -size / 2, -size / 2, size, px, outlineColor, token);
    ctx.restore();
  }

  private drawPrimedBrackets(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    px: number,
    color: string,
  ): void {
    const arm = Math.max(px * 2, Math.round(size * 0.28));
    ctx.fillStyle = color;
    ctx.fillRect(x, y, arm, px);
    ctx.fillRect(x, y, px, arm);
    ctx.fillRect(x + size - arm, y, arm, px);
    ctx.fillRect(x + size - px, y, px, arm);
    ctx.fillRect(x, y + size - px, arm, px);
    ctx.fillRect(x, y + size - arm, px, arm);
    ctx.fillRect(x + size - arm, y + size - px, arm, px);
    ctx.fillRect(x + size - px, y + size - arm, px, arm);
  }

  private drawSnake(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    tile: number,
    theme: ThemeDefinition,
    interp: number,
    nowMs: number,
    dtMs: number,
  ): void {
    const poses = computeSegmentPoses(state, interp);
    if (poses.length === 0) return;

    const px = Math.max(1, Math.round(tile / 12));
    const frontPrimed =
      state.belly.length >= 2 &&
      (state.belly[0] === state.belly[1] ||
        state.belly[0] === 'rainbow' ||
        state.belly[1] === 'rainbow');
    const bracketOn = Math.floor(nowMs / 220) % 2 === 0;

    const segSize = Math.round(tile * 0.86);
    const jointThick = Math.round(segSize * 0.62);

    for (let i = poses.length - 1; i >= 1; i--) {
      const pos = poses[i];
      const nextPos = poses[i - 1];
      const cx = (pos.x + 0.5) * tile;
      const cy = (pos.y + 0.5) * tile;
      const ncx = (nextPos.x + 0.5) * tile;
      const ncy = (nextPos.y + 0.5) * tile;

      const bellyIndex = i - 1;
      const isBelly = bellyIndex < state.belly.length;
      const bx = Math.round(cx - segSize / 2);
      const by = Math.round(cy - segSize / 2);

      if (isBelly) {
        const colorKey: AppleColor = state.belly[bellyIndex];
        const meta = COLOR_META[colorKey];
        const token = this.resolveAppleToken(colorKey, theme, nowMs, i);

        this.drawOrientedJoint(ctx, cx, cy, ncx, ncy, jointThick, token.fill, theme.ui.shadow, px);
        this.drawSegmentBlock(ctx, cx, cy, pos.angle, segSize, px, theme.ui.shadow, token);
        drawColorblindShape(ctx, meta.shape, cx, cy, tile * 0.2, token.ink);

        if (frontPrimed && bellyIndex < 2 && bracketOn) {
          this.drawPrimedBrackets(ctx, bx - px, by - px, segSize + px * 2, px, theme.ui.ink);
        }
      } else {
        const goldSize = Math.round(tile * 0.82);
        const goldToken: AppleVisualToken = {
          fill: theme.board.goldMid,
          highlight: theme.board.goldLight,
          shadow: theme.board.goldDark,
          ink: theme.board.goldRivet,
        };

        this.drawOrientedJoint(
          ctx,
          cx,
          cy,
          ncx,
          ncy,
          Math.round(goldSize * 0.56),
          theme.board.goldMid,
          theme.ui.shadow,
          px,
        );
        this.drawSegmentBlock(ctx, cx, cy, pos.angle, goldSize, px, theme.ui.shadow, goldToken);
        drawColorblindShape(ctx, 'diamond', cx, cy, tile * 0.16, theme.board.goldRivet);
      }
    }

    this.drawHead(ctx, poses[0], state, tile, theme, nowMs, dtMs);
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    headPose: SegmentPose,
    state: GameState,
    tile: number,
    theme: ThemeDefinition,
    nowMs: number,
    dtMs: number,
  ): void {
    const px = Math.max(1, Math.round(tile / 12));
    const cx = (headPose.x + 0.5) * tile;
    const cy = (headPose.y + 0.5) * tile;
    const headSize = Math.round(tile * 0.92);
    const halfHead = headSize / 2;

    if (this.visualHeadAngle === null || state.status === 'title') {
      this.visualHeadAngle = headPose.angle;
    } else if (state.status === 'playing' && state.hitstopMs <= 0) {
      const delta = shortestAngleDelta(this.visualHeadAngle, headPose.angle);
      const blend = 1 - Math.exp(-dtMs / 26);
      this.visualHeadAngle =
        Math.abs(delta) < 0.01 ? headPose.angle : this.visualHeadAngle + delta * blend;
    }

    const renderAngle = snapNearCardinal(this.visualHeadAngle);
    const cardinal = isCardinalAngle(renderAngle);
    const txOrigin = cardinal ? Math.round(cx) : cx;
    const tyOrigin = cardinal ? Math.round(cy) : cy;

    const nearApple = state.apples.some(
      (a) =>
        Math.abs(a.pos.x - state.segments[0].x) + Math.abs(a.pos.y - state.segments[0].y) <= 2,
    );

    const collarColor = state.belly[0]
      ? this.resolveAppleToken(state.belly[0], theme, nowMs).fill
      : theme.board.headStroke;

    let eyeGlance = 0;
    if (state.status === 'playing' && state.inputQueue.length > 0) {
      const curAngle = directionToAngle(state.direction);
      const queuedAngle = directionToAngle(state.inputQueue[0]);
      eyeGlance = Math.sign(shortestAngleDelta(curAngle, queuedAngle)) * Math.max(1, px * 0.8);
    }

    ctx.save();
    ctx.translate(txOrigin, tyOrigin);
    ctx.rotate(renderAngle);

    if (nearApple && state.status === 'playing' && Math.floor(nowMs / 130) % 2 === 0) {
      ctx.fillStyle = theme.board.tongueColor;
      const stem = px * 2;
      const tip = px;
      const tx = Math.round(halfHead);
      const ty = Math.round(-px / 2);
      ctx.fillRect(tx, ty, stem, px);
      ctx.fillRect(tx + stem, ty - tip, tip, tip);
      ctx.fillRect(tx + stem, ty + px, tip, tip);
    }

    const ox = Math.round(-halfHead);
    const oy = Math.round(-halfHead);

    ctx.fillStyle = theme.ui.shadow;
    ctx.fillRect(ox, oy, headSize, headSize);

    ctx.fillStyle = collarColor;
    ctx.fillRect(ox + px, oy + px, headSize - px * 2, headSize - px * 2);

    ctx.fillStyle = theme.board.headFill;
    ctx.fillRect(ox + px * 2, oy + px * 2, headSize - px * 4, headSize - px * 4);

    const forward = tile * 0.16;
    const side = tile * 0.18;
    const e1x = Math.round(forward);
    const e1y = Math.round(-side + eyeGlance);
    const e2x = Math.round(forward);
    const e2y = Math.round(side + eyeGlance);

    ctx.fillStyle = theme.board.eyeColor;
    if (state.status === 'gameover') {
      const s = Math.max(1, px);
      for (const [ex, ey] of [
        [e1x, e1y],
        [e2x, e2y],
      ]) {
        ctx.fillRect(ex - s, ey - s, s, s);
        ctx.fillRect(ex + s, ey - s, s, s);
        ctx.fillRect(ex, ey, s, s);
        ctx.fillRect(ex - s, ey + s, s, s);
        ctx.fillRect(ex + s, ey + s, s, s);
      }
    } else {
      const eyeSize = Math.max(2, Math.round(tile * (nearApple ? 0.2 : 0.16)));
      const halfEye = Math.floor(eyeSize / 2);
      ctx.fillRect(e1x - halfEye, e1y - halfEye, eyeSize, eyeSize);
      ctx.fillRect(e2x - halfEye, e2y - halfEye, eyeSize, eyeSize);
    }

    ctx.restore();
  }

  private drawEffects(
    ctx: CanvasRenderingContext2D,
    effects: EffectsManager,
    tile: number,
    theme: ThemeDefinition,
  ): void {
    for (const s of effects.shockwaves) {
      const alpha = Math.max(0, s.life / s.maxLife);
      const half = Math.round(s.radius * tile);
      const x = Math.round(s.x * tile) - half;
      const y = Math.round(s.y * tile) - half;
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(2, Math.round(tile * 0.09));
      ctx.strokeRect(x, y, half * 2, half * 2);
      ctx.restore();
    }

    for (const p of effects.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      const px = p.x * tile;
      const py = p.y * tile;
      const r = p.size * tile;
      if (p.shape === 'square') {
        const s = Math.max(2, Math.round(r * 1.7));
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(px - s / 2), Math.round(py - s / 2), s, s);
      } else {
        drawColorblindShape(ctx, 'diamond', px, py, r * 1.1, p.color);
      }
      ctx.restore();
    }

    for (const t of effects.popups) {
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.45);
      const fontSize = Math.max(11, Math.round(tile * 0.44 * t.scale));
      const tx = Math.round(t.x * tile);
      const ty = Math.round(t.y * tile);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${fontSize}px "Silkscreen", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = theme.ui.shadow;
      ctx.fillText(t.text, tx + 2, ty + 2);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, tx, ty);

      if (t.subtext) {
        const subSize = Math.max(9, Math.round(tile * 0.3));
        const sy = Math.round(ty + fontSize * 0.95);
        ctx.font = `700 ${subSize}px "Silkscreen", monospace`;
        ctx.fillStyle = theme.ui.shadow;
        ctx.fillText(t.subtext, tx + 2, sy + 2);
        ctx.fillStyle = theme.ui.ink;
        ctx.fillText(t.subtext, tx, sy);
      }
      ctx.restore();
    }
  }
}
