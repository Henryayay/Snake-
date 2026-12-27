import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../game/constants';
import { createInitialState, queueDirection, stepTick } from '../game/engine';
import { createMulberry32 } from '../game/rng';
import type { GameState, GameStatus } from '../game/types';
import { THEME_ORDER, THEMES } from '../ui/themes';
import { EffectsManager } from './effects';
import { FeelController, type MatchPopEvent } from './feel';
import { BoardRenderer } from './renderer';

const THEME = THEMES.arcade;

function makePlayingState(overrides: Partial<GameState> = {}): GameState {
  const base = createInitialState({ status: 'playing', rng: createMulberry32(7) });
  base.apples = [
    { id: 1, pos: { x: 0, y: 0 }, color: 'red', remainingMs: null, spawnedAtMs: 0 },
    { id: 2, pos: { x: 1, y: 0 }, color: 'cyan', remainingMs: null, spawnedAtMs: 0 },
  ];
  base.elapsedMs = 1000;
  return Object.assign(base, overrides);
}

function makeMatchPopEvent(overrides: Partial<MatchPopEvent> = {}): MatchPopEvent {
  return {
    type: 'match_pop',
    positions: [
      { x: 6, y: 8 },
      { x: 5, y: 8 },
      { x: 4, y: 8 },
    ],
    resolvedColor: 'red',
    matchedCount: 3,
    combo: 1,
    points: 150,
    hitstopMs: 75,
    goldAdded: true,
    goldTailPos: { x: 3, y: 8 },
    goldShatteredPos: null,
    ...overrides,
  };
}

describe('FeelController camera springs and reducedMotion', () => {
  it('pushes in the impact direction and decays cleanly to rest without NaN or divergence', () => {
    const state = makePlayingState();
    const feel = new FeelController();

    feel.addCameraKick(6, -3);
    const t0 = feel.getCameraTransform();
    expect(t0.offsetX).toBeGreaterThan(5);
    expect(t0.offsetY).toBeLessThan(-2.5);

    feel.update(16.6667, state);
    const t1 = feel.getCameraTransform();
    expect(t1.offsetX).toBeGreaterThan(4);
    expect(t1.offsetY).toBeLessThan(-2);

    for (let i = 0; i < 60; i++) {
      feel.update(16.6667, state);
      const cam = feel.getCameraTransform();
      expect(Number.isFinite(cam.offsetX)).toBe(true);
      expect(Number.isFinite(cam.offsetY)).toBe(true);
      expect(Number.isFinite(cam.zoom)).toBe(true);
      expect(Math.abs(cam.offsetX)).toBeLessThan(20);
      expect(Math.abs(cam.offsetY)).toBeLessThan(20);
    }

    const rested = feel.getCameraTransform();
    expect(Math.abs(rested.offsetX)).toBeLessThan(0.05);
    expect(Math.abs(rested.offsetY)).toBeLessThan(0.05);
    expect(rested.zoom).toBeCloseTo(1, 3);
  });

  it('scales kick, trauma shake, and micro-zoom to 0.25 under reducedMotion', () => {
    const state = makePlayingState();
    const normal = new FeelController({ reducedMotion: false });
    const reduced = new FeelController({ reducedMotion: true });

    normal.addCameraKick(6, -3);
    normal.addTrauma(0.6);
    normal.addZoomPunch(0.018);

    reduced.addCameraKick(6, -3);
    reduced.addTrauma(0.6);
    reduced.addZoomPunch(0.018);

    const t0Normal = normal.getCameraTransform();
    const t0Reduced = reduced.getCameraTransform();
    expect(t0Normal.zoom).toBeCloseTo(1.018, 4);
    expect(t0Reduced.offsetX).toBeCloseTo(t0Normal.offsetX * 0.25, 5);
    expect(t0Reduced.offsetY).toBeCloseTo(t0Normal.offsetY * 0.25, 5);
    expect(t0Reduced.zoom - 1).toBeCloseTo((t0Normal.zoom - 1) * 0.25, 5);

    let maxNormalMag = 0;
    let maxReducedMag = 0;
    for (let i = 0; i < 60; i++) {
      normal.update(16.6667, state);
      reduced.update(16.6667, state);
      const cn = normal.getCameraTransform();
      const cr = reduced.getCameraTransform();

      expect(cr.offsetX).toBeCloseTo(cn.offsetX * 0.25, 5);
      expect(cr.offsetY).toBeCloseTo(cn.offsetY * 0.25, 5);
      expect(cr.zoom - 1).toBeCloseTo((cn.zoom - 1) * 0.25, 5);

      maxNormalMag = Math.max(maxNormalMag, Math.hypot(cn.offsetX, cn.offsetY));
      maxReducedMag = Math.max(maxReducedMag, Math.hypot(cr.offsetX, cr.offsetY));
    }

    expect(maxNormalMag).toBeGreaterThan(2);
    expect(maxReducedMag).toBeCloseTo(maxNormalMag * 0.25, 4);
  });
});

