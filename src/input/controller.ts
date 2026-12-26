import { SWIPE_THRESHOLD_PX } from '../game/constants';
import type { Direction } from '../game/types';

export interface InputCallbacks {
  onDirection: (dir: Direction) => void;
  onTogglePause: () => void;
  onConfirm: () => void;
  onFirstGesture: () => void;
}

export class InputController {
  private callbacks: InputCallbacks;
  private cleanups: Array<() => void> = [];
  private swipeActive = false;
  private swipeTouchId: number | null = null;
  private anchorX = 0;
  private anchorY = 0;
  private activeDpadDir: Direction | null = null;
  private dpadButtons = new Map<Direction, HTMLElement>();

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

  /**
   * Direct continuous swipe steering on the board canvas:
   * 20px drag threshold with immediate anchor reset for single-finger L/U-turns.
   */
  public attachSwipeSurface(surface: HTMLElement): void {
    const handleMovePoint = (clientX: number, clientY: number) => {
      const dx = clientX - this.anchorX;
      const dy = clientY - this.anchorY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (absX < SWIPE_THRESHOLD_PX && absY < SWIPE_THRESHOLD_PX) {
        return;
      }

      const dir: Direction = absX >= absY ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP';
      // Reset anchor to current touch point for continuous single-finger turns
      this.anchorX = clientX;
      this.anchorY = clientY;
      this.callbacks.onDirection(dir);
    };

    const onTouchStart = (e: TouchEvent) => {
      this.callbacks.onFirstGesture();
      if (e.changedTouches.length === 0) return;
      e.preventDefault();
      const touch = e.changedTouches[0];
      this.swipeTouchId = touch.identifier;
      this.swipeActive = true;
      this.anchorX = touch.clientX;
      this.anchorY = touch.clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!this.swipeActive || this.swipeTouchId === null) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.identifier === this.swipeTouchId) {
          handleMovePoint(touch.clientX, touch.clientY);
          break;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.swipeTouchId) {
          this.swipeActive = false;
          this.swipeTouchId = null;
          break;
        }
      }
    };

    // Mouse drag support for desktop playtesting
    let mouseDown = false;
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      this.callbacks.onFirstGesture();
      mouseDown = true;
      this.anchorX = e.clientX;
      this.anchorY = e.clientY;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!mouseDown) return;
      handleMovePoint(e.clientX, e.clientY);
    };
    const onMouseUp = () => {
      mouseDown = false;
    };

    surface.addEventListener('touchstart', onTouchStart, { passive: false });
    surface.addEventListener('touchmove', onTouchMove, { passive: false });
    surface.addEventListener('touchend', onTouchEnd, { passive: true });
    surface.addEventListener('touchcancel', onTouchEnd, { passive: true });
    surface.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    this.cleanups.push(() => {
      surface.removeEventListener('touchstart', onTouchStart);
      surface.removeEventListener('touchmove', onTouchMove);
      surface.removeEventListener('touchend', onTouchEnd);
      surface.removeEventListener('touchcancel', onTouchEnd);
      surface.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    });
  }

  /**
   * Slideable on-screen D-pad supporting touchstart + touchmove hit-testing
   * so thumbs can glide across directions without lifting.
   */
  public attachDpad(container: HTMLElement): void {
    this.dpadButtons.clear();
    const buttons = container.querySelectorAll<HTMLElement>('[data-dir]');
    buttons.forEach((btn) => {
      const dir = btn.dataset.dir as Direction | undefined;
      if (dir) {
        this.dpadButtons.set(dir, btn);
      }
    });

    const setActiveVisual = (dir: Direction | null) => {
      this.dpadButtons.forEach((btn, key) => {
        btn.dataset.active = key === dir ? 'true' : 'false';
      });
    };

    const resolveDirFromPoint = (clientX: number, clientY: number): Direction | null => {
      const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const directBtn = el?.closest<HTMLElement>('[data-dir]');
      if (directBtn && container.contains(directBtn)) {
        return (directBtn.dataset.dir as Direction) ?? null;
      }

      // Radial fallback inside D-pad bounds so sliding slightly off-button stays responsive
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < rect.width * 0.14 || dist > rect.width * 0.72) {
        return null;
      }
      return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP';
    };

    const triggerPoint = (clientX: number, clientY: number, forceTrigger: boolean) => {
      const dir = resolveDirFromPoint(clientX, clientY);
      setActiveVisual(dir);
      if (dir && (forceTrigger || dir !== this.activeDpadDir)) {
        this.activeDpadDir = dir;
        this.callbacks.onDirection(dir);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      this.callbacks.onFirstGesture();
      if (e.changedTouches.length === 0) return;
      e.preventDefault();
      const touch = e.changedTouches[0];
      triggerPoint(touch.clientX, touch.clientY, true);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.changedTouches.length === 0) return;
      e.preventDefault();
      const touch = e.changedTouches[0];
      triggerPoint(touch.clientX, touch.clientY, false);
    };

    const onTouchEnd = () => {
      this.activeDpadDir = null;
      setActiveVisual(null);
    };

    let mousePressed = false;
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      this.callbacks.onFirstGesture();
      e.preventDefault();
      mousePressed = true;
      triggerPoint(e.clientX, e.clientY, true);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!mousePressed) return;
      triggerPoint(e.clientX, e.clientY, false);
    };
    const onMouseUp = () => {
      if (!mousePressed) return;
      mousePressed = false;
      this.activeDpadDir = null;
      setActiveVisual(null);
    };

    // Keyboard activation support for semantic D-pad <button> elements
    const onClick = (e: MouseEvent) => {
      if (e.detail !== 0) return; // mouse/touch already handled via mousedown/touchstart
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-dir]');
      const dir = btn?.dataset.dir as Direction | undefined;
      if (dir) {
        this.callbacks.onFirstGesture();
        this.callbacks.onDirection(dir);
      }
    };

    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchEnd, { passive: true });
    container.addEventListener('mousedown', onMouseDown);
    container.addEventListener('click', onClick);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    this.cleanups.push(() => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchEnd);
      container.removeEventListener('mousedown', onMouseDown);
      container.removeEventListener('click', onClick);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    });
  }

  public destroy(): void {
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
  }
}
