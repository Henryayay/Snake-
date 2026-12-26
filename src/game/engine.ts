import {
  ACTIVE_REGULAR_APPLES,
  BASE_TICK_MS,
  COMBO_WINDOW_MS,
  GRID_SIZE,
  HITSTOP_1X_MS,
  HITSTOP_COMBO_MS,
  MATCH_BASE_SCORE,
  MAX_GRAZES_PER_APPLE,
  MAX_INPUT_QUEUE,
  MIN_TICK_MS,
  RAINBOW_EVERY_N_MATCHES,
  RAINBOW_LIFETIME_MS,
  REGULAR_COLORS,
  SCORE_GRAZE,
  SCORE_RAINBOW_APPLE,
  SCORE_REGULAR_APPLE,
  TOTAL_TILES,
  type RegularColor,
} from './constants';
import { findBellyMatch } from './match3';
import { mathRng, type Rng } from './rng';
import type { Apple, Direction, GameEvent, GameMode, GameState, Point } from './types';

export const DIRECTION_VECTORS: Record<Direction, Point> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

export function isOppositeDirection(a: Direction, b: Direction): boolean {
  return (
    (a === 'UP' && b === 'DOWN') ||
    (a === 'DOWN' && b === 'UP') ||
    (a === 'LEFT' && b === 'RIGHT') ||
    (a === 'RIGHT' && b === 'LEFT')
  );
}

export function pointsEqual(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export function computeTickMs(snakeLength: number, totalMatches: number): number {
  const extraLength = Math.max(0, snakeLength - 3);
  const reduction = extraLength * 1.4 + totalMatches * 2.2;
  return Math.max(MIN_TICK_MS, Math.round(BASE_TICK_MS - reduction));
}

export function computeMatchScore(combo: number): number {
  return MATCH_BASE_SCORE * combo * combo;
}

function pickRandom<T>(items: readonly T[], rng: Rng): T {
  const index = Math.min(items.length - 1, Math.floor(rng.next() * items.length));
  return items[index];
}

function findEmptyTiles(state: GameState): Point[] {
  const occupied = new Set<number>();
  for (const seg of state.segments) {
    occupied.add(seg.y * GRID_SIZE + seg.x);
  }
  for (const apple of state.apples) {
    occupied.add(apple.pos.y * GRID_SIZE + apple.pos.x);
  }

  const empty: Point[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (!occupied.has(y * GRID_SIZE + x)) {
        empty.push({ x, y });
      }
    }
  }
  return empty;
}

export function spawnRegularApple(state: GameState, rng: Rng = mathRng): Apple | null {
  const empty = findEmptyTiles(state);
  if (empty.length === 0) return null;

  const pos = pickRandom(empty, rng);
  const color: RegularColor = pickRandom(REGULAR_COLORS, rng);
  const apple: Apple = {
    id: state.nextAppleId++,
    pos,
    color,
    remainingMs: null,
    spawnedAtMs: state.elapsedMs,
  };
  state.apples.push(apple);
  return apple;
}

export function spawnOrRefreshRainbowApple(state: GameState, rng: Rng = mathRng): Apple | null {
  const existing = state.apples.find((a) => a.color === 'rainbow');
  if (existing) {
    existing.remainingMs = RAINBOW_LIFETIME_MS;
    existing.spawnedAtMs = state.elapsedMs;
    return existing;
  }

  const empty = findEmptyTiles(state);
  if (empty.length === 0) return null;

  const pos = pickRandom(empty, rng);
  const apple: Apple = {
    id: state.nextAppleId++,
    pos,
    color: 'rainbow',
    remainingMs: RAINBOW_LIFETIME_MS,
    spawnedAtMs: state.elapsedMs,
  };
  state.apples.push(apple);
  return apple;
}

export function maintainRegularApples(state: GameState, rng: Rng = mathRng): void {
  let regularCount = state.apples.filter((a) => a.color !== 'rainbow').length;
  while (regularCount < ACTIVE_REGULAR_APPLES) {
    const spawned = spawnRegularApple(state, rng);
    if (!spawned) break;
    regularCount++;
  }
}

