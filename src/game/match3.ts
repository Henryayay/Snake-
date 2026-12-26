import type { AppleColor, RegularColor } from './constants';

export interface BellyMatch {
  start: number;
  length: number;
  resolvedColor: RegularColor | 'rainbow';
}

/**
 * Finds the front-most contiguous run of >= 3 belly segments that match a single
 * regular color (with 'rainbow' acting as a wildcard for any color).
 */
export function findBellyMatch(belly: readonly AppleColor[]): BellyMatch | null {
  if (belly.length < 3) return null;

  for (let start = 0; start <= belly.length - 3; start++) {
    let targetColor: RegularColor | null = null;
    let end = start;

    while (end < belly.length) {
      const color = belly[end];
      if (color === 'rainbow') {
        end++;
      } else if (targetColor === null) {
        targetColor = color;
        end++;
      } else if (color === targetColor) {
        end++;
      } else {
        break;
      }
    }

    const length = end - start;
    if (length >= 3) {
      return {
        start,
        length,
        resolvedColor: targetColor ?? 'rainbow',
      };
    }
  }

  return null;
}
