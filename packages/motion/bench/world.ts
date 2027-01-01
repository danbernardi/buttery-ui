/**
 * Building blocks shared by the scenarios: the engine under test, a fake element, and Springs
 * that never come to Rest.
 */
import type { Drawable, PhysicsSetting, Spring, TestScheduler } from '../src/index.js';
import { engine } from './engine.js';
import { benchScenario } from './harness.js';

export { engine };

/** 120 Hz, as on the maintainer's machine. */
const FRAME_MS = 1000 / 120;

export const createScheduler = () => engine.createTestScheduler({ frameDuration: FRAME_MS });

/**
 * All but undamped, so the Springs never come to Rest in a run: a timed run covers many minutes of virtual time,
 * and a Spring that rested would leave the benchmark timing empty frames. It takes the same
 * (underdamped) path through the solver as any bouncy setting.
 */
const ringing: PhysicsSetting = { stiffness: 100, damping: 1e-12 };

/** N ringing Springs, each set moving with its own velocity so they don't all move in step. */
export function ringingSprings(scheduler: TestScheduler, n: number): Spring[] {
  return Array.from({ length: n }, (_, i) => {
    const x = engine.spring(0, ringing, { scheduler });
    x.setTarget(1000, { velocity: (i % 100) * 10 });
    return x;
  });
}

/** Whether every one of `springs` is still moving. */
export const moving = (scheduler: TestScheduler, springs: Spring[]) => () =>
  scheduler.pendingFrames > 0 && springs.every((x) => x.velocity !== 0 || x.value !== x.target);

/** A fake element: keeps the last value written, so the work can't be optimized away. */
export function fakeElement(): Drawable & { last: string } {
  const element = {
    last: '',
    style: {
      setProperty(_name: string, value: string) {
        element.last = value;
      },
    },
  };
  return element;
}

/** The `derive-<layers>` scenario: N Springs, each with `layers` Derived values from it, all read by one draw(). */
export function deriveLayers(layers: number) {
  benchScenario({
    name: `derive-${layers}`,
    setup(n) {
      const scheduler = createScheduler();
      const springs = ringingSprings(scheduler, n);
      for (const x of springs) {
        const sources = Object.fromEntries(
          Array.from({ length: layers }, (_, i) => [`d${i}`, engine.derive({ x }, ({ x }) => x.value * (i + 1) + x.velocity * 0.01)]),
        );
        engine.draw(fakeElement(), sources, (samples) => {
          let sum = 0;
          for (const name in samples) sum += samples[name].value;
          return { transform: `translateX(${sum}px)` };
        });
      }
      return { step: () => scheduler.frame(), isMoving: moving(scheduler, springs) };
    },
  });
}
