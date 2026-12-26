import {
  SWIPE_AXIS_RATIO,
  SWIPE_MOVE_THRESHOLD_PX,
  SWIPE_RELEASE_THRESHOLD_PX,
} from '../game/constants';
import type { Direction } from '../game/types';

export type SwipePhase = 'idle' | 'tracking' | 'committed';

export interface SwipeFeedback {
  x: number;
  y: number;
  direction: Direction;
}

export interface SwipeConfig {
  moveThreshold?: number;
  releaseThreshold?: number;
  axisRatio?: number;
  allowChain?: boolean;
  chainThreshold?: number;
}

export class SwipeRecognizer {
  private moveThreshold = SWIPE_MOVE_THRESHOLD_PX;
  private releaseThreshold = SWIPE_RELEASE_THRESHOLD_PX;
  private axisRatio = SWIPE_AXIS_RATIO;
  private allowChain = false;
  private chainThreshold = SWIPE_MOVE_THRESHOLD_PX;

  private phase: SwipePhase = 'idle';
  private startX = 0;
  private startY = 0;
  private hasCommitted = false;
  private lastDirection: Direction | null = null;

  constructor(config?: SwipeConfig) {
    this.setConfig(config ?? {});
  }

  public setConfig(config: SwipeConfig): void {
    this.moveThreshold = config.moveThreshold ?? SWIPE_MOVE_THRESHOLD_PX;
    this.releaseThreshold = config.releaseThreshold ?? SWIPE_RELEASE_THRESHOLD_PX;
    this.axisRatio = config.axisRatio ?? SWIPE_AXIS_RATIO;
    this.allowChain = config.allowChain ?? false;
    this.chainThreshold = config.chainThreshold ?? this.moveThreshold;
  }

  public start(x: number, y: number): void {
    this.phase = 'tracking';
    this.startX = x;
    this.startY = y;
    this.hasCommitted = false;
    this.lastDirection = null;
  }

  public move(x: number, y: number): SwipeFeedback | null {
    if (this.phase !== 'tracking') return null;

    if (this.hasCommitted) {
      if (!this.allowChain || this.lastDirection === null) return null;

      const ortho =
        this.lastDirection === 'LEFT' || this.lastDirection === 'RIGHT'
          ? Math.abs(y - this.startY)
          : Math.abs(x - this.startX);
      if (ortho < this.chainThreshold) {
        this.ratchetForward(x, y, this.lastDirection);
      }

      const direction = this.resolveDirection(x, y, this.chainThreshold);
      if (!direction) return null;
      if (direction === this.lastDirection) {
        this.ratchetForward(x, y, direction);
        return null;
      }

      this.startX = x;
      this.startY = y;
      this.lastDirection = direction;
      return { x, y, direction };
    }

    const direction = this.resolveDirection(x, y, this.moveThreshold);
    if (!direction) return null;
    this.hasCommitted = true;
    this.lastDirection = direction;
    this.startX = x;
    this.startY = y;
    if (!this.allowChain) {
      this.phase = 'committed';
    }
    return { x, y, direction };
  }

  public end(x: number, y: number): SwipeFeedback | null {
    let feedback: SwipeFeedback | null = null;
    if (this.phase === 'tracking' && !this.hasCommitted) {
      const direction = this.resolveDirection(x, y, this.releaseThreshold);
      if (direction) {
        feedback = { x, y, direction };
      }
    }
    this.phase = 'idle';
    this.hasCommitted = false;
    this.lastDirection = null;
    return feedback;
  }

  public cancel(): void {
    this.phase = 'idle';
    this.hasCommitted = false;
    this.lastDirection = null;
  }

  public getPhase(): SwipePhase {
    return this.phase;
  }

  private ratchetForward(x: number, y: number, dir: Direction): void {
    if (dir === 'RIGHT' && x > this.startX) this.startX = x;
    else if (dir === 'LEFT' && x < this.startX) this.startX = x;
    else if (dir === 'DOWN' && y > this.startY) this.startY = y;
    else if (dir === 'UP' && y < this.startY) this.startY = y;
  }

  private resolveDirection(x: number, y: number, threshold: number): Direction | null {
    const dx = x - this.startX;
    const dy = y - this.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const major = Math.max(absX, absY);
    const minor = Math.min(absX, absY);

    if (major < threshold || major < minor * this.axisRatio) {
      return null;
    }

    return absX >= absY ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP';
  }
}
