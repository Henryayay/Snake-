import type { Direction } from '../game/types';
import { SwipeRecognizer, type SwipeFeedback } from './gesture';

export interface InputCallbacks {
  onDirection: (dir: Direction) => void;
  onTogglePause: () => void;
  onConfirm: () => void;
  onFirstGesture: () => void;
}

export interface SwipeSurfaceOptions {
  canSwipe?: () => boolean;
  onSwipeVisual?: (feedback: SwipeFeedback) => void;
}

const INTERACTIVE_SELECTOR = 'button, a, input, [data-no-drag]';

export class InputController {
  private callbacks: InputCallbacks;
  private cleanups: Array<() => void> = [];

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

  public attachSwipeAnywhere(surface: HTMLElement, options?: SwipeSurfaceOptions): void {
    const recognizer = new SwipeRecognizer();
    let activePointerId: number | null = null;

    const cancelSwipe = () => {
      if (activePointerId === null) return;
      activePointerId = null;
      recognizer.cancel();
    };

    const emitFeedback = (feedback: SwipeFeedback | null) => {
      if (!feedback) return;
      options?.onSwipeVisual?.(feedback);
      this.callbacks.onDirection(feedback.direction);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      this.callbacks.onFirstGesture();

      const target = e.target as Element | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;
      if (options?.canSwipe && !options.canSwipe()) return;

      activePointerId = e.pointerId;
      recognizer.start(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;

      if (options?.canSwipe && !options.canSwipe()) {
        cancelSwipe();
        return;
      }

      if (e.cancelable) e.preventDefault();
      emitFeedback(recognizer.move(e.clientX, e.clientY));
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;

      if (options?.canSwipe && !options.canSwipe()) {
        recognizer.cancel();
        return;
      }

      emitFeedback(recognizer.end(e.clientX, e.clientY));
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
