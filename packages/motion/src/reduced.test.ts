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
  type Spring,
  type SpringSetting,
  type TestScheduler,
} from './index.js';

afterEach(() => {
  setReducedMotion('system');
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A fresh copy of the package, as a new page would import it. */
const freshImport = () => import('./index.js');

/**
 * A stand-in for the OS preference: a media query whose answer a test changes with `change`,
 * which fires the query's `change` event as the browser does.
 */
const osPreference = (reduce: boolean) => {
  let matches = reduce;
  const listeners: (() => void)[] = [];
  const matchesRead = vi.fn(() => matches);
  const addEventListener = vi.fn((type: string, listener: () => void) => {
    expect(type).toBe('change');
    listeners.push(listener);
  });
  const query = {
    get matches() {
      return matchesRead();
    },
    addEventListener,
  };
  const matchMedia = vi.fn((media: string) => {
    expect(media).toBe('(prefers-reduced-motion: reduce)');
    return query;
  });
  vi.stubGlobal('matchMedia', matchMedia);
  /** The OS preference turns to `next`. */
  const change = (next: boolean) => {
    matches = next;
    for (const listener of listeners) listener();
  };
  return { change, matchMedia, matchesRead, addEventListener };
};

describe('reduced motion: following the OS', () => {
  it('imports without a browser, and is off when there is no OS preference to read', async () => {
    expect('matchMedia' in globalThis).toBe(false);
    const motion = await freshImport();
    expect(motion.isReducedMotion()).toBe(false);
    expect(motion.isReducedMotion()).toBe(false);
  });

  it('does not read the OS preference or listen to it at import, only when asked', async () => {
    const { matchMedia, addEventListener } = osPreference(true);
    const motion = await freshImport();
    expect(matchMedia).not.toHaveBeenCalled();
    expect(addEventListener).not.toHaveBeenCalled();
    expect(motion.isReducedMotion()).toBe(true);
    expect(addEventListener).toHaveBeenCalledTimes(1);
  });

  it('reads the OS preference once, not on every read', async () => {
    const { matchMedia, matchesRead } = osPreference(true);
    const motion = await freshImport();
    for (let i = 0; i < 5; i++) expect(motion.isReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledTimes(1);
    expect(matchesRead).toHaveBeenCalledTimes(1);
  });

  it('follows the OS preference as it changes', async () => {
    const { change } = osPreference(false);
    const motion = await freshImport();
    expect(motion.isReducedMotion()).toBe(false);
    change(true);
    expect(motion.isReducedMotion()).toBe(true);
    change(false);
    expect(motion.isReducedMotion()).toBe(false);
  });
});

describe('reduced motion: forcing it', () => {
  it('can be forced on or off for the whole engine, whatever the OS says, and handed back to the OS', async () => {
    const { change } = osPreference(true);
    const motion = await freshImport();
    expect(motion.isReducedMotion()).toBe(true);
    motion.setReducedMotion(false);
    expect(motion.isReducedMotion()).toBe(false);
    motion.setReducedMotion(true);
    change(false);
    expect(motion.isReducedMotion()).toBe(true);
    motion.setReducedMotion('system');
    expect(motion.isReducedMotion()).toBe(false);
    change(true);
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

  it('switches between its setting and the snappy Preset as Reduced motion turns on and off mid-storm', () => {
    // Retargeted every frame for 30 frames; `before(x, reduce)` runs first, with `reduce` true
    // for frames 10–19.
    const storm = (before: (x: Spring, reduce: boolean) => void) => {
      const scheduler = createTestScheduler();
      const x = spring(0, 'bouncy', { scheduler });
      const values: number[] = [];
      for (let i = 0; i < 30; i++) {
        before(x, i >= 10 && i < 20);
        x.setTarget(i % 2 ? -100 : 100);
        scheduler.frame();
        values.push(x.value);
      }
      return values;
    };
    const switched = storm((_, reduce) => setReducedMotion(reduce));
    setReducedMotion(false);
    // The same as changing the setting itself to the snappy Preset and back.
    expect(switched).toEqual(storm((x, reduce) => x.setSetting(reduce ? 'snappy' : 'bouncy')));
    expect(switched).not.toEqual(storm(() => {}));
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

  it('moves with the snappy Preset from the first Target after reduced motion turns on, and as set after it turns off', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler });
    /** Checks that `x`, just given `target`, moves as a Spring with `setting` started where it is. */
    const movesAs = (setting: SpringSetting, target: number) => {
      const reference = spring(x.value, setting, { scheduler, reducedMotion: 'keep' });
      reference.setTarget(target, { velocity: x.velocity });
      for (let i = 0; i < 3; i++) {
        scheduler.frame();
        expect(x.value).toBeCloseTo(reference.value, 9);
        expect(x.velocity).toBeCloseTo(reference.velocity, 9);
      }
    };
    setReducedMotion(false);
    x.setTarget(100);
    movesAs('bouncy', 100);
    setReducedMotion(true);
    x.setTarget(200);
    movesAs('snappy', 200);
    setReducedMotion(false);
    x.setTarget(0);
    movesAs('bouncy', 0);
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
    const { change } = osPreference(false);
    const motion = await freshImport();
    const scheduler = motion.createTestScheduler();
    const x = motion.spring(0, 'bouncy', { scheduler, reducedMotion: 'instant' });
    x.setTarget(100);
    expect(x.value).toBe(0);
    change(true);
    x.setTarget(200);
    expect(x.value).toBe(200);
  });

  it('follows an OS change within a move under way, with no new Interruption: a Coast stops at its bound', async () => {
    const { change } = osPreference(false);
    const motion = await freshImport();
    /** Coasts a Spring into a bound, turning the OS preference on mid-glide if `turnOn`. */
    const glide = (setting: SpringSetting, reducedMotion: 'snappy' | 'keep', turnOn: boolean) => {
      const scheduler = motion.createTestScheduler();
      const x = motion.spring(0, setting, { scheduler, reducedMotion });
      x.coast({ velocity: 3000, bounds: { max: 100 } });
      const values: number[] = [];
      scheduler.frame();
      values.push(x.value);
      if (turnOn) change(true);
      while (scheduler.pendingFrames > 0) {
        scheduler.frame();
        values.push(x.value);
      }
      change(false);
      return values;
    };
    expect(Math.max(...glide('bouncy', 'snappy', true))).toBe(100);
    // Without it, or with 'keep', it passes the bound and springs back.
    const springsBack = glide('bouncy', 'snappy', false);
    expect(Math.max(...springsBack)).toBeGreaterThan(110);
    expect(glide('bouncy', 'keep', true)).toEqual(springsBack);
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

describe('reduced motion: no overshoot, however fast', () => {
  /** Runs `scheduler` until every Spring is at Rest, and returns every value `x` drew. */
  const drawn = (scheduler: TestScheduler, x: Spring) => {
    const values: number[] = [];
    while (scheduler.pendingFrames > 0) {
      scheduler.frame();
      values.push(x.value);
    }
    return values;
  };
  const create = (options: Parameters<typeof spring>[2] = {}) => {
    const scheduler = createTestScheduler();
    return { scheduler, x: spring(0, 'bouncy', { ...options, scheduler }) };
  };

  it('never passes the Target after a fast Velocity handoff', async () => {
    setReducedMotion(true);
    const { scheduler, x } = create();
    const result = x.setTarget(100, { velocity: 6000 });
    expect(x.value).toBe(0);
    expect(Math.max(...drawn(scheduler, x))).toBe(100);
    await expect(result).resolves.toEqual({ finished: true });
  });

  it('never passes a nearer Target given mid-flight, and leaves from where it is', () => {
    setReducedMotion(true);
    const { scheduler, x } = create();
    x.setTarget(1000);
    scheduler.advance(50);
    const before = x.value;
    x.setTarget(before + 1);
    expect(x.value).toBeCloseTo(before, 9);
    expect(Math.max(...drawn(scheduler, x))).toBe(before + 1);
  });

  it('never passes the Target once the setting changes, in a move that started before Reduced motion', () => {
    setReducedMotion(false);
    const { scheduler, x } = create();
    x.setTarget(100, { velocity: 6000 });
    scheduler.frame(5);
    const before = x.value;
    expect(before).toBeLessThan(100);
    setReducedMotion(true);
    x.setSetting('gentle');
    expect(x.value).toBeCloseTo(before, 9);
    expect(Math.max(...drawn(scheduler, x))).toBe(100);
  });

  it('stops a Coast at the bound it meets', async () => {
    setReducedMotion(true);
    for (const side of [1, -1]) {
      const { scheduler, x } = create();
      const result = x.coast({ velocity: side * 30000, bounds: { min: -100.1, max: 100.1 } });
      const values = drawn(scheduler, x);
      expect(Math.max(...values.map((value) => value * side))).toBe(100.1);
      expect(x.value).toBe(side * 100.1);
      await expect(result).resolves.toEqual({ finished: true });
    }
  });

  it('never passes the bound when a Coast starts beyond it, thrown back at it', () => {
    setReducedMotion(true);
    const { scheduler, x } = create();
    x.jump(150);
    x.coast({ velocity: -9000, bounds: { max: 100 } });
    expect(Math.min(...drawn(scheduler, x))).toBe(100);
  });

  it('comes to Rest at once when already at its Target, whatever the velocity given', async () => {
    setReducedMotion(true);
    const { scheduler, x } = create();
    await expect(x.setTarget(0, { velocity: 4000 })).resolves.toEqual({ finished: true });
    expect([x.value, x.atRest, scheduler.pendingFrames]).toEqual([0, true, 0]);
  });

  it('keeps a velocity away from the Target, and one too slow to cross it', () => {
    setReducedMotion(true);
    const { x } = create();
    x.setTarget(100, { velocity: -6000 });
    expect(x.velocity).toBe(-6000);
    x.setTarget(100, { velocity: 1000 });
    expect(x.velocity).toBe(1000);
    x.setTarget(-100, { velocity: 6000 });
    expect(x.velocity).toBe(6000);
  });

  it("keeps every velocity with 'keep', and with Reduced motion off", () => {
    for (const reduced of [true, false]) {
      setReducedMotion(reduced);
      const { scheduler, x } = create({ reducedMotion: reduced ? 'keep' : 'snappy' });
      x.setTarget(100, { velocity: 6000 });
      expect(x.velocity).toBe(6000);
      expect(Math.max(...drawn(scheduler, x))).toBeGreaterThan(140);
    }
  });
});

describe('reduced motion: one engine-wide setting', () => {
  it('has no setting of its own on a Spring', () => {
    // @ts-expect-error Reduced motion is engine-wide: a Spring has no setting of its own.
    spring(0, 'bouncy', { scheduler: createTestScheduler(), reducedMotionSetting: true });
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
    const { change } = osPreference(false);
    const motion = await freshImport();
    const scheduler = motion.createTestScheduler();
    const x = motion.spring(0, 'bouncy', { scheduler });
    const lean = motion.tilt(x);
    x.setTarget(500, { velocity: 4000 });
    scheduler.frame();
    motion.timeControl(scheduler).pause();
    expect(lean.value).toBeGreaterThan(0);
    change(true);
    expect(lean.value).toBe(0);
  });

  it('leaves other Derived values driven by velocity as they are', () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const x = spring(0, 'bouncy', { scheduler });
    const speed = derive({ x }, ({ x }) => x.velocity);
    x.setTarget(100, { velocity: -4000 });
    expect(speed.value).toBe(-4000);
  });
});
