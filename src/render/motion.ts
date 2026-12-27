import { GRID_SIZE, TURN_SLOWDOWN_FACTOR } from '../game/constants';
import { DIRECTION_VECTORS } from '../game/engine';
import type { Direction, GameState, Point } from '../game/types';

export interface SegmentPose {
  x: number;
  y: number;
  angle: number;
}

export const CORNER_FILLET_RADIUS = 0.45;
export const HEAD_TURN_ARC_MAX = 0.14;
const CARDINAL_SNAP_EPS = 0.015;
const TURN_ROTATION_SPAN = 0.78;
const QUEUED_LEAN_MAX_RAD = 0.22;

export function directionToAngle(dir: Direction): number {
  switch (dir) {
    case 'RIGHT':
      return 0;
    case 'DOWN':
      return Math.PI / 2;
    case 'LEFT':
      return Math.PI;
    case 'UP':
      return -Math.PI / 2;
  }
}

export function shortestAngleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function snapNearCardinal(angle: number): number {
  const step = Math.PI / 2;
  const nearest = Math.round(angle / step) * step;
  return Math.abs(shortestAngleDelta(angle, nearest)) <= CARDINAL_SNAP_EPS ? nearest : angle;
}

export function isCardinalAngle(angle: number): boolean {
  const step = Math.PI / 2;
  const nearest = Math.round(angle / step) * step;
  return Math.abs(shortestAngleDelta(angle, nearest)) <= CARDINAL_SNAP_EPS;
}

export function easeTurnProgress(rawProgress: number, didTurn: boolean): number {
  const t = Math.max(0, Math.min(1, rawProgress));
  if (!didTurn) return t;
  const amplitude = TURN_SLOWDOWN_FACTOR - 1;
  return t + (amplitude / (2 * Math.PI)) * Math.sin(2 * Math.PI * t);
}

function quadBezier(p0: Point, p1: Point, p2: Point, s: number): Point {
  const inv = 1 - s;
  return {
    x: inv * inv * p0.x + 2 * inv * s * p1.x + s * s * p2.x,
    y: inv * inv * p0.y + 2 * inv * s * p1.y + s * s * p2.y,
  };
}

function quadBezierTangent(p0: Point, p1: Point, p2: Point, s: number): Point {
  const inv = 1 - s;
  return {
    x: 2 * inv * (p1.x - p0.x) + 2 * s * (p2.x - p1.x),
    y: 2 * inv * (p1.y - p0.y) + 2 * s * (p2.y - p1.y),
  };
}

