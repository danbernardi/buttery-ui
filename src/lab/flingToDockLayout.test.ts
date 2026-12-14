import { describe, expect, it } from 'vitest';
import { captureOnce } from './flingToDockLayout';

const docks = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
];

describe('captureOnce', () => {
  it('captures the dock the path passes within the radius of', () => {
    const capture = captureOnce(docks, 20, { x: 50, y: 100 });
    expect(capture({ x: 60, y: 50 })).toBeUndefined();
    expect(capture({ x: 90, y: 10 })).toBe(1);
  });

  it('captures once: after the first capture, no dock captures again', () => {
    const capture = captureOnce(docks, 20, { x: 50, y: 100 });
    expect(capture({ x: 90, y: 10 })).toBe(1);
    expect(capture({ x: 95, y: 5 })).toBeUndefined();
    expect(capture({ x: 5, y: 5 })).toBeUndefined();
  });

  it('lets a throw leave the dock it starts in, and captures it there only once it has left', () => {
    const capture = captureOnce(docks, 20, { x: 0, y: 0 });
    expect(capture({ x: 10, y: 0 })).toBeUndefined();
    expect(capture({ x: 30, y: 0 })).toBeUndefined();
    expect(capture({ x: 15, y: 0 })).toBe(0);
  });

  it('captures the nearest dock when the path is within the radius of two', () => {
    const capture = captureOnce(docks, 60, { x: 50, y: 200 });
    expect(capture({ x: 55, y: 0 })).toBe(1);
  });
});
