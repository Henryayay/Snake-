import {
  DRAG_AXIS_RATIO,
  DRAG_CHAIN_THRESHOLD_PX,
  DRAG_FIRST_THRESHOLD_PX,
  DRAG_FLICK_THRESHOLD_PX,
  DRAG_FLICK_VELOCITY_PX_MS,
  DRAG_HEADING_FORGIVE_RATIO,
} from '../game/constants';
import type { Direction } from '../game/types';

export interface DragVisualState {
  active: boolean;
  anchorX: number;
  anchorY: number;
  currentX: number;
  currentY: number;
  lastDirection: Direction | null;
}

export interface DragMoveResult {
  direction: Direction | null;
  visual: DragVisualState;
}

export interface DragTrackerConfig {
  firstThreshold?: number;
  chainThreshold?: number;
  axisRatio?: number;
  flickThreshold?: number;
  flickVelocity?: number;
  headingForgiveRatio?: number;
}

const ORTHO_DRIFT_LIMIT_PX = 6;

export class DragSteeringTracker {
  private readonly firstThreshold: number;
  private readonly chainThreshold: number;
  private readonly axisRatio: number;
  private readonly flickThreshold: number;
  private readonly flickVelocity: number;
  private readonly headingForgiveRatio: number;

  private active = false;
  private anchorX = 0;
  private anchorY = 0;
  private anchorTimeMs = 0;
  private currentX = 0;
  private currentY = 0;
  private lastDirection: Direction | null = null;

  constructor(config?: DragTrackerConfig) {
    this.firstThreshold = config?.firstThreshold ?? DRAG_FIRST_THRESHOLD_PX;
    this.chainThreshold = config?.chainThreshold ?? DRAG_CHAIN_THRESHOLD_PX;
    this.axisRatio = config?.axisRatio ?? DRAG_AXIS_RATIO;
    this.flickThreshold = config?.flickThreshold ?? DRAG_FLICK_THRESHOLD_PX;
    this.flickVelocity = config?.flickVelocity ?? DRAG_FLICK_VELOCITY_PX_MS;
    this.headingForgiveRatio = config?.headingForgiveRatio ?? DRAG_HEADING_FORGIVE_RATIO;
  }

  public start(x: number, y: number, timeMs = 0): DragVisualState {
    this.active = true;
    this.anchorX = x;
    this.anchorY = y;
    this.anchorTimeMs = timeMs;
    this.currentX = x;
    this.currentY = y;
    this.lastDirection = null;
    return this.getState();
  }

  public move(
    x: number,
    y: number,
    timeMs?: number,
    heading?: Direction | null,
  ): DragMoveResult {
    if (!this.active) {
      return { direction: null, visual: this.getState() };
    }

    this.currentX = x;
    this.currentY = y;

    const dx = x - this.anchorX;
    const dy = y - this.anchorY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (this.lastDirection !== null) {
      const isHorizontal = this.lastDirection === 'LEFT' || this.lastDirection === 'RIGHT';
      const forwardDelta =
        this.lastDirection === 'RIGHT'
          ? dx
          : this.lastDirection === 'LEFT'
            ? -dx
            : this.lastDirection === 'DOWN'
              ? dy
              : -dy;
      const orthoAbs = isHorizontal ? absY : absX;

      if (forwardDelta > 0 && orthoAbs < this.chainThreshold) {
        if (isHorizontal) {
          this.anchorX = x;
          if (forwardDelta >= this.chainThreshold && orthoAbs < ORTHO_DRIFT_LIMIT_PX) {
            this.anchorY = y;
          }
        } else {
          this.anchorY = y;
          if (forwardDelta >= this.chainThreshold && orthoAbs < ORTHO_DRIFT_LIMIT_PX) {
            this.anchorX = x;
          }
        }
        if (timeMs !== undefined) {
          this.anchorTimeMs = timeMs;
        }
        return { direction: null, visual: this.getState() };
      }
    }

    const major = Math.max(absX, absY);
    const minor = Math.min(absX, absY);

    let threshold = this.lastDirection === null ? this.firstThreshold : this.chainThreshold;
    if (this.lastDirection === null && timeMs !== undefined) {
      const dtMs = Math.max(1, timeMs - this.anchorTimeMs);
      if (major / dtMs >= this.flickVelocity) {
        threshold = this.flickThreshold;
      }
    }

    let dir: Direction | null = null;
    if (heading === 'LEFT' || heading === 'RIGHT') {
      if (absY >= threshold && absY >= absX * this.headingForgiveRatio) {
        dir = dy > 0 ? 'DOWN' : 'UP';
      }
    } else if (heading === 'UP' || heading === 'DOWN') {
      if (absX >= threshold && absX >= absY * this.headingForgiveRatio) {
        dir = dx > 0 ? 'RIGHT' : 'LEFT';
      }
    }

    if (dir === null) {
      if (major < threshold || major < minor * this.axisRatio) {
        return { direction: null, visual: this.getState() };
      }
      dir = absX >= absY ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP';
    }

    if (dir === this.lastDirection) {
      if (dir === 'LEFT' || dir === 'RIGHT') {
        this.anchorX = x;
      } else {
        this.anchorY = y;
      }
      if (timeMs !== undefined) {
        this.anchorTimeMs = timeMs;
      }
      return { direction: null, visual: this.getState() };
    }

    this.anchorX = x;
    this.anchorY = y;
    if (timeMs !== undefined) {
      this.anchorTimeMs = timeMs;
    }
    this.lastDirection = dir;
    return { direction: dir, visual: this.getState() };
  }

  public end(): DragVisualState {
    this.active = false;
    this.lastDirection = null;
    return this.getState();
  }

  public getState(): DragVisualState {
    return {
      active: this.active,
      anchorX: this.anchorX,
      anchorY: this.anchorY,
      currentX: this.currentX,
      currentY: this.currentY,
      lastDirection: this.lastDirection,
    };
  }
}
