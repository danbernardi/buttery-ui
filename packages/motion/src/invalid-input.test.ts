import { afterEach, describe, expect, it } from 'vitest';
import {
  createTestScheduler,
  describeSetting,
  group,
  setReducedMotion,
  spring,
  toPhysics,
  type Group,
  type Spring,
  type SpringSetting,
} from './index.js';

afterEach(() => setReducedMotion('system'));

/** What `call` throws. */
function thrownBy(call: () => unknown): Error {
  try {
    call();
  } catch (error) {
    return error as Error;
  }
  throw new Error('Expected it to throw');
}

/** Expects `call` to throw a RangeError with exactly `message`. */
function expectRangeError(call: () => unknown, message: string) {
  const error = thrownBy(call);
  expect(error).toBeInstanceOf(RangeError);
  expect(error.message).toBe(message);
}

/** A Spring on its way from 0 to 100, and everything it reports from now on. */
function midFlight() {
  const scheduler = createTestScheduler();
  const x = spring(0, 'bouncy', { scheduler });
  const result = x.setTarget(100);
  scheduler.advance(100);
  const events: string[] = [];
  for (const event of ['start', 'retarget', 'change', 'rest'] as const) x.on(event, () => events.push(event));
  return { scheduler, x, result, events };
}

describe('a Spring given a value that is not a finite number', () => {
  it('throws when created', () => {
    expectRangeError(() => spring(NaN), 'Invalid initial value: NaN. It must be a finite number.');
    expectRangeError(() => spring(Infinity), 'Invalid initial value: Infinity. It must be a finite number.');
  });

  it('throws a TypeError for something that is not a number', () => {
    const error = thrownBy(() => spring('100px' as unknown as number));
    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toBe('Invalid initial value: "100px". It must be a finite number.');
  });

  const calls: [name: string, call: (x: Spring) => unknown, message: string][] = [
    ['setTarget()', (x) => x.setTarget(NaN), 'Invalid Target given to setTarget(): NaN. It must be a finite number.'],
    [
      'setTarget() with a velocity',
      (x) => x.setTarget(50, { velocity: -Infinity }),
      'Invalid velocity given to setTarget(): -Infinity. It must be a finite number.',
    ],
    ['coast()', (x) => x.coast({ velocity: NaN }), 'Invalid velocity given to coast(): NaN. It must be a finite number.'],
    ['jump()', (x) => x.jump(NaN), 'Invalid value given to jump(): NaN. It must be a finite number.'],
    ['shift()', (x) => x.shift(Infinity), 'Invalid delta given to shift(): Infinity. It must be a finite number.'],
  ];

  it.each(calls)('throws at the call to %s, and carries on as if it was never made', async (_name, call, message) => {
    const { scheduler, x, result, events } = midFlight();
    const untouched = midFlight();
    expectRangeError(() => call(x), message);
    expect(events).toEqual([]);
    expect([x.value, x.velocity, x.target, x.atRest]).toEqual([
      untouched.x.value,
      untouched.x.velocity,
      100,
      false,
    ]);
    scheduler.advance(100);
    untouched.scheduler.advance(100);
    expect(x.value).toBe(untouched.x.value);
    scheduler.advance(5000);
    expect(await result).toEqual({ finished: true });
    expect(scheduler.pendingFrames).toBe(0);
  });

  it.each(calls)('throws from %s with instant Reduced motion too', (_name, call, message) => {
    setReducedMotion(true);
    const x = spring(5, 'snappy', { scheduler: createTestScheduler(), reducedMotion: 'instant' });
    expectRangeError(() => call(x), message);
    expect(x.value).toBe(5);
  });
});

