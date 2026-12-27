import { GRID_SIZE, type AppleColor, type RegularColor } from '../game/constants';
import { DIRECTION_VECTORS } from '../game/engine';
import type { Apple, Direction, GameEvent, GameState, Point } from '../game/types';
import type { ThemeDefinition } from '../ui/themes';

export type FeelPhase = 'idle' | 'holding_hitstop' | 'crash_beat' | 'victory_beat';
export type SpineWaveKind = 'swallow' | 'forge' | 'accordion' | 'shudder' | 'victory';

export type MatchPopEvent = Extract<GameEvent, { type: 'match_pop' }>;
export type AppleEatenEvent = Extract<GameEvent, { type: 'apple_eaten' }>;
export type GrazeEvent = Extract<GameEvent, { type: 'graze' }>;
export type GameOverEvent = Extract<GameEvent, { type: 'game_over' }>;

export interface CameraTransform {
  offsetX: number;
  offsetY: number;
  zoom: number;
}

export interface StagedMatchRelease {
  positions: Point[];
  preColors: AppleColor[];
  resolvedColor: RegularColor | 'rainbow';
  matchedCount: number;
  combo: number;
  points: number;
  goldAdded: boolean;
  goldTailPos: Point | null;
  goldShatteredPos: Point | null;
  cascadeIndex: number;
  initialHitstopMs: number;
}

export interface StageMatchPopInput {
  event: MatchPopEvent;
  preBellyColors?: readonly AppleColor[];
  cascadeIndex?: number;
}

export interface HitstopGhostBlock {
  pos: Point;
  color: AppleColor;
  scale: number;
  jitterX: number;
  jitterY: number;
  flashAlpha: number;
}

export interface SegmentTransform {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  flashAlpha: number;
  flashColor: string | null;
}

export interface AppleTransform {
  scaleX: number;
  scaleY: number;
  jitterX: number;
  jitterY: number;
}

export interface DangerEdgeIndicator {
  edge: Direction;
  intensity: number;
}

export interface TickFeelResult {
  clutchDodged: boolean;
  prevDangerEdge: Direction | null;
}

export interface FeelUpdateResult {
  endBeatJustFinished: boolean;
}

export interface FeelControllerOptions {
  reducedMotion?: boolean;
}

type SpineWave =
  | {
      kind: 'swallow';
      elapsedMs: number;
      amplitude: number;
      maxIndex: number;
      stepMs: number;
      halfWidthMs: number;
      startOffsetMs: number;
      totalDurationMs: number;
    }
  | {
      kind: 'forge';
      elapsedMs: number;
      startIndex: number;
      tailIndex: number;
      stepMs: number;
      halfWidthMs: number;
      startOffsetMs: number;
      tailPeakMs: number;
      anvilDecayMs: number;
      totalDurationMs: number;
    }
  | {
      kind: 'accordion';
      elapsedMs: number;
      intensity: number;
      segmentCount: number;
      stepMs: number;
      durationMs: number;
      totalDurationMs: number;
      isCombo: boolean;
      resolvedColor: RegularColor | 'rainbow';
    }
  | {
      kind: 'shudder';
      elapsedMs: number;
      delayMs: number;
      segmentCount: number;
      stepMs: number;
      durationMs: number;
      totalDurationMs: number;
    }
  | {
      kind: 'victory';
      elapsedMs: number;
      segmentCount: number;
      stepMs: number;
      halfWidthMs: number;
      totalDurationMs: number;
    };

const CAMERA_STIFFNESS = 320;
const CAMERA_DAMPING = 22;
const ZOOM_STIFFNESS = 260;
const ZOOM_DAMPING = 22;
const TRAUMA_DECAY_PER_SEC = 2.4;
const MAX_SHAKE_PX = 9.5;
const REDUCED_MOTION_SCALE = 0.25;
const SPRING_MAX_SUBSTEP_SEC = 0.008;

const CRASH_BEAT_MS = 380;
const VICTORY_BEAT_MS = 480;
const END_BEAT_SKIP_LOCK_MS = 120;
const CRASH_FREEZE_MS = 85;

const BITE_DURATION_MS = 140;
const GRAZE_DURATION_MS = 110;
const APPLE_POP_IN_MS = 210;
const RAINBOW_URGENT_MS = 3000;
const SCORE_ROLL_MIN_MS = 180;
const SCORE_ROLL_MAX_MS = 320;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function cosineBell(deltaMs: number, halfWidthMs: number): number {
  const u = deltaMs / halfWidthMs;
  if (Math.abs(u) >= 1) return 0;
  const c = Math.cos(u * Math.PI * 0.5);
  return c * c;
}

function isOutOfBounds(p: Point): boolean {
  return p.x < 0 || p.x >= GRID_SIZE || p.y < 0 || p.y >= GRID_SIZE;
}

