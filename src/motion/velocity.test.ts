import { describe, expect, it } from 'vitest';
import { createVelocityTracker } from './velocity';

describe('createVelocityTracker', () => {
  it('measures steady motion in units per second', () => {
    const v = createVelocityTracker();
    for (let t = 0; t <= 200; t += 16) v.add(t, t * 2); // 2 px/ms
    expect(v.velocity(200)).toBeCloseTo(2000, 0);
  });

  it('uses only recent samples, so a late change of direction wins', () => {
    const v = createVelocityTracker(80);
    for (let t = 0; t <= 300; t += 10) v.add(t, t < 200 ? t : 200 - (t - 200));
    expect(v.velocity(300)).toBeCloseTo(-1000, 0);
  });

  it('reads zero when the pointer stopped before release', () => {
    const v = createVelocityTracker(80);
    for (let t = 0; t <= 100; t += 10) v.add(t, t * 3);
    // Held still for 200ms, then released.
    expect(v.velocity(300)).toBe(0);
  });

  it('reads zero with too few samples', () => {
    const v = createVelocityTracker();
    v.add(0, 10);
    expect(v.velocity(0)).toBe(0);
  });
});