export function createInitialState(
  options: {
    mode?: GameMode;
    dailyDateKey?: string | null;
    status?: GameState['status'];
    rng?: Rng;
  } = {},
): GameState {
  const rng = options.rng ?? mathRng;
  const firstColor = pickRandom(REGULAR_COLORS, rng);
  const secondChoices = REGULAR_COLORS.filter((c) => c !== firstColor);
  const secondColor = pickRandom(secondChoices, rng);

  const startSegments: Point[] = [
    { x: 7, y: 8 },
    { x: 6, y: 8 },
    { x: 5, y: 8 },
  ];

  const state: GameState = {
    status: options.status ?? 'title',
    mode: options.mode ?? 'overgrowth',
    dailyDateKey: options.dailyDateKey ?? null,
    segments: startSegments.map((p) => ({ ...p })),
    prevSegments: startSegments.map((p) => ({ ...p })),
    direction: 'RIGHT',
    inputQueue: [],
    belly: [firstColor, secondColor],
    armoredTailCount: 0,
    apples: [],
    nextAppleId: 1,
    score: 0,
    combo: 0,
    maxCombo: 0,
    comboTimerMs: 0,
    hitstopMs: 0,
    tickMs: BASE_TICK_MS,
    tickAccumulatorMs: 0,
    elapsedMs: 0,
    totalMatches: 0,
    applesEaten: 0,
    grazesSinceApple: 0,
    totalGrazes: 0,
    goldTailsShattered: 0,
    gameOverReason: null,
  };

  maintainRegularApples(state, rng);
  return state;
}

export function queueDirection(state: GameState, nextDir: Direction): boolean {
  if (state.status !== 'playing') return false;
  if (state.inputQueue.length >= MAX_INPUT_QUEUE) return false;

  const refDir =
    state.inputQueue.length > 0
      ? state.inputQueue[state.inputQueue.length - 1]
      : state.direction;

  if (nextDir === refDir || isOppositeDirection(nextDir, refDir)) {
    return false;
  }

  state.inputQueue.push(nextDir);
  return true;
}

function findBodyGraze(segments: readonly Point[]): Point | null {
  if (segments.length < 3) return null;
  const head = segments[0];

  for (let i = 2; i < segments.length; i++) {
    const seg = segments[i];
    const dist = Math.abs(head.x - seg.x) + Math.abs(head.y - seg.y);
    if (dist === 1) {
      return { ...seg };
    }
  }
  return null;
}

export function stepTick(state: GameState, rng: Rng = mathRng): GameEvent[] {
  if (state.status !== 'playing') return [];

  const events: GameEvent[] = [];
  state.prevSegments = state.segments.map((p) => ({ ...p }));

  if (state.inputQueue.length > 0) {
    const queued = state.inputQueue.shift()!;
    if (!isOppositeDirection(queued, state.direction)) {
      state.direction = queued;
    }
  }

  const delta = DIRECTION_VECTORS[state.direction];
  const head = state.segments[0];
  const nextHead: Point = {
    x: head.x + delta.x,
    y: head.y + delta.y,
  };

  // Wall collision
  if (nextHead.x < 0 || nextHead.x >= GRID_SIZE || nextHead.y < 0 || nextHead.y >= GRID_SIZE) {
    state.status = 'gameover';
    state.gameOverReason = 'wall';
    events.push({ type: 'game_over', reason: 'wall', headPos: { ...head } });
    return events;
  }

  const appleIndex = state.apples.findIndex((a) => pointsEqual(a.pos, nextHead));
  const willEat = appleIndex !== -1;

  // Self collision (vacating tail tip is safe when not eating)
  const bodyCheckLimit = willEat ? state.segments.length : state.segments.length - 1;
  for (let i = 0; i < bodyCheckLimit; i++) {
    if (pointsEqual(state.segments[i], nextHead)) {
      state.status = 'gameover';
      state.gameOverReason = 'self';
      events.push({ type: 'game_over', reason: 'self', headPos: { ...nextHead } });
      return events;
    }
  }

  // Advance head
  state.segments.unshift(nextHead);

  if (willEat) {
    const eaten = state.apples.splice(appleIndex, 1)[0];
    state.applesEaten += 1;
    state.grazesSinceApple = 0;

    const eatPoints = eaten.color === 'rainbow' ? SCORE_RAINBOW_APPLE : SCORE_REGULAR_APPLE;
    state.score += eatPoints;

    // Front-loading belly: eaten apple enters immediately behind the head
    state.belly.unshift(eaten.color);

    events.push({
      type: 'apple_eaten',
      pos: { ...eaten.pos },
      color: eaten.color,
      points: eatPoints,
    });

    // Resolve Match-3 digestion (supports chain combos if collapsing segments form another match)
    let match = findBellyMatch(state.belly);
    while (match !== null) {
      const matchedPositions = state.segments
        .slice(1 + match.start, 1 + match.start + match.length)
        .map((p) => ({ ...p }));

      state.belly.splice(match.start, match.length);
      state.totalMatches += 1;

      if (state.comboTimerMs > 0) {
        state.combo += 1;
      } else {
        state.combo = 1;
      }
      state.comboTimerMs = COMBO_WINDOW_MS;
      if (state.combo > state.maxCombo) {
        state.maxCombo = state.combo;
      }

      const matchPoints = computeMatchScore(state.combo);
      state.score += matchPoints;

      const hitstop = state.combo === 1 ? HITSTOP_1X_MS : HITSTOP_COMBO_MS;
      state.hitstopMs = Math.max(state.hitstopMs, hitstop);

      let goldAdded = false;
      let goldShatteredPos: Point | null = null;

      if (state.combo === 1) {
        // 1x Match-3 fuses 3 belly segments into +1 permanent Gold Tail scale
        state.armoredTailCount += 1;
        goldAdded = true;
      } else if (state.armoredTailCount > 0) {
        // 2x+ Combo shatters & removes 1 permanent Gold Tail scale
        goldShatteredPos = { ...state.segments[state.segments.length - 1] };
        state.armoredTailCount -= 1;
        state.goldTailsShattered += 1;
      }

      // Trim physical tail to match exact head + belly + gold tail length
      const targetLength = 1 + state.belly.length + state.armoredTailCount;
      while (state.segments.length > targetLength) {
        state.segments.pop();
      }

      const goldTailPos =
        goldAdded && state.segments.length > 0
          ? { ...state.segments[state.segments.length - 1] }
          : null;

      events.push({
        type: 'match_pop',
        positions: matchedPositions,
        resolvedColor: match.resolvedColor,
        matchedCount: match.length,
        combo: state.combo,
        points: matchPoints,
        hitstopMs: hitstop,
        goldAdded,
        goldTailPos,
        goldShatteredPos,
      });

      if (state.totalMatches % RAINBOW_EVERY_N_MATCHES === 0) {
        const rainbow = spawnOrRefreshRainbowApple(state, rng);
        if (rainbow) {
          events.push({ type: 'rainbow_spawned', pos: { ...rainbow.pos } });
        }
      }

      match = findBellyMatch(state.belly);
    }

    // Keep 2 random regular apples on the board
    maintainRegularApples(state, rng);

    // Check full-board victory
    if (state.segments.length >= TOTAL_TILES) {
      state.status = 'victory';
      state.gameOverReason = 'victory';
      events.push({ type: 'game_over', reason: 'victory', headPos: { ...nextHead } });
      return events;
    }
  } else {
    state.segments.pop();

    // Body-only graze check (non-neck segments index >= 2, max 4 per apple eaten)
    if (state.grazesSinceApple < MAX_GRAZES_PER_APPLE) {
      const grazedBodyPos = findBodyGraze(state.segments);
      if (grazedBodyPos) {
        state.grazesSinceApple += 1;
        state.totalGrazes += 1;
        state.score += SCORE_GRAZE;
        events.push({
          type: 'graze',
          headPos: { ...nextHead },
          bodyPos: grazedBodyPos,
          points: SCORE_GRAZE,
          grazesSinceApple: state.grazesSinceApple,
        });
      }
    }
  }

  state.tickMs = computeTickMs(state.segments.length, state.totalMatches);
  return events;
}

