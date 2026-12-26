import { STORAGE_KEYS } from '../game/constants';
import type { GameMode } from '../game/types';

export type ThemeId = 'neon' | 'synth' | 'solar';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  boardBg: string;
  boardAlt: string;
  gridLine: string;
  borderGlow: string;
  headFill: string;
  headStroke: string;
  eyeColor: string;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  neon: {
    id: 'neon',
    name: 'Neon Arcade',
    boardBg: '#0b101d',
    boardAlt: '#0e1526',
    gridLine: 'rgba(148, 163, 184, 0.08)',
    borderGlow: 'rgba(0, 229, 255, 0.35)',
    headFill: '#f8fafc',
    headStroke: '#00e5ff',
    eyeColor: '#090d16',
  },
  synth: {
    id: 'synth',
    name: 'Midnight Synth',
    boardBg: '#120a1f',
    boardAlt: '#170d28',
    gridLine: 'rgba(199, 77, 255, 0.11)',
    borderGlow: 'rgba(199, 77, 255, 0.4)',
    headFill: '#fdf4ff',
    headStroke: '#ff3b5c',
    eyeColor: '#12081c',
  },
  solar: {
    id: 'solar',
    name: 'High-Contrast',
    boardBg: '#07090e',
    boardAlt: '#0b0f17',
    gridLine: 'rgba(255, 255, 255, 0.12)',
    borderGlow: 'rgba(118, 255, 3, 0.35)',
    headFill: '#ffffff',
    headStroke: '#76ff03',
    eyeColor: '#000000',
  },
};

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore private browsing quota errors
  }
}

export function loadBestScore(mode: GameMode, dailyDateKey?: string | null): number {
  if (mode === 'daily' && dailyDateKey) {
    const raw = safeGet(`${STORAGE_KEYS.highScoreDaily}_${dailyDateKey}`);
    return raw ? Math.max(0, Number.parseInt(raw, 10) || 0) : 0;
  }
  const raw = safeGet(STORAGE_KEYS.highScoreOvergrowth);
  return raw ? Math.max(0, Number.parseInt(raw, 10) || 0) : 0;
}

export function saveBestScore(mode: GameMode, score: number, dailyDateKey?: string | null): number {
  const prev = loadBestScore(mode, dailyDateKey);
  const best = Math.max(prev, score);
  if (mode === 'daily' && dailyDateKey) {
    safeSet(`${STORAGE_KEYS.highScoreDaily}_${dailyDateKey}`, String(best));
  } else {
    safeSet(STORAGE_KEYS.highScoreOvergrowth, String(best));
  }
  return best;
}

export function loadDpadPreference(): boolean {
  const raw = safeGet(STORAGE_KEYS.dpadEnabled);
  if (raw !== null) return raw === 'true';
  // Default ON for touch-primary mobile devices, OFF on desktop
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse)').matches;
  }
  return false;
}

export function saveDpadPreference(enabled: boolean): void {
  safeSet(STORAGE_KEYS.dpadEnabled, String(enabled));
}

export function loadMutedPreference(): boolean {
  return safeGet(STORAGE_KEYS.muted) === 'true';
}

export function saveMutedPreference(muted: boolean): void {
  safeSet(STORAGE_KEYS.muted, String(muted));
}

export function loadThemePreference(): ThemeId {
  const raw = safeGet(STORAGE_KEYS.theme);
  if (raw === 'neon' || raw === 'synth' || raw === 'solar') return raw;
  return 'neon';
}

export function saveThemePreference(theme: ThemeId): void {
  safeSet(STORAGE_KEYS.theme, theme);
}
