import { describe, expect, it } from 'vitest';
import { SENSITIVITY_PRESETS } from '../game/constants';
import { SwipeRecognizer } from './gesture';

describe('SwipeRecognizer', () => {
  it('fires only the initial swipe when a quick flick curves and lifts within graceMs', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    const started = recognizer.start(100, 100);
    expect(started).toEqual({
      feedback: null,
      dragAnchor: { active: false, x: 0, y: 0, direction: null },
    });
    expect(recognizer.getPhase()).toBe('swipe');

    const first = recognizer.move(122, 100, 20);
    expect(first).toEqual({
      feedback: { x: 122, y: 100, direction: 'RIGHT' },
      dragAnchor: { active: false, x: 0, y: 0, direction: null },
    });
    expect(recognizer.getPhase()).toBe('post_swipe');

    const followUp1 = recognizer.move(150, 145, 55);
    expect(followUp1.feedback).toBeNull();
    expect(followUp1.dragAnchor.active).toBe(false);
    expect(recognizer.getPhase()).toBe('post_swipe');

    const followUp2 = recognizer.move(155, 195, 94);
    expect(followUp2.feedback).toBeNull();
    expect(followUp2.dragAnchor.active).toBe(false);
    expect(recognizer.getPhase()).toBe('post_swipe');

    const released = recognizer.end(160, 220);
    expect(released).toEqual({
      feedback: null,
      dragAnchor: { active: false, x: 0, y: 0, direction: null },
    });
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('commits a 15px short flick on release for MID and rejects 14px jitter', () => {
    const jitter = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    jitter.start(100, 100);
    expect(jitter.move(114, 100, 15).feedback).toBeNull();
    expect(jitter.end(114, 100).feedback).toBeNull();
    expect(jitter.getPhase()).toBe('idle');

    const cases = [
      { dx: 15, dy: 0, expected: 'RIGHT' },
      { dx: -15, dy: 2, expected: 'LEFT' },
      { dx: 0, dy: -15, expected: 'UP' },
      { dx: 2, dy: 15, expected: 'DOWN' },
    ] as const;

    for (const c of cases) {
      const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
      recognizer.start(120, 120);
      expect(recognizer.move(120 + c.dx, 120 + c.dy, 16).feedback).toBeNull();
      expect(recognizer.end(120 + c.dx, 120 + c.dy)).toEqual({
        feedback: { x: 120 + c.dx, y: 120 + c.dy, direction: c.expected },
        dragAnchor: { active: false, x: 0, y: 0, direction: null },
      });
      expect(recognizer.getPhase()).toBe('idle');
    }
  });

  it('auto-transitions into drag past graceMs and fires a 1-stroke U-turn with zero lost displacement', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    recognizer.start(200, 200);

    const up = recognizer.move(200, 178, 10);
    expect(up.feedback).toEqual({ x: 200, y: 178, direction: 'UP' });
    expect(up.dragAnchor.active).toBe(false);
    expect(recognizer.getPhase()).toBe('post_swipe');

    const leftTurn = recognizer.move(162, 178, 85);
    expect(leftTurn).toEqual({
      feedback: { x: 162, y: 178, direction: 'LEFT' },
      dragAnchor: { active: true, x: 162, y: 178, direction: 'LEFT' },
    });
    expect(recognizer.getPhase()).toBe('drag');

    const downTurn = recognizer.move(162, 216, 130);
    expect(downTurn).toEqual({
      feedback: { x: 162, y: 216, direction: 'DOWN' },
      dragAnchor: { active: true, x: 162, y: 216, direction: 'DOWN' },
    });

    const released = recognizer.end(174, 230);
    expect(released).toEqual({
      feedback: null,
      dragAnchor: { active: false, x: 0, y: 0, direction: null },
    });
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('promotes post_swipe to drag cleanly via promoteHold when finger stays still', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    expect(recognizer.promoteHold()).toEqual({ active: false, x: 0, y: 0, direction: null });

    recognizer.start(100, 100);
    expect(recognizer.promoteHold()).toEqual({ active: false, x: 0, y: 0, direction: null });
    expect(recognizer.getPhase()).toBe('swipe');

    recognizer.move(122, 100, 10);
    expect(recognizer.getPhase()).toBe('post_swipe');

    const promoted = recognizer.promoteHold();
    expect(promoted).toEqual({ active: true, x: 122, y: 100, direction: 'RIGHT' });
    expect(recognizer.getPhase()).toBe('drag');

    const turnDown = recognizer.move(122, 138, 120);
    expect(turnDown).toEqual({
      feedback: { x: 122, y: 138, direction: 'DOWN' },
      dragAnchor: { active: true, x: 122, y: 138, direction: 'DOWN' },
    });
  });

  it('ratchets forward during post_swipe and drag so perpendicular turns stay crisp after long pulls', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    recognizer.start(200, 300);

    expect(recognizer.move(200, 278, 10).feedback).toEqual({ x: 200, y: 278, direction: 'UP' });

    const gracePull = recognizer.move(200, 220, 40);
    expect(gracePull.feedback).toBeNull();
    expect(gracePull.dragAnchor.active).toBe(false);

    const enterDrag = recognizer.move(200, 180, 95);
    expect(enterDrag.feedback).toBeNull();
    expect(enterDrag.dragAnchor).toEqual({ active: true, x: 200, y: 180, direction: 'UP' });
    expect(recognizer.getPhase()).toBe('drag');

    const moreForward = recognizer.move(200, 120, 130);
    expect(moreForward.feedback).toBeNull();
    expect(moreForward.dragAnchor).toEqual({ active: true, x: 200, y: 120, direction: 'UP' });

    expect(recognizer.move(163, 120, 150).feedback).toBeNull();

    const turnLeft = recognizer.move(162, 120, 165);
    expect(turnLeft).toEqual({
      feedback: { x: 162, y: 120, direction: 'LEFT' },
      dragAnchor: { active: true, x: 162, y: 120, direction: 'LEFT' },
    });
  });

  it('slides both anchor axes on curved thumb arcs so arc droop never misfires a perpendicular turn', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    recognizer.start(300, 300);

    expect(recognizer.move(278, 300, 10).feedback?.direction).toBe('LEFT');
    recognizer.promoteHold();

    const arcSteps = [
      [260, 310, 100],
      [242, 320, 120],
      [224, 330, 140],
      [206, 340, 160],
      [188, 352, 180],
    ] as const;

    for (const [x, y, t] of arcSteps) {
      const step = recognizer.move(x, y, t);
      expect(step.feedback).toBeNull();
      expect(step.dragAnchor).toEqual({ active: true, x, y, direction: 'LEFT' });
    }

    expect(recognizer.move(188, 389, 210).feedback).toBeNull();
    expect(recognizer.move(188, 390, 225).feedback).toEqual({
      x: 188,
      y: 390,
      direction: 'DOWN',
    });
  });

  it('enforces LOW, MID, and HIGH preset bounds and supports dynamic setConfig', () => {
    const low = new SwipeRecognizer(SENSITIVITY_PRESETS.low);
    expect(low.getGraceMs()).toBe(95);
    low.start(100, 100);
    expect(low.move(131, 100, 10).feedback).toBeNull();
    expect(low.move(132, 100, 20).feedback).toEqual({ x: 132, y: 100, direction: 'RIGHT' });
    expect(low.move(132, 148, 114).feedback).toBeNull();
    expect(low.getPhase()).toBe('post_swipe');
    expect(low.move(132, 147, 115).feedback).toBeNull();
    expect(low.getPhase()).toBe('drag');
    expect(low.move(132, 148, 120).feedback).toEqual({ x: 132, y: 148, direction: 'DOWN' });

    low.start(100, 100);
    expect(low.end(123, 100).feedback).toBeNull();
    low.start(100, 100);
    expect(low.end(124, 100).feedback).toEqual({ x: 124, y: 100, direction: 'RIGHT' });

    const high = new SwipeRecognizer(SENSITIVITY_PRESETS.low);
    high.setConfig(SENSITIVITY_PRESETS.high);
    expect(high.getGraceMs()).toBe(55);
    high.start(100, 100);
    expect(high.move(115, 100, 10).feedback).toBeNull();
    expect(high.move(116, 100, 20).feedback).toEqual({ x: 116, y: 100, direction: 'RIGHT' });
    expect(high.move(116, 128, 74).feedback).toBeNull();
    expect(high.move(116, 127, 75).feedback).toBeNull();
    expect(high.move(116, 128, 80).feedback).toEqual({ x: 116, y: 128, direction: 'DOWN' });

    high.start(100, 100);
    expect(high.end(111, 100).feedback).toBeNull();
    high.start(100, 100);
    expect(high.end(112, 100).feedback).toEqual({ x: 112, y: 100, direction: 'RIGHT' });
  });

  it('rejects ambiguous diagonals during swipe, release, and drag', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    recognizer.start(100, 100);

    expect(recognizer.move(135, 135, 15).feedback).toBeNull();
    expect(recognizer.move(130, 128, 25).feedback).toBeNull();
    expect(recognizer.getPhase()).toBe('swipe');

    expect(recognizer.end(125, 125).feedback).toBeNull();
    expect(recognizer.getPhase()).toBe('idle');

    recognizer.start(100, 100);
    expect(recognizer.move(122, 100, 10).feedback?.direction).toBe('RIGHT');
    recognizer.promoteHold();
    expect(recognizer.move(122 - 30, 100 + 30, 100).feedback).toBeNull();
  });

  it('resets cleanly on cancel and ignores moves and ends while idle', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.high);
    expect(recognizer.move(200, 100, 10)).toEqual({
      feedback: null,
      dragAnchor: { active: false, x: 0, y: 0, direction: null },
    });
    expect(recognizer.end(200, 100)).toEqual({
      feedback: null,
      dragAnchor: { active: false, x: 0, y: 0, direction: null },
    });

    recognizer.start(100, 100);
    expect(recognizer.move(116, 100, 10).feedback).toEqual({ x: 116, y: 100, direction: 'RIGHT' });
    recognizer.promoteHold();
    expect(recognizer.getPhase()).toBe('drag');

    expect(recognizer.cancel()).toEqual({ active: false, x: 0, y: 0, direction: null });
    expect(recognizer.getPhase()).toBe('idle');

    expect(recognizer.move(116, 60, 100).feedback).toBeNull();
    expect(recognizer.end(116, 60).feedback).toBeNull();
  });
});