describe('FeelController hitstop staging and cascade release', () => {
  it('holds matched blocks with rising swell and flash while hitstopMs > 0 and releases with recoil and waves at hitstopMs === 0', () => {
    const state = makePlayingState({
      direction: 'RIGHT',
      segments: [
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
        { x: 4, y: 8 },
      ],
      belly: ['cyan', 'lime'],
      armoredTailCount: 1,
      hitstopMs: 75,
    });
    const feel = new FeelController();

    feel.stageMatchPop({
      event: makeMatchPopEvent({ hitstopMs: 75, combo: 1, goldAdded: true }),
      preBellyColors: ['red', 'rainbow', 'red'],
      cascadeIndex: 0,
    });

    expect(feel.getPhase()).toBe('holding_hitstop');
    expect(feel.releaseReadyMatches(state)).toHaveLength(0);

    const earlyGhosts = feel.getHitstopGhosts(state);
    expect(earlyGhosts).toHaveLength(3);
    expect(earlyGhosts.map((g) => g.color)).toEqual(['red', 'rainbow', 'red']);
    expect(earlyGhosts[0].scale).toBeCloseTo(1.0, 3);
    expect(earlyGhosts[0].flashAlpha).toBeCloseTo(0.35, 3);

    state.hitstopMs = 15;
    const lateGhosts = feel.getHitstopGhosts(state);
    expect(lateGhosts[0].scale).toBeGreaterThan(earlyGhosts[0].scale);
    expect(lateGhosts[0].scale).toBeLessThanOrEqual(1.18);
    expect(lateGhosts[0].flashAlpha).toBeGreaterThan(earlyGhosts[0].flashAlpha);
    expect(lateGhosts[0].flashAlpha).toBeLessThanOrEqual(0.85);
    for (const ghost of lateGhosts) {
      expect(Math.abs(ghost.jitterX)).toBeLessThanOrEqual(0.076);
      expect(Math.abs(ghost.jitterY)).toBeLessThanOrEqual(0.076);
    }

    state.hitstopMs = 0;
    expect(feel.getHitstopGhosts(state)).toHaveLength(0);

    const released = feel.releaseReadyMatches(state);
    expect(released).toHaveLength(1);
    expect(released[0].preColors).toEqual(['red', 'rainbow', 'red']);
    expect(feel.getPhase()).toBe('idle');
    expect(feel.releaseReadyMatches(state)).toHaveLength(0);

    const cam = feel.getCameraTransform();
    expect(cam.offsetX).toBeLessThan(-1.5);
    expect(cam.zoom).toBeCloseTo(1.008, 4);

    feel.update(10, state);
    const bodySnap = feel.getSegmentTransform(1, state, 0.5, THEME);
    expect(bodySnap.scaleX).toBeLessThan(0.95);
    expect(bodySnap.scaleY).toBeGreaterThan(1.05);
  });

  it('preserves cascade indices and fires stronger micro-zoom on 2x+ shatter cascade', () => {
    const state = makePlayingState({
      direction: 'UP',
      segments: [
        { x: 7, y: 6 },
        { x: 7, y: 7 },
        { x: 7, y: 8 },
      ],
      belly: ['lime', 'violet'],
      armoredTailCount: 0,
      hitstopMs: 140,
    });
    const feel = new FeelController();

    feel.stageMatchPop({
      event: makeMatchPopEvent({ combo: 1, hitstopMs: 75, goldAdded: true }),
      preBellyColors: ['red', 'red', 'red'],
      cascadeIndex: 0,
    });
    feel.stageMatchPop({
      event: makeMatchPopEvent({
        combo: 2,
        points: 600,
        hitstopMs: 140,
        resolvedColor: 'cyan',
        goldAdded: false,
        goldTailPos: null,
        goldShatteredPos: { x: 7, y: 9 },
      }),
      preBellyColors: ['cyan', 'cyan', 'cyan'],
      cascadeIndex: 1,
    });

    expect(feel.getHitstopGhosts(state)).toHaveLength(6);

    state.hitstopMs = 0;
    const released = feel.releaseReadyMatches(state);
    expect(released.map((r) => r.cascadeIndex)).toEqual([0, 1]);
    expect(released[1].combo).toBe(2);
    expect(feel.getCameraTransform().zoom).toBeCloseTo(1.018, 4);
  });
});

