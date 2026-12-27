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
import type { FeelController, SegmentTransform } from './feel';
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
    feel: FeelController,
    effects: EffectsManager,
    theme: ThemeDefinition,
    nowMs: number,
  ): void {
    const ctx = this.ctx;
    const size = this.cssSize;
    const tile = size / GRID_SIZE;

    const dtMs = this.lastRenderMs > 0 ? Math.min(50, Math.max(0, nowMs - this.lastRenderMs)) : 16;
    this.lastRenderMs = nowMs;

    if (state.status === 'title' || state.elapsedMs < this.lastElapsedMs) {
      this.visualHeadAngle = directionToAngle(state.direction);
    }
    this.lastElapsedMs = state.elapsedMs;

    const animMs = state.status === 'title' ? nowMs : state.elapsedMs;
    const interp =
      (state.status === 'playing' || state.status === 'paused') && state.hitstopMs <= 0
        ? Math.min(1, state.tickAccumulatorMs / Math.max(1, state.tickMs))
        : 1;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.fillStyle = theme.board.bg;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    const cam = feel.getCameraTransform();
    if (cam.zoom !== 1) {
      ctx.translate(size / 2, size / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-size / 2, -size / 2);
    }
    if (cam.offsetX !== 0 || cam.offsetY !== 0) {
      ctx.translate(Math.round(cam.offsetX), Math.round(cam.offsetY));
    }

    this.drawBoard(ctx, size, tile, theme, state, feel, interp, animMs);

    for (const apple of state.apples) {
      this.drawApple(ctx, apple, state, feel, tile, theme, animMs);
    }

    this.drawSnake(ctx, state, feel, tile, theme, interp, animMs, dtMs);
    this.drawEffects(ctx, effects, tile, theme);
    ctx.restore();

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
    feel: FeelController,
    interp: number,
    animMs: number,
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
      const pulseOn = Math.floor(animMs / 180) % 2 === 0;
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

    const danger = feel.getDangerEdge(state, interp);
    if (danger) {
      ctx.save();
      ctx.fillStyle = theme.ui.danger;
      ctx.globalAlpha = 0.25 + 0.65 * danger.intensity;
      const strip = 2;
      switch (danger.edge) {
        case 'UP':
          ctx.fillRect(0, 0, size, strip);
          break;
        case 'DOWN':
          ctx.fillRect(0, size - strip, size, strip);
          break;
        case 'LEFT':
          ctx.fillRect(0, 0, strip, size);
          break;
        case 'RIGHT':
          ctx.fillRect(size - strip, 0, strip, size);
          break;
      }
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
    state: GameState,
    feel: FeelController,
    tile: number,
    theme: ThemeDefinition,
    animMs: number,
  ): void {
    const px = Math.max(1, Math.round(tile / 12));
    const cx = (apple.pos.x + 0.5) * tile;
    const cy = (apple.pos.y + 0.5) * tile;
    const meta = COLOR_META[apple.color];
    const tf = feel.getAppleTransform(apple, state, animMs);
    const hasTransform =
      tf.scaleX !== 1 || tf.scaleY !== 1 || tf.jitterX !== 0 || tf.jitterY !== 0;

    ctx.save();

    if (apple.color === 'rainbow') {
      const urgent = apple.remainingMs !== null && apple.remainingMs <= 3000;
      const visible = !urgent || Math.floor(animMs / 120) % 2 === 0;
      if (visible) {
        const cycleToken = this.resolveAppleToken('rainbow', theme, animMs);
        const stepAngle = (Math.floor(animMs / 160) % 8) * (Math.PI / 4);
        const r = tile * 0.34;

        ctx.save();
        if (hasTransform) {
          ctx.translate(cx + tf.jitterX * tile, cy + tf.jitterY * tile);
          ctx.scale(tf.scaleX, tf.scaleY);
        } else {
          ctx.translate(Math.round(cx), Math.round(cy));
        }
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
      const bob = Math.floor((animMs + apple.id * 190) / 360) % 2 === 0 ? 0 : -px;
      const boxSize = Math.round(tile * 0.78);
      const bx = Math.round(cx - boxSize / 2);
      const by = Math.round(cy - boxSize / 2) + bob;

      if (hasTransform) {
        ctx.translate(cx + tf.jitterX * tile, cy + tf.jitterY * tile);
        ctx.scale(tf.scaleX, tf.scaleY);
        ctx.translate(-cx, -cy);
      }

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
    tf: SegmentTransform,
    primedColor: string | null,
  ): void {
    const snappedAngle = snapNearCardinal(angle);
    const hasFlash = tf.flashAlpha > 0 && tf.flashColor !== null;
    const rs = Math.round(size);

    if (isCardinalAngle(snappedAngle)) {
      const isHorizontal = Math.abs(Math.cos(snappedAngle)) > 0.5;
      const sx = isHorizontal ? tf.scaleX : tf.scaleY;
      const sy = isHorizontal ? tf.scaleY : tf.scaleX;

      if (sx === 1 && sy === 1) {
        const rx = Math.round(cx - size / 2);
        const ry = Math.round(cy - size / 2);
        this.drawPixelGemBlock(ctx, rx, ry, rs, px, outlineColor, token);
        if (hasFlash) {
          ctx.save();
          ctx.fillStyle = tf.flashColor!;
          ctx.globalAlpha = tf.flashAlpha;
          ctx.fillRect(rx, ry, rs, rs);
          ctx.restore();
        }
        if (primedColor) {
          this.drawPrimedBrackets(ctx, rx - px, ry - px, rs + px * 2, px, primedColor);
        }
        return;
      }

      const half = Math.round(-size / 2);
      ctx.save();
      ctx.translate(Math.round(cx), Math.round(cy));
      ctx.scale(sx, sy);
      this.drawPixelGemBlock(ctx, half, half, rs, px, outlineColor, token);
      if (hasFlash) {
        ctx.fillStyle = tf.flashColor!;
        ctx.globalAlpha = tf.flashAlpha;
        ctx.fillRect(half, half, rs, rs);
        ctx.globalAlpha = 1;
      }
      if (primedColor) {
        this.drawPrimedBrackets(ctx, half - px, half - px, rs + px * 2, px, primedColor);
      }
      ctx.restore();
      return;
    }

    const half = Math.round(-size / 2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(snappedAngle);
    if (tf.scaleX !== 1 || tf.scaleY !== 1) {
      ctx.scale(tf.scaleX, tf.scaleY);
    }
    this.drawPixelGemBlock(ctx, half, half, rs, px, outlineColor, token);
    if (hasFlash) {
      ctx.fillStyle = tf.flashColor!;
      ctx.globalAlpha = tf.flashAlpha;
      ctx.fillRect(half, half, rs, rs);
      ctx.globalAlpha = 1;
    }
    if (primedColor) {
      this.drawPrimedBrackets(ctx, half - px, half - px, rs + px * 2, px, primedColor);
    }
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
    feel: FeelController,
    tile: number,
    theme: ThemeDefinition,
    interp: number,
    animMs: number,
    dtMs: number,
  ): void {
    const poses = computeSegmentPoses(state, interp);
    if (poses.length === 0) return;

    const transforms: SegmentTransform[] = new Array(poses.length);
    for (let i = 0; i < poses.length; i++) {
      transforms[i] = feel.getSegmentTransform(i, state, interp, theme);
    }

    const px = Math.max(1, Math.round(tile / 12));
    const frontPrimed =
      state.belly.length >= 2 &&
      (state.belly[0] === state.belly[1] ||
        state.belly[0] === 'rainbow' ||
        state.belly[1] === 'rainbow');
    const bracketOn = Math.floor(animMs / 220) % 2 === 0;

    const segSize = Math.round(tile * 0.86);
    const jointThick = Math.round(segSize * 0.62);

    for (let i = poses.length - 1; i >= 1; i--) {
      const pos = poses[i];
      const nextPos = poses[i - 1];
      const tf = transforms[i];
      const nextTf = transforms[i - 1];
      const scx = (pos.x + 0.5 + tf.offsetX) * tile;
      const scy = (pos.y + 0.5 + tf.offsetY) * tile;
      const sncx = (nextPos.x + 0.5 + nextTf.offsetX) * tile;
      const sncy = (nextPos.y + 0.5 + nextTf.offsetY) * tile;
      const shapeScale = (tf.scaleX + tf.scaleY) * 0.5;

      const bellyIndex = i - 1;
      const isBelly = bellyIndex < state.belly.length;

      if (isBelly) {
        const colorKey: AppleColor = state.belly[bellyIndex];
        const meta = COLOR_META[colorKey];
        const token = this.resolveAppleToken(colorKey, theme, animMs, i);
        const primedColor = frontPrimed && bellyIndex < 2 && bracketOn ? theme.ui.ink : null;

        this.drawOrientedJoint(ctx, scx, scy, sncx, sncy, jointThick, token.fill, theme.ui.shadow, px);
        this.drawSegmentBlock(
          ctx,
          scx,
          scy,
          pos.angle,
          segSize,
          px,
          theme.ui.shadow,
          token,
          tf,
          primedColor,
        );
        drawColorblindShape(ctx, meta.shape, scx, scy, tile * 0.2 * shapeScale, token.ink);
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
          scx,
          scy,
          sncx,
          sncy,
          Math.round(goldSize * 0.56),
          theme.board.goldMid,
          theme.ui.shadow,
          px,
        );
        this.drawSegmentBlock(
          ctx,
          scx,
          scy,
          pos.angle,
          goldSize,
          px,
          theme.ui.shadow,
          goldToken,
          tf,
          null,
        );
        drawColorblindShape(ctx, 'diamond', scx, scy, tile * 0.16 * shapeScale, theme.board.goldRivet);
      }
    }

    const ghosts = feel.getHitstopGhosts(state);
    if (ghosts.length > 0) {
      const half = Math.round(-segSize / 2);
      for (let i = 0; i < ghosts.length; i++) {
        const g = ghosts[i];
        const gcx = (g.pos.x + 0.5 + g.jitterX) * tile;
        const gcy = (g.pos.y + 0.5 + g.jitterY) * tile;
        const meta = COLOR_META[g.color];
        const token = this.resolveAppleToken(g.color, theme, animMs, i);

        ctx.save();
        ctx.translate(gcx, gcy);
        ctx.scale(g.scale, g.scale);
        this.drawPixelGemBlock(ctx, half, half, segSize, px, theme.ui.shadow, token);
        drawColorblindShape(ctx, meta.shape, 0, 0, tile * 0.2, token.ink);
        if (g.flashAlpha > 0) {
          ctx.fillStyle = theme.ui.ink;
          ctx.globalAlpha = g.flashAlpha;
          ctx.fillRect(half, half, segSize, segSize);
        }
        ctx.restore();
      }
    }

    this.drawHead(ctx, poses[0], transforms[0], state, tile, theme, animMs, dtMs);
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    headPose: SegmentPose,
    tf: SegmentTransform,
    state: GameState,
    tile: number,
    theme: ThemeDefinition,
    animMs: number,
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
      ? this.resolveAppleToken(state.belly[0], theme, animMs).fill
      : theme.board.headStroke;

    let eyeGlance = 0;
    if (state.status === 'playing' && state.inputQueue.length > 0) {
      const curAngle = directionToAngle(state.direction);
      const queuedAngle = directionToAngle(state.inputQueue[0]);
      eyeGlance = Math.sign(shortestAngleDelta(curAngle, queuedAngle)) * Math.max(1, px * 0.8);
    }

    ctx.save();
    ctx.translate(txOrigin + tf.offsetX * tile, tyOrigin + tf.offsetY * tile);
    ctx.rotate(renderAngle);
    if (tf.scaleX !== 1 || tf.scaleY !== 1) {
      ctx.scale(tf.scaleX, tf.scaleY);
    }

    if (nearApple && state.status === 'playing' && Math.floor(animMs / 130) % 2 === 0) {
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

    if (tf.flashAlpha > 0 && tf.flashColor) {
      ctx.fillStyle = tf.flashColor;
      ctx.globalAlpha = tf.flashAlpha;
      ctx.fillRect(ox, oy, headSize, headSize);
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
      const fontSize = Math.max(11, Math.round(tile * 0.44 * effects.getPopupScale(t)));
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
