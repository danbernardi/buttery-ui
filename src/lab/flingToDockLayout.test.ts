import { createTestScheduler, describeSetting, spring, type SpringSetting } from '@buttery-ui/motion';
import { describe, expect, it } from 'vitest';
import { CAPTURE_SLOWEST, captureOnce, captureSetting } from './flingToDockLayout';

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

describe('captureSetting', () => {
  /** The fastest the puck moves while a capture spring with `setting` pulls it `distance` px into a dock. */
  function peakSpeed(setting: SpringSetting, distance: number, speed: number) {
    const scheduler = createTestScheduler({ frameDuration: 4 });
    const x = spring(distance, setting, { scheduler });
    void x.setTarget(0, { velocity: -speed });
    let peak = 0;
    for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) {
      scheduler.frame();
      peak = Math.max(peak, Math.abs(x.velocity));
    }
    return peak;
  }

  it('pulls a slow drift in at about the speed it arrived with, not much faster', () => {
    const setting = captureSetting({ distance: 40, speed: 120, fastest: 'snappy' });
    expect(peakSpeed(setting, 40, 120)).toBeLessThan(120 * 1.2);
  });

  it('pulls a slow drift in more gently than the fastest setting would', () => {
    const setting = captureSetting({ distance: 40, speed: 120, fastest: 'snappy' });
    expect(peakSpeed(setting, 40, 120)).toBeLessThan(peakSpeed('snappy', 40, 120) / 2);
  });

  it('never pulls faster than the fastest setting, however hard the throw', () => {
    const setting = captureSetting({ distance: 40, speed: 5000, fastest: 'snappy' });
    expect(setting.duration).toBeCloseTo(describeSetting('snappy').duration);
  });

  it('never takes longer than the slowest duration, even for a puck that has all but stopped', () => {
    expect(captureSetting({ distance: 56, speed: 0, fastest: 'snappy' }).duration).toBe(CAPTURE_SLOWEST);
    expect(captureSetting({ distance: 56, speed: 1, fastest: 'snappy' }).duration).toBe(CAPTURE_SLOWEST);
  });

  it("keeps the fastest setting's bounce", () => {
    const setting = captureSetting({ distance: 40, speed: 120, fastest: { duration: 0.3, bounce: 0.2 } });
    expect(setting.bounce).toBeCloseTo(0.2);
  });
});