describe('an invalid setting', () => {
  const PRESETS = 'a Preset name ("snappy", "smooth", "bouncy", "gentle"), { duration, bounce } or { stiffness, damping, mass }';
  const POSITIVE = 'a finite number above 0';
  const invalid: [setting: unknown, message: string][] = [
    ['snapy', `Invalid setting: "snapy". It must be ${PRESETS}.`],
    // Names every object has are not Presets either.
    ['constructor', `Invalid setting: "constructor". It must be ${PRESETS}.`],
    [null, `Invalid setting: null. It must be ${PRESETS}.`],
    [300, `Invalid setting: 300. It must be ${PRESETS}.`],
    [
      { duration: 0 },
      `Invalid duration: 0. It must be ${POSITIVE}, in seconds. For a change with no motion, call jump() instead of setTarget().`,
    ],
    [{ duration: -0.3 }, `Invalid duration: -0.3. It must be ${POSITIVE}, in seconds.`],
    [{ duration: NaN }, `Invalid duration: NaN. It must be ${POSITIVE}, in seconds.`],
    [{ duration: Infinity }, `Invalid duration: Infinity. It must be ${POSITIVE}, in seconds.`],
    [{ bounce: 0.2 }, `Invalid duration: undefined. It must be ${POSITIVE}, in seconds.`],
    [{ duration: 0.3, bounce: 1 }, 'Invalid bounce: 1. It must be a number between -1 and 1, both excluded.'],
    [{ duration: 0.3, bounce: -1 }, 'Invalid bounce: -1. It must be a number between -1 and 1, both excluded.'],
    [{ duration: 0.3, bounce: NaN }, 'Invalid bounce: NaN. It must be a number between -1 and 1, both excluded.'],
    [{ duration: 0.3, bounce: '0.5' }, 'Invalid bounce: "0.5". It must be a number between -1 and 1, both excluded.'],
    [{ stiffness: 0, damping: 20 }, `Invalid stiffness: 0. It must be ${POSITIVE}.`],
    [{ stiffness: 300, damping: 0 }, `Invalid damping: 0. It must be ${POSITIVE}.`],
    [{ stiffness: 300 }, `Invalid damping: undefined. It must be ${POSITIVE}.`],
    [{ stiffness: 300, damping: 20, mass: 0 }, `Invalid mass: 0. It must be ${POSITIVE}.`],
    [{ stiffness: 300, damping: 20, mass: Infinity }, `Invalid mass: Infinity. It must be ${POSITIVE}.`],
  ];

  it.each(invalid)('%j throws wherever a setting is taken', (given, message) => {
    const setting = given as SpringSetting;
    const scheduler = createTestScheduler();
    const box = group({ x: 0, y: 0 }, 'smooth', { scheduler });
    for (const call of [
      () => toPhysics(setting),
      () => describeSetting(setting),
      () => spring(0, setting),
      () => group({ x: 0 }, setting),
      () => spring(0, 'smooth', { scheduler }).setSetting(setting),
      () => box.setSetting(setting),
    ]) {
      const error = thrownBy(call);
      expect(error.message).toBe(message);
      expect(error instanceof RangeError || error instanceof TypeError).toBe(true);
    }
  });

  it('leaves a moving Spring on the setting it had', () => {
    const { scheduler, x, events } = midFlight();
    const untouched = midFlight();
    expect(() => x.setSetting({ duration: 0 })).toThrow(RangeError);
    expect(events).toEqual([]);
    scheduler.advance(100);
    untouched.scheduler.advance(100);
    expect(x.value).toBe(untouched.x.value);
  });

  it('is not a negative bounce, or physics without a mass', () => {
    for (const setting of [{ duration: 0.3, bounce: -0.5 }, { stiffness: 300, damping: 20 }]) {
      const scheduler = createTestScheduler();
      const x = spring(0, setting, { scheduler });
      x.setTarget(100);
      scheduler.advance(60_000);
      expect(x.value).toBe(100);
      expect(x.atRest).toBe(true);
    }
  });
});

describe('an invalid Rest threshold', () => {
  it.each([0, -1, NaN, Infinity])('%d throws when a Spring or a Group is created', (value) => {
    for (const option of ['restDistance', 'restSpeed'] as const) {
      const message = `Invalid ${option}: ${value}. It must be a finite number above 0.`;
      expectRangeError(() => spring(0, 'smooth', { [option]: value }), message);
      expectRangeError(() => group({ x: 0 }, 'smooth', { [option]: value }), message);
    }
  });
});

describe('a Group given a value that is not a finite number', () => {
  it('throws when created, naming the member', () => {
    expectRangeError(() => group({ x: 0, y: NaN }), 'Invalid initial value for "y": NaN. It must be a finite number.');
  });

  it.each<[name: string, call: (box: Group<'x' | 'y'>) => unknown, message: string]>([
    [
      'setTarget()',
      (box) => box.setTarget({ x: 50, y: NaN }),
      'Invalid Target given to setTarget() for "y": NaN. It must be a finite number.',
    ],
    [
      'setTarget() with a velocity',
      (box) => box.setTarget({ x: 50, y: 50 }, { velocity: { y: Infinity } }),
      'Invalid velocity given to setTarget() for "y": Infinity. It must be a finite number.',
    ],
    [
      'setTarget() with a velocity for a member that is not set',
      (box) => box.setTarget({ x: 50 }, { velocity: { y: NaN } }),
      'Invalid velocity given to setTarget() for "y": NaN. It must be a finite number.',
    ],
    [
      'coast()',
      (box) => box.coast({ velocity: { x: 500, y: NaN } }),
      'Invalid velocity given to coast() for "y": NaN. It must be a finite number.',
    ],
  ])('throws at the call to %s, before any member moves', async (_name, call, message) => {
    const scheduler = createTestScheduler();
    const box = group({ x: 0, y: 0 }, 'bouncy', { scheduler });
    const result = box.setTarget({ x: 100, y: 200 });
    scheduler.advance(100);
    const before = { value: box.value, velocity: box.velocity };
    const retargets: string[] = [];
    for (const key of ['x', 'y'] as const) box.springs[key].on('retarget', () => retargets.push(key));
    expectRangeError(() => call(box), message);
    expect(retargets).toEqual([]);
    expect({ value: box.value, velocity: box.velocity }).toEqual(before);
    expect(box.target).toEqual({ x: 100, y: 200 });
    scheduler.advance(5000);
    expect(await result).toEqual({ finished: true });
  });
});