describe('FeelController spine waves', () => {
  it('peaks swallow wave sequentially down head, belly 0, and belly 1+', () => {
    const state = makePlayingState({
      segments: [
        { x: 8, y: 8 },
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
        { x: 4, y: 8 },
      ],
      belly: ['red', 'cyan', 'lime', 'violet'],
      armoredTailCount: 0,
    });
    const feel = new FeelController();

    feel.onAppleEaten(
      { type: 'apple_eaten', pos: { x: 8, y: 8 }, color: 'red', points: 10 },
      'RIGHT',
      state.belly.length,
    );

    const peakTime = [0, 0, 0, 0];
    const peakScale = [0, 0, 0, 0];

    for (let t = 0; t <= 320; t += 4) {
      for (let seg = 0; seg < 4; seg++) {
        const tx = feel.getSegmentTransform(seg, state, 0, THEME);
        const avgScale = (tx.scaleX + tx.scaleY) * 0.5;
        if (avgScale > peakScale[seg]) {
          peakScale[seg] = avgScale;
          peakTime[seg] = t;
        }
      }
      feel.update(4, state);
    }

    expect(peakScale[0]).toBeGreaterThan(1.12);
    expect(peakScale[1]).toBeGreaterThan(1.12);
    expect(peakScale[2]).toBeGreaterThan(1.1);
    expect(peakScale[3]).toBeGreaterThan(1.08);
    expect(peakTime[0]).toBeLessThan(peakTime[1]);
    expect(peakTime[1]).toBeLessThan(peakTime[2]);
    expect(peakTime[2]).toBeLessThan(peakTime[3]);
  });

  it('peaks 1x forge wave with an anvil-stamp bounce at the Gold Tail tip', () => {
    const state = makePlayingState({
      segments: [
        { x: 8, y: 8 },
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
        { x: 4, y: 8 },
      ],
      belly: ['cyan', 'lime', 'violet'],
      armoredTailCount: 1,
      hitstopMs: 75,
    });
    const feel = new FeelController();

    feel.stageMatchPop({
      event: makeMatchPopEvent({ combo: 1, goldAdded: true, goldTailPos: { x: 4, y: 8 } }),
      preBellyColors: ['red', 'red', 'red'],
      cascadeIndex: 0,
    });
    state.hitstopMs = 0;
    feel.releaseReadyMatches(state);

    const tailIndex = state.segments.length - 1;
    let maxBellyScale = 0;
    let maxTailScale = 0;
    let tailPeakTime = 0;
    let frontPeakTime = 0;
    let maxTailFlash = 0;

    for (let t = 0; t <= 380; t += 4) {
      const frontTx = feel.getSegmentTransform(1, state, 0, THEME);
      const frontAvg = (frontTx.scaleX + frontTx.scaleY) * 0.5;
      if (frontAvg > maxBellyScale) {
        maxBellyScale = frontAvg;
        frontPeakTime = t;
      }

      const tailTx = feel.getSegmentTransform(tailIndex, state, 0, THEME);
      const tailAvg = (tailTx.scaleX + tailTx.scaleY) * 0.5;
      if (tailAvg > maxTailScale) {
        maxTailScale = tailAvg;
        tailPeakTime = t;
      }
      if (tailTx.flashColor === THEME.board.goldLight) {
        maxTailFlash = Math.max(maxTailFlash, tailTx.flashAlpha);
      }

      feel.update(4, state);
    }

    expect(maxTailScale).toBeGreaterThanOrEqual(1.28);
    expect(maxTailScale).toBeGreaterThan(maxBellyScale + 0.12);
    expect(tailPeakTime).toBeGreaterThan(frontPeakTime);
    expect(maxTailFlash).toBeGreaterThan(0.75);
  });
});

