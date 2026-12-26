import { SoundEngine, triggerHaptic } from '../audio/sfx';
import {
  COLOR_META,
  COMBO_APPLE_BUDGET,
  REGULAR_COLORS,
  SENSITIVITY_ORDER,
  SENSITIVITY_PRESETS,
  type AppleColor,
  type SensitivityId,
} from '../game/constants';
import { advanceSimulation, createInitialState, queueDirection } from '../game/engine';
import { createMulberry32, getDailySeedInfo, mathRng, type Rng } from '../game/rng';
import type { Direction, GameEvent, GameMode, GameState } from '../game/types';
import { InputController } from '../input/controller';
import type { DragAnchorState, SwipeFeedback } from '../input/gesture';
import { EffectsManager } from '../render/effects';
import { BoardRenderer } from '../render/renderer';
import { pixelIcon, pixelShapeSvg } from './icons';
import {
  loadBestScore,
  loadMutedPreference,
  loadSensitivityPreference,
  loadThemePreference,
  saveBestScore,
  saveMutedPreference,
  saveSensitivityPreference,
  saveThemePreference,
} from './storage';
import { THEME_ORDER, THEMES, applyThemeToDocument, type ThemeId } from './themes';

const CHEVRON_SVG: Record<Direction, string> = {
  UP: '<svg width="14" height="14" viewBox="0 0 14 14" shape-rendering="crispEdges" fill="currentColor"><rect x="6" y="2" width="2" height="2"/><rect x="4" y="4" width="6" height="2"/><rect x="2" y="6" width="10" height="2"/><rect x="2" y="8" width="2" height="2"/><rect x="10" y="8" width="2" height="2"/></svg>',
  DOWN: '<svg width="14" height="14" viewBox="0 0 14 14" shape-rendering="crispEdges" fill="currentColor"><rect x="2" y="4" width="2" height="2"/><rect x="10" y="4" width="2" height="2"/><rect x="2" y="6" width="10" height="2"/><rect x="4" y="8" width="6" height="2"/><rect x="6" y="10" width="2" height="2"/></svg>',
  LEFT: '<svg width="14" height="14" viewBox="0 0 14 14" shape-rendering="crispEdges" fill="currentColor"><rect x="2" y="6" width="2" height="2"/><rect x="4" y="4" width="2" height="6"/><rect x="6" y="2" width="2" height="10"/><rect x="8" y="2" width="2" height="2"/><rect x="8" y="10" width="2" height="2"/></svg>',
  RIGHT: '<svg width="14" height="14" viewBox="0 0 14 14" shape-rendering="crispEdges" fill="currentColor"><rect x="4" y="2" width="2" height="2"/><rect x="4" y="10" width="2" height="2"/><rect x="6" y="2" width="2" height="10"/><rect x="8" y="4" width="2" height="6"/><rect x="10" y="6" width="2" height="2"/></svg>',
};

const SWIPE_PULSE_MS = 180;

export class OvergrowthApp {
  private root: HTMLElement;
  private state: GameState;
  private rng: Rng = mathRng;
  private mode: GameMode = 'overgrowth';
  private bestScore = 0;
  private isNewBest = false;
  private themeId: ThemeId;
  private sensitivity: SensitivityId;
  private showRules = false;
  private hasSwipedInRun = false;

  private sound: SoundEngine;
  private effects = new EffectsManager();
  private renderer!: BoardRenderer;
  private input!: InputController;

  private rafId = 0;
  private lastFrameMs = 0;
  private toastTimeout = 0;
  private swipePulseTimeout = 0;

  private scoreValEl!: HTMLElement;
  private bestValEl!: HTMLElement;
  private goldValEl!: HTMLElement;
  private comboBadgeEl!: HTMLElement;
  private bellyStripEl!: HTMLElement;
  private rainbowPillEl!: HTMLElement;
  private rainbowTimeEl!: HTMLElement;
  private muteToggleBtn!: HTMLButtonElement;
  private themeToggleBtn!: HTMLButtonElement;
  private pauseToggleBtn!: HTMLButtonElement;
  private overlayEl!: HTMLElement;
  private swipeHintEl!: HTMLElement;
  private swipeChevronEl!: HTMLElement;
  private dragAnchorEl!: HTMLElement;
  private toastEl!: HTMLElement;

