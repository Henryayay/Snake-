export const GRID_SIZE = 16;
export const TOTAL_TILES = GRID_SIZE * GRID_SIZE;

export const BASE_TICK_MS = 155;
export const MIN_TICK_MS = 102;

export const MAX_INPUT_QUEUE = 2;

export const ACTIVE_REGULAR_APPLES = 2;
export const RAINBOW_EVERY_N_MATCHES = 2;
export const RAINBOW_LIFETIME_MS = 12_000;

export const COMBO_APPLE_BUDGET = 3;
export const HITSTOP_1X_MS = 75;
export const HITSTOP_COMBO_MS = 140;

export const SCORE_REGULAR_APPLE = 10;
export const SCORE_RAINBOW_APPLE = 25;
export const SCORE_GRAZE = 5;
export const MAX_GRAZES_PER_APPLE = 4;
export const MATCH_BASE_SCORE = 150;

export const SWIPE_MOVE_THRESHOLD_PX = 22;
export const SWIPE_RELEASE_THRESHOLD_PX = 15;
export const SWIPE_AXIS_RATIO = 1.2;
export const SWIPE_GRACE_MS = 75;
export const SWIPE_DRAG_THRESHOLD_PX = 38;
export const SWIPE_DRAG_AXIS_RATIO = 1.35;

export type SensitivityId = 'low' | 'mid' | 'high';

export const SENSITIVITY_ORDER: readonly SensitivityId[] = ['low', 'mid', 'high'];

export interface SwipePreset {
  label: string;
  moveThreshold: number;
  releaseThreshold: number;
  axisRatio: number;
  graceMs: number;
  dragThreshold: number;
  dragAxisRatio: number;
}

export const SENSITIVITY_PRESETS: Record<SensitivityId, SwipePreset> = {
  low: {
    label: 'LOW',
    moveThreshold: 32,
    releaseThreshold: 24,
    axisRatio: 1.28,
    graceMs: 95,
    dragThreshold: 48,
    dragAxisRatio: 1.35,
  },
  mid: {
    label: 'MID',
    moveThreshold: 22,
    releaseThreshold: 15,
    axisRatio: 1.2,
    graceMs: 75,
    dragThreshold: 38,
    dragAxisRatio: 1.35,
  },
  high: {
    label: 'HIGH',
    moveThreshold: 16,
    releaseThreshold: 12,
    axisRatio: 1.15,
    graceMs: 55,
    dragThreshold: 28,
    dragAxisRatio: 1.3,
  },
};

export const REGULAR_COLORS = ['red', 'cyan', 'lime', 'violet'] as const;

export type RegularColor = (typeof REGULAR_COLORS)[number];
export type AppleColor = RegularColor | 'rainbow';
export type ShapeKind = 'diamond' | 'circle' | 'triangle' | 'square' | 'star';

export interface ColorMeta {
  hex: string;
  glow: string;
  ink: string;
  shape: ShapeKind;
  label: string;
}

export const COLOR_META: Record<AppleColor, ColorMeta> = {
  red: {
    hex: '#ff3b5c',
    glow: 'rgba(255, 59, 92, 0.55)',
    ink: '#ffffff',
    shape: 'diamond',
    label: 'Red',
  },
  cyan: {
    hex: '#00e5ff',
    glow: 'rgba(0, 229, 255, 0.55)',
    ink: '#07131a',
    shape: 'circle',
    label: 'Cyan',
  },
  lime: {
    hex: '#76ff03',
    glow: 'rgba(118, 255, 3, 0.55)',
    ink: '#0a1604',
    shape: 'triangle',
    label: 'Lime',
  },
  violet: {
    hex: '#c74dff',
    glow: 'rgba(199, 77, 255, 0.55)',
    ink: '#ffffff',
    shape: 'square',
    label: 'Violet',
  },
  rainbow: {
    hex: '#ffffff',
    glow: 'rgba(255, 255, 255, 0.75)',
    ink: '#0a0e17',
    shape: 'star',
    label: 'Rainbow',
  },
};

export const STORAGE_KEYS = {
  highScoreOvergrowth: 'overgrowth_best_score_v1',
  highScoreDaily: 'overgrowth_daily_best_v1',
  muted: 'overgrowth_muted_v1',
  theme: 'overgrowth_theme_v1',
  sensitivity: 'overgrowth_sensitivity_v1',
} as const;
