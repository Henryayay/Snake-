import { SoundEngine, triggerHaptic } from '../audio/sfx';
import {
  COLOR_META,
  COMBO_WINDOW_MS,
  REGULAR_COLORS,
  type AppleColor,
  type ShapeKind,
} from '../game/constants';
import { advanceSimulation, createInitialState, queueDirection } from '../game/engine';
import { createMulberry32, getDailySeedInfo, mathRng, type Rng } from '../game/rng';
import type { Direction, GameEvent, GameMode, GameState } from '../game/types';
import { InputController } from '../input/controller';
import { EffectsManager } from '../render/effects';
import { BoardRenderer } from '../render/renderer';
import {
  THEMES,
  loadBestScore,
  loadDpadPreference,
  loadMutedPreference,
  loadThemePreference,
  saveBestScore,
  saveDpadPreference,
  saveMutedPreference,
  saveThemePreference,
  type ThemeId,
} from './storage';

function shapeSvg(shape: ShapeKind, color: string, size = 12): string {
  switch (shape) {
    case 'diamond':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><polygon points="12,2 22,12 12,22 2,12" fill="${color}"/></svg>`;
    case 'circle':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="${color}"/></svg>`;
    case 'triangle':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><polygon points="12,3 22,20 2,20" fill="${color}"/></svg>`;
    case 'square':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" fill="${color}"/></svg>`;
    case 'star':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><polygon points="12,2 15,9 22,9 16.5,13.5 18.5,21 12,16.5 5.5,21 7.5,13.5 2,9 9,9" fill="${color}"/></svg>`;
  }
}

const THEME_ORDER: ThemeId[] = ['neon', 'synth', 'solar'];

export class OvergrowthApp {
  private root: HTMLElement;
  private state: GameState;
  private rng: Rng = mathRng;
  private mode: GameMode = 'overgrowth';
  private bestScore = 0;
  private isNewBest = false;
  private dpadEnabled: boolean;
  private themeId: ThemeId;
  private showRules = false;

  private sound: SoundEngine;
  private effects = new EffectsManager();
  private renderer!: BoardRenderer;
  private input!: InputController;

  private rafId = 0;
  private lastFrameMs = 0;
  private toastTimeout = 0;

  // Cached DOM references
  private shellEl!: HTMLElement;
  private scoreValEl!: HTMLElement;
  private bestValEl!: HTMLElement;
  private goldValEl!: HTMLElement;
  private comboBadgeEl!: HTMLElement;
  private comboFillEl!: HTMLElement;
  private comboTimerEl!: HTMLElement;
  private bellyStripEl!: HTMLElement;
  private rainbowPillEl!: HTMLElement;
  private dpadToggleBtn!: HTMLButtonElement;
  private muteToggleBtn!: HTMLButtonElement;
  private themeToggleBtn!: HTMLButtonElement;
  private pauseToggleBtn!: HTMLButtonElement;
  private overlayEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private lastBellySignature = '';

  constructor(root: HTMLElement) {
    this.root = root;
    this.dpadEnabled = loadDpadPreference();
    this.themeId = loadThemePreference();
    this.sound = new SoundEngine(loadMutedPreference());
    this.bestScore = loadBestScore('overgrowth');
    this.state = createInitialState({ mode: 'overgrowth', status: 'title', rng: this.rng });

    this.mountDOM();
    this.setupSubsystems();
    this.syncHud();
    this.renderOverlay();
    this.startLoop();
  }

  private mountDOM(): void {
    this.root.innerHTML = `
      <div class="shell" data-dpad="${this.dpadEnabled ? 'true' : 'false'}">
        <header class="hud-top">
          <div class="scores-group">
            <div class="stat-block">
              <span class="stat-label">Score</span>
              <span class="stat-value score-val" id="hud-score">0</span>
            </div>
            <div class="stat-block">
              <span class="stat-label" id="hud-best-label">Best</span>
              <span class="stat-value best-val" id="hud-best">${this.bestScore}</span>
            </div>
            <div class="stat-block" title="Permanent Gold Tail Scales">
              <span class="stat-label">Gold Tail</span>
              <span class="stat-value gold-val" id="hud-gold">0</span>
            </div>
          </div>
          <div class="actions-group">
            <button class="icon-btn" id="btn-dpad" aria-label="Toggle on-screen D-pad" aria-pressed="${this.dpadEnabled}" title="Toggle D-Pad">🎮</button>
            <button class="icon-btn" id="btn-mute" aria-label="Toggle sound" aria-pressed="${this.sound.isMuted()}" title="Sound">${this.sound.isMuted() ? '🔇' : '🔊'}</button>
            <button class="icon-btn" id="btn-theme" aria-label="Switch color theme" title="Theme">🎨</button>
            <button class="icon-btn" id="btn-rules" aria-label="How to play" title="How to Play">?</button>
            <button class="icon-btn" id="btn-pause" aria-label="Toggle pause" title="Pause" disabled>⏸</button>
          </div>
        </header>

        <section class="hud-status" aria-label="Combo and Belly Status">
          <div class="combo-row">
            <span class="combo-badge" id="combo-badge" data-level="0">NO COMBO</span>
            <div class="combo-track">
              <div class="combo-fill" id="combo-fill" data-hot="false"></div>
            </div>
            <span class="combo-timer-text" id="combo-timer">0.0s</span>
          </div>
          <div class="belly-row">
            <div class="belly-strip" id="belly-strip"></div>
            <span class="rainbow-pill" id="rainbow-pill">★ 12.0s</span>
          </div>
        </section>

        <main class="board-stage" id="board-stage">
          <div class="board-frame" id="board-frame">
            <canvas id="game-canvas" aria-label="Snake Match-3 Overgrowth board"></canvas>
            <div class="overlay" id="game-overlay"></div>
          </div>
        </main>

        <div class="dpad-wrap">
          <div class="dpad-pad" id="dpad-pad" role="group" aria-label="Directional pad">
            <button type="button" class="dpad-btn dpad-up" data-dir="UP" aria-label="Up">▲</button>
            <button type="button" class="dpad-btn dpad-left" data-dir="LEFT" aria-label="Left">◀</button>
            <div class="dpad-center" aria-hidden="true"></div>
            <button type="button" class="dpad-btn dpad-right" data-dir="RIGHT" aria-label="Right">▶</button>
            <button type="button" class="dpad-btn dpad-down" data-dir="DOWN" aria-label="Down">▼</button>
          </div>
        </div>
      </div>
      <div class="toast" id="toast" role="status" aria-live="polite"></div>
    `;

    this.shellEl = this.root.querySelector('.shell')!;
    this.scoreValEl = this.root.querySelector('#hud-score')!;
    this.bestValEl = this.root.querySelector('#hud-best')!;
    this.goldValEl = this.root.querySelector('#hud-gold')!;
    this.comboBadgeEl = this.root.querySelector('#combo-badge')!;
    this.comboFillEl = this.root.querySelector('#combo-fill')!;
    this.comboTimerEl = this.root.querySelector('#combo-timer')!;
    this.bellyStripEl = this.root.querySelector('#belly-strip')!;
    this.rainbowPillEl = this.root.querySelector('#rainbow-pill')!;
    this.dpadToggleBtn = this.root.querySelector('#btn-dpad')!;
    this.muteToggleBtn = this.root.querySelector('#btn-mute')!;
    this.themeToggleBtn = this.root.querySelector('#btn-theme')!;
    this.pauseToggleBtn = this.root.querySelector('#btn-pause')!;
    this.overlayEl = this.root.querySelector('#game-overlay')!;
    this.toastEl = this.root.querySelector('#toast')!;
  }

  private setupSubsystems(): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    const boardStage = this.root.querySelector<HTMLElement>('#board-stage')!;
    const boardFrame = this.root.querySelector<HTMLElement>('#board-frame')!;
    const dpadPad = this.root.querySelector<HTMLElement>('#dpad-pad')!;
    const rulesBtn = this.root.querySelector<HTMLButtonElement>('#btn-rules')!;

    this.renderer = new BoardRenderer(canvas);
    this.renderer.observe(boardStage);

    this.input = new InputController({
      onFirstGesture: () => this.sound.unlock(),
      onDirection: (dir) => this.handleDirectionInput(dir),
      onTogglePause: () => this.togglePause(),
      onConfirm: () => {
        if (this.showRules) {
          this.showRules = false;
          this.renderOverlay();
          return;
        }
        if (
          this.state.status === 'title' ||
          this.state.status === 'gameover' ||
          this.state.status === 'victory'
        ) {
          this.startNewGame(this.mode);
        } else if (this.state.status === 'paused') {
          this.resumeGame();
        }
      },
    });

    this.input.attachKeyboard();
    this.input.attachSwipeSurface(boardFrame);
    this.input.attachDpad(dpadPad);

    this.dpadToggleBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.dpadEnabled = !this.dpadEnabled;
      saveDpadPreference(this.dpadEnabled);
      this.shellEl.dataset.dpad = this.dpadEnabled ? 'true' : 'false';
      this.dpadToggleBtn.setAttribute('aria-pressed', String(this.dpadEnabled));
      window.requestAnimationFrame(() => this.renderer.syncNow());
      this.showToast(this.dpadEnabled ? 'On-screen D-pad ON' : 'Swipe-only mode ON');
    });

    this.muteToggleBtn.addEventListener('click', () => {
      this.sound.unlock();
      const nextMuted = !this.sound.isMuted();
      this.sound.setMuted(nextMuted);
      saveMutedPreference(nextMuted);
      this.muteToggleBtn.textContent = nextMuted ? '🔇' : '🔊';
      this.muteToggleBtn.setAttribute('aria-pressed', String(nextMuted));
      this.showToast(nextMuted ? 'Sound muted' : 'Sound enabled');
    });

    this.themeToggleBtn.addEventListener('click', () => {
      this.sound.unlock();
      const idx = THEME_ORDER.indexOf(this.themeId);
      this.themeId = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
      saveThemePreference(this.themeId);
      this.showToast(`Theme: ${THEMES[this.themeId].name}`);
    });

    rulesBtn.addEventListener('click', () => {
      this.sound.unlock();
      if (this.state.status === 'playing') {
        this.state.status = 'paused';
      }
      this.showRules = !this.showRules;
      this.syncHud();
      this.renderOverlay();
    });

    this.pauseToggleBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.togglePause();
    });

    // Auto-pause on tab hide / mobile app switch (pauses Rainbow & Combo timers!)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state.status === 'playing') {
        this.state.status = 'paused';
        this.syncHud();
        this.renderOverlay();
      }
    });
  }

  private handleDirectionInput(dir: Direction): void {
    if (this.showRules) return;
    if (this.state.status === 'title') {
      this.startNewGame(this.mode);
      queueDirection(this.state, dir);
      return;
    }
    if (this.state.status !== 'playing') return;
    if (queueDirection(this.state, dir)) {
      this.sound.playTurn();
    }
  }

  private startNewGame(mode: GameMode): void {
    this.mode = mode;
    this.showRules = false;
    this.isNewBest = false;

    let dailyDateKey: string | null = null;
    if (mode === 'daily') {
      const info = getDailySeedInfo();
      dailyDateKey = info.dateKey;
      this.rng = createMulberry32(info.seed);
    } else {
      this.rng = mathRng;
    }

    this.bestScore = loadBestScore(mode, dailyDateKey);
    this.effects.clear();
    this.state = createInitialState({
      mode,
      dailyDateKey,
      status: 'playing',
      rng: this.rng,
    });
    this.lastBellySignature = '';
    this.syncHud();
    this.renderOverlay();
  }

  private togglePause(): void {
    if (this.showRules) {
      this.showRules = false;
      this.syncHud();
      this.renderOverlay();
      return;
    }
    if (this.state.status === 'playing') {
      this.state.status = 'paused';
      this.syncHud();
      this.renderOverlay();
    } else if (this.state.status === 'paused') {
      this.resumeGame();
    }
  }

  private resumeGame(): void {
    if (this.state.status !== 'paused') return;
    this.showRules = false;
    this.state.status = 'playing';
    this.lastFrameMs = performance.now();
    this.syncHud();
    this.renderOverlay();
  }

  private processEvents(events: GameEvent[]): void {
    for (const ev of events) {
      this.effects.handleEvent(ev);

      switch (ev.type) {
        case 'apple_eaten':
          this.sound.playEat(ev.color === 'rainbow');
          triggerHaptic(ev.color === 'rainbow' ? [14, 24, 14] : 10);
          break;
        case 'graze':
          this.sound.playGraze();
          break;
        case 'match_pop':
          this.sound.playMatch(ev.combo, ev.goldAdded, Boolean(ev.goldShatteredPos));
          triggerHaptic(ev.combo >= 2 ? [24, 30, 36] : 22);
          break;
        case 'rainbow_spawned':
          this.sound.playRainbowSpawn();
          break;
        case 'combo_expired':
          this.sound.playComboExpire();
          break;
        case 'game_over': {
          const prevBest = this.bestScore;
          const updatedBest = saveBestScore(
            this.state.mode,
            this.state.score,
            this.state.dailyDateKey,
          );
          this.bestScore = updatedBest;
          this.isNewBest = this.state.score > prevBest && this.state.score > 0;
          this.sound.playGameOver(ev.reason === 'victory');
          triggerHaptic(ev.reason === 'victory' ? [30, 40, 30, 40, 60] : [50, 30, 90]);
          this.syncHud();
          this.renderOverlay();
          break;
        }
        default:
          break;
      }
    }
  }

  private syncHud(): void {
    const isRunActive = this.state.status === 'playing' || this.state.status === 'paused';
    const isEnded = this.state.status === 'gameover' || this.state.status === 'victory';

    this.pauseToggleBtn.disabled = !isRunActive;
    this.pauseToggleBtn.textContent = this.state.status === 'paused' ? '▶' : '⏸';
    this.pauseToggleBtn.title = this.state.status === 'paused' ? 'Resume' : 'Pause';

    this.scoreValEl.textContent = this.state.score.toLocaleString();
    const displayBest = Math.max(this.bestScore, this.state.score);
    this.bestValEl.textContent = displayBest.toLocaleString();
    this.goldValEl.textContent = String(this.state.armoredTailCount);

    // 7-second Combo countdown bar (active during play/pause, cleared on title/game over)
    if (isRunActive && this.state.combo > 0 && this.state.comboTimerMs > 0) {
      const pct = Math.max(0, Math.min(100, (this.state.comboTimerMs / COMBO_WINDOW_MS) * 100));
      const sec = (this.state.comboTimerMs / 1000).toFixed(1);
      this.comboBadgeEl.textContent =
        this.state.combo >= 2 ? `${this.state.combo}x SHATTER!` : `1x COMBO`;
      this.comboBadgeEl.dataset.level = this.state.combo >= 2 ? 'hot' : '1';
      this.comboFillEl.style.width = `${pct}%`;
      this.comboFillEl.dataset.hot = this.state.combo >= 2 ? 'true' : 'false';
      this.comboTimerEl.textContent = `${sec}s`;
      this.comboTimerEl.style.color = this.state.combo >= 2 ? '#ffe57f' : '#00e5ff';
    } else {
      this.comboBadgeEl.textContent = isEnded
        ? this.state.maxCombo > 0
          ? `MAX ${this.state.maxCombo}x COMBO`
          : 'RUN ENDED'
        : this.state.mode === 'daily' && this.state.dailyDateKey
          ? `DAILY ${this.state.dailyDateKey}`
          : '7s COMBO BAR';
      this.comboBadgeEl.dataset.level = '0';
      this.comboFillEl.style.width = '0%';
      this.comboFillEl.dataset.hot = 'false';
      this.comboTimerEl.textContent = '0.0s';
      this.comboTimerEl.style.color = '';
    }

    // Rainbow Apple 12s countdown pill (hidden on title/game over)
    const rainbow = isRunActive ? this.state.apples.find((a) => a.color === 'rainbow') : undefined;
    if (rainbow && rainbow.remainingMs !== null) {
      this.rainbowPillEl.classList.add('visible');
      this.rainbowPillEl.textContent = `★ RAINBOW ${(rainbow.remainingMs / 1000).toFixed(1)}s`;
    } else {
      this.rainbowPillEl.classList.remove('visible');
    }

    // Belly order preview (hidden before run starts on Title screen)
    const sig = this.state.status === 'title' ? '__TITLE__' : this.state.belly.join(',');
    if (sig !== this.lastBellySignature) {
      this.lastBellySignature = sig;
      if (this.state.status === 'title') {
        this.bellyStripEl.innerHTML =
          '<span class="belly-head-tag">BELLY</span><span class="belly-placeholder">Ready — match 3 behind head</span>';
        return;
      }
      const maxChips = 10;
      const visible = this.state.belly.slice(0, maxChips);
      const frontPrimed =
        visible.length >= 2 &&
        (visible[0] === visible[1] || visible[0] === 'rainbow' || visible[1] === 'rainbow');

      const chipsHtml = visible
        .map((c: AppleColor, idx: number) => {
          const meta = COLOR_META[c];
          const bg =
            c === 'rainbow'
              ? 'linear-gradient(135deg, #ff3b5c, #00e5ff, #76ff03, #c74dff)'
              : meta.hex;
          const primedClass = frontPrimed && idx < 2 ? ' primed' : '';
          return `<span class="belly-chip${primedClass}" style="background:${bg}">${shapeSvg(meta.shape, meta.ink, 11)}</span>`;
        })
        .join('');

      const overflow =
        this.state.belly.length > maxChips
          ? `<span class="belly-more">+${this.state.belly.length - maxChips}</span>`
          : '';

      this.bellyStripEl.innerHTML = `<span class="belly-head-tag">BELLY</span>${chipsHtml}${overflow}`;
    }
  }

  private renderOverlay(): void {
    if (this.showRules) {
      this.overlayEl.classList.remove('hidden');
      const legendHtml = REGULAR_COLORS.map((c) => {
        const meta = COLOR_META[c];
        return `
          <div class="legend-item">
            <span class="belly-chip" style="background:${meta.hex};width:22px;height:22px">${shapeSvg(meta.shape, meta.ink, 13)}</span>
            <span>${meta.label}</span>
          </div>
        `;
      }).join('');

      this.overlayEl.innerHTML = `
        <div class="card">
          <h2 class="game-title">HOW TO PLAY</h2>
          <div class="legend-grid">${legendHtml}</div>
          <ul class="rules-list">
            <li><strong>Front-Loading Belly:</strong> Apples enter right behind your head. Line up <strong>3 matching colors</strong> to pop them!</li>
            <li><strong>3-into-1 Gold Tail:</strong> A <strong>1x Match-3</strong> fuses into <strong>+1 permanent Gold Tail</strong> scale.</li>
            <li><strong>7s Combo Streak:</strong> Chain another match within 7 seconds for <strong>2x+ Combo</strong> (150×combo² pts) and <strong>shatter 1 Gold Tail!</strong></li>
            <li><strong>Rainbow Wildcard:</strong> Spawns every 2 matches for 12s — matches any color (+25 pts).</li>
            <li><strong>Body Graze:</strong> Skim next to your own body for +5 pts (up to 4 per apple).</li>
          </ul>
          <button class="primary-btn" id="btn-close-rules">Got It</button>
        </div>
      `;
      this.overlayEl.querySelector('#btn-close-rules')?.addEventListener('click', () => {
        this.showRules = false;
        this.renderOverlay();
      });
      return;
    }

    if (this.state.status === 'playing') {
      this.overlayEl.classList.add('hidden');
      return;
    }

    this.overlayEl.classList.remove('hidden');

    if (this.state.status === 'title') {
      const daily = getDailySeedInfo();
      this.overlayEl.innerHTML = `
        <div class="card">
          <h1 class="game-title">SNAKE MATCH-3:<br/>OVERGROWTH</h1>
          <p class="subtitle">Classic 16×16 Snake tension meets Match-3 belly digestion &amp; 7-second Combo Streaks.</p>
          <div class="mode-pills" role="tablist" aria-label="Game mode">
            <button class="mode-btn ${this.mode === 'overgrowth' ? 'active' : ''}" data-mode="overgrowth">Overgrowth</button>
            <button class="mode-btn ${this.mode === 'daily' ? 'active' : ''}" data-mode="daily">Daily (${daily.dateKey.slice(5)})</button>
          </div>
          <button class="primary-btn" id="btn-play">Play Now</button>
          <button class="secondary-btn" id="btn-open-rules">How to Play</button>
          <p class="controls-hint">Swipe anywhere on board • Slide D-pad (🎮) • Arrow / WASD</p>
        </div>
      `;

      this.overlayEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.mode = btn.dataset.mode as GameMode;
          const info = this.mode === 'daily' ? getDailySeedInfo() : null;
          this.bestScore = loadBestScore(this.mode, info?.dateKey ?? null);
          this.syncHud();
          this.renderOverlay();
        });
      });

      this.overlayEl.querySelector('#btn-play')?.addEventListener('click', () => {
        this.sound.unlock();
        this.startNewGame(this.mode);
      });

      this.overlayEl.querySelector('#btn-open-rules')?.addEventListener('click', () => {
        this.sound.unlock();
        this.showRules = true;
        this.renderOverlay();
      });
      return;
    }

    if (this.state.status === 'paused') {
      this.overlayEl.innerHTML = `
        <div class="card">
          <h2 class="game-title">PAUSED</h2>
          <p class="subtitle">Combo and Rainbow timers are safely paused.</p>
          <button class="primary-btn" id="btn-resume">Resume</button>
          <div class="btn-row">
            <button class="secondary-btn" id="btn-restart">Restart</button>
            <button class="secondary-btn" id="btn-pause-rules">Rules</button>
          </div>
        </div>
      `;
      this.overlayEl.querySelector('#btn-resume')?.addEventListener('click', () => {
        this.sound.unlock();
        this.resumeGame();
      });
      this.overlayEl.querySelector('#btn-restart')?.addEventListener('click', () => {
        this.sound.unlock();
        this.startNewGame(this.mode);
      });
      this.overlayEl.querySelector('#btn-pause-rules')?.addEventListener('click', () => {
        this.showRules = true;
        this.renderOverlay();
      });
      return;
    }

    // Game Over or Victory
    const isVictory = this.state.status === 'victory';
    const reasonText =
      this.state.gameOverReason === 'wall'
        ? 'Crashed into the arena wall.'
        : this.state.gameOverReason === 'self'
          ? 'Tangled in your own overgrown tail.'
          : 'You filled every tile of the 16×16 arena!';

    this.overlayEl.innerHTML = `
      <div class="card">
        ${this.isNewBest ? '<span class="new-best-pill">★ New Best Score ★</span>' : ''}
        <h2 class="game-title">${isVictory ? 'ARENA CONQUERED!' : 'GAME OVER'}</h2>
        <p class="subtitle">${reasonText}</p>
        <div class="stats-grid">
          <div class="summary-tile"><span>Score</span><span>${this.state.score.toLocaleString()}</span></div>
          <div class="summary-tile"><span>Max Combo</span><span>${this.state.maxCombo}x</span></div>
          <div class="summary-tile"><span>Matches</span><span>${this.state.totalMatches}</span></div>
          <div class="summary-tile"><span>Gold Shattered</span><span>${this.state.goldTailsShattered}</span></div>
        </div>
        <button class="primary-btn" id="btn-retry">Play Again</button>
        <div class="btn-row">
          <button class="secondary-btn" id="btn-share">Share Score</button>
          <button class="secondary-btn" id="btn-title">Main Menu</button>
        </div>
      </div>
    `;

    this.overlayEl.querySelector('#btn-retry')?.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame(this.mode);
    });

    this.overlayEl.querySelector('#btn-title')?.addEventListener('click', () => {
      this.sound.unlock();
      this.state = createInitialState({ mode: this.mode, status: 'title', rng: mathRng });
      this.effects.clear();
      this.lastBellySignature = '';
      this.syncHud();
      this.renderOverlay();
    });

    this.overlayEl.querySelector('#btn-share')?.addEventListener('click', () => {
      void this.shareResult();
    });
  }

  private async shareResult(): Promise<void> {
    const modeLabel =
      this.state.mode === 'daily' && this.state.dailyDateKey
        ? `Daily ${this.state.dailyDateKey}`
        : 'Overgrowth';
    const text = [
      `🐍 SNAKE MATCH-3: OVERGROWTH (${modeLabel})`,
      `🏆 Score: ${this.state.score.toLocaleString()}`,
      `🔥 Max Combo: ${this.state.maxCombo}x | ✨ Matches: ${this.state.totalMatches}`,
      `🛡️ Gold Tail Shattered: ${this.state.goldTailsShattered} | 🍎 Apples: ${this.state.applesEaten}`,
    ].join('\n');

    try {
      if (navigator.share) {
        await navigator.share({ title: 'SNAKE MATCH-3: OVERGROWTH', text });
        return;
      }
    } catch {
      // Fall back to clipboard
    }

    try {
      await navigator.clipboard.writeText(text);
      this.showToast('Result copied to clipboard!');
    } catch {
      this.showToast('Score ready to share!');
    }
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 1800);
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now();
    const tick = (nowMs: number) => {
      const dtMs = Math.max(0, nowMs - this.lastFrameMs);
      this.lastFrameMs = nowMs;

      if (this.state.status === 'playing') {
        const events = advanceSimulation(this.state, dtMs, this.rng);
        if (events.length > 0) {
          this.processEvents(events);
        }
        this.syncHud();
      }

      this.effects.update(dtMs);
      this.renderer.render(this.state, this.effects, THEMES[this.themeId], nowMs);
      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  public destroy(): void {
    window.cancelAnimationFrame(this.rafId);
    this.input.destroy();
    this.renderer.destroy();
  }
}
