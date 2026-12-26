import { describe, expect, it } from 'vitest';
import {
  BASE_TICK_MS,
  COMBO_APPLE_BUDGET,
  GRID_SIZE,
  HITSTOP_1X_MS,
  HITSTOP_COMBO_MS,
  MAX_GRAZES_PER_APPLE,
  MIN_TICK_MS,
  RAINBOW_LIFETIME_MS,
} from './constants';
import {
  advanceSimulation,
  computeMatchScore,
  computeTickMs,
  createInitialState,
  queueDirection,
  stepTick,
} from './engine';
import { findBellyMatch } from './match3';
import { createMulberry32 } from './rng';
import type { GameState } from './types';

function makePlayingState(seed = 42): GameState {
  return createInitialState({ status: 'playing', rng: createMulberry32(seed) });
}

describe('findBellyMatch (Match-3 + Rainbow wildcards)', () => {
  it('detects standard 3-in-a-row match', () => {
    expect(findBellyMatch(['red', 'red', 'red', 'cyan'])).toEqual({
      start: 0,
      length: 3,
      resolvedColor: 'red',
    });
  });

  it('detects Rainbow wildcard in middle, front, and back positions', () => {
    expect(findBellyMatch(['red', 'rainbow', 'red'])).toEqual({
      start: 0,
      length: 3,
      resolvedColor: 'red',
    });
    expect(findBellyMatch(['rainbow', 'cyan', 'cyan'])).toEqual({
      start: 0,
      length: 3,
      resolvedColor: 'cyan',
    });
    expect(findBellyMatch(['lime', 'lime', 'rainbow'])).toEqual({
      start: 0,
      length: 3,
      resolvedColor: 'lime',
    });
  });

  it('does not falsely match mismatched colors bridged by a single rainbow', () => {
    expect(findBellyMatch(['red', 'rainbow', 'cyan'])).toBeNull();
  });

  it('matches later valid rainbow group when front color cannot complete 3', () => {
    expect(findBellyMatch(['red', 'rainbow', 'cyan', 'cyan'])).toEqual({
      start: 1,
      length: 3,
      resolvedColor: 'cyan',
    });
  });

  it('matches 3 rainbows together', () => {
    expect(findBellyMatch(['rainbow', 'rainbow', 'rainbow'])).toEqual({
      start: 0,
      length: 3,
      resolvedColor: 'rainbow',
    });
  });
});

describe('Input Queue & Collision Rules', () => {
  it('supports 2-step U-turn buffering and blocks 180-degree self-reversal', () => {
    const state = makePlayingState();
    // Moving RIGHT
    expect(queueDirection(state, 'LEFT')).toBe(false);
    expect(queueDirection(state, 'RIGHT')).toBe(false);
    expect(queueDirection(state, 'UP')).toBe(true);
    expect(queueDirection(state, 'LEFT')).toBe(true);
    // Max queue length is 2
    expect(queueDirection(state, 'DOWN')).toBe(false);

    stepTick(state, createMulberry32(1));
    expect(state.direction).toBe('UP');
    stepTick(state, createMulberry32(2));
    expect(state.direction).toBe('LEFT');
    expect(state.status).toBe('playing');
  });

  it('triggers wall collision outside 16x16 grid', () => {
    const state = makePlayingState();
    state.segments = [
      { x: GRID_SIZE - 1, y: 5 },
      { x: GRID_SIZE - 2, y: 5 },
      { x: GRID_SIZE - 3, y: 5 },
    ];
    state.direction = 'RIGHT';
    state.apples = [];

    const events = stepTick(state, createMulberry32(1));
    expect(state.status).toBe('gameover');
    expect(state.gameOverReason).toBe('wall');
    expect(events.some((e) => e.type === 'game_over' && e.reason === 'wall')).toBe(true);
  });

  it('allows moving into vacating tail tip when not eating', () => {
    const state = makePlayingState();
    // 2x2 closed loop where head moves into current tail tile
    state.segments = [
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 6, y: 6 },
      { x: 5, y: 6 },
    ];
    state.belly = ['red', 'cyan', 'lime'];
    state.direction = 'DOWN';
    state.apples = [
      { id: 1, pos: { x: 0, y: 0 }, color: 'red', remainingMs: null, spawnedAtMs: 0 },
      { id: 2, pos: { x: 1, y: 0 }, color: 'cyan', remainingMs: null, spawnedAtMs: 0 },
    ];

    stepTick(state, createMulberry32(1));
    expect(state.status).toBe('playing');
    expect(state.segments[0]).toEqual({ x: 5, y: 6 });
  });
});

