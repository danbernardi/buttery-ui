import { describe, expect, it } from 'vitest';
import { rubberBand } from './index.js';

describe('rubberBand', () => {
  const bounds = { min: 0, max: 100 };

  it('leaves a value within bounds as it is', () => {
    expect(rubberBand(0, bounds, 200)).toBe(0);
    expect(rubberBand(42, bounds, 200)).toBe(42);
    expect(rubberBand(100, bounds, 200)).toBe(100);
  });

  it('follows less and less past a bound, as native scroll views do', () => {
    // 200 past, with a range of 200: (1 - 1 / (200 · 0.55 / 200 + 1)) · 200 ≈ 70.968.
    expect(rubberBand(300, bounds, 200)).toBeCloseTo(170.968, 3);
    expect(rubberBand(-200, bounds, 200)).toBeCloseTo(-70.968, 3);
    // Just past the bound it follows at 0.55 of the pointer's speed.
    expect(rubberBand(100.001, bounds, 200)).toBeCloseTo(100 + 0.00055, 6);
  });

  it('leaves a side with no bound free', () => {
    expect(rubberBand(-500, { max: 100 }, 200)).toBe(-500);
    expect(rubberBand(500, { min: 0 }, 200)).toBe(500);
    expect(rubberBand(-200, { min: 0 }, 200)).toBeCloseTo(-70.968, 3);
  });
});
