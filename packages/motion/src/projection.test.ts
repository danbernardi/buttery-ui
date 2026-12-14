import { afterEach, describe, expect, it } from 'vitest';
import { decelerations, projection, setReducedMotion } from './index.js';
import * as gestures from './gestures/index.js';

afterEach(() => setReducedMotion('system'));

describe('projection', () => {
  it('is where a Coast on the slippery surface comes to Rest by default', () => {
    // Velocity falls to 0.998 of itself every millisecond, so it falls as e^(t·1000·ln 0.998)
    // and covers v / (1000 · -ln 0.998) = 1000 / 2.002002… ≈ 499.4997 px in all.
    expect(projection(100, 1000)).toBeCloseTo(100 + 499.4997, 3);
  });

  it('glides less far on firmer surfaces, named or given as a rate', () => {
    expect(decelerations).toEqual({ slippery: 0.998, firm: 0.99, sticky: 0.98 });
    expect(projection(0, 1000, 'slippery')).toBeCloseTo(499.4997, 3);
    // 1000 / (1000 · -ln 0.99) and 1000 / (1000 · -ln 0.98).
    expect(projection(0, 1000, 'firm')).toBeCloseTo(99.4992, 3);
    expect(projection(0, 1000, 'sticky')).toBeCloseTo(49.4983, 3);
    expect(projection(0, 1000, 0.99)).toBeCloseTo(99.4992, 3);
  });

  it('comes with its Presets from the gestures entry too', () => {
    expect(gestures.projection(0, 1000, gestures.decelerations.firm)).toBe(projection(0, 1000, 'firm'));
  });

  it('projects backward for a negative velocity, and stays put with none', () => {
    expect(projection(50, -1000, 'firm')).toBeCloseTo(50 - 99.4992, 3);
    expect(projection(50, 0)).toBe(50);
  });

  it('uses sticky in Reduced motion, so a flick travels a shorter distance', () => {
    setReducedMotion(true);
    expect(projection(0, 1000)).toBeCloseTo(49.4983, 3);
    expect(projection(0, 1000, 'firm')).toBeCloseTo(49.4983, 3);
    // A surface already stickier than sticky is kept: 1000 / (1000 · -ln 0.9).
    expect(projection(0, 1000, 0.9)).toBeCloseTo(9.4912, 3);
    setReducedMotion(false);
    expect(projection(0, 1000)).toBeCloseTo(499.4997, 3);
  });
});
