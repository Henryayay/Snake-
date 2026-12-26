import { describe, expect, it } from 'vitest';
import { SENSITIVITY_PRESETS } from '../game/constants';
import { SwipeRecognizer } from './gesture';

describe('SwipeRecognizer', () => {
  it('LOW preset rejects 24px moves, commits at 36px, and locks out follow-through', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.low);
    recognizer.start(100, 100);

    expect(recognizer.move(124, 100)).toBeNull();
    expect(recognizer.move(135, 100)).toBeNull();
    expect(recognizer.getPhase()).toBe('tracking');

    expect(recognizer.move(136, 100)).toEqual({ x: 136, y: 100, direction: 'RIGHT' });
    expect(recognizer.getPhase()).toBe('committed');

    expect(recognizer.move(136, 40)).toBeNull();
    expect(recognizer.move(80, 100)).toBeNull();
    expect(recognizer.end(80, 40)).toBeNull();
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('LOW preset commits a 26px flick on release and rejects sub-26px jitter', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.low);
    recognizer.start(100, 100);
    expect(recognizer.move(125, 100)).toBeNull();
    expect(recognizer.end(125, 100)).toBeNull();

    recognizer.start(100, 100);
    expect(recognizer.move(126, 100)).toBeNull();
    expect(recognizer.end(126, 100)).toEqual({ x: 126, y: 100, direction: 'RIGHT' });
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('MID preset ignores sub-16px jitter and commits at 24px in any cardinal direction', () => {
    const jitter = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    jitter.start(100, 100);
    expect(jitter.move(115, 100)).toBeNull();
    expect(jitter.end(115, 100)).toBeNull();
    expect(jitter.getPhase()).toBe('idle');

    const cases = [
      { dx: 24, dy: 0, expected: 'RIGHT' },
      { dx: -24, dy: 2, expected: 'LEFT' },
      { dx: 2, dy: -24, expected: 'UP' },
      { dx: -3, dy: 26, expected: 'DOWN' },
    ] as const;

    for (const c of cases) {
      const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
      recognizer.start(200, 200);
      expect(recognizer.move(200 + c.dx, 200 + c.dy)).toEqual({
        x: 200 + c.dx,
        y: 200 + c.dy,
        direction: c.expected,
      });
      expect(recognizer.getPhase()).toBe('committed');
    }
  });

  it('MID preset commits 16px-23px flicks on release and locks out curved follow-through', () => {
    const cases = [
      { dx: 16, dy: 0, expected: 'RIGHT' },
      { dx: -23, dy: 2, expected: 'LEFT' },
      { dx: 0, dy: -18, expected: 'UP' },
      { dx: 2, dy: 20, expected: 'DOWN' },
    ] as const;

    for (const c of cases) {
      const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
      recognizer.start(120, 120);
      expect(recognizer.move(120 + c.dx, 120 + c.dy)).toBeNull();
      expect(recognizer.end(120 + c.dx, 120 + c.dy)).toEqual({
        x: 120 + c.dx,
        y: 120 + c.dy,
        direction: c.expected,
      });
    }

    const locked = new SwipeRecognizer(SENSITIVITY_PRESETS.mid);
    locked.start(150, 150);
    expect(locked.move(176, 150)).toEqual({ x: 176, y: 150, direction: 'RIGHT' });
    expect(locked.move(176, 90)).toBeNull();
    expect(locked.move(100, 150)).toBeNull();
    expect(locked.end(100, 90)).toBeNull();
  });

  it('HIGH preset commits at 18px, ratchets forward, chains a 1-stroke U-turn, and ignores end after commit', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.high);
    recognizer.start(200, 200);

    expect(recognizer.move(200, 183)).toBeNull();
    expect(recognizer.move(200, 182)).toEqual({ x: 200, y: 182, direction: 'UP' });
    expect(recognizer.getPhase()).toBe('tracking');

    expect(recognizer.move(200, 150)).toBeNull();
    expect(recognizer.move(178, 150)).toEqual({ x: 178, y: 150, direction: 'LEFT' });
    expect(recognizer.getPhase()).toBe('tracking');

    expect(recognizer.end(178, 170)).toBeNull();
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('HIGH preset commits a 13px release flick when uncommitted and supports dynamic setConfig', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.low);
    recognizer.setConfig(SENSITIVITY_PRESETS.high);

    recognizer.start(100, 100);
    expect(recognizer.move(113, 100)).toBeNull();
    expect(recognizer.end(113, 100)).toEqual({ x: 113, y: 100, direction: 'RIGHT' });
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('rejects ambiguous 45-degree diagonals on both move and release', () => {
    const recognizer = new SwipeRecognizer();
    recognizer.start(100, 100);

    expect(recognizer.move(135, 135)).toBeNull();
    expect(recognizer.move(132, 130)).toBeNull();
    expect(recognizer.getPhase()).toBe('tracking');

    expect(recognizer.end(125, 125)).toBeNull();
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('resets cleanly to idle on cancel without emitting and ignores idle moves', () => {
    const recognizer = new SwipeRecognizer(SENSITIVITY_PRESETS.high);
    expect(recognizer.move(200, 100)).toBeNull();
    expect(recognizer.end(200, 100)).toBeNull();

    recognizer.start(100, 100);
    expect(recognizer.move(118, 100)).toEqual({ x: 118, y: 100, direction: 'RIGHT' });
    recognizer.cancel();
    expect(recognizer.getPhase()).toBe('idle');

    expect(recognizer.move(118, 60)).toBeNull();
    expect(recognizer.end(118, 60)).toBeNull();
  });
});