describe('EffectsManager framerate independence, directional bursts, and popup placement', () => {
  function runBurstAtRate(dtMs: number, totalMs: number): EffectsManager {
    const rng = createMulberry32(12345);
    const fx = new EffectsManager(() => rng.next());
    fx.triggerAppleEat(
      { type: 'apple_eaten', pos: { x: 8, y: 8 }, color: 'red', points: 10 },
      'RIGHT',
      THEME,
    );

    let elapsed = 0;
    while (elapsed + dtMs <= totalMs + 1e-6) {
      fx.update(dtMs);
      elapsed += dtMs;
    }
    if (totalMs - elapsed > 1e-6) {
      fx.update(totalMs - elapsed);
    }
    return fx;
  }

  it('produces nearly identical particle positions and speeds across 60Hz, 120Hz, and 144Hz over 300ms', () => {
    const fx60 = runBurstAtRate(16.6667, 300);
    const fx120 = runBurstAtRate(8.3333, 300);
    const fx144 = runBurstAtRate(6.9444, 300);

    expect(fx60.particles.length).toBeGreaterThan(0);
    expect(fx120.particles.length).toBe(fx60.particles.length);
    expect(fx144.particles.length).toBe(fx60.particles.length);

    for (let i = 0; i < fx60.particles.length; i++) {
      const p60 = fx60.particles[i];
      const p120 = fx120.particles[i];
      const p144 = fx144.particles[i];

      const dist120 = Math.hypot(p60.x - p120.x, p60.y - p120.y);
      const dist144 = Math.hypot(p60.x - p144.x, p60.y - p144.y);
      const travel = Math.max(0.1, Math.hypot(p60.x - 8.5, p60.y - 8.5));
      expect(dist120 / travel).toBeLessThan(0.015);
      expect(dist144 / travel).toBeLessThan(0.015);

      const spd60 = Math.hypot(p60.vx, p60.vy);
      const spd120 = Math.hypot(p120.vx, p120.vy);
      const spd144 = Math.hypot(p144.vx, p144.vy);
      expect(Math.abs(spd60 - spd120) / Math.max(0.01, spd60)).toBeLessThan(0.015);
      expect(Math.abs(spd60 - spd144) / Math.max(0.01, spd60)).toBeLessThan(0.015);
    }
  });

  it('separates simultaneous popups on the same tile vertically inside board bounds', () => {
    const fx = new EffectsManager(() => 0.5);
    fx.triggerAppleEat(
      { type: 'apple_eaten', pos: { x: 8, y: 8 }, color: 'red', points: 10 },
      'RIGHT',
      THEME,
    );
    fx.triggerMatchRelease(
      {
        positions: [
          { x: 8, y: 8 },
          { x: 7, y: 8 },
          { x: 6, y: 8 },
        ],
        preColors: ['red', 'red', 'red'],
        resolvedColor: 'red',
        matchedCount: 3,
        combo: 1,
        points: 150,
        goldAdded: true,
        goldTailPos: { x: 5, y: 8 },
        goldShatteredPos: null,
        cascadeIndex: 0,
        initialHitstopMs: 75,
      },
      THEME,
    );

    expect(fx.popups).toHaveLength(2);
    const [first, second] = fx.popups;
    expect(Math.abs(first.y - second.y)).toBeGreaterThanOrEqual(0.9);
    expect(second.y).toBeLessThan(first.y);
    expect(second.y).toBeGreaterThanOrEqual(1.1);
    expect(second.y).toBeLessThanOrEqual(GRID_SIZE - 1.2);
  });

  it('scales graze sparks backward opposite travel direction and formats 4th graze as MAX GRAZE +5', () => {
    const fx = new EffectsManager(() => 0.5);
    const counts: number[] = [];

    for (let streak = 1; streak <= 4; streak++) {
      fx.clear();
      fx.triggerGraze(
        {
          type: 'graze',
          headPos: { x: 8, y: 8 },
          bodyPos: { x: 8, y: 9 },
          points: 5,
          grazesSinceApple: streak,
        },
        'RIGHT',
        THEME,
      );
      counts.push(fx.particles.length);
      for (const p of fx.particles) {
        expect(p.shape).toBe('diamond');
        expect(p.vx).toBeLessThan(0);
      }
    }

    expect(counts).toEqual([5, 7, 9, 12]);
    expect(fx.popups[0].text).toBe('MAX GRAZE +5');
  });

  it('applies elastic pop-in scale 0.45 -> 1.22 -> 1.0 over 110ms for FloatingText', () => {
    const fx = new EffectsManager(() => 0.5);
    fx.triggerRainbowSpawn({ x: 8, y: 8 }, THEME);
    const popup = fx.popups[0];
    popup.scale = 1;

    expect(fx.getPopupScale(popup)).toBeCloseTo(0.45, 2);

    fx.update(33);
    fx.update(33);
    expect(fx.getPopupScale(popup)).toBeCloseTo(1.22, 2);

    fx.update(50);
    expect(fx.getPopupScale(popup)).toBeCloseTo(1.0, 2);
  });

  it('inherits forward travel velocity on apple crumbs and emits directional spawn, dodge, and wall-crash bursts', () => {
    const rng = createMulberry32(99);
    const fx = new EffectsManager(() => rng.next());

    fx.triggerAppleEat(
      { type: 'apple_eaten', pos: { x: 8, y: 8 }, color: 'cyan', points: 10 },
      'RIGHT',
      THEME,
    );
    const meanVx = fx.particles.reduce((sum, p) => sum + p.vx, 0) / fx.particles.length;
    expect(meanVx).toBeGreaterThan(0.8);

    fx.clear();
    fx.triggerAppleSpawn({ x: 4, y: 4 }, 'lime', THEME);
    expect(fx.particles).toHaveLength(4);
    expect(fx.particles.every((p) => p.shape === 'square')).toBe(true);

    fx.clear();
    fx.triggerClutchDodge({ x: 15, y: 8 }, 'RIGHT', 'UP', THEME);
    expect(fx.particles).toHaveLength(4);
    expect(fx.particles.every((p) => p.shape === 'diamond')).toBe(true);

    fx.clear();
    fx.triggerCrash({ type: 'game_over', reason: 'wall', headPos: { x: 15, y: 8 } }, 'RIGHT', THEME);
    expect(fx.particles.length).toBeGreaterThanOrEqual(24);
    const bounceAvgVx = fx.particles.reduce((sum, p) => sum + p.vx, 0) / fx.particles.length;
    expect(bounceAvgVx).toBeLessThan(-1);
  });
});