function isFrontBellyPrimed(belly: readonly AppleColor[]): boolean {
  return (
    belly.length >= 2 &&
    (belly[0] === belly[1] || belly[0] === 'rainbow' || belly[1] === 'rainbow')
  );
}

function doesAppleCompletePrimedFront(
  belly: readonly AppleColor[],
  appleColor: AppleColor,
): boolean {
  if (!isFrontBellyPrimed(belly)) return false;
  if (appleColor === 'rainbow') return true;
  const lockedColor =
    belly[0] !== 'rainbow' ? belly[0] : belly[1] !== 'rainbow' ? belly[1] : null;
  return lockedColor === null || appleColor === lockedColor;
}

function wouldTileCollideWithSelf(tile: Point, segments: readonly Point[]): boolean {
  const limit = Math.max(0, segments.length - 1);
  for (let i = 0; i < limit; i++) {
    if (segments[i].x === tile.x && segments[i].y === tile.y) {
      return true;
    }
  }
  return false;
}

function computeApplePopScale(ageMs: number): number {
  const t = clamp01(ageMs / APPLE_POP_IN_MS);
  if (t < 0.52) {
    const u = t / 0.52;
    return 0.15 + 1.03 * (1 - (1 - u) * (1 - u));
  }
  if (t < 0.8) {
    const u = (t - 0.52) / 0.28;
    const s = u * u * (3 - 2 * u);
    return 1.18 - 0.24 * s;
  }
  const u = (t - 0.8) / 0.2;
  const s = u * u * (3 - 2 * u);
  return 0.94 + 0.06 * s;
}

export class FeelController {
  private phase: FeelPhase = 'idle';
  private reducedMotion: boolean;
  private animMs = 0;

  private kickX = 0;
  private kickY = 0;
  private velX = 0;
  private velY = 0;
  private zoomOffset = 0;
  private zoomVel = 0;
  private trauma = 0;

  private stagedMatches: StagedMatchRelease[] = [];
  private maxStagedHitstopMs = 0;
  private waves: SpineWave[] = [];

  private endBeatElapsedMs = 0;
  private endBeatDurationMs = 0;

  private biteElapsedMs = BITE_DURATION_MS;
  private turnElapsedMs = 0;
  private turnDurationMs = 0;
  private turnStrength = 0;
  private grazeElapsedMs = GRAZE_DURATION_MS;
  private grazeLateralX = 0;
  private grazeLateralY = 0;
  private crashSlamActive = false;
  private crashSlamElapsedMs = 0;

  private displayedScore = 0;
  private scoreRollStart = 0;
  private scoreRollTarget = 0;
  private scoreRollElapsedMs = SCORE_ROLL_MIN_MS;
  private scoreRollDurationMs = SCORE_ROLL_MIN_MS;

  constructor(options: FeelControllerOptions = {}) {
    this.reducedMotion = Boolean(options.reducedMotion);
  }

  public reset(initialScore = 0): void {
    this.phase = 'idle';
    this.animMs = 0;

    this.kickX = 0;
    this.kickY = 0;
    this.velX = 0;
    this.velY = 0;
    this.zoomOffset = 0;
    this.zoomVel = 0;
    this.trauma = 0;

    this.stagedMatches = [];
    this.maxStagedHitstopMs = 0;
    this.waves = [];

    this.endBeatElapsedMs = 0;
    this.endBeatDurationMs = 0;

    this.biteElapsedMs = BITE_DURATION_MS;
    this.turnElapsedMs = 0;
    this.turnDurationMs = 0;
    this.turnStrength = 0;
    this.grazeElapsedMs = GRAZE_DURATION_MS;
    this.grazeLateralX = 0;
    this.grazeLateralY = 0;
    this.crashSlamActive = false;
    this.crashSlamElapsedMs = 0;

    this.setTargetScore(initialScore, true);
  }

  public getPhase(): FeelPhase {
    return this.phase;
  }

