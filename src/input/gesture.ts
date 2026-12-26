import {
  SWIPE_AXIS_RATIO,
  SWIPE_DRAG_AXIS_RATIO,
  SWIPE_DRAG_THRESHOLD_PX,
  SWIPE_GRACE_MS,
  SWIPE_MOVE_THRESHOLD_PX,
  SWIPE_RELEASE_THRESHOLD_PX,
} from '../game/constants';
import type { Direction } from '../game/types';

export type SwipePhase = 'idle' | 'swipe' | 'post_swipe' | 'drag';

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
    this.commitTimeMs = 0;
    this.lastDirection = null;
    return { feedback: null, dragAnchor: this.getDragAnchor() };
  }

  public move(x: number, y: number, timeMs = 0): GestureStepResult {
    if (this.phase === 'idle') {
      return { feedback: null, dragAnchor: this.getDragAnchor() };
    }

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
      if (this.lastDirection !== null) {
        this.ratchetForward(x, y, this.lastDirection);
      }
      if (timeMs - this.commitTimeMs < this.graceMs) {
        return { feedback: null, dragAnchor: this.getDragAnchor() };
      }
      this.phase = 'drag';
    }

    if (this.lastDirection !== null) {
      const ortho =
        this.lastDirection === 'LEFT' || this.lastDirection === 'RIGHT'
          ? Math.abs(y - this.anchorY)
          : Math.abs(x - this.anchorX);
      if (ortho < this.dragThreshold) {
        this.ratchetForward(x, y, this.lastDirection);
      }
    }

    const direction = this.resolveDirection(x, y, this.dragThreshold, this.dragAxisRatio);
    if (!direction) {
      return { feedback: null, dragAnchor: this.getDragAnchor() };
    }

    if (direction === this.lastDirection) {
      this.ratchetForward(x, y, direction);
      return { feedback: null, dragAnchor: this.getDragAnchor() };
    }

    this.anchorX = x;
    this.anchorY = y;
    this.lastDirection = direction;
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

  private ratchetForward(x: number, y: number, dir: Direction): void {
    if (dir === 'RIGHT' && x > this.anchorX) this.anchorX = x;
    else if (dir === 'LEFT' && x < this.anchorX) this.anchorX = x;
    else if (dir === 'DOWN' && y > this.anchorY) this.anchorY = y;
    else if (dir === 'UP' && y < this.anchorY) this.anchorY = y;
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