describe('FeelController score roller, clutch dodge, danger edge, apples, and end beats', () => {
  it('smoothly interpolates displayed score over 180-320ms and snaps immediately on snap = true', () => {
    const state = makePlayingState();
    const feel = new FeelController();

    feel.setTargetScore(600);
    expect(feel.getDisplayedScore()).toBe(0);

    feel.update(50, state);
    const early = feel.getDisplayedScore();
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(600);

    for (let i = 0; i < 8; i++) {
      feel.update(40, state);
    }
    expect(feel.getDisplayedScore()).toBe(600);

    feel.setTargetScore(1200, true);
    expect(feel.getDisplayedScore()).toBe(1200);
  });

  it('detects clutch dodge when turning away 1 tile before a wall and stays false on open turns', () => {
    const feel = new FeelController();

    const wallState = makePlayingState({
      segments: [
        { x: GRID_SIZE - 1, y: 8 },
        { x: GRID_SIZE - 2, y: 8 },
        { x: GRID_SIZE - 3, y: 8 },
      ],
      prevSegments: [
        { x: GRID_SIZE - 1, y: 8 },
        { x: GRID_SIZE - 2, y: 8 },
        { x: GRID_SIZE - 3, y: 8 },
      ],
      direction: 'RIGHT',
    });

    const dangerBeforeTurn = feel.getDangerEdge(wallState, 0.8);
    expect(dangerBeforeTurn).not.toBeNull();
    expect(dangerBeforeTurn?.edge).toBe('RIGHT');
    expect(dangerBeforeTurn!.intensity).toBeGreaterThan(
      feel.getDangerEdge(wallState, 0.2)!.intensity,
    );

    queueDirection(wallState, 'UP');
    expect(feel.getDangerEdge(wallState, 0.8)).toBeNull();

    const prevDir = wallState.direction;
    stepTick(wallState, createMulberry32(1));
    const wallDodge = feel.onTick(wallState, prevDir, wallState.didTurnThisTick);
    expect(wallDodge.clutchDodged).toBe(true);
    expect(wallDodge.prevDangerEdge).toBe('RIGHT');

    const openState = makePlayingState({
      segments: [
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
      ],
      prevSegments: [
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
      ],
      direction: 'RIGHT',
    });
    queueDirection(openState, 'UP');
    const openPrevDir = openState.direction;
    stepTick(openState, createMulberry32(2));
    const openTurn = feel.onTick(openState, openPrevDir, openState.didTurnThisTick);
    expect(openTurn.clutchDodged).toBe(false);
    expect(openTurn.prevDangerEdge).toBeNull();
  });

  it('respects the 120ms skip lock on end beats and emits endBeatJustFinished on natural completion', () => {
    const state = makePlayingState({ status: 'gameover', gameOverReason: 'wall' });
    const feel = new FeelController();

    feel.onGameOver({ type: 'game_over', reason: 'wall', headPos: { x: 15, y: 8 } }, 'RIGHT', 5);
    expect(feel.getPhase()).toBe('crash_beat');
    expect(feel.isEndBeatActive()).toBe(true);
    expect(feel.canSkipEndBeat()).toBe(false);
    expect(feel.skipEndBeat()).toBe(false);

    const freezeHead = feel.getSegmentTransform(0, state, 1, THEME);
    expect(freezeHead.scaleX).toBeCloseTo(0.72, 2);
    expect(freezeHead.scaleY).toBeCloseTo(1.28, 2);

    feel.update(50, state);
    feel.update(50, state);
    expect(feel.canSkipEndBeat()).toBe(false);
    expect(feel.skipEndBeat()).toBe(false);

    feel.update(30, state);
    expect(feel.canSkipEndBeat()).toBe(true);
    expect(feel.skipEndBeat()).toBe(true);
    expect(feel.isEndBeatActive()).toBe(false);
    expect(feel.getPhase()).toBe('idle');

    const victoryState = makePlayingState({ status: 'victory', gameOverReason: 'victory' });
    feel.onGameOver(
      { type: 'game_over', reason: 'victory', headPos: { x: 8, y: 8 } },
      'RIGHT',
      10,
    );
    expect(feel.getPhase()).toBe('victory_beat');

    let finishedCount = 0;
    for (let i = 0; i < 12; i++) {
      const res = feel.update(50, victoryState);
      if (res.endBeatJustFinished) finishedCount++;
    }
    expect(finishedCount).toBe(1);
    expect(feel.isEndBeatActive()).toBe(false);
  });

  it('animates apple elastic pop-in, primed-target resonance, and 1-tile bite anticipation', () => {
    const state = makePlayingState({
      segments: [
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
      ],
      direction: 'RIGHT',
      belly: ['red', 'red'],
      elapsedMs: 500,
    });
    const feel = new FeelController();

    const freshApple = {
      id: 10,
      pos: { x: 2, y: 2 },
      color: 'cyan' as const,
      remainingMs: null,
      spawnedAtMs: 500,
    };
    expect(feel.getAppleTransform(freshApple, state, 500).scaleX).toBeCloseTo(0.15, 2);

    state.elapsedMs = 609;
    expect(feel.getAppleTransform(freshApple, state, 609).scaleX).toBeCloseTo(1.18, 2);

    state.elapsedMs = 710;
    expect(feel.getAppleTransform(freshApple, state, 710).scaleX).toBeCloseTo(1.0, 2);

    const primedApple = {
      id: 11,
      pos: { x: 3, y: 3 },
      color: 'red' as const,
      remainingMs: null,
      spawnedAtMs: 0,
    };
    let maxPrimedScale = 0;
    for (let t = 0; t < 700; t += 20) {
      maxPrimedScale = Math.max(maxPrimedScale, feel.getAppleTransform(primedApple, state, t).scaleX);
    }
    expect(maxPrimedScale).toBeGreaterThan(1.08);

    const aheadApple = {
      id: 12,
      pos: { x: 8, y: 8 },
      color: 'cyan' as const,
      remainingMs: null,
      spawnedAtMs: 0,
    };
    state.apples = [aheadApple];
    const aheadTx = feel.getAppleTransform(aheadApple, state, 100);
    expect(aheadTx.scaleX).toBeCloseTo(1.06, 2);
    expect(Math.hypot(aheadTx.jitterX, aheadTx.jitterY)).toBeGreaterThan(0);

    const headAnticipate = feel.getSegmentTransform(0, state, 1, THEME);
    expect(headAnticipate.scaleX).toBeCloseTo(1.06, 2);
  });
});

