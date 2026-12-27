import { describe, expect, it } from 'vitest';
import { GRID_SIZE, TURN_SLOWDOWN_FACTOR } from '../game/constants';
import { createInitialState, queueDirection, stepTick } from '../game/engine';
import { createMulberry32 } from '../game/rng';
import {
  computeSegmentPoses,
  directionToAngle,
  easeTurnProgress,
  HEAD_TURN_ARC_MAX,
} from './motion';

function makeOpenPlayingState() {
  const state = createInitialState({ status: 'playing', rng: createMulberry32(42) });
  state.apples = [
    { id: 1, pos: { x: 0, y: 0 }, color: 'red', remainingMs: null, spawnedAtMs: 0 },
    { id: 2, pos: { x: 1, y: 0 }, color: 'cyan', remainingMs: null, spawnedAtMs: 0 },
  ];
  return state;
}

describe('Turn easing and curved spine motion', () => {
  it('matches straight entry and exit speeds while dipping gently at turn apex', () => {
    expect(easeTurnProgress(0, true)).toBeCloseTo(0, 6);
    expect(easeTurnProgress(0.5, true)).toBeCloseTo(0.5, 6);
    expect(easeTurnProgress(1, true)).toBeCloseTo(1, 6);

    const eps = 1e-4;
    const entrySpeed = (easeTurnProgress(eps, true) - easeTurnProgress(0, true)) / eps / TURN_SLOWDOWN_FACTOR;
    const apexSpeed =
      (easeTurnProgress(0.5 + eps, true) - easeTurnProgress(0.5 - eps, true)) /
      (2 * eps) /
      TURN_SLOWDOWN_FACTOR;
    const exitSpeed = (easeTurnProgress(1, true) - easeTurnProgress(1 - eps, true)) / eps / TURN_SLOWDOWN_FACTOR;

    expect(entrySpeed).toBeCloseTo(1, 3);
    expect(exitSpeed).toBeCloseTo(1, 3);
    expect(apexSpeed).toBeLessThan(0.9);
    expect(apexSpeed).toBeGreaterThan(0.75);
  });

  it('curves head smoothly through an open 90-degree turn without start/end jumps', () => {
    const state = makeOpenPlayingState();
    queueDirection(state, 'UP');
    stepTick(state, createMulberry32(1));

    const start = computeSegmentPoses(state, 0)[0];
    const mid = computeSegmentPoses(state, 0.5)[0];
    const end = computeSegmentPoses(state, 1)[0];

    expect(start.x).toBeCloseTo(7, 6);
    expect(start.y).toBeCloseTo(8, 6);
    expect(start.angle).toBeCloseTo(directionToAngle('RIGHT'), 5);

    expect(mid.x).toBeCloseTo(7 + HEAD_TURN_ARC_MAX, 5);
    expect(mid.y).toBeCloseTo(7.5, 5);
    expect(mid.angle).toBeLessThan(directionToAngle('RIGHT'));
    expect(mid.angle).toBeGreaterThan(directionToAngle('UP'));

    expect(end.x).toBeCloseTo(7, 6);
    expect(end.y).toBeCloseTo(7, 6);
    expect(end.angle).toBeCloseTo(directionToAngle('UP'), 5);
  });

  it('clamps head turn arc to zero against the arena wall so it never clips outside', () => {
    const state = makeOpenPlayingState();
    state.segments = [
      { x: GRID_SIZE - 1, y: 8 },
      { x: GRID_SIZE - 2, y: 8 },
      { x: GRID_SIZE - 3, y: 8 },
    ];
    state.prevSegments = state.segments.map((p) => ({ ...p }));
    state.direction = 'RIGHT';

    queueDirection(state, 'UP');
    stepTick(state, createMulberry32(2));

    const mid = computeSegmentPoses(state, 0.5)[0];
    expect(mid.x).toBeCloseTo(GRID_SIZE - 1, 6);
    expect(mid.y).toBeCloseTo(7.5, 6);
  });

  it('maintains continuous body fillet position and tangent across tick boundaries around corners', () => {
    const state = makeOpenPlayingState();
    queueDirection(state, 'UP');
    stepTick(state, createMulberry32(1));

    const neckAtEndOfTurn = computeSegmentPoses(state, 1)[1];

    stepTick(state, createMulberry32(2));
    const neckAtStartOfNextTick = computeSegmentPoses(state, 0)[1];

    expect(neckAtStartOfNextTick.x).toBeCloseTo(neckAtEndOfTurn.x, 6);
    expect(neckAtStartOfNextTick.y).toBeCloseTo(neckAtEndOfTurn.y, 6);
    expect(neckAtStartOfNextTick.angle).toBeCloseTo(neckAtEndOfTurn.angle, 5);
    expect(neckAtEndOfTurn.x).toBeLessThan(7);
    expect(neckAtEndOfTurn.y).toBeLessThan(8);
  });

  it('leans head subtly toward a queued turn before the tick lands', () => {
    const state = makeOpenPlayingState();
    stepTick(state, createMulberry32(1));
    const straightAngle = computeSegmentPoses(state, 0.8)[0].angle;

    queueDirection(state, 'UP');
    const anticipatingAngle = computeSegmentPoses(state, 0.8)[0].angle;

    expect(straightAngle).toBeCloseTo(0, 6);
    expect(anticipatingAngle).toBeLessThan(0);
    expect(anticipatingAngle).toBeGreaterThan(-0.3);
  });
});
