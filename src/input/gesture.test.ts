import { describe, expect, it } from 'vitest';
import { SwipeRecognizer } from './gesture';

describe('SwipeRecognizer', () => {
  it('ignores sub-20px jitter on both move and release', () => {
    const recognizer = new SwipeRecognizer();
    recognizer.start(100, 100);
    expect(recognizer.getPhase()).toBe('tracking');

    expect(recognizer.move(110, 103)).toBeNull();
    expect(recognizer.move(85, 96)).toBeNull();
    expect(recognizer.move(119, 100)).toBeNull();
    expect(recognizer.getPhase()).toBe('tracking');

    expect(recognizer.end(119, 100)).toBeNull();
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('commits immediately during move once displacement reaches 28px in any cardinal direction', () => {
    const cases = [
      { dx: 28, dy: 0, expected: 'RIGHT' },
      { dx: -30, dy: 4, expected: 'LEFT' },
      { dx: 2, dy: -28, expected: 'UP' },
      { dx: -3, dy: 32, expected: 'DOWN' },
    ] as const;

    for (const c of cases) {
      const recognizer = new SwipeRecognizer();
      recognizer.start(200, 200);
      const feedback = recognizer.move(200 + c.dx, 200 + c.dy);
      expect(feedback).toEqual({
        x: 200 + c.dx,
        y: 200 + c.dy,
        direction: c.expected,
      });
      expect(recognizer.getPhase()).toBe('committed');
    }
  });

  it('locks out further turns after committing so curved follow-through or reversal never double-turns', () => {
    const recognizer = new SwipeRecognizer();
    recognizer.start(150, 150);

    expect(recognizer.move(180, 150)).toEqual({ x: 180, y: 150, direction: 'RIGHT' });
    expect(recognizer.getPhase()).toBe('committed');

    expect(recognizer.move(180, 90)).toBeNull();
    expect(recognizer.move(100, 150)).toBeNull();
    expect(recognizer.move(180, 220)).toBeNull();
    expect(recognizer.getPhase()).toBe('committed');

    expect(recognizer.end(100, 90)).toBeNull();
    expect(recognizer.getPhase()).toBe('idle');
  });

  it('commits a short 20px-27px flick on release', () => {
    const cases = [
      { dx: 20, dy: 0, expected: 'RIGHT' },
      { dx: -27, dy: 2, expected: 'LEFT' },
      { dx: 0, dy: -24, expected: 'UP' },
      { dx: 3, dy: 22, expected: 'DOWN' },
    ] as const;

    for (const c of cases) {
      const recognizer = new SwipeRecognizer();
      recognizer.start(120, 120);
      expect(recognizer.move(120 + c.dx, 120 + c.dy)).toBeNull();
      expect(recognizer.getPhase()).toBe('tracking');

      const feedback = recognizer.end(120 + c.dx, 120 + c.dy);
      expect(feedback).toEqual({
        x: 120 + c.dx,
        y: 120 + c.dy,
        direction: c.expected,
      });
      expect(recognizer.getPhase()).toBe('idle');
    }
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
    const recognizer = new SwipeRecognizer();
    expect(recognizer.move(200, 100)).toBeNull();
    expect(recognizer.end(200, 100)).toBeNull();

    recognizer.start(100, 100);
    expect(recognizer.move(122, 100)).toBeNull();
    recognizer.cancel();
    expect(recognizer.getPhase()).toBe('idle');

    expect(recognizer.move(160, 100)).toBeNull();
    expect(recognizer.end(160, 100)).toBeNull();
  });
});