type RecordedCommand =
  | { type: 'save' }
  | { type: 'restore' }
  | { type: 'scale'; x: number; y: number }
  | { type: 'translate'; x: number; y: number }
  | { type: 'rotate'; angle: number }
  | {
      type: 'fillRect';
      x: number;
      y: number;
      w: number;
      h: number;
      fillStyle: string;
      globalAlpha: number;
    }
  | {
      type: 'strokeRect';
      x: number;
      y: number;
      w: number;
      h: number;
      strokeStyle: string;
      lineWidth: number;
      globalAlpha: number;
    }
  | {
      type: 'fillText';
      text: string;
      x: number;
      y: number;
      fillStyle: string;
      font: string;
      textAlign: string;
      textBaseline: string;
      globalAlpha: number;
    }
  | { type: 'beginPath' }
  | { type: 'moveTo'; x: number; y: number }
  | { type: 'lineTo'; x: number; y: number }
  | { type: 'closePath' }
  | { type: 'fill'; fillStyle: string; globalAlpha: number };

interface MockCanvasStyleState {
  fillStyle: string;
  strokeStyle: string;
  globalAlpha: number;
  lineWidth: number;
  font: string;
  textAlign: string;
  textBaseline: string;
}

function createRecordingCanvas() {
  const commands: RecordedCommand[] = [];
  const stateStack: MockCanvasStyleState[] = [];
  let saveDepth = 0;
  let minSaveDepth = 0;

  const mockCtx = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    globalAlpha: 1,
    lineWidth: 1,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save() {
      stateStack.push({
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
        globalAlpha: this.globalAlpha,
        lineWidth: this.lineWidth,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      });
      saveDepth += 1;
      commands.push({ type: 'save' });
    },
    restore() {
      saveDepth -= 1;
      minSaveDepth = Math.min(minSaveDepth, saveDepth);
      const prev = stateStack.pop();
      if (prev) {
        this.fillStyle = prev.fillStyle;
        this.strokeStyle = prev.strokeStyle;
        this.globalAlpha = prev.globalAlpha;
        this.lineWidth = prev.lineWidth;
        this.font = prev.font;
        this.textAlign = prev.textAlign;
        this.textBaseline = prev.textBaseline;
      }
      commands.push({ type: 'restore' });
    },
    scale(x: number, y: number) {
      commands.push({ type: 'scale', x, y });
    },
    translate(x: number, y: number) {
      commands.push({ type: 'translate', x, y });
    },
    rotate(angle: number) {
      commands.push({ type: 'rotate', angle });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      commands.push({
        type: 'fillRect',
        x,
        y,
        w,
        h,
        fillStyle: this.fillStyle,
        globalAlpha: this.globalAlpha,
      });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      commands.push({
        type: 'strokeRect',
        x,
        y,
        w,
        h,
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        globalAlpha: this.globalAlpha,
      });
    },
    fillText(text: string, x: number, y: number) {
      commands.push({
        type: 'fillText',
        text,
        x,
        y,
        fillStyle: this.fillStyle,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
        globalAlpha: this.globalAlpha,
      });
    },
    beginPath() {
      commands.push({ type: 'beginPath' });
    },
    moveTo(x: number, y: number) {
      commands.push({ type: 'moveTo', x, y });
    },
    lineTo(x: number, y: number) {
      commands.push({ type: 'lineTo', x, y });
    },
    closePath() {
      commands.push({ type: 'closePath' });
    },
    fill() {
      commands.push({
        type: 'fill',
        fillStyle: this.fillStyle,
        globalAlpha: this.globalAlpha,
      });
    },
  };

  const canvas = {
    getContext: () => mockCtx,
  } as unknown as HTMLCanvasElement;

  return {
    canvas,
    commands,
    get saveDepth() {
      return saveDepth;
    },
    get minSaveDepth() {
      return minSaveDepth;
    },
    clear() {
      commands.length = 0;
      minSaveDepth = saveDepth;
    },
  };
}

