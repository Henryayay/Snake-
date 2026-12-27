import type { AppleColor, RegularColor } from './constants';

export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface Point {
  x: number;
  y: number;
}

export interface Apple {
  id: number;
  pos: Point;
  color: AppleColor;
  remainingMs: number | null;
  spawnedAtMs: number;
}

export type GameStatus = 'title' | 'playing' | 'paused' | 'gameover' | 'victory';
export type GameMode = 'overgrowth' | 'daily';
export type GameOverReason = 'wall' | 'self' | 'victory';

export interface GameState {
  status: GameStatus;
  mode: GameMode;
  dailyDateKey: string | null;
  segments: Point[];
  prevSegments: Point[];
  direction: Direction;
  prevDirection: Direction;
  didTurnThisTick: boolean;
  inputQueue: Direction[];
  belly: AppleColor[];
  armoredTailCount: number;
  apples: Apple[];
  nextAppleId: number;
  score: number;
  combo: number;
  maxCombo: number;
  applesSinceMatch: number;
  hitstopMs: number;
  tickMs: number;
  tickAccumulatorMs: number;
  elapsedMs: number;
  totalMatches: number;
  applesEaten: number;
  grazesSinceApple: number;
  totalGrazes: number;
  goldTailsShattered: number;
  gameOverReason: GameOverReason | null;
}

export type GameEvent =
  | {
      type: 'apple_eaten';
      pos: Point;
      color: AppleColor;
      points: number;
    }
  | {
      type: 'graze';
      headPos: Point;
      bodyPos: Point;
      points: number;
      grazesSinceApple: number;
    }
  | {
      type: 'match_pop';
      positions: Point[];
      resolvedColor: RegularColor | 'rainbow';
      matchedCount: number;
      combo: number;
      points: number;
      hitstopMs: number;
      goldAdded: boolean;
      goldTailPos: Point | null;
      goldShatteredPos: Point | null;
    }
  | {
      type: 'rainbow_spawned';
      pos: Point;
    }
  | {
      type: 'rainbow_expired';
      pos: Point;
    }
  | {
      type: 'combo_expired';
      previousCombo: number;
    }
  | {
      type: 'game_over';
      reason: GameOverReason;
      headPos: Point;
    };
