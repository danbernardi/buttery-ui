import { describe, expect, it } from 'vitest';
import { createTestScheduler, spring, type Spring } from './index.js';

// A Spring's methods are plain functions: they can be taken off the Spring and called on their
// own, passed as callbacks, or compared (as a React dependency list does).

const methods = ['setTarget', 'coast', 'jump', 'setSetting', 'shift', 'on'] as const satisfies (keyof Spring)[];

function setup() {
  const scheduler = createTestScheduler();
  return { scheduler, x: spring(0, 'snappy', { scheduler }), other: spring(0, 'snappy', { scheduler }) };
}

describe('Spring methods taken off the Spring', () => {
  it('setTarget moves the Spring it came from', async () => {
    const { scheduler, x, other } = setup();
    const { setTarget } = x;
    const result = setTarget(100);
    scheduler.advance(3000);
    expect(x.value).toBe(100);
    expect(other.value).toBe(0);
    expect(await result).toEqual({ finished: true });
  });

  it('coast glides the Spring it came from', () => {
    const { scheduler, x } = setup();
    const { coast } = x;
    void coast({ velocity: 1000, bounds: { max: 50 } });
    expect(x.target).toBe(50);
    scheduler.advance(5000);
    expect(x.value).toBe(50);
  });

  it('jump, shift and on act on the Spring they came from', () => {
    const { x } = setup();
    const { jump, shift, on } = x;
    const values: number[] = [];
    const off = on('change', ({ value }) => values.push(value));
    jump(10);
    shift(5);
    off();
    jump(0);
    expect(values).toEqual([10, 15]);
  });

  it('setSetting changes the setting of the Spring it came from', () => {
    const { scheduler, x, other } = setup();
    const { setSetting } = x;
    setSetting({ duration: 5000, bounce: 0 });
    void x.setTarget(100);
    void other.setTarget(100);
    scheduler.advance(200);
    expect(x.value).toBeLessThan(other.value);
  });

  it.each(methods)('%s is the same function every time it is read, and differs between Springs', (name) => {
    const { x, other } = setup();
    expect(x[name]).toBe(x[name]);
    expect(x[name]).not.toBe(other[name]);
  });
});
