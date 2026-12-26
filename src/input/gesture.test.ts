import { describe, expect, it } from 'vitest';
import type { Direction } from '../game/types';
import { DragSteeringTracker } from './gesture';

describe('DragSteeringTracker', () => {
  it('ignores sub-threshold jitter inside the 14px initial deadzone', () => {
    const tracker = new DragSteeringTracker();
    tracker.start(100, 100);

    expect(tracker.move(108, 102).direction).toBeNull();
    expect(tracker.move(90, 96).direction).toBeNull();
    expect(tracker.move(113, 100).direction).toBeNull();
    expect(tracker.getState().lastDirection).toBeNull();
  });

  it('emits exact cardinal directions once drag reaches 14px', () => {
    const cases = [
      { dx: 14, dy: 0, expected: 'RIGHT' },
      { dx: -15, dy: 2, expected: 'LEFT' },
      { dx: 1, dy: -14, expected: 'UP' },
      { dx: -2, dy: 16, expected: 'DOWN' },
    ] as const;

    for (const c of cases) {
      const tracker = new DragSteeringTracker();
      tracker.start(200, 200);
      const res = tracker.move(200 + c.dx, 200 + c.dy);
      expect(res.direction).toBe(c.expected);
      expect(res.visual.lastDirection).toBe(c.expected);
      expect(res.visual.anchorX).toBe(200 + c.dx);
      expect(res.visual.anchorY).toBe(200 + c.dy);
    }
  });

  it('ratchets forward anchor so an L-turn triggers after 12px perpendicular travel', () => {
    const tracker = new DragSteeringTracker();
    tracker.start(100, 100);

    expect(tracker.move(115, 100).direction).toBe('RIGHT');
    expect(tracker.move(145, 101).direction).toBeNull();
    expect(tracker.move(180, 100).direction).toBeNull();
    expect(tracker.getState().anchorX).toBe(180);

    const turn = tracker.move(180, 87);
    expect(turn.direction).toBe('UP');
    expect(turn.visual.lastDirection).toBe('UP');
    expect(turn.visual.anchorX).toBe(180);
    expect(turn.visual.anchorY).toBe(87);
  });

  it('chains a rapid U-turn (UP then LEFT) within a single continuous drag', () => {
    const tracker = new DragSteeringTracker();
    tracker.start(150, 150);

    const first = tracker.move(150, 134);
    expect(first.direction).toBe('UP');

    const second = tracker.move(137, 134);
    expect(second.direction).toBe('LEFT');
    expect(second.visual.lastDirection).toBe('LEFT');
  });

  it('rejects ambiguous 45-degree diagonals until axis dominance clears', () => {
    const tracker = new DragSteeringTracker();
    tracker.start(100, 100);

    expect(tracker.move(120, 120).direction).toBeNull();
    expect(tracker.move(122, 120).direction).toBeNull();

    const clear = tracker.move(124, 120);
    expect(clear.direction).toBe('RIGHT');
  });

  it('resets state cleanly when gesture ends and ignores moves while inactive', () => {
    const tracker = new DragSteeringTracker();
    tracker.start(50, 50);
    expect(tracker.move(70, 50).direction).toBe('RIGHT');

    const ended = tracker.end();
    expect(ended.active).toBe(false);
    expect(ended.lastDirection).toBeNull();

    const idleMove = tracker.move(120, 50);
    expect(idleMove.direction).toBeNull();
    expect(idleMove.visual.active).toBe(false);
  });

  it('triggers velocity-boosted fast flick at 10px in 12ms while ignoring slow 10px drift in 100ms', () => {
    const fast = new DragSteeringTracker();
    fast.start(100, 100, 0);
    expect(fast.move(110, 100, 12).direction).toBe('RIGHT');

    const slow = new DragSteeringTracker();
    slow.start(100, 100, 0);
    expect(slow.move(110, 100, 100).direction).toBeNull();
  });

  it('applies heading-aware diagonal forgiveness for angled perpendicular flicks', () => {
    const horizontal = new DragSteeringTracker();
    horizontal.start(100, 100, 0);
    expect(horizontal.move(112, 88, 12, 'RIGHT').direction).toBe('UP');

    const vertical = new DragSteeringTracker();
    vertical.start(100, 100, 0);
    expect(vertical.move(87, 90, 12, 'UP').direction).toBe('LEFT');
  });

  it('fires UP then LEFT across rapid coalesced L-turn samples when heading updates between moves', () => {
    const tracker = new DragSteeringTracker();
    let heading: Direction = 'RIGHT';
    const emitted: Direction[] = [];

    tracker.start(100, 100, 0);

    const samples = [
      { x: 102, y: 89, t: 8 },
      { x: 89, y: 80, t: 14 },
    ];

    for (const s of samples) {
      const { direction } = tracker.move(s.x, s.y, s.t, heading);
      if (direction) {
        emitted.push(direction);
        heading = direction;
      }
    }

    expect(emitted).toEqual(['UP', 'LEFT']);
  });
});