describe('BoardRenderer presentation invariants', () => {
  it('fills full-canvas background with theme.board.bg before camera transforms and keeps save/restore balanced', () => {
    const mock = createRecordingCanvas();
    const renderer = new BoardRenderer(mock.canvas);
    const state = makePlayingState();
    const feel = new FeelController();
    const effects = new EffectsManager(() => 0.5);

    feel.addCameraKick(6, -4);
    feel.addZoomPunch(0.02);

    const cam = feel.getCameraTransform();
    expect(Math.round(cam.offsetX)).not.toBe(0);
    expect(Math.round(cam.offsetY)).not.toBe(0);
    expect(cam.zoom).not.toBe(1);

    renderer.render(state, feel, effects, THEME, 1000);

    const canvasSize = 320;
    const preBgFillIndex = mock.commands.findIndex(
      (cmd) =>
        cmd.type === 'fillRect' &&
        cmd.x === 0 &&
        cmd.y === 0 &&
        cmd.w === canvasSize &&
        cmd.h === canvasSize &&
        cmd.fillStyle === THEME.board.bg &&
        cmd.globalAlpha === 1,
    );
    const firstCameraTranslateIndex = mock.commands.findIndex((cmd) => cmd.type === 'translate');
    const firstCameraScaleIndex = mock.commands.findIndex(
      (cmd) => cmd.type === 'scale' && (cmd.x !== 1 || cmd.y !== 1),
    );

    expect(preBgFillIndex).toBeGreaterThanOrEqual(0);
    expect(firstCameraTranslateIndex).toBeGreaterThanOrEqual(0);
    expect(firstCameraScaleIndex).toBeGreaterThanOrEqual(0);
    expect(preBgFillIndex).toBeLessThan(firstCameraTranslateIndex);
    expect(preBgFillIndex).toBeLessThan(firstCameraScaleIndex);
    expect(mock.saveDepth).toBe(0);
    expect(mock.minSaveDepth).toBe(0);
  });

  it('freezes all board draw commands while paused across different wall-clock timestamps', () => {
    const mock = createRecordingCanvas();
    const renderer = new BoardRenderer(mock.canvas);
    const feel = new FeelController();
    const effects = new EffectsManager(() => 0.5);
    const pausedState = makePlayingState({
      status: 'paused',
      elapsedMs: 1000,
      tickAccumulatorMs: 45,
      tickMs: 100,
      combo: 2,
      direction: 'RIGHT',
      segments: [
        { x: 8, y: 8 },
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
        { x: 4, y: 8 },
      ],
      prevSegments: [
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
        { x: 4, y: 8 },
        { x: 3, y: 8 },
      ],
      belly: ['red', 'red', 'cyan'],
      armoredTailCount: 1,
      apples: [
        { id: 1, pos: { x: 2, y: 2 }, color: 'red', remainingMs: null, spawnedAtMs: 0 },
        { id: 2, pos: { x: 11, y: 5 }, color: 'cyan', remainingMs: null, spawnedAtMs: 0 },
        { id: 3, pos: { x: 10, y: 10 }, color: 'rainbow', remainingMs: 2400, spawnedAtMs: 200 },
      ],
    });

    renderer.render(pausedState, feel, effects, THEME, 1000);
    const firstFrame = [...mock.commands];
    expect(firstFrame.length).toBeGreaterThan(0);
    expect(mock.saveDepth).toBe(0);

    mock.clear();
    renderer.render(pausedState, feel, effects, THEME, 2650);
    const secondFrame = [...mock.commands];

    expect(secondFrame).toEqual(firstFrame);
    expect(mock.saveDepth).toBe(0);
    expect(mock.minSaveDepth).toBe(0);

    mock.clear();
    renderer.render({ ...pausedState, elapsedMs: 2650 }, feel, effects, THEME, 2650);
    expect(mock.commands).not.toEqual(firstFrame);
    expect(mock.saveDepth).toBe(0);
  });

  it('draws extra fillRect blocks while hitstopMs holds a staged match pop', () => {
    const state = makePlayingState({
      direction: 'RIGHT',
      segments: [
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
        { x: 4, y: 8 },
      ],
      prevSegments: [
        { x: 7, y: 8 },
        { x: 6, y: 8 },
        { x: 5, y: 8 },
        { x: 4, y: 8 },
      ],
      belly: ['cyan', 'lime'],
      armoredTailCount: 1,
      hitstopMs: 75,
    });

    const baseMock = createRecordingCanvas();
    const baseRenderer = new BoardRenderer(baseMock.canvas);
    baseRenderer.render(state, new FeelController(), new EffectsManager(() => 0.5), THEME, 1000);
    const baseFillRectCount = baseMock.commands.filter((cmd) => cmd.type === 'fillRect').length;
    expect(baseMock.saveDepth).toBe(0);
    expect(baseMock.minSaveDepth).toBe(0);

    const stagedMock = createRecordingCanvas();
    const stagedRenderer = new BoardRenderer(stagedMock.canvas);
    const stagedFeel = new FeelController();
    stagedFeel.stageMatchPop({
      event: makeMatchPopEvent({ hitstopMs: 75 }),
      preBellyColors: ['red', 'rainbow', 'red'],
      cascadeIndex: 0,
    });
    stagedRenderer.render(state, stagedFeel, new EffectsManager(() => 0.5), THEME, 1000);
    const stagedFillRectCount = stagedMock.commands.filter((cmd) => cmd.type === 'fillRect').length;

    expect(stagedFillRectCount).toBeGreaterThan(baseFillRectCount);
    expect(stagedMock.saveDepth).toBe(0);
    expect(stagedMock.minSaveDepth).toBe(0);
  });

  it('draws a 2px theme.ui.danger edge strip when approaching a wall and omits it once an escape turn is queued', () => {
    const canvasSize = 320;
    for (const themeId of THEME_ORDER) {
      const theme = THEMES[themeId];
      const mock = createRecordingCanvas();
      const renderer = new BoardRenderer(mock.canvas);
      const feel = new FeelController();
      const effects = new EffectsManager(() => 0.5);
      const wallState = makePlayingState({
        segments: [
          { x: GRID_SIZE - 1, y: 8 },
          { x: GRID_SIZE - 2, y: 8 },
          { x: GRID_SIZE - 3, y: 8 },
        ],
        prevSegments: [
          { x: GRID_SIZE - 1, y: 8 },
          { x: GRID_SIZE - 2, y: 8 },
          { x: GRID_SIZE - 3, y: 8 },
        ],
        direction: 'RIGHT',
        tickAccumulatorMs: 80,
        tickMs: 100,
      });

      renderer.render(wallState, feel, effects, theme, 1000);
      const dangerStrips = mock.commands.filter(
        (cmd): cmd is Extract<RecordedCommand, { type: 'fillRect' }> =>
          cmd.type === 'fillRect' &&
          cmd.fillStyle === theme.ui.danger &&
          cmd.x === canvasSize - 2 &&
          cmd.y === 0 &&
          cmd.w === 2 &&
          cmd.h === canvasSize,
      );
      expect(dangerStrips).toHaveLength(1);
      expect(dangerStrips[0].globalAlpha).toBeGreaterThan(0.25);
      expect(mock.saveDepth).toBe(0);
      expect(mock.minSaveDepth).toBe(0);

      queueDirection(wallState, 'UP');
      mock.clear();
      renderer.render(wallState, feel, effects, theme, 1016);
      const remainingStrips = mock.commands.filter(
        (cmd) =>
          cmd.type === 'fillRect' &&
          cmd.fillStyle === theme.ui.danger &&
          ((cmd.w === 2 && cmd.h === canvasSize) || (cmd.w === canvasSize && cmd.h === 2)),
      );
      expect(remainingStrips).toHaveLength(0);
      expect(mock.saveDepth).toBe(0);
      expect(mock.minSaveDepth).toBe(0);
    }
  });

  it('renders cleanly with balanced save/restore across every theme and lifecycle status', () => {
    const statuses: readonly GameStatus[] = ['title', 'playing', 'gameover', 'victory'];
    const canvasSize = 320;

    for (const themeId of THEME_ORDER) {
      const theme = THEMES[themeId];
      for (const status of statuses) {
        const mock = createRecordingCanvas();
        const renderer = new BoardRenderer(mock.canvas);
        const feel = new FeelController();
        const effects = new EffectsManager(() => 0.5);
        effects.triggerAppleEat(
          { type: 'apple_eaten', pos: { x: 8, y: 8 }, color: 'rainbow', points: 25 },
          'RIGHT',
          theme,
        );
        effects.triggerAppleEat(
          { type: 'apple_eaten', pos: { x: 7, y: 8 }, color: 'red', points: 10 },
          'RIGHT',
          theme,
        );
        effects.addFlash(theme.ui.ink, 0.2);

        const state = makePlayingState({
          status,
          gameOverReason:
            status === 'gameover' ? 'wall' : status === 'victory' ? 'victory' : null,
          combo: status === 'playing' ? 2 : 0,
          inputQueue: status === 'playing' ? ['UP'] : [],
          direction: 'RIGHT',
          segments: [
            { x: 8, y: 8 },
            { x: 7, y: 8 },
            { x: 6, y: 8 },
            { x: 5, y: 8 },
            { x: 4, y: 8 },
          ],
          prevSegments: [
            { x: 7, y: 8 },
            { x: 6, y: 8 },
            { x: 5, y: 8 },
            { x: 4, y: 8 },
            { x: 3, y: 8 },
          ],
          belly: ['red', 'red', 'cyan'],
          armoredTailCount: 1,
          apples: [
            { id: 1, pos: { x: 9, y: 8 }, color: 'red', remainingMs: null, spawnedAtMs: 0 },
            { id: 2, pos: { x: 3, y: 3 }, color: 'lime', remainingMs: null, spawnedAtMs: 0 },
            { id: 3, pos: { x: 12, y: 4 }, color: 'violet', remainingMs: null, spawnedAtMs: 0 },
            { id: 4, pos: { x: 10, y: 10 }, color: 'rainbow', remainingMs: 2400, spawnedAtMs: 200 },
          ],
        });

        expect(() => renderer.render(state, feel, effects, theme, 1000)).not.toThrow();
        expect(mock.commands.length).toBeGreaterThan(0);
        expect(mock.saveDepth).toBe(0);
        expect(mock.minSaveDepth).toBe(0);

        const hasThemeBgFill = mock.commands.some(
          (cmd) =>
            cmd.type === 'fillRect' &&
            cmd.x === 0 &&
            cmd.y === 0 &&
            cmd.w === canvasSize &&
            cmd.h === canvasSize &&
            cmd.fillStyle === theme.board.bg,
        );
        expect(hasThemeBgFill).toBe(true);
      }
    }
  });
});
