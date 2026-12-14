// PLACEHOLDER (BRI-13): a minimal stand-in for the Projection of BRI-8, which owns the
// deceleration model shared with Coast. On merge, delete this file and import BRI-8's
// Projection and deceleration Presets in gesture.ts instead. Same model, same numbers.
import { isReducedMotion } from '../reduced.js';

/** How slippery a surface is (internal, until BRI-8): a Preset name or a rate per millisecond. */
export type Deceleration = 'slippery' | 'firm' | 'sticky' | number;

const rates = { slippery: 0.998, firm: 0.99, sticky: 0.98 };

/**
 * The distance a Coast starting at `velocity` (units per second) travels before it comes to
 * Rest, when its velocity is multiplied by the deceleration rate every millisecond. In Reduced
 * motion the surface is `sticky`, so a flick travels a shorter way.
 */
export function projectionDistance(velocity: number, deceleration: Deceleration = 'slippery'): number {
  const rate = isReducedMotion() ? rates.sticky : typeof deceleration === 'number' ? deceleration : rates[deceleration];
  return (velocity / 1000) * (rate / (1 - rate));
}