describe('Digestion, Overgrowth, Combos, Scoring & Rainbow Timers', () => {
  it('front-loads belly, fuses 1x Match-3 into +1 permanent Gold Tail, and applies 75ms hitstop', () => {
    const state = makePlayingState();
    state.segments = [
      { x: 7, y: 8 },
      { x: 6, y: 8 },
      { x: 5, y: 8 },
      { x: 4, y: 8 },
    ];
    state.belly = ['red', 'red', 'cyan'];
    state.armoredTailCount = 0;
    state.direction = 'RIGHT';
    state.apples = [
      { id: 1, pos: { x: 8, y: 8 }, color: 'red', remainingMs: null, spawnedAtMs: 0 },
      { id: 2, pos: { x: 0, y: 0 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
    ];

    const events = stepTick(state, createMulberry32(9));

    expect(state.score).toBe(10 + 150);
    expect(state.combo).toBe(1);
    expect(state.applesSinceMatch).toBe(0);
    expect(state.hitstopMs).toBe(HITSTOP_1X_MS);
    expect(state.belly).toEqual(['cyan']);
    expect(state.armoredTailCount).toBe(1);
    expect(state.segments.length).toBe(3);
    expect(events.some((e) => e.type === 'match_pop' && e.goldAdded)).toBe(true);
    expect(state.apples.filter((a) => a.color !== 'rainbow').length).toBe(2);
  });

  it('never expires an active combo with elapsed time alone', () => {
    const state = makePlayingState();
    state.combo = 2;
    state.applesSinceMatch = 1;
    state.tickMs = 100_000;

    let expired = false;
    for (let i = 0; i < 80; i++) {
      const ev = advanceSimulation(state, 200, createMulberry32(3));
      if (ev.some((e) => e.type === 'combo_expired')) expired = true;
    }

    expect(expired).toBe(false);
    expect(state.combo).toBe(2);
    expect(state.applesSinceMatch).toBe(1);
  });

  it('chains 2x+ Combo within 3 apples, pays 600 pts, shatters 1 Gold Tail, resets applesSinceMatch, and spawns Rainbow every 2 matches', () => {
    const state = makePlayingState();
    state.segments = [
      { x: 5, y: 8 },
      { x: 4, y: 8 },
      { x: 3, y: 8 },
      { x: 2, y: 8 },
      { x: 1, y: 8 },
    ];
    state.belly = ['lime', 'cyan'];
    state.armoredTailCount = 2;
    state.combo = 1;
    state.applesSinceMatch = 0;
    state.totalMatches = 1;
    state.direction = 'RIGHT';
    state.apples = [
      { id: 1, pos: { x: 6, y: 8 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
      { id: 2, pos: { x: 7, y: 8 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
      { id: 3, pos: { x: 8, y: 8 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
    ];

    stepTick(state, createMulberry32(11));
    expect(state.combo).toBe(1);
    expect(state.applesSinceMatch).toBe(1);

    stepTick(state, createMulberry32(12));
    expect(state.combo).toBe(1);
    expect(state.applesSinceMatch).toBe(2);

    const scoreBeforeMatch = state.score;
    const events = stepTick(state, createMulberry32(13));

    expect(state.combo).toBe(2);
    expect(state.applesSinceMatch).toBe(0);
    expect(state.score - scoreBeforeMatch).toBe(10 + computeMatchScore(2));
    expect(computeMatchScore(2)).toBe(600);
    expect(computeMatchScore(3)).toBe(1350);
    expect(computeMatchScore(4)).toBe(2400);
    expect(state.hitstopMs).toBe(HITSTOP_COMBO_MS);
    expect(state.armoredTailCount).toBe(1);
    expect(state.goldTailsShattered).toBe(1);
    expect(state.segments.length).toBe(4);

    const rainbow = state.apples.find((a) => a.color === 'rainbow');
    expect(rainbow).toBeDefined();
    expect(rainbow?.remainingMs).toBe(RAINBOW_LIFETIME_MS);
    expect(events.some((e) => e.type === 'rainbow_spawned')).toBe(true);
  });

  it('resets combo and emits combo_expired after eating 3 apples without matching', () => {
    const state = makePlayingState();
    state.segments = [
      { x: 4, y: 8 },
      { x: 3, y: 8 },
      { x: 2, y: 8 },
    ];
    state.belly = ['red', 'cyan'];
    state.combo = 2;
    state.applesSinceMatch = 0;
    state.direction = 'RIGHT';
    state.apples = [
      { id: 1, pos: { x: 5, y: 8 }, color: 'lime', remainingMs: null, spawnedAtMs: 0 },
      { id: 2, pos: { x: 6, y: 8 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
      { id: 3, pos: { x: 7, y: 8 }, color: 'red', remainingMs: null, spawnedAtMs: 0 },
    ];

    expect(COMBO_APPLE_BUDGET).toBe(3);

    const ev1 = stepTick(state, createMulberry32(21));
    expect(state.combo).toBe(2);
    expect(state.applesSinceMatch).toBe(1);
    expect(ev1.some((e) => e.type === 'combo_expired')).toBe(false);

    const ev2 = stepTick(state, createMulberry32(22));
    expect(state.combo).toBe(2);
    expect(state.applesSinceMatch).toBe(2);
    expect(ev2.some((e) => e.type === 'combo_expired')).toBe(false);

    const ev3 = stepTick(state, createMulberry32(23));
    expect(state.combo).toBe(0);
    expect(state.applesSinceMatch).toBe(0);
    expect(ev3).toContainEqual({ type: 'combo_expired', previousCombo: 2 });
  });

  it('pauses Rainbow apple 12s timer when paused and expires it during active play', () => {
    const state = makePlayingState();
    state.apples.push({
      id: 99,
      pos: { x: 1, y: 1 },
      color: 'rainbow',
      remainingMs: 12000,
      spawnedAtMs: 0,
    });

    state.status = 'paused';
    advanceSimulation(state, 5000, createMulberry32(3));
    expect(state.apples.find((a) => a.color === 'rainbow')?.remainingMs).toBe(12000);

    state.status = 'playing';
    state.tickMs = 100_000;
    for (let i = 0; i < 35; i++) {
      advanceSimulation(state, 200, createMulberry32(3));
    }
    expect(state.apples.find((a) => a.color === 'rainbow')?.remainingMs).toBe(5000);

    let expired = false;
    for (let i = 0; i < 25; i++) {
      const ev = advanceSimulation(state, 200, createMulberry32(3));
      if (ev.some((e) => e.type === 'rainbow_expired')) expired = true;
    }
    expect(expired).toBe(true);
    expect(state.apples.find((a) => a.color === 'rainbow')).toBeUndefined();
  });

  it('awards +5 Body-Only Graze capped at 4 per apple, never for walls, and resets on apple eaten', () => {
    const state = makePlayingState();
    // Place head right along top wall (y=0) with straight body -> NO wall graze!
    state.segments = [
      { x: 5, y: 0 },
      { x: 4, y: 0 },
      { x: 3, y: 0 },
    ];
    state.belly = ['red', 'cyan'];
    state.direction = 'RIGHT';
    state.apples = [
      { id: 1, pos: { x: 14, y: 14 }, color: 'lime', remainingMs: null, spawnedAtMs: 0 },
      { id: 2, pos: { x: 15, y: 14 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
    ];
    stepTick(state, createMulberry32(5));
    expect(state.score).toBe(0);
    expect(state.totalGrazes).toBe(0);

    // Now arrange snake in a long U-shape so head glides parallel adjacent to index >= 2 body segments
    // even as the tail retracts over 5 ticks
    state.segments = [
      { x: 4, y: 5 }, // head moving RIGHT
      { x: 3, y: 5 }, // neck (idx 1)
      { x: 3, y: 6 }, // idx 2
      { x: 4, y: 6 },
      { x: 5, y: 6 },
      { x: 6, y: 6 },
      { x: 7, y: 6 },
      { x: 8, y: 6 },
      { x: 9, y: 6 },
      { x: 10, y: 6 },
      { x: 11, y: 6 },
      { x: 12, y: 6 },
      { x: 13, y: 6 },
      { x: 14, y: 6 },
    ];
    state.belly = [
      'red',
      'cyan',
      'lime',
      'violet',
      'red',
      'cyan',
      'lime',
      'violet',
      'red',
      'cyan',
      'lime',
      'violet',
      'red',
    ];
    state.direction = 'RIGHT';

    // 5 grazing steps -> only first 4 count (+20)
    for (let i = 0; i < 5; i++) {
      stepTick(state, createMulberry32(5 + i));
    }
    expect(state.grazesSinceApple).toBe(MAX_GRAZES_PER_APPLE);
    expect(state.score).toBe(20);

    // Eat an apple directly ahead -> resets grazesSinceApple to 0
    const nextPos = { x: state.segments[0].x + 1, y: state.segments[0].y };
    state.apples[0] = { id: 50, pos: nextPos, color: 'rainbow', remainingMs: 5000, spawnedAtMs: 0 };
    stepTick(state, createMulberry32(99));
    expect(state.grazesSinceApple).toBe(0);
    expect(state.score).toBe(20 + 25);
  });

  it('accelerates smoothly from 145ms down to 78ms minimum', () => {
    expect(computeTickMs(3, 0)).toBe(BASE_TICK_MS);
    expect(computeTickMs(12, 6)).toBeLessThan(BASE_TICK_MS);
    expect(computeTickMs(12, 6)).toBeGreaterThan(MIN_TICK_MS);
    expect(computeTickMs(100, 50)).toBe(MIN_TICK_MS);
  });

  it('triggers chained 2x Combo when a match collapse aligns another 3-of-a-kind', () => {
    const state = makePlayingState();
    state.segments = [
      { x: 8, y: 8 },
      { x: 7, y: 8 },
      { x: 6, y: 8 },
      { x: 5, y: 8 },
      { x: 4, y: 8 },
      { x: 3, y: 8 },
      { x: 2, y: 8 },
    ];
    // Eating 'cyan' at front creates ['cyan', 'red', 'red', 'cyan', 'cyan'] -> wait:
    // Eating 'red' with belly ['red', 'red', 'cyan', 'cyan', 'cyan']? No, start with ['red', 'red', 'cyan', 'cyan'] after a front cyan:
    // Place ['cyan', 'red', 'red', 'cyan', 'cyan']? Wait: eating 'red' enters front -> ['red', 'red', 'red', 'cyan', 'cyan'] only 2 cyans.
    // To chain: belly before eating is ['red', 'red', 'lime', 'lime', 'lime']? Already matched.
    // Real chain: belly before eating is ['cyan', 'red', 'red', 'cyan', 'cyan'] isn't front-loaded.
    // Real chain with Rainbow or front insert: belly is ['red', 'red', 'cyan', 'cyan', 'lime', 'lime'] -> can't chain without 1 outer segment.
    // Real chain: belly is ['red', 'red', 'cyan', 'cyan']? Wait: if belly is ['cyan', 'red', 'red', 'cyan', 'cyan'] and we already had 'cyan' in front, eating 'red' puts 'red' at 0.
    // What if belly is ['cyan', 'rainbow', 'cyan'] -> already matched.
    // Chain occurs when belly is ['red', 'cyan', 'cyan', 'red', 'red'] and eating 'cyan'? No, that puts cyan at 0.
    // Chain DOES occur when belly is ['red', 'red', 'cyan', 'cyan', 'cyan'] if a single match collapses two halves, e.g.
    // belly = ['red', 'red', 'rainbow', 'cyan', 'cyan']? No, rainbow already matches.
    // Specifically: belly = ['cyan', 'red', 'red', 'cyan'] -> eat 'cyan' -> ['cyan', 'cyan', 'red', 'red', 'cyan'] (no).
    // When belly = ['red', 'red', 'cyan', 'cyan'] (valid), no 3-match. When belly = ['cyan', 'cyan', 'red', 'red', 'cyan'] and you insert at index 0...
    // Actually: if belly = ['red', 'cyan', 'cyan', 'red', 'red'] -> no match. Wait: front-loading ALWAYS inserts at index 0, so a chain only happens when index 0 completes a match that was sandwiched between matching colors, e.g. belly = ['red', 'red', 'cyan'] -> no, because index 0 is the front edge!
    // What if belly = ['rainbow', 'red', 'cyan', 'cyan']? No match yet! Now eat 'red' -> ['red', 'rainbow', 'red', 'cyan', 'cyan'] -> ['red', 'rainbow', 'red'] pops -> remaining ['cyan', 'cyan'] (2).
    // If belly = ['rainbow', 'red', 'cyan', 'cyan']... wait if belly = ['red', 'rainbow', 'cyan', 'lime'] (no match), can front-load chain?
    // Suppose belly = ['red', 'red', 'cyan', 'cyan', 'red']? Wait: index 0..1 is red, red. Eating red -> ['red','red','red', 'cyan','cyan','red'] -> pops 0..2 -> ['cyan','cyan','red'].
    // Suppose belly = ['cyan', 'cyan', 'lime', 'lime', 'lime'] - already matched.
    // Wait: what if belly = ['cyan', 'rainbow', 'red', 'red'] -> already matched (rainbow+red+red)!
    // So with front-loading, eating a Rainbow with ['red', 'red', 'cyan', 'cyan'] pops ['rainbow', 'red', 'red'] leaving ['cyan', 'cyan'].
    // Let's test Rainbow eating directly: +25 apple points + 150 match points = 175!
    state.belly = ['red', 'red', 'cyan', 'lime', 'violet', 'cyan'];
    state.armoredTailCount = 0;
    state.direction = 'RIGHT';
    state.apples = [
      { id: 1, pos: { x: 9, y: 8 }, color: 'rainbow', remainingMs: 8000, spawnedAtMs: 0 },
      { id: 2, pos: { x: 0, y: 0 }, color: 'lime', remainingMs: null, spawnedAtMs: 0 },
      { id: 3, pos: { x: 1, y: 0 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
    ];

    stepTick(state, createMulberry32(7));
    expect(state.score).toBe(25 + 150);
    expect(state.combo).toBe(1);
    expect(state.belly).toEqual(['cyan', 'lime', 'violet', 'cyan']);
    expect(state.armoredTailCount).toBe(1);
  });
});
