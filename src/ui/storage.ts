import { STORAGE_KEYS, type SensitivityId } from '../game/constants';
import type { GameMode } from '../game/types';
import type { ThemeId } from './themes';

export type { ThemeId } from './themes';

const LEGACY_THEME_MAP: Record<string, ThemeId> = {
  arcade: 'arcade',
  paper: 'paper',
  phosphor: 'phosphor',
  neon: 'neon',
  synth: 'phosphor',
  solar: 'paper',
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
    return;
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

export function loadMutedPreference(): boolean {
  return safeGet(STORAGE_KEYS.muted) === 'true';
}

export function saveMutedPreference(muted: boolean): void {
  safeSet(STORAGE_KEYS.muted, String(muted));
}

export function loadThemePreference(): ThemeId {
  const raw = safeGet(STORAGE_KEYS.theme);
  if (raw && raw in LEGACY_THEME_MAP) {
    return LEGACY_THEME_MAP[raw];
  }
  return 'arcade';
}

export function saveThemePreference(theme: ThemeId): void {
  safeSet(STORAGE_KEYS.theme, theme);
}

export function loadSensitivityPreference(): SensitivityId {
  const raw = safeGet(STORAGE_KEYS.sensitivity);
  if (raw === 'low' || raw === 'mid' || raw === 'high') {
    return raw;
  }
  return 'mid';
}

export function saveSensitivityPreference(id: SensitivityId): void {
  safeSet(STORAGE_KEYS.sensitivity, id);
}
