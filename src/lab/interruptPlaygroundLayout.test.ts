import { describe, expect, it } from 'vitest';
import { CENTER, HEIGHT, MARGIN, WIDTH, retargetPair, type Point } from './interruptPlaygroundLayout';

/** The angle, in degrees, the path turns through at `via` on its way from `from` to `to`. */
function turn(from: Point, via: Point, to: Point): number {
  const a = { x: via.x - from.x, y: via.y - from.y };
  const b = { x: to.x - via.x, y: to.y - via.y };
  const cos = (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** A repeatable stand-in for Math.random. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const corners: Point[] = [
  { x: 40, y: 40 },
  { x: WIDTH - 40, y: 40 },
  { x: 40, y: HEIGHT - 40 },
  { x: WIDTH - 40, y: HEIGHT - 40 },
];

describe('retargetPair', () => {
  it('goes top right, then bottom right, from the center with no jitter', () => {
    expect(retargetPair(CENTER, () => 0)).toEqual([
      { x: WIDTH - MARGIN, y: MARGIN },
      { x: WIDTH - MARGIN, y: HEIGHT - MARGIN },
    ]);
  });

  it.each(corners)('sends the dot across the frame from %o', (from) => {
    const [first] = retargetPair(from, seeded(7));
    expect(Math.sign(first.x - CENTER.x)).toBe(-Math.sign(from.x - CENTER.x));
    expect(Math.sign(first.y - CENTER.y)).toBe(-Math.sign(from.y - CENTER.y));
  });

  it('always turns sharply, and stays inside the frame', () => {
    const random = seeded(42);
    for (let i = 0; i < 500; i++) {
      const from = { x: random() * WIDTH, y: random() * HEIGHT };
      const [first, second] = retargetPair(from, random);
      expect(turn(from, first, second)).toBeGreaterThan(90);
      for (const p of [first, second]) {
        expect(p.x).toBeGreaterThanOrEqual(MARGIN);
        expect(p.x).toBeLessThanOrEqual(WIDTH - MARGIN);
        expect(p.y).toBeGreaterThanOrEqual(MARGIN);
        expect(p.y).toBeLessThanOrEqual(HEIGHT - MARGIN);
      }
    }
  });

  it('does not always line the second Target up with the first', () => {
    const random = seeded(3);
    let offLine = 0;
    for (let i = 0; i < 100; i++) {
      const [first, second] = retargetPair(CENTER, random);
      if (first.x !== second.x && first.y !== second.y) offLine++;
    }
    expect(offLine).toBeGreaterThan(80);
  });

  it('is not a straight up-and-down when pressed again from where the last run ended', () => {
    const [, end] = retargetPair(CENTER, () => 0);
    const [first, second] = retargetPair(end, () => 0);
    expect(first.x).not.toBe(end.x);
    expect(turn(end, first, second)).toBeGreaterThan(90);
  });
});