  public setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
  }

  public isReducedMotion(): boolean {
    return this.reducedMotion;
  }

  public hasStagedMatches(): boolean {
    return this.stagedMatches.length > 0;
  }

  public addCameraKick(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.kickX = clamp(this.kickX + dx, -18, 18);
    this.kickY = clamp(this.kickY + dy, -18, 18);
    this.velX = clamp(this.velX + dx * 10, -240, 240);
    this.velY = clamp(this.velY + dy * 10, -240, 240);
  }

  public addTrauma(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.trauma = clamp01(this.trauma + amount);
  }

  public addZoomPunch(amount: number): void {
    if (!Number.isFinite(amount)) return;
    this.zoomOffset = clamp(this.zoomOffset + amount, -0.05, 0.06);
    this.zoomVel = clamp(this.zoomVel + amount * 4, -0.6, 0.6);
  }

  public getCameraTransform(): CameraTransform {
    const motionScale = this.reducedMotion ? REDUCED_MOTION_SCALE : 1;
    const t = this.animMs / 1000;
    const shakeAmp = MAX_SHAKE_PX * this.trauma * this.trauma;
    const shakeX =
      shakeAmp > 0
        ? shakeAmp * (Math.sin(t * 47.3) * 0.6 + Math.sin(t * 89.7 + 1.3) * 0.4)
        : 0;
    const shakeY =
      shakeAmp > 0
        ? shakeAmp * (Math.cos(t * 53.1 + 0.7) * 0.6 + Math.sin(t * 97.3 + 2.4) * 0.4)
        : 0;

    return {
      offsetX: (this.kickX + shakeX) * motionScale,
      offsetY: (this.kickY + shakeY) * motionScale,
      zoom: 1 + this.zoomOffset * motionScale,
    };
  }

  public stageMatchPop({ event, preBellyColors, cascadeIndex }: StageMatchPopInput): void {
    const positions = event.positions.map((p) => ({ x: p.x, y: p.y }));
    const preColors: AppleColor[] = positions.map(
      (_, idx) => preBellyColors?.[idx] ?? event.resolvedColor,
    );
    const initialHitstopMs = Math.max(1, event.hitstopMs);

    const staged: StagedMatchRelease = {
      positions,
      preColors,
      resolvedColor: event.resolvedColor,
      matchedCount: event.matchedCount,
      combo: event.combo,
      points: event.points,
      goldAdded: event.goldAdded,
      goldTailPos: event.goldTailPos ? { ...event.goldTailPos } : null,
      goldShatteredPos: event.goldShatteredPos ? { ...event.goldShatteredPos } : null,
      cascadeIndex: cascadeIndex ?? this.stagedMatches.length,
      initialHitstopMs,
    };

    this.stagedMatches.push(staged);
    this.maxStagedHitstopMs = Math.max(this.maxStagedHitstopMs, initialHitstopMs);

    if (this.phase !== 'crash_beat' && this.phase !== 'victory_beat') {
      this.phase = 'holding_hitstop';
    }
  }

  public getHitstopGhosts(state: GameState): HitstopGhostBlock[] {
    if (state.hitstopMs <= 0 || this.stagedMatches.length === 0) {
      return [];
    }

    const jitterScale = this.reducedMotion ? REDUCED_MOTION_SCALE : 1;
    const ghosts: HitstopGhostBlock[] = [];

    for (const staged of this.stagedMatches) {
      const windowMs = Math.max(1, this.maxStagedHitstopMs, staged.initialHitstopMs);
      const progress = clamp01(1 - state.hitstopMs / windowMs);
      const scale = 1 + 0.18 * progress;
      const flashAlpha = 0.35 + 0.5 * progress;
      const amp = (0.025 + 0.05 * progress) * jitterScale;

      for (let i = 0; i < staged.positions.length; i++) {
        const pos = staged.positions[i];
        const color = staged.preColors[i] ?? staged.resolvedColor;
        const phase =
          (windowMs - state.hitstopMs) * 0.19 + i * 2.17 + staged.cascadeIndex * 1.43;

        ghosts.push({
          pos: { x: pos.x, y: pos.y },
          color,
          scale,
          jitterX: Math.sin(phase * 1.37) * amp,
          jitterY: Math.cos(phase * 1.73 + 0.6) * amp,
          flashAlpha,
        });
      }
    }

    return ghosts;
  }

  public releaseReadyMatches(state: GameState): StagedMatchRelease[] {
    if (this.stagedMatches.length === 0 || state.hitstopMs > 0) {
      return [];
    }

    const released = this.stagedMatches.splice(0, this.stagedMatches.length);
    this.maxStagedHitstopMs = 0;
    if (this.phase === 'holding_hitstop') {
      this.phase = 'idle';
    }

    let maxCombo = 1;
    let lastResolvedColor: RegularColor | 'rainbow' = released[0].resolvedColor;
    let anyGoldAdded = false;

    for (const item of released) {
      if (item.combo >= maxCombo) {
        maxCombo = item.combo;
        lastResolvedColor = item.resolvedColor;
      }
      if (item.goldAdded) {
        anyGoldAdded = true;
      }
    }

    const dirVec = DIRECTION_VECTORS[state.direction];
    const recoilPx = maxCombo >= 2 ? Math.min(6.5, 4.6 + (maxCombo - 2) * 0.85) : 2.6;
    this.addCameraKick(-dirVec.x * recoilPx, -dirVec.y * recoilPx);

    const trauma = maxCombo >= 2 ? Math.min(0.85, 0.62 + (maxCombo - 2) * 0.1) : 0.36;
    this.addTrauma(trauma);

    const zoomPunch = maxCombo >= 2 ? Math.min(0.024, 0.018 + (maxCombo - 2) * 0.003) : 0.008;
    this.addZoomPunch(zoomPunch);

    const segmentCount = state.segments.length;
    const accordionStepMs = 18;
    const accordionDurationMs = 280;
    this.waves = this.waves.filter((w) => w.kind !== 'accordion');
    this.waves.push({
      kind: 'accordion',
      elapsedMs: 0,
      intensity: maxCombo >= 2 ? 1.0 : 0.72,
      segmentCount,
      stepMs: accordionStepMs,
      durationMs: accordionDurationMs,
      totalDurationMs: accordionDurationMs + Math.max(0, segmentCount - 1) * accordionStepMs,
      isCombo: maxCombo >= 2,
      resolvedColor: lastResolvedColor,
    });

    if (anyGoldAdded && segmentCount > 0) {
      const tailIndex = segmentCount - 1;
      const startIndex = Math.min(1, tailIndex);
      const stepMs = 34;
      const halfWidthMs = 65;
      const startOffsetMs = 45;
      const anvilDecayMs = 155;
      const tailPeakMs = Math.max(
        85,
        startOffsetMs + Math.max(0, tailIndex - startIndex) * stepMs,
      );

      this.waves.push({
        kind: 'forge',
        elapsedMs: 0,
        startIndex,
        tailIndex,
        stepMs,
        halfWidthMs,
        startOffsetMs,
        tailPeakMs,
        anvilDecayMs,
        totalDurationMs: tailPeakMs + anvilDecayMs,
      });
    }

    return released;
  }

  public onGameOver(event: GameOverEvent, direction: Direction, segmentCount: number): void {
    this.endBeatElapsedMs = 0;

    if (event.reason === 'victory') {
      this.phase = 'victory_beat';
      this.endBeatDurationMs = VICTORY_BEAT_MS;
      this.crashSlamActive = false;

      this.addZoomPunch(0.022);
      this.addTrauma(0.32);

      const safeCount = Math.max(1, segmentCount);
      const stepMs = Math.min(28, 320 / safeCount);
      const halfWidthMs = 85;
      this.waves.push({
        kind: 'victory',
        elapsedMs: 0,
        segmentCount: safeCount,
        stepMs,
        halfWidthMs,
        totalDurationMs: 20 + (safeCount - 1) * stepMs + halfWidthMs,
      });
      return;
    }

    this.phase = 'crash_beat';
    this.endBeatDurationMs = CRASH_BEAT_MS;
    this.crashSlamActive = true;
    this.crashSlamElapsedMs = 0;

    const dirVec = DIRECTION_VECTORS[direction];
    if (event.reason === 'wall') {
      this.addCameraKick(dirVec.x * 8.5, dirVec.y * 8.5);
      this.addTrauma(0.82);
      this.addZoomPunch(-0.014);
    } else {
      this.addCameraKick(dirVec.x * 3.5, dirVec.y * 3.5);
      this.addTrauma(0.95);
      this.addZoomPunch(-0.012);
    }

    const safeCount = Math.max(1, segmentCount);
    const stepMs = Math.min(22, 160 / safeCount);
    const durationMs = 190;
    this.waves.push({
      kind: 'shudder',
      elapsedMs: 0,
      delayMs: CRASH_FREEZE_MS,
      segmentCount: safeCount,
      stepMs,
      durationMs,
      totalDurationMs: CRASH_FREEZE_MS + (safeCount - 1) * stepMs + durationMs,
    });
  }

  public isEndBeatActive(): boolean {
    return this.phase === 'crash_beat' || this.phase === 'victory_beat';
  }

  public canSkipEndBeat(): boolean {
    return this.isEndBeatActive() && this.endBeatElapsedMs >= END_BEAT_SKIP_LOCK_MS;
  }

  public skipEndBeat(): boolean {
    if (!this.canSkipEndBeat()) return false;
    this.phase = 'idle';
    this.endBeatElapsedMs = this.endBeatDurationMs;
    return true;
  }

  public getEndBeatProgress(): number {
    if (!this.isEndBeatActive() || this.endBeatDurationMs <= 0) return 0;
    return clamp01(this.endBeatElapsedMs / this.endBeatDurationMs);
  }

  public onAppleEaten(event: AppleEatenEvent, direction: Direction, bellyLength: number): void {
    this.biteElapsedMs = 0;

    const dirVec = DIRECTION_VECTORS[direction];
    const isRainbow = event.color === 'rainbow';
    const kickPx = isRainbow ? 1.8 : 1.2;
    this.addCameraKick(dirVec.x * kickPx, dirVec.y * kickPx);
    if (isRainbow) {
      this.addTrauma(0.18);
      this.addZoomPunch(0.005);
    }

    const maxIndex = Math.max(1, bellyLength);
    const stepMs = 48;
    const halfWidthMs = 72;
    const startOffsetMs = 32;
    this.waves.push({
      kind: 'swallow',
      elapsedMs: 0,
      amplitude: isRainbow ? 0.22 : 0.15,
      maxIndex,
      stepMs,
      halfWidthMs,
      startOffsetMs,
      totalDurationMs: startOffsetMs + maxIndex * stepMs + halfWidthMs,
    });
  }

  public onGraze(event: GrazeEvent, direction: Direction): void {
    this.grazeElapsedMs = 0;
    const awayX = event.headPos.x - event.bodyPos.x;
    const awayY = event.headPos.y - event.bodyPos.y;
    const mag = Math.hypot(awayX, awayY);
    if (mag > 0) {
      this.grazeLateralX = awayX / mag;
      this.grazeLateralY = awayY / mag;
    } else {
      const dirVec = DIRECTION_VECTORS[direction];
      this.grazeLateralX = -dirVec.y;
      this.grazeLateralY = dirVec.x;
    }

    this.addTrauma(0.12 + event.grazesSinceApple * 0.03);
  }

  public onTick(state: GameState, prevDirection: Direction, didTurn: boolean): TickFeelResult {
    let prevDangerEdge: Direction | null = null;
    let clutchDodged = false;

    if (state.prevSegments.length > 0) {
      const prevHead = state.prevSegments[0];
      const prevVec = DIRECTION_VECTORS[prevDirection];
      const wouldHit: Point = {
        x: prevHead.x + prevVec.x,
        y: prevHead.y + prevVec.y,
      };
      const wouldHitWall = isOutOfBounds(wouldHit);
      if (wouldHitWall) {
        prevDangerEdge = prevDirection;
      }

      if (didTurn && state.status === 'playing') {
        const wouldHitSelf = !wouldHitWall && wouldTileCollideWithSelf(wouldHit, state.prevSegments);
        if (wouldHitWall || wouldHitSelf) {
          clutchDodged = true;
        }
      }
    }

    if (didTurn && state.status === 'playing') {
      const isUTurnQueued = state.inputQueue.length > 0;
      this.turnElapsedMs = 0;
      this.turnDurationMs = isUTurnQueued ? 115 : 135;
      this.turnStrength = isUTurnQueued ? 1.35 : 1.0;
    }

    if (clutchDodged) {
      const newVec = DIRECTION_VECTORS[state.direction];
      this.addCameraKick(newVec.x * 1.4, newVec.y * 1.4);
      this.addTrauma(0.16);
    }

    return { clutchDodged, prevDangerEdge };
  }

  public setTargetScore(score: number, snap = false): void {
    const safeScore = Math.max(0, Math.round(score));
    if (snap) {
      this.displayedScore = safeScore;
      this.scoreRollStart = safeScore;
      this.scoreRollTarget = safeScore;
      this.scoreRollElapsedMs = this.scoreRollDurationMs;
      return;
    }

    if (safeScore === this.scoreRollTarget) return;

    this.scoreRollStart = this.displayedScore;
    this.scoreRollTarget = safeScore;
    this.scoreRollElapsedMs = 0;
    const delta = Math.abs(safeScore - this.displayedScore);
    this.scoreRollDurationMs = clamp(
      SCORE_ROLL_MIN_MS + Math.sqrt(delta) * 5.5,
      SCORE_ROLL_MIN_MS,
      SCORE_ROLL_MAX_MS,
    );
  }

  public getDisplayedScore(): number {
    return this.displayedScore;
  }

  public update(dtMs: number, state: GameState): FeelUpdateResult {
    if (!Number.isFinite(dtMs) || dtMs <= 0 || state.status === 'paused') {
      return { endBeatJustFinished: false };
    }

    const clampedDt = Math.min(dtMs, 50);
    const dtSec = clampedDt / 1000;
    this.animMs += clampedDt;

    this.stepCameraSprings(dtSec);

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY_PER_SEC * dtSec);
    }

    if (this.biteElapsedMs < BITE_DURATION_MS) {
      this.biteElapsedMs = Math.min(BITE_DURATION_MS, this.biteElapsedMs + clampedDt);
    }
    if (this.turnElapsedMs < this.turnDurationMs) {
      this.turnElapsedMs = Math.min(this.turnDurationMs, this.turnElapsedMs + clampedDt);
    }
    if (this.grazeElapsedMs < GRAZE_DURATION_MS) {
      this.grazeElapsedMs = Math.min(GRAZE_DURATION_MS, this.grazeElapsedMs + clampedDt);
    }
    if (this.crashSlamActive) {
      this.crashSlamElapsedMs += clampedDt;
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i];
      wave.elapsedMs += clampedDt;
      if (wave.elapsedMs >= wave.totalDurationMs) {
        this.waves.splice(i, 1);
      }
    }

    if (this.displayedScore !== this.scoreRollTarget) {
      this.scoreRollElapsedMs = Math.min(
        this.scoreRollDurationMs,
        this.scoreRollElapsedMs + clampedDt,
      );
      const t =
        this.scoreRollDurationMs > 0 ? this.scoreRollElapsedMs / this.scoreRollDurationMs : 1;
      const eased = 1 - Math.pow(1 - t, 3);
      this.displayedScore =
        t >= 1
          ? this.scoreRollTarget
          : Math.round(this.scoreRollStart + (this.scoreRollTarget - this.scoreRollStart) * eased);
    }

    let endBeatJustFinished = false;
    if (this.isEndBeatActive()) {
      this.endBeatElapsedMs += clampedDt;
      if (this.endBeatElapsedMs >= this.endBeatDurationMs) {
        this.phase = 'idle';
        endBeatJustFinished = true;
      }
    }

    return { endBeatJustFinished };
  }

  public getSegmentTransform(
    index: number,
    state: GameState,
    interp: number,
    theme: ThemeDefinition,
  ): SegmentTransform {
    let scaleX = 1;
    let scaleY = 1;
    let offsetX = 0;
    let offsetY = 0;
    let flashAlpha = 0;
    let flashColor: string | null = null;

    if (index < 0 || index >= state.segments.length) {
      return { scaleX, scaleY, offsetX, offsetY, flashAlpha, flashColor };
    }

    const applyFlash = (alpha: number, color: string) => {
      if (alpha > flashAlpha) {
        flashAlpha = alpha;
        flashColor = color;
      }
    };

    if (index === 0) {
      if (this.biteElapsedMs < BITE_DURATION_MS) {
        const t = this.biteElapsedMs / BITE_DURATION_MS;
        let weight: number;
        if (t < 0.35) {
          weight = Math.sin((t / 0.35) * Math.PI * 0.5);
        } else {
          const u = (t - 0.35) / 0.65;
          weight = Math.exp(-2.4 * u) * Math.cos(u * Math.PI * 1.25) * (1 - u * u);
        }
        scaleX += 0.18 * weight;
        scaleY -= 0.12 * weight;
      }

      if (this.turnDurationMs > 0 && this.turnElapsedMs < this.turnDurationMs) {
        const u = this.turnElapsedMs / this.turnDurationMs;
        const spring = -Math.sin(u * Math.PI * 1.5) * Math.exp(-2.2 * u) * (1 - u) * this.turnStrength;
        scaleX += spring * 0.075;
        scaleY -= spring * 0.075;
      }

      if (this.grazeElapsedMs < GRAZE_DURATION_MS) {
        const u = this.grazeElapsedMs / GRAZE_DURATION_MS;
        const motionScale = this.reducedMotion ? REDUCED_MOTION_SCALE : 1;
        const wobble = Math.sin(u * Math.PI * 2.5) * (1 - u) * 0.065 * motionScale;
        offsetX += this.grazeLateralX * wobble;
        offsetY += this.grazeLateralY * wobble;
        scaleY += Math.abs(wobble) * 0.6;
      }

      if (
        state.status === 'playing' &&
        state.hitstopMs <= 0 &&
        state.inputQueue.length === 0
      ) {
        const head = state.segments[0];
        const dirVec = DIRECTION_VECTORS[state.direction];
        const aheadX = head.x + dirVec.x;
        const aheadY = head.y + dirVec.y;
        const appleAhead = state.apples.some((a) => a.pos.x === aheadX && a.pos.y === aheadY);
        if (appleAhead) {
          const lunge = 0.06 * (0.35 + 0.65 * clamp01(interp));
          scaleX += lunge;
          scaleY -= lunge * 0.45;
        }
      }

      if (this.crashSlamActive && state.status === 'gameover') {
        if (this.crashSlamElapsedMs <= CRASH_FREEZE_MS) {
          scaleX = 0.72;
          scaleY = 1.28;
          applyFlash(0.55 * (1 - this.crashSlamElapsedMs / CRASH_FREEZE_MS), theme.ui.danger);
        } else {
          const relax = clamp01((this.crashSlamElapsedMs - CRASH_FREEZE_MS) / 295);
          const eased = relax * relax * (3 - 2 * relax);
          scaleX = 0.72 + 0.12 * eased;
          scaleY = 1.28 - 0.12 * eased;
        }
      }
    }

    if (
      state.status === 'playing' &&
      (index === 1 || index === 2) &&
      isFrontBellyPrimed(state.belly)
    ) {
      const breath = 0.5 + 0.5 * Math.sin(this.animMs * 0.0085 + (index - 1) * 0.55);
      scaleX += 0.05 * breath;
      scaleY += 0.05 * breath;
    }

    const jitterScale = this.reducedMotion ? REDUCED_MOTION_SCALE : 1;

    for (const wave of this.waves) {
      switch (wave.kind) {
        case 'swallow': {
          if (index <= wave.maxIndex) {
            const centerMs = wave.startOffsetMs + index * wave.stepMs;
            const env = cosineBell(wave.elapsedMs - centerMs, wave.halfWidthMs);
            if (env > 0) {
              const depthFactor = Math.max(0.65, 1 - index * 0.03);
              const delta = wave.amplitude * env * depthFactor;
              scaleX += delta;
              scaleY += delta;
              if (wave.amplitude >= 0.2) {
                applyFlash(0.28 * env, theme.ui.ink);
              }
            }
          }
          break;
        }

        case 'forge': {
          if (index === wave.tailIndex) {
            const dt = wave.elapsedMs - wave.tailPeakMs;
            if (dt >= -wave.halfWidthMs && dt <= 0) {
              const u = 1 + dt / wave.halfWidthMs;
              const env = u * u * (3 - 2 * u);
              scaleX += 0.32 * env;
              scaleY += 0.32 * env;
              applyFlash(0.85 * env, theme.board.goldLight);
            } else if (dt > 0 && dt <= wave.anvilDecayMs) {
              const u = dt / wave.anvilDecayMs;
              const bounce = Math.exp(-3.2 * u) * Math.cos(u * Math.PI * 1.4) * (1 - u);
              scaleX += 0.32 * bounce;
              scaleY += 0.32 * bounce;
              applyFlash(0.85 * Math.max(0, 1 - u * 1.5), theme.board.goldLight);
            }
          } else if (index >= wave.startIndex && index < wave.tailIndex) {
            const centerMs = wave.startOffsetMs + (index - wave.startIndex) * wave.stepMs;
            const env = cosineBell(wave.elapsedMs - centerMs, wave.halfWidthMs);
            if (env > 0) {
              scaleX += 0.12 * env;
              scaleY += 0.12 * env;
              applyFlash(0.5 * env, theme.board.goldLight);
            }
          }
          break;
        }

        case 'accordion': {
          if (index >= 1) {
            const localMs = wave.elapsedMs - (index - 1) * wave.stepMs;
            if (localMs >= 0 && localMs < wave.durationMs) {
              const u = localMs / wave.durationMs;
              const spring = Math.cos(u * Math.PI * 2.2) * Math.exp(-3.0 * u) * (1 - u);
              scaleX -= 0.24 * wave.intensity * spring;
              scaleY += 0.17 * wave.intensity * spring;
              if (u < 0.28) {
                const color = wave.isCombo
                  ? theme.ui.gold
                  : theme.apples[wave.resolvedColor].highlight;
                applyFlash(0.42 * wave.intensity * (1 - u / 0.28), color);
              }
            }
          }
          break;
        }

        case 'shudder': {
          const localMs = wave.elapsedMs - wave.delayMs - index * wave.stepMs;
          if (localMs >= 0 && localMs < wave.durationMs) {
            const u = localMs / wave.durationMs;
            const decay = (1 - u) * Math.exp(-1.5 * u);
            const phase = localMs * 0.14 + index * 1.7;
            offsetX += Math.sin(phase) * 0.085 * decay * jitterScale;
            offsetY += Math.cos(phase * 1.31) * 0.085 * decay * jitterScale;
            const vib = Math.sin(phase * 1.15) * 0.07 * decay * jitterScale;
            scaleX += vib;
            scaleY -= vib;
            applyFlash(0.45 * decay, theme.ui.danger);
          }
          break;
        }

        case 'victory': {
          const centerMs = 20 + index * wave.stepMs;
          const env = cosineBell(wave.elapsedMs - centerMs, wave.halfWidthMs);
          if (env > 0) {
            scaleX += 0.18 * env;
            scaleY += 0.18 * env;
            applyFlash(0.75 * env, theme.board.goldLight);
          }
          break;
        }
      }
    }

    return {
      scaleX: clamp(scaleX, 0.45, 1.65),
      scaleY: clamp(scaleY, 0.45, 1.65),
      offsetX,
      offsetY,
      flashAlpha: clamp01(flashAlpha),
      flashColor,
    };
  }

  public getAppleTransform(apple: Apple, state: GameState, animMs: number): AppleTransform {
    let scale = 1;
    let jitterX = 0;
    let jitterY = 0;

    if (state.status !== 'title') {
      const ageMs = Math.max(0, state.elapsedMs - apple.spawnedAtMs);
      if (ageMs < APPLE_POP_IN_MS) {
        scale *= computeApplePopScale(ageMs);
      }
    }

    if (state.status === 'playing' && doesAppleCompletePrimedFront(state.belly, apple.color)) {
      const pulse = 0.5 + 0.5 * Math.sin(animMs * 0.0095 + apple.id * 0.7);
      scale *= 1 + 0.09 * pulse;
    }

    const tremorScale = this.reducedMotion ? REDUCED_MOTION_SCALE : 1;

    if (
      state.status === 'playing' &&
      state.segments.length > 0 &&
      state.inputQueue.length === 0
    ) {
      const head = state.segments[0];
      const dirVec = DIRECTION_VECTORS[state.direction];
      if (apple.pos.x === head.x + dirVec.x && apple.pos.y === head.y + dirVec.y) {
        scale *= 1.06;
        jitterX += Math.sin(animMs * 0.065 + apple.id * 1.7) * 0.035 * tremorScale;
        jitterY += Math.cos(animMs * 0.079 + apple.id * 2.3) * 0.035 * tremorScale;
      }
    }

    if (
      apple.color === 'rainbow' &&
      apple.remainingMs !== null &&
      apple.remainingMs > 0 &&
      apple.remainingMs <= RAINBOW_URGENT_MS
    ) {
      const urgency = clamp01(1 - apple.remainingMs / RAINBOW_URGENT_MS);
      const elapsedUrgentSec = (RAINBOW_URGENT_MS - apple.remainingMs) / 1000;
      const phi = Math.PI * 2 * (2.0 * elapsedUrgentSec + 1.25 * elapsedUrgentSec * elapsedUrgentSec);
      const beat = Math.pow(0.5 + 0.5 * Math.sin(phi), 4);
      scale *= 1 + (0.06 + 0.1 * urgency) * beat;

      if (urgency > 0.5) {
        const panicAmp = (urgency - 0.5) * 0.06 * tremorScale;
        jitterX += Math.sin(phi * 1.9 + 0.4) * panicAmp;
        jitterY += Math.cos(phi * 2.3 + 1.1) * panicAmp;
      }
    }

    return {
      scaleX: scale,
      scaleY: scale,
      jitterX,
      jitterY,
    };
  }

  public getDangerEdge(state: GameState, interp: number): DangerEdgeIndicator | null {
    if (state.status !== 'playing' || state.segments.length === 0) {
      return null;
    }

    const head = state.segments[0];
    const dirVec = DIRECTION_VECTORS[state.direction];
    const ahead: Point = {
      x: head.x + dirVec.x,
      y: head.y + dirVec.y,
    };

    if (!isOutOfBounds(ahead)) {
      return null;
    }

    if (state.inputQueue.length > 0) {
      const queuedVec = DIRECTION_VECTORS[state.inputQueue[0]];
      const queuedNext: Point = {
        x: head.x + queuedVec.x,
        y: head.y + queuedVec.y,
      };
      if (!isOutOfBounds(queuedNext) && !wouldTileCollideWithSelf(queuedNext, state.segments)) {
        return null;
      }
    }

    return {
      edge: state.direction,
      intensity: 0.25 + 0.75 * clamp01(interp),
    };
  }

  private stepCameraSprings(dtSec: number): void {
    const steps = Math.max(1, Math.ceil(dtSec / SPRING_MAX_SUBSTEP_SEC));
    const h = dtSec / steps;

    for (let i = 0; i < steps; i++) {
      const ax = -CAMERA_STIFFNESS * this.kickX - CAMERA_DAMPING * this.velX;
      const ay = -CAMERA_STIFFNESS * this.kickY - CAMERA_DAMPING * this.velY;
      this.velX += ax * h;
      this.velY += ay * h;
      this.kickX += this.velX * h;
      this.kickY += this.velY * h;

      const az = -ZOOM_STIFFNESS * this.zoomOffset - ZOOM_DAMPING * this.zoomVel;
      this.zoomVel += az * h;
      this.zoomOffset += this.zoomVel * h;
    }

    if (Math.abs(this.kickX) < 0.001 && Math.abs(this.velX) < 0.01) {
      this.kickX = 0;
      this.velX = 0;
    }
    if (Math.abs(this.kickY) < 0.001 && Math.abs(this.velY) < 0.01) {
      this.kickY = 0;
      this.velY = 0;
    }
    if (Math.abs(this.zoomOffset) < 0.0001 && Math.abs(this.zoomVel) < 0.001) {
      this.zoomOffset = 0;
      this.zoomVel = 0;
    }
  }
}
