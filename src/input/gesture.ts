import {
  SWIPE_AXIS_RATIO,
  SWIPE_DRAG_AXIS_RATIO,
  SWIPE_DRAG_THRESHOLD_PX,
  SWIPE_GRACE_MS,
  SWIPE_MOVE_THRESHOLD_PX,
  SWIPE_RELEASE_THRESHOLD_PX,
} from '../game/constants';
import type { Direction } from '../game/types';

export type SwipePhase = 'idle' | 'swipe' | 'post_swipe' | 'drag' | 'locked';

export interface SwipeFeedback {
  x: number;
  y: number;
  direction: Direction;
}

export interface DragAnchorState {
  active: boolean;
  x: number;
  y: number;
  direction: Direction | null;
}

export interface GestureStepResult {
  feedback: SwipeFeedback | null;
  dragAnchor: DragAnchorState;
}

export interface SwipeConfig {
  moveThreshold?: number;
  releaseThreshold?: number;
  axisRatio?: number;
  graceMs?: number;
  dragThreshold?: number;
  dragAxisRatio?: number;
}

export class SwipeRecognizer {
  private moveThreshold = SWIPE_MOVE_THRESHOLD_PX;
  private releaseThreshold = SWIPE_RELEASE_THRESHOLD_PX;
  private axisRatio = SWIPE_AXIS_RATIO;
  private graceMs = SWIPE_GRACE_MS;
  private dragThreshold = SWIPE_DRAG_THRESHOLD_PX;
  private dragAxisRatio = SWIPE_DRAG_AXIS_RATIO;

  private phase: SwipePhase = 'idle';
  private anchorX = 0;
  private anchorY = 0;
  private prevX = 0;
  private prevY = 0;
  private commitTimeMs = 0;
  private lastDirection: Direction | null = null;

  constructor(config?: SwipeConfig) {
    this.setConfig(config ?? {});
  }

  public setConfig(config: SwipeConfig): void {
    this.moveThreshold = config.moveThreshold ?? SWIPE_MOVE_THRESHOLD_PX;
    this.releaseThreshold = config.releaseThreshold ?? SWIPE_RELEASE_THRESHOLD_PX;
    this.axisRatio = config.axisRatio ?? SWIPE_AXIS_RATIO;
    this.graceMs = config.graceMs ?? SWIPE_GRACE_MS;
    this.dragThreshold = config.dragThreshold ?? SWIPE_DRAG_THRESHOLD_PX;
    this.dragAxisRatio = config.dragAxisRatio ?? SWIPE_DRAG_AXIS_RATIO;
  }

  public getGraceMs(): number {
    return this.graceMs;
  }

  public start(x: number, y: number): GestureStepResult {
    this.phase = 'swipe';
    this.anchorX = x;
    this.anchorY = y;
    this.prevX = x;
    this.prevY = y;
    this.commitTimeMs = 0;
    this.lastDirection = null;
    return { feedback: null, dragAnchor: this.getDragAnchor() };
  }

  public move(x: number, y: number, timeMs = 0): GestureStepResult {
    if (this.phase === 'idle' || this.phase === 'locked') {
      return { feedback: null, dragAnchor: this.getDragAnchor() };
    }

    const stepForward =
      this.lastDirection !== null && this.isStepForward(x, y, this.lastDirection);
    this.prevX = x;
    this.prevY = y;

    if (this.phase === 'swipe') {
      const direction = this.resolveDirection(x, y, this.moveThreshold, this.axisRatio);
      if (!direction) {
        return { feedback: null, dragAnchor: this.getDragAnchor() };
      }
      this.phase = 'post_swipe';
      this.commitTimeMs = timeMs;
      this.anchorX = x;
      this.anchorY = y;
      this.lastDirection = direction;
      return {
        feedback: { x, y, direction },
        dragAnchor: this.getDragAnchor(),
      };
    }

    if (this.phase === 'post_swipe') {
      if (stepForward) {
        this.anchorX = x;
        this.anchorY = y;
      }
      if (timeMs - this.commitTimeMs < this.graceMs) {
        return { feedback: null, dragAnchor: this.getDragAnchor() };
      }
      this.phase = 'drag';
    }

    if (stepForward) {
      this.anchorX = x;
      this.anchorY = y;
      return { feedback: null, dragAnchor: this.getDragAnchor() };
    }

    const direction = this.resolveDirection(x, y, this.dragThreshold, this.dragAxisRatio);
    if (!direction) {
      return { feedback: null, dragAnchor: this.getDragAnchor() };
    }

    if (direction === this.lastDirection) {
      this.anchorX = x;
      this.anchorY = y;
      return { feedback: null, dragAnchor: this.getDragAnchor() };
    }

    this.anchorX = x;
    this.anchorY = y;
    this.lastDirection = direction;
    this.phase = 'locked';
    return {
      feedback: { x, y, direction },
      dragAnchor: this.getDragAnchor(),
    };
  }

  public promoteHold(): DragAnchorState {
    if (this.phase === 'post_swipe') {
      this.phase = 'drag';
    }
    return this.getDragAnchor();
  }

  public end(x: number, y: number): GestureStepResult {
    let feedback: SwipeFeedback | null = null;
    if (this.phase === 'swipe') {
      const direction = this.resolveDirection(x, y, this.releaseThreshold, this.axisRatio);
      if (direction) {
        feedback = { x, y, direction };
      }
    }
    this.phase = 'idle';
    this.commitTimeMs = 0;
    this.lastDirection = null;
    return { feedback, dragAnchor: this.getDragAnchor() };
  }

  public cancel(): DragAnchorState {
    this.phase = 'idle';
    this.commitTimeMs = 0;
    this.lastDirection = null;
    return this.getDragAnchor();
  }

  public getPhase(): SwipePhase {
    return this.phase;
  }

  private getDragAnchor(): DragAnchorState {
    if (this.phase === 'drag') {
      return {
        active: true,
        x: this.anchorX,
        y: this.anchorY,
        direction: this.lastDirection,
      };
    }
    return { active: false, x: 0, y: 0, direction: null };
  }

  private isStepForward(x: number, y: number, dir: Direction): boolean {
    const stepX = x - this.prevX;
    const stepY = y - this.prevY;
    const absX = Math.abs(stepX);
    const absY = Math.abs(stepY);
    if (dir === 'RIGHT') return stepX > 0 && absX >= absY;
    if (dir === 'LEFT') return stepX < 0 && absX >= absY;
    if (dir === 'DOWN') return stepY > 0 && absY >= absX;
    return stepY < 0 && absY >= absX;
  }

  private resolveDirection(
    x: number,
    y: number,
    threshold: number,
    axisRatio: number,
  ): Direction | null {
    const dx = x - this.anchorX;
    const dy = y - this.anchorY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const major = Math.max(absX, absY);
    const minor = Math.min(absX, absY);

    if (major < threshold || major < minor * axisRatio) {
      return null;
    }

    return absX >= absY ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP';
  }
}