  private lastBellySignature = '';
  private lastComboBadgeSig = '';

  constructor(root: HTMLElement) {
    this.root = root;
    this.themeId = loadThemePreference();
    this.sensitivity = loadSensitivityPreference();
    applyThemeToDocument(THEMES[this.themeId]);
    this.sound = new SoundEngine(loadMutedPreference());
    this.bestScore = loadBestScore('overgrowth');
    this.state = createInitialState({ mode: 'overgrowth', status: 'title', rng: this.rng });

    this.mountDOM();
    this.setupSubsystems();
    this.syncHud();
    this.renderOverlay();
    this.startLoop();

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => this.renderer.syncNow());
    }
  }

  private mountDOM(): void {
    this.root.innerHTML = `
      <div class="shell" id="shell">
        <header class="hud-top" id="hud-top">
          <div class="scores-group">
            <div class="stat-block stat-score">
              <span class="stat-label">SCR</span>
              <span class="stat-value score-val" id="hud-score">0</span>
            </div>
            <div class="stat-block stat-hi">
              <span class="stat-label">HI</span>
              <span class="stat-value best-val" id="hud-best">${this.bestScore}</span>
            </div>
            <div class="stat-block stat-gold" title="Gold Tail Scales">
              <span class="stat-label stat-icon-label">${pixelIcon('shield', 11)}</span>
              <span class="stat-value gold-val" id="hud-gold">0</span>
            </div>
          </div>
          <div class="actions-group">
            <button type="button" class="icon-btn" id="btn-mute" aria-label="Toggle sound" aria-pressed="${this.sound.isMuted()}" title="Sound">${pixelIcon(this.sound.isMuted() ? 'soundOff' : 'soundOn', 16)}</button>
            <button type="button" class="icon-btn" id="btn-theme" aria-label="Switch color theme" title="Palette">${pixelIcon('palette', 16)}</button>
            <button type="button" class="icon-btn" id="btn-rules" aria-label="How to play" title="Rules">${pixelIcon('info', 16)}</button>
            <button type="button" class="icon-btn" id="btn-pause" aria-label="Toggle pause" title="Pause" disabled>${pixelIcon('pause', 16)}</button>
          </div>
        </header>

        <div class="cabinet-outer" id="cabinet-outer">
          <section class="cabinet" id="cabinet">
            <div class="cabinet-bezel bezel-top" id="bezel-top" aria-label="Belly Queue">
              <div class="belly-strip" id="belly-strip"></div>
              <div class="bezel-badges">
                <span class="combo-badge" id="combo-badge" data-level="0"></span>
                <span class="rainbow-pill" id="rainbow-pill">${pixelIcon('star', 11)}<span id="rainbow-time">12.0</span></span>
              </div>
            </div>

            <main class="board-stage" id="board-stage">
              <div class="board-frame" id="board-frame">
                <canvas id="game-canvas" aria-label="SNAKE+ game board"></canvas>
                <div class="scanlines" aria-hidden="true"></div>
                <div class="overlay" id="game-overlay"></div>
              </div>
            </main>
          </section>

          <div class="swipe-hint" id="swipe-hint">SWIPE ANYWHERE TO STEER</div>
        </div>
      </div>

      <div class="drag-anchor-pip" id="drag-anchor-pip" aria-hidden="true"></div>

      <div class="swipe-pulse" aria-hidden="true">
        <div class="swipe-chevron" id="swipe-chevron"></div>
      </div>

      <div class="toast" id="toast" role="status" aria-live="polite"></div>
    `;

    this.scoreValEl = this.root.querySelector('#hud-score')!;
    this.bestValEl = this.root.querySelector('#hud-best')!;
    this.goldValEl = this.root.querySelector('#hud-gold')!;
    this.comboBadgeEl = this.root.querySelector('#combo-badge')!;
    this.bellyStripEl = this.root.querySelector('#belly-strip')!;
    this.rainbowPillEl = this.root.querySelector('#rainbow-pill')!;
    this.rainbowTimeEl = this.root.querySelector('#rainbow-time')!;
    this.muteToggleBtn = this.root.querySelector('#btn-mute')!;
    this.themeToggleBtn = this.root.querySelector('#btn-theme')!;
    this.pauseToggleBtn = this.root.querySelector('#btn-pause')!;
    this.overlayEl = this.root.querySelector('#game-overlay')!;
    this.swipeHintEl = this.root.querySelector('#swipe-hint')!;
    this.swipeChevronEl = this.root.querySelector('#swipe-chevron')!;
    this.dragAnchorEl = this.root.querySelector('#drag-anchor-pip')!;
    this.toastEl = this.root.querySelector('#toast')!;
  }

  private setupSubsystems(): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    const shell = this.root.querySelector<HTMLElement>('#shell')!;
    const hudTop = this.root.querySelector<HTMLElement>('#hud-top')!;
    const cabinet = this.root.querySelector<HTMLElement>('#cabinet')!;
    const bezelTop = this.root.querySelector<HTMLElement>('#bezel-top')!;
    const boardStage = this.root.querySelector<HTMLElement>('#board-stage')!;
    const rulesBtn = this.root.querySelector<HTMLButtonElement>('#btn-rules')!;

    this.renderer = new BoardRenderer(canvas);
    this.renderer.observe(shell, {
      shellEl: shell,
      hudTopEl: hudTop,
      cabinetEl: cabinet,
      bezelTopEl: bezelTop,
      hintEl: this.swipeHintEl,
      boardStageEl: boardStage,
    });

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
    this.input.attachSwipeAnywhere(this.root, {
      canSwipe: () => !this.showRules && this.state.status === 'playing',
      onSwipeVisual: (feedback) => this.showSwipePulse(feedback),
      onDragAnchor: (anchor) => this.updateDragAnchor(anchor),
      sensitivity: this.sensitivity,
    });

    this.muteToggleBtn.addEventListener('click', () => {
      this.sound.unlock();
      const nextMuted = !this.sound.isMuted();
      this.sound.setMuted(nextMuted);
      saveMutedPreference(nextMuted);
      this.muteToggleBtn.innerHTML = pixelIcon(nextMuted ? 'soundOff' : 'soundOn', 16);
      this.muteToggleBtn.setAttribute('aria-pressed', String(nextMuted));
      this.showToast(nextMuted ? 'SOUND OFF' : 'SOUND ON');
    });

    this.themeToggleBtn.addEventListener('click', () => {
      this.sound.unlock();
      const idx = THEME_ORDER.indexOf(this.themeId);
      this.themeId = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
      saveThemePreference(this.themeId);
      applyThemeToDocument(THEMES[this.themeId]);
      this.lastBellySignature = '';
      this.syncHud();
      if (this.showRules) {
        this.renderOverlay();
      }
      this.showToast(THEMES[this.themeId].name);
    });

    rulesBtn.addEventListener('click', () => {
      this.sound.unlock();
      if (this.state.status === 'playing') {
        this.state.status = 'paused';
        this.hideSwipePulse();
        this.hideDragAnchor();
      }
      this.showRules = !this.showRules;
      this.syncHud();
      this.renderOverlay();
    });

    this.pauseToggleBtn.addEventListener('click', () => {
      this.sound.unlock();
      this.togglePause();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state.status === 'playing') {
        this.state.status = 'paused';
        this.hideSwipePulse();
        this.hideDragAnchor();
        this.syncHud();
        this.renderOverlay();
      }
    });
  }

  private showSwipePulse(feedback: SwipeFeedback): void {
    if (!this.hasSwipedInRun) {
      this.hasSwipedInRun = true;
      this.swipeHintEl.classList.add('faded');
    }

    window.clearTimeout(this.swipePulseTimeout);
    this.swipeChevronEl.innerHTML = CHEVRON_SVG[feedback.direction];
    this.swipeChevronEl.style.transform = `translate(${Math.round(feedback.x - 9)}px, ${Math.round(feedback.y - 9)}px)`;
    this.swipeChevronEl.classList.add('visible');

    this.swipePulseTimeout = window.setTimeout(() => {
      this.swipeChevronEl.classList.remove('visible');
    }, SWIPE_PULSE_MS);
  }

  private hideSwipePulse(): void {
    window.clearTimeout(this.swipePulseTimeout);
    this.swipeChevronEl.classList.remove('visible');
  }

  private updateDragAnchor(anchor: DragAnchorState): void {
    if (!anchor.active) {
      this.dragAnchorEl.classList.remove('active');
      return;
    }
    this.dragAnchorEl.style.transform = `translate(${Math.round(anchor.x - 5)}px, ${Math.round(anchor.y - 5)}px)`;
    this.dragAnchorEl.classList.add('active');
  }

  private hideDragAnchor(): void {
    this.dragAnchorEl.classList.remove('active');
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
    this.hasSwipedInRun = false;
    this.swipeHintEl.classList.remove('faded');
    this.hideSwipePulse();
    this.hideDragAnchor();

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
    this.lastComboBadgeSig = '';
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
      this.hideSwipePulse();
      this.hideDragAnchor();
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
    const theme = THEMES[this.themeId];
    for (const ev of events) {
      this.effects.handleEvent(ev, theme);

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
          this.hideSwipePulse();
          this.hideDragAnchor();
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
    const theme = THEMES[this.themeId];
    const isRunActive = this.state.status === 'playing' || this.state.status === 'paused';

    this.pauseToggleBtn.disabled = !isRunActive;
    this.pauseToggleBtn.innerHTML = pixelIcon(this.state.status === 'paused' ? 'play' : 'pause', 16);
    this.pauseToggleBtn.title = this.state.status === 'paused' ? 'Resume' : 'Pause';

    this.scoreValEl.textContent = this.state.score.toLocaleString();
    const displayBest = Math.max(this.bestScore, this.state.score);
    this.bestValEl.textContent = displayBest.toLocaleString();
    this.goldValEl.textContent = String(this.state.armoredTailCount);

    if (isRunActive && this.state.combo > 0) {
      const remaining = Math.max(0, COMBO_APPLE_BUDGET - this.state.applesSinceMatch);
      const level = this.state.combo >= 2 ? 'hot' : '1';
      const comboSig = `${this.state.combo}:${remaining}:${level}`;
      if (comboSig !== this.lastComboBadgeSig) {
        this.lastComboBadgeSig = comboSig;
        const pipsHtml = Array.from(
          { length: COMBO_APPLE_BUDGET },
          (_, i) => `<span class="combo-pip" data-on="${i < remaining ? 'true' : 'false'}"></span>`,
        ).join('');
        this.comboBadgeEl.classList.add('visible');
        this.comboBadgeEl.dataset.level = level;
        this.comboBadgeEl.innerHTML = `<span class="combo-mult">${this.state.combo}X</span><span class="combo-pips" aria-hidden="true">${pipsHtml}</span>`;
      }
    } else if (this.lastComboBadgeSig !== 'hidden') {
      this.lastComboBadgeSig = 'hidden';
      this.comboBadgeEl.classList.remove('visible');
      this.comboBadgeEl.dataset.level = '0';
      this.comboBadgeEl.innerHTML = '';
    }

    const rainbow = isRunActive ? this.state.apples.find((a) => a.color === 'rainbow') : undefined;
    if (rainbow && rainbow.remainingMs !== null) {
      this.rainbowPillEl.classList.add('visible');
      this.rainbowTimeEl.textContent = (rainbow.remainingMs / 1000).toFixed(1);
    } else {
      this.rainbowPillEl.classList.remove('visible');
    }

    const sig =
      this.state.status === 'title'
        ? `__TITLE__:${this.themeId}`
        : `${this.themeId}:${this.state.belly.join(',')}`;
    if (sig !== this.lastBellySignature) {
      this.lastBellySignature = sig;
      if (this.state.status === 'title') {
        this.bellyStripEl.innerHTML =
          '<span class="belly-head-tag">BELLY</span><span class="belly-placeholder">MATCH 3 BEHIND HEAD</span>';
        return;
      }
      const maxChips = 9;
      const visible = this.state.belly.slice(0, maxChips);
      const frontPrimed =
        visible.length >= 2 &&
        (visible[0] === visible[1] || visible[0] === 'rainbow' || visible[1] === 'rainbow');

      const chipsHtml = visible
        .map((c: AppleColor, idx: number) => {
          const meta = COLOR_META[c];
          const token = theme.apples[c];
          const primedClass = frontPrimed && idx < 2 ? ' primed' : '';
          const rainbowClass = c === 'rainbow' ? ' rainbow-chip' : '';
          return `<span class="belly-chip${primedClass}${rainbowClass}" style="background:${token.fill};border-color:${token.shadow}">${pixelShapeSvg(meta.shape, token.ink, 10)}</span>`;
        })
        .join('');

      const overflow =
        this.state.belly.length > maxChips
          ? `<span class="belly-more">+${this.state.belly.length - maxChips}</span>`
          : '';

      this.bellyStripEl.innerHTML = `<span class="belly-head-tag">BELLY</span>${chipsHtml}${overflow}`;
    }
  }

  private renderSensitivityControl(): string {
    const buttons = SENSITIVITY_ORDER.map((id) => {
      const preset = SENSITIVITY_PRESETS[id];
      const active = this.sensitivity === id ? ' active' : '';
      return `<button type="button" class="seg-btn${active}" data-sens="${id}" aria-pressed="${this.sensitivity === id}">${preset.label}</button>`;
    }).join('');
    return `
      <div class="setting-row" role="group" aria-label="Swipe sensitivity">
        <span class="setting-label">SWIPE</span>
        <div class="seg-pills">${buttons}</div>
      </div>
    `;
  }

  private bindSensitivityControls(): void {
    const buttons = this.overlayEl.querySelectorAll<HTMLButtonElement>('[data-sens]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        const id = btn.dataset.sens as SensitivityId;
        this.sensitivity = id;
        saveSensitivityPreference(id);
        this.input.setSensitivity(id);
        buttons.forEach((b) => {
          const isActive = b.dataset.sens === id;
          b.classList.toggle('active', isActive);
          b.setAttribute('aria-pressed', String(isActive));
        });
        this.showToast(`SWIPE ${SENSITIVITY_PRESETS[id].label}`);
      });
    });
  }

  private renderOverlay(): void {
    const theme = THEMES[this.themeId];

    if (this.showRules) {
      this.overlayEl.classList.remove('hidden');
      const legendHtml = REGULAR_COLORS.map((c) => {
        const meta = COLOR_META[c];
        const token = theme.apples[c];
        return `
          <div class="legend-item">
            <span class="belly-chip legend-chip" style="background:${token.fill};border-color:${token.shadow}">${pixelShapeSvg(meta.shape, token.ink, 12)}</span>
            <span>${meta.label.toUpperCase()}</span>
          </div>
        `;
      }).join('');

      this.overlayEl.innerHTML = `
        <div class="card card-rules" data-no-drag>
          <h2 class="game-title">HOW TO PLAY</h2>
          <div class="legend-grid">${legendHtml}</div>
          <ul class="rules-list">
            <li><strong>FRONT BELLY:</strong> Apples enter right behind your head. Line up <strong>3 matching colors</strong> to pop.</li>
            <li><strong>GOLD TAIL:</strong> A <strong>1X Match-3</strong> fuses into <strong>+1 permanent Gold Tail</strong>.</li>
            <li><strong>COMBO CHAIN:</strong> Match again within <strong>3 apples</strong> (no timer) for <strong>2X+</strong> (150 x combo^2) and <strong>shatter 1 Gold Tail</strong>.</li>
            <li><strong>RAINBOW:</strong> Spawns every 2 matches for 12s as a wildcard (+25 pts).</li>
            <li><strong>GRAZE:</strong> Skim next to your body for +5 pts (4 max per apple).</li>
          </ul>
          <button type="button" class="primary-btn" id="btn-close-rules">GOT IT</button>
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
        <div class="card" data-no-drag>
          <h1 class="game-title title-hero">SNAKE+</h1>
          <p class="subtitle">16x16 Snake meets front-loaded Match-3 digestion &amp; untimed Combo Shatters.</p>
          <div class="mode-pills" role="tablist" aria-label="Game mode">
            <button type="button" class="mode-btn ${this.mode === 'overgrowth' ? 'active' : ''}" data-mode="overgrowth">CLASSIC</button>
            <button type="button" class="mode-btn ${this.mode === 'daily' ? 'active' : ''}" data-mode="daily">DAILY ${daily.dateKey.slice(5)}</button>
          </div>
          ${this.renderSensitivityControl()}
          <button type="button" class="primary-btn" id="btn-play">${pixelIcon('play', 14)}<span>PLAY</span></button>
          <button type="button" class="secondary-btn" id="btn-open-rules">${pixelIcon('info', 14)}<span>RULES</span></button>
          <p class="controls-hint">SWIPE ANYWHERE / ARROWS / WASD</p>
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

      this.bindSensitivityControls();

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
        <div class="card" data-no-drag>
          <h2 class="game-title">PAUSED</h2>
          <p class="subtitle">Game paused. Rainbow timer is frozen.</p>
          ${this.renderSensitivityControl()}
          <button type="button" class="primary-btn" id="btn-resume">${pixelIcon('play', 14)}<span>RESUME</span></button>
          <div class="btn-row">
            <button type="button" class="secondary-btn" id="btn-restart">${pixelIcon('restart', 14)}<span>RETRY</span></button>
            <button type="button" class="secondary-btn" id="btn-pause-rules">${pixelIcon('info', 14)}<span>RULES</span></button>
          </div>
        </div>
      `;
      this.bindSensitivityControls();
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

    const isVictory = this.state.status === 'victory';
    const reasonText =
      this.state.gameOverReason === 'wall'
        ? 'Hit the arena wall.'
        : this.state.gameOverReason === 'self'
          ? 'Tangled in your own tail.'
          : 'Filled every tile of the 16x16 arena!';

    this.overlayEl.innerHTML = `
      <div class="card" data-no-drag>
        ${this.isNewBest ? '<span class="new-best-pill">NEW BEST</span>' : ''}
        <h2 class="game-title">${isVictory ? 'VICTORY' : 'GAME OVER'}</h2>
        <p class="subtitle">${reasonText}</p>
        <div class="stats-grid">
          <div class="summary-tile"><span>SCORE</span><span>${this.state.score.toLocaleString()}</span></div>
          <div class="summary-tile"><span>MAX COMBO</span><span>${this.state.maxCombo}X</span></div>
          <div class="summary-tile"><span>MATCHES</span><span>${this.state.totalMatches}</span></div>
          <div class="summary-tile"><span>SHATTERED</span><span>${this.state.goldTailsShattered}</span></div>
        </div>
        <button type="button" class="primary-btn" id="btn-retry">${pixelIcon('restart', 14)}<span>RETRY</span></button>
        <div class="btn-row">
          <button type="button" class="secondary-btn" id="btn-share">${pixelIcon('share', 14)}<span>SHARE</span></button>
          <button type="button" class="secondary-btn" id="btn-title">${pixelIcon('menu', 14)}<span>MENU</span></button>
        </div>
      </div>
    `;

    this.overlayEl.querySelector('#btn-retry')?.addEventListener('click', () => {
      this.sound.unlock();
      this.startNewGame(this.mode);
    });

    this.overlayEl.querySelector('#btn-title')?.addEventListener('click', () => {
      this.sound.unlock();
      this.hasSwipedInRun = false;
      this.swipeHintEl.classList.remove('faded');
      this.hideSwipePulse();
      this.hideDragAnchor();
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
        ? `DAILY ${this.state.dailyDateKey}`
        : 'CLASSIC';
    const text = [
      `SNAKE+ (${modeLabel})`,
      `SCORE: ${this.state.score.toLocaleString()}`,
      `MAX COMBO: ${this.state.maxCombo}X | MATCHES: ${this.state.totalMatches}`,
      `GOLD SHATTERED: ${this.state.goldTailsShattered} | APPLES: ${this.state.applesEaten}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: 'SNAKE+', text });
        return;
      } catch {
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      this.showToast('COPIED TO CLIPBOARD');
    } catch {
      this.showToast('SCORE READY');
    }
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 1600);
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
    window.clearTimeout(this.toastTimeout);
    window.clearTimeout(this.swipePulseTimeout);
    this.hideDragAnchor();
    this.input.destroy();
    this.renderer.destroy();
  }
}
