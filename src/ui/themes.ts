import type { AppleColor } from '../game/constants';

export type ThemeId = 'arcade' | 'paper' | 'phosphor' | 'neon';

export const THEME_ORDER: readonly ThemeId[] = ['arcade', 'paper', 'phosphor', 'neon'];

export interface AppleVisualToken {
  fill: string;
  highlight: string;
  shadow: string;
  ink: string;
}

export interface ThemeUiTokens {
  bgPage: string;
  bgPanel: string;
  bgInset: string;
  border: string;
  borderStrong: string;
  shadow: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentInk: string;
  gold: string;
  goldInk: string;
  danger: string;
  scanlineAlpha: string;
}

export interface ThemeBoardTokens {
  bg: string;
  alt: string;
  gridTick: string;
  frameBorder: string;
  combo1: string;
  comboHot: string;
  headFill: string;
  headStroke: string;
  eyeColor: string;
  tongueColor: string;
  goldLight: string;
  goldMid: string;
  goldDark: string;
  goldRivet: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  metaThemeColor: string;
  ui: ThemeUiTokens;
  board: ThemeBoardTokens;
  apples: Record<AppleColor, AppleVisualToken>;
}

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  arcade: {
    id: 'arcade',
    name: 'PICO DARK',
    metaThemeColor: '#0d0d12',
    ui: {
      bgPage: '#0d0d12',
      bgPanel: '#14151f',
      bgInset: '#0b0c12',
      border: '#2b2e42',
      borderStrong: '#4f5578',
      shadow: '#040407',
      ink: '#f4f1ea',
      inkMuted: '#8b90a8',
      accent: '#29adff',
      accentInk: '#090a0f',
      gold: '#ffec27',
      goldInk: '#171100',
      danger: '#ff004d',
      scanlineAlpha: '0.07',
    },
    board: {
      bg: '#11121a',
      alt: '#161822',
      gridTick: '#2b2e42',
      frameBorder: '#2b2e42',
      combo1: '#29adff',
      comboHot: '#ffec27',
      headFill: '#f4f1ea',
      headStroke: '#29adff',
      eyeColor: '#0d0d12',
      tongueColor: '#ff004d',
      goldLight: '#fff7a8',
      goldMid: '#ffec27',
      goldDark: '#c98a00',
      goldRivet: '#4f3300',
    },
    apples: {
      red: { fill: '#ff004d', highlight: '#ff77a8', shadow: '#a30031', ink: '#f4f1ea' },
      cyan: { fill: '#29adff', highlight: '#8be0ff', shadow: '#0d68a8', ink: '#0d0d12' },
      lime: { fill: '#00e436', highlight: '#8bff8d', shadow: '#008751', ink: '#0d0d12' },
      violet: { fill: '#c262ff', highlight: '#e4b3ff', shadow: '#7429ab', ink: '#f4f1ea' },
      rainbow: { fill: '#f4f1ea', highlight: '#ffffff', shadow: '#8b90a8', ink: '#0d0d12' },
    },
  },
  paper: {
    id: 'paper',
    name: 'POCKET PAPER',
    metaThemeColor: '#ece6d9',
    ui: {
      bgPage: '#ece6d9',
      bgPanel: '#f6f2e8',
      bgInset: '#e4dccb',
      border: '#26231f',
      borderStrong: '#181614',
      shadow: '#26231f',
      ink: '#181614',
      inkMuted: '#625c53',
      accent: '#1a66d6',
      accentInk: '#f6f2e8',
      gold: '#d48806',
      goldInk: '#f6f2e8',
      danger: '#d92638',
      scanlineAlpha: '0',
    },
    board: {
      bg: '#e4dccb',
      alt: '#dcd3c0',
      gridTick: '#9a9182',
      frameBorder: '#26231f',
      combo1: '#1a66d6',
      comboHot: '#d48806',
      headFill: '#181614',
      headStroke: '#1a66d6',
      eyeColor: '#f6f2e8',
      tongueColor: '#d92638',
      goldLight: '#f6cc52',
      goldMid: '#d48806',
      goldDark: '#8c5300',
      goldRivet: '#26231f',
    },
    apples: {
      red: { fill: '#d92638', highlight: '#f2727f', shadow: '#8c1420', ink: '#f6f2e8' },
      cyan: { fill: '#1a66d6', highlight: '#6ca0f0', shadow: '#0e3d85', ink: '#f6f2e8' },
      lime: { fill: '#168f48', highlight: '#5ec985', shadow: '#0c572b', ink: '#f6f2e8' },
      violet: { fill: '#8a34c9', highlight: '#c082f0', shadow: '#541b80', ink: '#f6f2e8' },
      rainbow: { fill: '#181614', highlight: '#524d46', shadow: '#000000', ink: '#f6f2e8' },
    },
  },
  phosphor: {
    id: 'phosphor',
    name: 'CRT PHOSPHOR',
    metaThemeColor: '#070d0b',
    ui: {
      bgPage: '#070d0b',
      bgPanel: '#0d1714',
      bgInset: '#060c0a',
      border: '#1f3b31',
      borderStrong: '#386b58',
      shadow: '#020504',
      ink: '#e2fff3',
      inkMuted: '#6b9987',
      accent: '#00f0b5',
      accentInk: '#06120e',
      gold: '#ffb800',
      goldInk: '#171000',
      danger: '#ff4d4d',
      scanlineAlpha: '0.1',
    },
    board: {
      bg: '#09120f',
      alt: '#0e1a16',
      gridTick: '#1f3b31',
      frameBorder: '#1f3b31',
      combo1: '#00f0b5',
      comboHot: '#ffb800',
      headFill: '#e2fff3',
      headStroke: '#00f0b5',
      eyeColor: '#070d0b',
      tongueColor: '#ff4d4d',
      goldLight: '#ffe07d',
      goldMid: '#ffb800',
      goldDark: '#9e6c00',
      goldRivet: '#291a00',
    },
    apples: {
      red: { fill: '#ff4d4d', highlight: '#ff9c9c', shadow: '#a61c1c', ink: '#070d0b' },
      cyan: { fill: '#00f0b5', highlight: '#85ffdf', shadow: '#008c68', ink: '#070d0b' },
      lime: { fill: '#a6ff00', highlight: '#d6ff85', shadow: '#5e9600', ink: '#070d0b' },
      violet: { fill: '#df5eff', highlight: '#f0adff', shadow: '#8c24a8', ink: '#070d0b' },
      rainbow: { fill: '#e2fff3', highlight: '#ffffff', shadow: '#6b9987', ink: '#070d0b' },
    },
  },
  neon: {
    id: 'neon',
    name: 'NEON',
    metaThemeColor: '#05030d',
    ui: {
      bgPage: '#05030d',
      bgPanel: '#0d0820',
      bgInset: '#060312',
      border: '#37206b',
      borderStrong: '#00f5ff',
      shadow: '#000000',
      ink: '#f7f4ff',
      inkMuted: '#9b85cf',
      accent: '#ff2a9d',
      accentInk: '#08020d',
      gold: '#fff01f',
      goldInk: '#141100',
      danger: '#ff2957',
      scanlineAlpha: '0.09',
    },
    board: {
      bg: '#080517',
      alt: '#0e0924',
      gridTick: '#4a2c8a',
      frameBorder: '#00f5ff',
      combo1: '#00f5ff',
      comboHot: '#ff2a9d',
      headFill: '#ffffff',
      headStroke: '#00f5ff',
      eyeColor: '#080517',
      tongueColor: '#ff2a9d',
      goldLight: '#ffff99',
      goldMid: '#fff01f',
      goldDark: '#c49a00',
      goldRivet: '#2b1f00',
    },
    apples: {
      red: { fill: '#ff1f6d', highlight: '#ff8cb8', shadow: '#99003b', ink: '#ffffff' },
      cyan: { fill: '#00f5ff', highlight: '#9efcff', shadow: '#008c99', ink: '#060312' },
      lime: { fill: '#39ff14', highlight: '#adff99', shadow: '#169900', ink: '#060312' },
      violet: { fill: '#bf40ff', highlight: '#e3a6ff', shadow: '#6b1299', ink: '#ffffff' },
      rainbow: { fill: '#ffffff', highlight: '#00f5ff', shadow: '#ff2a9d', ink: '#060312' },
    },
  },
};

export function applyThemeToDocument(theme: ThemeDefinition): void {
  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.style.setProperty('--bg-page', theme.ui.bgPage);
  root.style.setProperty('--bg-panel', theme.ui.bgPanel);
  root.style.setProperty('--bg-inset', theme.ui.bgInset);
  root.style.setProperty('--border', theme.ui.border);
  root.style.setProperty('--border-strong', theme.ui.borderStrong);
  root.style.setProperty('--shadow', theme.ui.shadow);
  root.style.setProperty('--ink', theme.ui.ink);
  root.style.setProperty('--ink-muted', theme.ui.inkMuted);
  root.style.setProperty('--accent', theme.ui.accent);
  root.style.setProperty('--accent-ink', theme.ui.accentInk);
  root.style.setProperty('--gold', theme.ui.gold);
  root.style.setProperty('--gold-ink', theme.ui.goldInk);
  root.style.setProperty('--danger', theme.ui.danger);
  root.style.setProperty('--scanline-alpha', theme.ui.scanlineAlpha);

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = theme.metaThemeColor;
  }
}