function isUnitStep(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

function isPerpendicular(a: Point, b: Point): boolean {
  return a.x * b.x + a.y * b.y === 0;
}

function canArcIntoTile(state: GameState, tile: Point): boolean {
  if (tile.x < 0 || tile.x >= GRID_SIZE || tile.y < 0 || tile.y >= GRID_SIZE) {
    return false;
  }
  for (let i = 1; i < state.segments.length; i++) {
    const seg = state.segments[i];
    if (seg.x === tile.x && seg.y === tile.y) {
      return false;
    }
  }
  return true;
}

function computeHeadPose(state: GameState, u: number): SegmentPose {
  const cur = state.segments[0];
  const prev = state.prevSegments[0] ?? cur;
  const targetAngle = directionToAngle(state.direction);

  if (!isUnitStep(prev, cur)) {
    return { x: cur.x, y: cur.y, angle: targetAngle };
  }

  const dirVec = { x: cur.x - prev.x, y: cur.y - prev.y };

  if (state.didTurnThisTick) {
    const prevVec = DIRECTION_VECTORS[state.prevDirection];
    const outerTile = { x: prev.x + prevVec.x, y: prev.y + prevVec.y };
    const arcMag = canArcIntoTile(state, outerTile) ? HEAD_TURN_ARC_MAX : 0;
    const arcWeight = 4 * u * (1 - u) * arcMag;

    const x = prev.x + dirVec.x * u + prevVec.x * arcWeight;
    const y = prev.y + dirVec.y * u + prevVec.y * arcWeight;

    const fromAngle = directionToAngle(state.prevDirection);
    const rotT = Math.min(1, u / TURN_ROTATION_SPAN);
    const smoothT = rotT * rotT * (3 - 2 * rotT);
    let angle = fromAngle + shortestAngleDelta(fromAngle, targetAngle) * smoothT;

    if (state.inputQueue.length > 0 && u > 0.55) {
      const queuedAngle = directionToAngle(state.inputQueue[0]);
      const leanT = (u - 0.55) / 0.45;
      angle += shortestAngleDelta(angle, queuedAngle) * leanT * leanT * QUEUED_LEAN_MAX_RAD;
    }

    return { x, y, angle };
  }

  const x = prev.x + dirVec.x * u;
  const y = prev.y + dirVec.y * u;
  let angle = targetAngle;

  if (state.inputQueue.length > 0 && u > 0.35) {
    const queuedAngle = directionToAngle(state.inputQueue[0]);
    const leanT = (u - 0.35) / 0.65;
    angle =
      targetAngle + shortestAngleDelta(targetAngle, queuedAngle) * leanT * leanT * QUEUED_LEAN_MAX_RAD;
  }

  return { x, y, angle };
}

function computeBodyPose(index: number, state: GameState, u: number): SegmentPose {
  const cur = state.segments[index];
  const prev = state.prevSegments[Math.min(index, state.prevSegments.length - 1)] ?? cur;
  const ahead = state.segments[index - 1];

  if (!isUnitStep(prev, cur)) {
    const angle =
      ahead && isUnitStep(cur, ahead)
        ? Math.atan2(ahead.y - cur.y, ahead.x - cur.x)
        : directionToAngle(state.direction);
    return { x: cur.x, y: cur.y, angle };
  }

  const vCur = { x: cur.x - prev.x, y: cur.y - prev.y };
  const prevBehind = index + 1 < state.prevSegments.length ? state.prevSegments[index + 1] : null;
  const vIn =
    prevBehind && isUnitStep(prevBehind, prev)
      ? { x: prev.x - prevBehind.x, y: prev.y - prevBehind.y }
      : vCur;
  const vOut =
    ahead && isUnitStep(cur, ahead)
      ? { x: ahead.x - cur.x, y: ahead.y - cur.y }
      : vCur;

  const hasCornerAtP = isPerpendicular(vIn, vCur);
  const hasCornerAtC = isPerpendicular(vCur, vOut);
  const r = CORNER_FILLET_RADIUS;

  if (hasCornerAtP && u < r) {
    const eIn = { x: prev.x - vIn.x * r, y: prev.y - vIn.y * r };
    const eOut = { x: prev.x + vCur.x * r, y: prev.y + vCur.y * r };
    const s = 0.5 + 0.5 * (u / r);
    const pos = quadBezier(eIn, prev, eOut, s);
    const tan = quadBezierTangent(eIn, prev, eOut, s);
    return { x: pos.x, y: pos.y, angle: Math.atan2(tan.y, tan.x) };
  }

  if (hasCornerAtC && u > 1 - r) {
    const fIn = { x: cur.x - vCur.x * r, y: cur.y - vCur.y * r };
    const fOut = { x: cur.x + vOut.x * r, y: cur.y + vOut.y * r };
    const s = 0.5 * ((u - (1 - r)) / r);
    const pos = quadBezier(fIn, cur, fOut, s);
    const tan = quadBezierTangent(fIn, cur, fOut, s);
    return { x: pos.x, y: pos.y, angle: Math.atan2(tan.y, tan.x) };
  }

  return {
    x: prev.x + vCur.x * u,
    y: prev.y + vCur.y * u,
    angle: Math.atan2(vCur.y, vCur.x),
  };
}

export function computeSegmentPoses(state: GameState, rawInterp: number): SegmentPose[] {
  const count = state.segments.length;
  if (count === 0) return [];

  const u = easeTurnProgress(rawInterp, state.didTurnThisTick);
  const poses: SegmentPose[] = new Array(count);
  poses[0] = computeHeadPose(state, u);

  for (let i = 1; i < count; i++) {
    poses[i] = computeBodyPose(i, state, u);
  }

  return poses;
}
