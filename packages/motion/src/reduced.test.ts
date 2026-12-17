import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTestScheduler,
  derive,
  group,
  isReducedMotion,
  setReducedMotion,
  spring,
  stretch,
  tilt,
  type SpringSetting,
} from './index.js';

afterEach(() => {
  setReducedMotion('system');
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A fresh copy of the package, as a new page would import it. */
const freshImport = () => import('./index.js');

/** A stand-in for the OS preference: a media query whose answer a test changes by hand. */
const osPreference = (reduce: boolean) => {
  const query = { matches: reduce };
  const matchMedia = vi.fn((media: string) => {
    expect(media).toBe('(prefers-reduced-motion: reduce)');
    return query;
  });
  vi.stubGlobal('matchMedia', matchMedia);
  return { query, matchMedia };
};

describe('reduced motion: following the OS', () => {
  it('imports without a browser, and is off when there is no OS preference to read', async () => {
    expect('matchMedia' in globalThis).toBe(false);
    const motion = await freshImport();
    expect(motion.isReducedMotion()).toBe(false);
  });

  it('does not read the OS preference at import, only when asked', async () => {
    const { matchMedia } = osPreference(true);
    const motion = await freshImport();
    expect(matchMedia).not.toHaveBeenCalled();
    expect(motion.isReducedMotion()).toBe(true);
  });

  it('follows the OS preference as it changes', async () => {
    const { query } = osPreference(false);
    const motion = await freshImport();
    expect(motion.isReducedMotion()).toBe(false);
    query.matches = true;
    expect(motion.isReducedMotion()).toBe(true);
    query.matches = false;
    expect(motion.isReducedMotion()).toBe(false);
  });
});

describe('reduced motion: forcing it', () => {
  it('can be forced on or off for the whole engine, whatever the OS says, and handed back to the OS', async () => {
    const { query } = osPreference(true);
    const motion = await freshImport();
    motion.setReducedMotion(false);
    expect(motion.isReducedMotion()).toBe(false);
    motion.setReducedMotion(true);
    query.matches = false;
    expect(motion.isReducedMotion()).toBe(true);
    motion.setReducedMotion('system');
    expect(motion.isReducedMotion()).toBe(false);
    query.matches = true;
    expect(motion.isReducedMotion()).toBe(true);
  });

  it('can follow a given preference instead of the OS one', () => {
    const preference = { matches: true };
    setReducedMotion(preference);
    expect(isReducedMotion()).toBe(true);
    preference.matches = false;
    expect(isReducedMotion()).toBe(false);
  });
});

/** Runs `setting` from 0 to 100 to Rest, frame by frame, and returns every value it drew. */
const run = (setting: SpringSetting, options: Parameters<typeof spring>[2] = {}) => {
  const scheduler = createTestScheduler();
  const x = spring(0, setting, { ...options, scheduler });
  x.setTarget(100);
  const values: number[] = [];
  while (scheduler.pendingFrames > 0) {
    scheduler.frame();
    values.push(x.value);
  }
  return values;
};

describe('reduced motion: Springs', () => {
  it('moves as set when reduced motion is off', () => {
    setReducedMotion(false);
    expect(Math.max(...run('bouncy'))).toBeGreaterThan(110);
  });

  it("swaps a Spring's setting for the snappy Preset by default, so it never overshoots", () => {
    const snappy = run('snappy');
    setReducedMotion(true);
    const reduced = run('bouncy');
    expect(reduced).toEqual(snappy);
    expect(Math.max(...reduced)).toBeLessThanOrEqual(100);
  });

  it('keeps the snappy Preset when the setting changes mid-flight', () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const x = spring(0, 'gentle', { scheduler });
    const snappy = spring(0, 'snappy', { scheduler });
    x.setTarget(100);
    snappy.setTarget(100);
    scheduler.advance(50);
    x.setSetting('bouncy');
    scheduler.advance(50);
    expect(x.value).toBeCloseTo(snappy.value, 9);
  });

  it("jumps straight to each Target with 'instant', finished at once and with no motion", async () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler, reducedMotion: 'instant' });
    const events: string[] = [];
    x.on('start', () => events.push('start'));
    x.on('change', ({ value, velocity }) => events.push(`change ${value} ${velocity}`));
    x.on('rest', () => events.push('rest'));
    const result = x.setTarget(100);
    expect(x.value).toBe(100);
    expect(x.velocity).toBe(0);
    expect(scheduler.pendingFrames).toBe(0);
    expect(events).toEqual(['change 100 0']);
    await expect(result).resolves.toEqual({ finished: true });
  });

  it("moves exactly as set with 'keep', for motion that is itself the content", () => {
    setReducedMotion(false);
    const normal = run('bouncy');
    setReducedMotion(true);
    expect(run('bouncy', { reducedMotion: 'keep' })).toEqual(normal);
  });

  it('applies from the next Target: a move already under way finishes as it started', () => {
    setReducedMotion(false);
    const normal = run('bouncy');
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler });
    x.setTarget(100);
    const values: number[] = [];
    scheduler.frame();
    values.push(x.value);
    setReducedMotion(true);
    while (scheduler.pendingFrames > 0) {
      scheduler.frame();
      values.push(x.value);
    }
    expect(values).toEqual(normal);

    x.setTarget(0);
    scheduler.advance(5000);
    expect(x.value).toBe(0);
  });

  it('follows the OS preference changing between Targets', async () => {
    const { query } = osPreference(false);
    const motion = await freshImport();
    const scheduler = motion.createTestScheduler();
    const x = motion.spring(0, 'bouncy', { scheduler, reducedMotion: 'instant' });
    x.setTarget(100);
    expect(x.value).toBe(0);
    query.matches = true;
    x.setTarget(200);
    expect(x.value).toBe(200);
  });

  it('gives every member of a Group the same choice', async () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const box = group({ x: 0, y: 0 }, 'bouncy', { scheduler, reducedMotion: 'instant' });
    const result = box.setTarget({ x: 100, y: 50 });
    expect(box.value).toEqual({ x: 100, y: 50 });
    await expect(result).resolves.toEqual({ finished: true });
  });
});

