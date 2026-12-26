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
}

export class SwipeRecognizer {
  private readonly moveThreshold: number;
  private readonly releaseThreshold: number;
  private readonly axisRatio: number;

  private phase: SwipePhase = 'idle';
  private startX = 0;
  private startY = 0;

  constructor(config?: SwipeConfig) {
    this.moveThreshold = config?.moveThreshold ?? SWIPE_MOVE_THRESHOLD_PX;
    this.releaseThreshold = config?.releaseThreshold ?? SWIPE_RELEASE_THRESHOLD_PX;
    this.axisRatio = config?.axisRatio ?? SWIPE_AXIS_RATIO;
  }

  public start(x: number, y: number): void {
    this.phase = 'tracking';
    this.startX = x;
    this.startY = y;
  }

  public move(x: number, y: number): SwipeFeedback | null {
    if (this.phase !== 'tracking') return null;
    const direction = this.resolveDirection(x, y, this.moveThreshold);
    if (!direction) return null;
    this.phase = 'committed';
    return { x, y, direction };
  }

  public end(x: number, y: number): SwipeFeedback | null {
    if (this.phase === 'tracking') {
      const direction = this.resolveDirection(x, y, this.releaseThreshold);
      this.phase = 'idle';
      return direction ? { x, y, direction } : null;
    }
    this.phase = 'idle';
    return null;
  }

  public cancel(): void {
    this.phase = 'idle';
  }

  public getPhase(): SwipePhase {
    return this.phase;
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
