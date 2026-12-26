import type { Direction } from '../game/types';
import { DragSteeringTracker, type DragVisualState } from './gesture';

export interface InputCallbacks {
  onDirection: (dir: Direction) => void;
  onTogglePause: () => void;
  onConfirm: () => void;
  onFirstGesture: () => void;
}

export interface DragSurfaceOptions {
  canDrag?: () => boolean;
  getHeading?: () => Direction;
  onVisualChange?: (state: DragVisualState) => void;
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

  public attachDragAnywhere(surface: HTMLElement, options?: DragSurfaceOptions): void {
    const tracker = new DragSteeringTracker();
    let activePointerId: number | null = null;

    const finishDrag = () => {
      if (activePointerId === null) return;
      activePointerId = null;
      options?.onVisualChange?.(tracker.end());
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      this.callbacks.onFirstGesture();

      const target = e.target as Element | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;
      if (options?.canDrag && !options.canDrag()) return;

      activePointerId = e.pointerId;
      const visual = tracker.start(e.clientX, e.clientY, e.timeStamp);
      options?.onVisualChange?.(visual);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;

      if (options?.canDrag && !options.canDrag()) {
        finishDrag();
        return;
      }

      if (e.cancelable) e.preventDefault();

      const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const samples = coalesced.length > 0 ? coalesced : [e];
      let latestVisual = tracker.getState();

      for (const sample of samples) {
        const heading = options?.getHeading?.() ?? null;
        const { direction, visual } = tracker.move(
          sample.clientX,
          sample.clientY,
          sample.timeStamp,
          heading,
        );
        latestVisual = visual;
        if (direction) {
          this.callbacks.onDirection(direction);
        }
      }

      options?.onVisualChange?.(latestVisual);
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      finishDrag();
    };

    surface.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    window.addEventListener('blur', finishDrag);

    this.cleanups.push(() => {
      finishDrag();
      surface.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('blur', finishDrag);
    });
  }

  public destroy(): void {
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
  }
}