describe("reduced motion: a Spring's own setting", () => {
  it('reads a given setting instead of the engine one', async () => {
    osPreference(true);
    const { isReducedMotion, setReducedMotion } = await freshImport();
    setReducedMotion(false);
    expect(isReducedMotion(true)).toBe(true);
    expect(isReducedMotion(false)).toBe(false);
    expect(isReducedMotion({ matches: true })).toBe(true);
    expect(isReducedMotion('system')).toBe(true);
    expect(isReducedMotion()).toBe(false);
  });

  it('lets one Spring follow its own setting instead of the engine one', () => {
    setReducedMotion(false);
    const snappy = run('snappy');
    expect(run('bouncy', { reducedMotionSetting: true })).toEqual(snappy);
    setReducedMotion(true);
    expect(Math.max(...run('bouncy', { reducedMotionSetting: false }))).toBeGreaterThan(110);
  });

  it('follows a live preference given to one Spring, from its next Target', () => {
    setReducedMotion(false);
    const preference = { matches: false };
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler, reducedMotion: 'instant', reducedMotionSetting: preference });
    x.setTarget(100);
    expect(x.value).toBe(0);
    preference.matches = true;
    x.setTarget(200);
    expect(x.value).toBe(200);
  });

  it('coasts on the sticky deceleration when its own setting reduces motion', () => {
    setReducedMotion(false);
    const scheduler = createTestScheduler();
    const own = spring(0, 'smooth', { scheduler, reducedMotionSetting: true });
    const engine = spring(0, 'smooth', { scheduler });
    own.coast({ velocity: 1000 });
    setReducedMotion(true);
    engine.coast({ velocity: 1000 });
    expect(own.target).toBeCloseTo(engine.target, 9);
  });
});

describe('reduced motion: Effects', () => {
  it('holds stretch and tilt neutral while their source moves', () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler, reducedMotion: 'keep' });
    const { along, across } = stretch(x);
    const lean = tilt(x);
    x.setTarget(500, { velocity: 4000 });
    while (scheduler.pendingFrames > 0) {
      scheduler.frame();
      expect([along.value, across.value, lean.value]).toEqual([1, 1, 0]);
    }
  });

  it('turns neutral the moment Reduced motion turns on mid-flight, and back when it turns off', () => {
    setReducedMotion(false);
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler, reducedMotion: 'keep' });
    const { along, across } = stretch(x);
    const lean = tilt(x);
    x.setTarget(500, { velocity: 4000 });
    scheduler.frame();
    expect(along.value).toBeGreaterThan(1);
    expect(lean.value).toBeGreaterThan(0);

    setReducedMotion(true);
    expect([along.value, across.value, lean.value]).toEqual([1, 1, 0]);

    setReducedMotion(false);
    expect(along.value).toBeGreaterThan(1);
    expect(across.value).toBeCloseTo(1 / along.value, 12);
    expect(lean.value).toBeGreaterThan(0);
  });

  it('turns neutral when the OS preference changes, even while time is paused', async () => {
    const { query } = osPreference(false);
    const motion = await freshImport();
    const scheduler = motion.createTestScheduler();
    const x = motion.spring(0, 'bouncy', { scheduler });
    const lean = motion.tilt(x);
    x.setTarget(500, { velocity: 4000 });
    scheduler.frame();
    motion.timeControl(scheduler).pause();
    expect(lean.value).toBeGreaterThan(0);
    query.matches = true;
    expect(lean.value).toBe(0);
  });

  it('leaves other Derived values driven by velocity as they are', () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler });
    const speed = derive({ x }, ({ x }) => x.velocity);
    x.setTarget(0, { velocity: 4000 });
    expect(speed.value).toBe(4000);
  });
});
