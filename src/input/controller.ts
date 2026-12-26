import { SENSITIVITY_PRESETS, type SensitivityId } from '../game/constants';
import type { Direction } from '../game/types';
import {
  SwipeRecognizer,
  type DragAnchorState,
  type GestureStepResult,
  type SwipeFeedback,
} from './gesture';

export interface InputCallbacks {
  onDirection: (dir: Direction) => void;
  onTogglePause: () => void;
  onConfirm: () => void;
  onFirstGesture: () => void;
}

export interface SwipeSurfaceOptions {
  canSwipe?: () => boolean;
  onSwipeVisual?: (feedback: SwipeFeedback) => void;
  onDragAnchor?: (anchor: DragAnchorState) => void;
  sensitivity?: SensitivityId;
}

const INTERACTIVE_SELECTOR = 'button, a, input, [data-no-drag]';

export class InputController {
  private callbacks: InputCallbacks;
  private cleanups: Array<() => void> = [];
  private recognizer: SwipeRecognizer | null = null;
  private sensitivity: SensitivityId = 'mid';

  constructor(callbacks: InputCallbacks) {
    this.callbacks = callbacks;
  }

  public attachKeyboard(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      this.callbacks.onFirstGesture();
      const key = e.key;

      let dir: Direction | null = null;
      if (key === 'ArrowUp' || key === 'w' || key === 'W') dir = 'UP';
      else if (key === 'ArrowDown' || key === 's' || key === 'S') dir = 'DOWN';
      else if (key === 'ArrowLeft' || key === 'a' || key === 'A') dir = 'LEFT';
      else if (key === 'ArrowRight' || key === 'd' || key === 'D') dir = 'RIGHT';

      if (dir) {
        e.preventDefault();
        this.callbacks.onDirection(dir);
        return;
      }

      if (key === ' ' || key === 'p' || key === 'P' || key === 'Escape') {
        e.preventDefault();
        this.callbacks.onTogglePause();
        return;
      }

      if (key === 'Enter' || key === 'r' || key === 'R') {
        e.preventDefault();
        this.callbacks.onConfirm();
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    this.cleanups.push(() => window.removeEventListener('keydown', onKeyDown));
  }

  public setSensitivity(id: SensitivityId): void {
    this.sensitivity = id;
    this.recognizer?.setConfig(SENSITIVITY_PRESETS[id]);
  }

  public attachSwipeAnywhere(surface: HTMLElement, options?: SwipeSurfaceOptions): void {
    if (options?.sensitivity) {
      this.sensitivity = options.sensitivity;
    }
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS[this.sensitivity]);
    this.recognizer = recognizer;
    let activePointerId: number | null = null;
    let holdTimer: number | null = null;

    const clearHoldTimer = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
    };

    const cancelSwipe = () => {
      clearHoldTimer();
      if (activePointerId === null) return;
      activePointerId = null;
      options?.onDragAnchor?.(recognizer.cancel());
    };

    const scheduleHoldTimer = () => {
      clearHoldTimer();
      holdTimer = window.setTimeout(() => {
        holdTimer = null;
        if (activePointerId === null) return;
        if (options?.canSwipe && !options.canSwipe()) {
          cancelSwipe();
          return;
        }
        options?.onDragAnchor?.(recognizer.promoteHold());
      }, recognizer.getGraceMs());
    };

    const applyStep = (result: GestureStepResult) => {
      options?.onDragAnchor?.(result.dragAnchor);
      if (result.feedback) {
        options?.onSwipeVisual?.(result.feedback);
        this.callbacks.onDirection(result.feedback.direction);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      this.callbacks.onFirstGesture();

      const target = e.target as Element | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;
      if (options?.canSwipe && !options.canSwipe()) return;

      clearHoldTimer();
      activePointerId = e.pointerId;
      applyStep(recognizer.start(e.clientX, e.clientY));
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;

      if (options?.canSwipe && !options.canSwipe()) {
        cancelSwipe();
        return;
      }

      if (e.cancelable) e.preventDefault();
      const prevPhase = recognizer.getPhase();
      const result = recognizer.move(e.clientX, e.clientY, e.timeStamp);
      const nextPhase = recognizer.getPhase();

      if (prevPhase !== 'post_swipe' && nextPhase === 'post_swipe') {
        scheduleHoldTimer();
      } else if (nextPhase === 'drag') {
        clearHoldTimer();
      }

      applyStep(result);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      clearHoldTimer();
      activePointerId = null;

      if (options?.canSwipe && !options.canSwipe()) {
        options?.onDragAnchor?.(recognizer.cancel());
        return;
      }

      applyStep(recognizer.end(e.clientX, e.clientY));
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      cancelSwipe();
    };

    surface.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', cancelSwipe);

    this.cleanups.push(() => {
      cancelSwipe();
      if (this.recognizer === recognizer) {
        this.recognizer = null;
      }
      surface.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', cancelSwipe);
    });
  }

  public destroy(): void {
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
  }
}