export function advanceSimulation(
  state: GameState,
  dtMs: number,
  rng: Rng = mathRng,
): GameEvent[] {
  if (state.status !== 'playing' || dtMs <= 0) return [];

  const events: GameEvent[] = [];
  const clampedDt = Math.min(dtMs, 250);
  state.elapsedMs += clampedDt;

  // Hitstop freeze-frame pauses ticks and countdowns briefly for arcade impact
  if (state.hitstopMs > 0) {
    state.hitstopMs = Math.max(0, state.hitstopMs - clampedDt);
    return events;
  }

  // Update 7-second combo countdown bar
  if (state.comboTimerMs > 0) {
    state.comboTimerMs = Math.max(0, state.comboTimerMs - clampedDt);
    if (state.comboTimerMs === 0 && state.combo > 0) {
      const previousCombo = state.combo;
      state.combo = 0;
      events.push({ type: 'combo_expired', previousCombo });
    }
  }

  // Update Rainbow apple 12-second timer (pauses automatically when game is paused)
  for (let i = state.apples.length - 1; i >= 0; i--) {
    const apple = state.apples[i];
    if (apple.color === 'rainbow' && apple.remainingMs !== null) {
      apple.remainingMs -= clampedDt;
      if (apple.remainingMs <= 0) {
        state.apples.splice(i, 1);
        events.push({ type: 'rainbow_expired', pos: { ...apple.pos } });
      }
    }
  }

  // Step discrete movement ticks
  state.tickAccumulatorMs += clampedDt;
  while (state.tickAccumulatorMs >= state.tickMs && state.status === 'playing') {
    state.tickAccumulatorMs -= state.tickMs;
    const tickEvents = stepTick(state, rng);
    events.push(...tickEvents);
    if (state.hitstopMs > 0) {
      break;
    }
  }

  return events;
}
