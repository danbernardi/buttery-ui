/// <reference lib="dom" />
import { afterEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { createTestScheduler, draw, setReducedMotion, spring, tilt, type SpringResult, type TestScheduler } from '../index.js';
import { draggable, type DraggableOptions } from './index.js';

const cleanups: (() => void)[] = [];

afterEach(async () => {
  // Let go of the real mouse, wherever a test left it.
  await commands.pointerUp().catch(() => {});
  cleanups.splice(0).forEach((cleanup) => cleanup());
});

/** Collects the errors that DOM listeners throw (the browser reports them to the window), as messages. */
function uncaught() {
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => {
    event.preventDefault();
    // Handled here: the test runner must not fail the run for it.
    event.stopImmediatePropagation();
    errors.push((event.error as Error).message);
  };
  window.addEventListener('error', onError, true);
  cleanups.push(() => window.removeEventListener('error', onError, true));
  return errors;
}

/** A 200×200 box at (100, 100) of the page. */
function surface() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:100px;top:100px;width:200px;height:200px;background:#ccc;touch-action:none';
  document.body.append(el);
  cleanups.push(() => el.remove());
  return el;
}

/** Makes `el` draggable on a fresh test scheduler, with Springs for x and y at `at`. */
function setup(options: Omit<DraggableOptions, 'scheduler' | 'x' | 'y'> = {}, at = { x: 0, y: 0 }) {
  const el = surface();
  const scheduler = createTestScheduler();
  const x = spring(at.x, 'smooth', { scheduler });
  const y = spring(at.y, 'smooth', { scheduler });
  const d = draggable(el, { x, y, scheduler, ...options });
  cleanups.push(d.dispose);
  return { el, scheduler, x, y, d };
}

/** Takes the pointer's capture away from `el` whenever it gets it, so a release outside it is lost. */
const loseCapture = (el: HTMLElement) =>
  el.addEventListener('gotpointercapture', (e) => el.releasePointerCapture(e.pointerId));

/**
 * Drives the real mouse: down at the first point, through every other point one frame
 * (16 ms of virtual time) apart, then up.
 */
async function drag(scheduler: TestScheduler, points: [number, number][], { release = true } = {}) {
  const [[x0, y0], ...rest] = points;
  await commands.pointerMove(x0, y0);
  await commands.pointerDown();
  for (const [x, y] of rest) {
    scheduler.advance(16);
    await commands.pointerMove(x, y);
  }
  if (release) await commands.pointerUp();
}

describe('draggable', () => {
  it('leaves an Effect on the dragged Spring neutral, and drives one on a Spring that chases it', async () => {
    const { el, scheduler, x } = setup({ snapPoints: { x: [0, 300] } });
    const own = tilt(x);
    const chase = spring(0, 'snappy', { scheduler });
    x.on('change', ({ value }) => chase.setTarget(value));
    const lean = tilt(chase);
    cleanups.push(
      draw(el, { x, lean }, ({ x, lean }) => ({ transform: `translateX(${x.value}px) rotate(${lean.value}deg)` })),
    );

    await drag(
      scheduler,
      [
        [150, 150],
        [170, 150],
        [190, 150],
        [210, 150],
      ],
      { release: false },
    );
    scheduler.frame();
    expect(own.value).toBe(0);
    expect(lean.value).toBeGreaterThan(1);
    // The browser rounds the angle it reads back.
    expect(el.style.transform).toContain(`translateX(60px) rotate(${lean.value.toFixed(2)}`);

    // Held still, it settles flat under the pointer.
    scheduler.advance(2000);
    expect(el.style.transform).toBe('translateX(60px) rotate(0deg)');

    // So it does once it comes to Rest after the Release.
    await commands.pointerUp();
    scheduler.advance(3000);
    expect(chase.value).toBe(x.target);
    expect(el.style.transform).toBe(`translateX(${x.target}px) rotate(0deg)`);
    expect(scheduler.pendingFrames).toBe(0);
  });

  describe('follow', () => {
    it('moves the Springs with the pointer, from where they were', async () => {
      const { scheduler, x, y } = setup({}, { x: 40, y: 10 });
      await drag(
        scheduler,
        [
          [150, 150],
          [170, 160],
          [210, 130],
        ],
        { release: false },
      );
      expect(x.value).toBe(100);
      expect(y.value).toBe(-10);
      expect(x.velocity).toBe(0);
    });

    it('follows only the axes it has Springs for', async () => {
      const el = surface();
      const scheduler = createTestScheduler();
      const x = spring(0, 'smooth', { scheduler });
      cleanups.push(draggable(el, { x, scheduler }).dispose);
      await drag(
        scheduler,
        [
          [150, 150],
          [180, 160],
        ],
        { release: false },
      );
      expect(x.value).toBe(30);
    });

    it('follows along y alone', async () => {
      const el = surface();
      const scheduler = createTestScheduler();
      const y = spring(0, 'smooth', { scheduler });
      cleanups.push(draggable(el, { y, scheduler }).dispose);
      await drag(
        scheduler,
        [
          [150, 150],
          [160, 180],
        ],
        { release: false },
      );
      expect(y.value).toBe(30);
    });
  });

  describe('Rubber band', () => {
    const bounds = { x: { min: 0, max: 100 } };

    it('resists a drag past the bounds', async () => {
      const { scheduler, x } = setup({ bounds, rubberBand: 200 }, { x: 80, y: 0 });
      await drag(
        scheduler,
        [
          [150, 150],
          [170, 150], // to 100: the bound
          [270, 150], // to 200: 100 past it
        ],
        { release: false },
      );
      // 100 past with a range of 200: x = 100 · 0.55 / 200 = 0.275, and x / (x + 1) · 200 ≈ 43.137.
      expect(x.value).toBeCloseTo(143.137, 3);
    });

    it('clamps to the bounds instead when turned off', async () => {
      const { scheduler, x } = setup({ bounds, rubberBand: false }, { x: 80, y: 0 });
      await drag(
        scheduler,
        [
          [150, 150],
          [270, 150],
          [30, 150],
        ],
        { release: false },
      );
      expect(x.value).toBe(0);
    });

    it('picks up a Spring caught past a bound where it is, with no jump', async () => {
      const { scheduler, x } = setup({ bounds, rubberBand: 200 }, { x: 140, y: 0 });
      await drag(
        scheduler,
        [
          [150, 150],
          [160, 150],
        ],
        { release: false },
      );
      // Drawn 40 past the bound, it was dragged 0.25 · 200 / 0.55 ≈ 90.909 past it. 10 px more
      // is 100.909: x = 100.909 · 0.55 / 200 ≈ 0.2775, drawn x / (x + 1) · 200 ≈ 43.444 past.
      expect(x.value).toBeCloseTo(143.444, 3);
    });
  });

  describe('picking up an element past a bound', () => {
    const bounds = { x: { min: 0, max: 100 } };

    it('picks up a Spring past the lower bound where it is, with no jump', async () => {
      const { scheduler, x } = setup({ bounds, rubberBand: 200 }, { x: -40, y: 0 });
      await drag(
        scheduler,
        [
          [150, 150],
          [160, 150],
        ],
        { release: false },
      );
      // Drawn 40 short of the bound, it was dragged ≈ 90.909 short of it; 10 px back is ≈ 80.909:
      // x = 80.909 · 0.55 / 200 ≈ 0.2225, drawn x / (x + 1) · 200 ≈ 36.401 short.
      expect(x.value).toBeCloseTo(-36.401, 3);
    });

    it('is continuous: a small drag moves it a little, and never further than the pointer', async () => {
      for (const at of [100.5, 120, 180, -0.5, -20, -80]) {
        const { scheduler, x } = setup({ bounds, rubberBand: 200, threshold: 1 }, { x: at, y: 0 });
        await drag(scheduler, [
          [150, 150],
          [152, 150],
        ]);
        const moved = x.value - at;
        expect(moved).toBeGreaterThan(0);
        expect(moved).toBeLessThanOrEqual(2);
        cleanups.splice(0).forEach((cleanup) => cleanup());
      }
    });

    it('picks up a Spring that overshot range past a bound from just short of range past it', async () => {
      const { scheduler, x } = setup({ bounds, rubberBand: 200 }, { x: 600, y: 0 });
      await drag(
        scheduler,
        [
          [150, 150],
          [160, 150],
        ],
        { release: false },
      );
      // Counted as drawn 0.99 · 200 = 198 past the bound, then dragged 10 px further.
      expect(x.value).toBeCloseTo(298.0005, 3);
    });
  });

  describe('Release with Snap points', () => {
    const snapPoints = { x: [0, 200, 400] };
    // 10 px every 16 ms of virtual time: 625 px/s, ending 40 px from the press.
    const flick: [number, number][] = [
      [150, 150],
      [160, 150],
      [170, 150],
      [180, 150],
      [190, 150],
    ];

    it('springs to the Snap point nearest the Projection, handing it the pointer velocity', async () => {
      const { scheduler, x } = setup({ snapPoints });
      const targets: number[] = [];
      x.on('start', () => targets.push(x.target));
      await drag(scheduler, flick);
      // From 40 at 625 px/s, `slippery` projects 625 ÷ (−1000 · ln 0.998) ≈ 312 px further: 352.
      expect(targets).toEqual([400]);
      // Velocity handoff: it carries on at the pointer's speed, not from rest.
      expect(x.value).toBe(40);
      expect(x.velocity).toBe(625);
      scheduler.advance(16);
      expect(x.value).toBeGreaterThan(40);
    });

    it('advances one step for a flick that would land back where it started', async () => {
      const { scheduler, x } = setup({ snapPoints, deceleration: 'sticky' });
      await drag(scheduler, flick);
      // `sticky` projects only ≈ 30.9 px further, to ≈ 71, nearest 0; but 625 px/s is a flick.
      expect(x.target).toBe(200);
    });

    it('stays put for a slower Release than the flick velocity', async () => {
      const { scheduler, x } = setup({ snapPoints, deceleration: 'sticky', flickVelocity: 700 });
      await drag(scheduler, flick);
      expect(x.target).toBe(0);
    });

    it('settles on the nearest Snap point when held still before letting go', async () => {
      const { scheduler, x } = setup({ snapPoints });
      await drag(scheduler, [...flick, [270, 150]], { release: false });
      scheduler.advance(100);
      await commands.pointerUp();
      expect(x.target).toBe(200);
      expect(x.velocity).toBe(0);
      scheduler.advance(5000);
      expect(x.value).toBe(200);
    });

    it('Rubber bands past the outermost Snap points when given no bounds', async () => {
      const { scheduler, x } = setup({ snapPoints, rubberBand: 200 }, { x: 400, y: 0 });
      await drag(
        scheduler,
        [
          [150, 150],
          [250, 150],
        ],
        { release: false },
      );
      expect(x.value).toBeCloseTo(443.137, 3);
    });

    it('picks each axis its own Snap point', async () => {
      const { scheduler, x, y } = setup({ snapPoints: { x: [0, 300], y: [0, 300] } });
      await drag(scheduler, [
        [150, 150],
        [160, 170],
        [180, 190],
        [200, 210],
        [200, 330],
      ], { release: false });
      scheduler.advance(100);
      await commands.pointerUp();
      // Released still at (50, 180): x is nearest 0, y nearest 300.
      expect({ x: x.target, y: y.target }).toEqual({ x: 0, y: 300 });
    });
  });

  describe('Release with no Snap points', () => {
    const flick: [number, number][] = [
      [150, 150],
      [160, 150],
      [170, 150],
      [180, 150],
      [190, 150],
    ];

    it('Coasts on the pointer velocity, to Rest at its Projection', async () => {
      const { scheduler, x } = setup({ bounds: { x: { min: 0, max: 1000 } } });
      const rests: number[] = [];
      x.on('rest', () => rests.push(x.value));
      await drag(scheduler, flick);
      expect(x.velocity).toBe(625);
      // From 40, `slippery` glides 625 ÷ (−1000 · ln 0.998) ≈ 312.187 px further.
      expect(x.target).toBeCloseTo(352.187, 3);
      scheduler.advance(10_000);
      expect(rests).toHaveLength(1);
      expect(rests[0]).toBeCloseTo(352.187, 3);
    });

    it('springs back to a bound the Coast crosses', async () => {
      const { scheduler, x } = setup({ bounds: { x: { min: 0, max: 100 } } });
      let furthest = 0;
      x.on('change', ({ value }) => (furthest = Math.max(furthest, value)));
      await drag(scheduler, flick);
      scheduler.advance(10_000);
      expect(furthest).toBeGreaterThan(100); // it carried on past the bound, then came back
      expect(x.value).toBe(100);
    });

    it('springs back to the bound when let go past it', async () => {
      const { scheduler, x } = setup({ bounds: { x: { min: 0, max: 100 } } }, { x: 80, y: 0 });
      await drag(scheduler, [...flick, [270, 150]], { release: false });
      scheduler.advance(100);
      await commands.pointerUp();
      expect(x.target).toBe(100);
      scheduler.advance(10_000);
      expect(x.value).toBe(100);
    });

    it('Coasts a shorter way in Reduced motion', async () => {
      setReducedMotion(true);
      cleanups.push(() => setReducedMotion('system'));
      const { scheduler, x } = setup();
      await drag(scheduler, flick);
      // `sticky`: 625 ÷ (−1000 · ln 0.98) ≈ 30.936 px further.
      expect(x.target).toBeCloseTo(70.936, 3);
    });

    it('Coasts on its own deceleration', async () => {
      const { scheduler, x } = setup({ deceleration: 'firm' });
      await drag(scheduler, flick);
      // `firm`: 625 ÷ (−1000 · ln 0.99) ≈ 62.187 px further.
      expect(x.target).toBeCloseTo(102.187, 3);
    });
  });

  describe('cancel', () => {
    it('settles where a still Release would when the browser takes the pointer over', async () => {
      const { el, scheduler, x } = setup({ snapPoints: { x: [0, 200, 400] } });
      let pointerId = -1;
      el.addEventListener('pointerdown', (e) => (pointerId = e.pointerId));
      await drag(
        scheduler,
        [
          [150, 150],
          [200, 150],
          [270, 150],
        ],
        { release: false },
      );
      el.dispatchEvent(new PointerEvent('pointercancel', { pointerId, clientX: 270, clientY: 150 }));
      // At 120, at 4375 px/s: but a cancel is no throw.
      expect(x.target).toBe(200);
      expect(x.velocity).toBe(0);
    });

    it('settles a caught element when the gesture is given up along the other axis', async () => {
      const el = surface();
      const scheduler = createTestScheduler();
      const x = spring(0, 'smooth', { scheduler });
      cleanups.push(draggable(el, { x, snapPoints: { x: [0, 200, 400] }, scheduler }).dispose);
      x.setTarget(400);
      scheduler.advance(80);
      await drag(scheduler, [
        [150, 150],
        [160, 190], // mostly down, so the x gesture is given up
      ]);
      expect(x.target).toBe(200);
    });

    it('settles where a still Release would when the release was lost outside the element', async () => {
      const { el, scheduler, x } = setup({ snapPoints: { x: [0, 200, 400] } });
      loseCapture(el);
      await drag(scheduler, [
        [150, 150],
        [210, 150],
        [270, 150],
        [400, 150], // outside, where the element no longer sees the pointer
      ]);
      await commands.pointerMove(200, 150);
      // At 120, where it was last dragged: it doesn't follow the pointer back, and isn't thrown.
      expect(x.value).toBe(120);
      expect(x.target).toBe(200);
      expect(x.velocity).toBe(0);
    });

    it('does not move when the press was let go outside before the threshold', async () => {
      const { scheduler, x } = setup();
      await drag(scheduler, [
        [298, 150],
        [301, 150],
      ]);
      await commands.pointerMove(200, 150);
      expect(x.value).toBe(0);
    });

    it('leaves a resting element where it is when given up before it moved', async () => {
      const el = surface();
      const scheduler = createTestScheduler();
      const x = spring(50, 'smooth', { scheduler });
      cleanups.push(draggable(el, { x, snapPoints: { x: [0, 200] }, scheduler }).dispose);
      let starts = 0;
      x.on('start', () => starts++);
      await drag(scheduler, [
        [150, 150],
        [160, 190],
      ]);
      expect(starts).toBe(0);
      expect(x.value).toBe(50);
    });
  });

  it('emits one full gesture in order: press, catch, dragStart, drag, release, then settle', async () => {
    const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200] } });
    const seen: string[] = [];
    for (const type of ['press', 'catch', 'dragStart', 'drag', 'release', 'tap', 'cancel', 'settle'] as const) {
      d.on(type, () => seen.push(type));
    }
    x.setTarget(200);
    scheduler.advance(50);
    await drag(scheduler, [
      [150, 150],
      [170, 150],
      [190, 150],
    ]);
    expect(seen).toEqual(['press', 'catch', 'dragStart', 'drag', 'drag', 'release', 'settle']);
  });

  it('emits the gesture events, after it has moved the Springs', async () => {
    const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200] } });
    const seen: string[] = [];
    d.on('drag', () => seen.push(`drag ${x.value}`));
    d.on('release', () => seen.push(`release ${x.target}`));
    await drag(scheduler, [
      [150, 150],
      [270, 150],
    ]);
    expect(seen).toEqual(['drag 120', 'release 200']);
  });

  describe('settle', () => {
    const flick: [number, number][] = [
      [150, 150],
      [160, 150],
      [170, 150],
      [180, 150],
      [190, 150],
    ];

    it('fires after release, with the promise of the move to a Snap point', async () => {
      const { scheduler, x, d } = setup({ snapPoints: { x: [0, 400] } });
      const seen: string[] = [];
      let result: Promise<SpringResult> | undefined;
      d.on('release', () => seen.push('release'));
      d.on('settle', (payload) => {
        seen.push(`settle ${x.target}`);
        result = payload.result;
      });
      await drag(scheduler, flick);
      expect(seen).toEqual(['release', 'settle 400']);
      scheduler.advance(5000);
      expect(await result).toEqual({ finished: true });
    });

    it('resolves { finished: false } when the Coast is interrupted on any axis', async () => {
      const { scheduler, x, d } = setup();
      const results: Promise<SpringResult>[] = [];
      d.on('settle', ({ result }) => results.push(result));
      await drag(scheduler, flick);
      scheduler.advance(50);
      void x.setTarget(0);
      expect(results).toHaveLength(1);
      expect(await results[0]).toEqual({ finished: false });
    });

    it('resolves { finished: true } once every axis has come to Rest', async () => {
      const { scheduler, d } = setup({ bounds: { x: { min: 0, max: 100 } } });
      let finished: boolean | undefined;
      d.on('settle', ({ result }) => void result.then((r) => (finished = r.finished)));
      await drag(scheduler, flick);
      scheduler.advance(10_000);
      await Promise.resolve();
      await Promise.resolve();
      expect(finished).toBe(true);
    });

    it('fires for a tap that caught the element, and not for one on a resting element', async () => {
      const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200, 400] } });
      const seen: string[] = [];
      d.on('tap', () => seen.push('tap'));
      d.on('settle', () => seen.push(`settle ${x.target}`));
      await drag(scheduler, [[150, 150]]);
      x.setTarget(400);
      scheduler.advance(80);
      await drag(scheduler, [[150, 150]]);
      expect(seen).toEqual(['tap', 'tap', 'settle 200']);
    });

    it('fires for a cancel after the element moved', async () => {
      const { el, scheduler, d } = setup({ snapPoints: { x: [0, 200] } });
      let pointerId = -1;
      el.addEventListener('pointerdown', (e) => (pointerId = e.pointerId));
      const seen: string[] = [];
      d.on('cancel', () => seen.push('cancel'));
      d.on('settle', () => seen.push('settle'));
      await drag(scheduler, [[150, 150], [200, 150]], { release: false });
      el.dispatchEvent(new PointerEvent('pointercancel', { pointerId, clientX: 200, clientY: 150 }));
      expect(seen).toEqual(['cancel', 'settle']);
    });
  });

  it('waits for the pointer to move the threshold before following', async () => {
    const { scheduler, x } = setup({ threshold: 30 });
    await drag(scheduler, [[150, 150], [170, 150]], { release: false });
    expect(x.value).toBe(0);
    await commands.pointerMove(190, 150);
    expect(x.value).toBe(40);
  });

  it('stops following once disposed', async () => {
    const { scheduler, x, d } = setup();
    d.dispose();
    await drag(scheduler, [
      [150, 150],
      [170, 150],
    ]);
    expect(x.value).toBe(0);
  });

  describe('catch', () => {
    it('stops moving Springs under the pointer, resolving their promises { finished: false }', async () => {
      const { scheduler, x, y } = setup();
      const moving = x.setTarget(300);
      const coasting = y.coast({ velocity: 1000 });
      scheduler.advance(100);
      const caughtAt = { x: x.value, y: y.value };
      expect(x.velocity).not.toBe(0);
      await drag(scheduler, [[150, 150]], { release: false });
      expect(await moving).toEqual({ finished: false });
      expect(await coasting).toEqual({ finished: false });
      scheduler.advance(100);
      expect({ x: x.value, y: y.value }).toEqual(caughtAt);
      expect({ x: x.velocity, y: y.velocity }).toEqual({ x: 0, y: 0 });
    });

    it('settles on the nearest Snap point when the catch is a tap', async () => {
      const { scheduler, x } = setup({ snapPoints: { x: [0, 200, 400] } });
      x.setTarget(400);
      scheduler.advance(80);
      const caughtAt = x.value;
      expect(caughtAt).toBeGreaterThan(100);
      expect(caughtAt).toBeLessThan(300);
      await drag(scheduler, [[150, 150]]);
      expect(x.target).toBe(200);
      scheduler.advance(5000);
      expect(x.value).toBe(200);
    });

    it('springs back to the bound when the catch past it is a tap', async () => {
      const { scheduler, x } = setup({ bounds: { x: { max: 100 } } }, { x: 140, y: 0 });
      x.setTarget(100);
      scheduler.advance(16);
      await drag(scheduler, [[150, 150]]);
      expect(x.target).toBe(100);
      scheduler.advance(5000);
      expect(x.value).toBe(100);
    });

    it('leaves a resting element where it is on a tap', async () => {
      const { scheduler, x } = setup({ snapPoints: { x: [0, 200] } }, { x: 50, y: 0 });
      let starts = 0;
      x.on('start', () => starts++);
      await drag(scheduler, [[150, 150]]);
      expect(starts).toBe(0);
      expect(x.value).toBe(50);
    });

    it('then follows the pointer from where it caught them', async () => {
      const { scheduler, x } = setup();
      x.setTarget(300);
      scheduler.advance(100);
      const caughtAt = x.value;
      await drag(
        scheduler,
        [
          [150, 150],
          [170, 150],
        ],
        { release: false },
      );
      expect(x.value).toBe(caughtAt + 20);
    });
  });

  describe('setters', () => {
    // 10 px every 16 ms of virtual time: 625 px/s, ending 40 px from the press.
    const flick: [number, number][] = [
      [150, 150],
      [160, 150],
      [170, 150],
      [180, 150],
      [190, 150],
    ];

    describe('setBounds', () => {
      it('changes the Rubber band from the next press', async () => {
        const { scheduler, x, d } = setup({ bounds: { x: { min: 0, max: 1000 } }, rubberBand: 200 }, { x: 80, y: 0 });
        d.setBounds({ x: { min: 0, max: 100 } });
        await drag(
          scheduler,
          [
            [150, 150],
            [270, 150], // to 200: 100 past the new bound
          ],
          { release: false },
        );
        expect(x.value).toBeCloseTo(143.137, 3);
      });

      it('changes the bounds a Release Coasts within from the next press', async () => {
        const { scheduler, x, d } = setup({ bounds: { x: { min: 0, max: 1000 } } });
        d.setBounds({ x: { min: 0, max: 100 } });
        await drag(scheduler, flick);
        scheduler.advance(10_000);
        expect(x.value).toBe(100);
      });

      it('leaves a press already in progress on the bounds it started with', async () => {
        const { scheduler, x, d } = setup({ bounds: { x: { min: 0, max: 1000 } }, rubberBand: 200 }, { x: 80, y: 0 });
        await drag(
          scheduler,
          [
            [150, 150],
            [170, 150],
          ],
          { release: false },
        );
        d.setBounds({ x: { min: 0, max: 100 } });
        scheduler.advance(16);
        await commands.pointerMove(270, 150);
        // No Rubber band: 200 is within the bounds of the press.
        expect(x.value).toBe(200);
        scheduler.advance(100);
        await commands.pointerUp();
        scheduler.advance(10_000);
        expect(x.value).toBe(200);
      });

      it('leaves a Coast in flight on the bounds it was released with', async () => {
        const { scheduler, x, d } = setup({ bounds: { x: { min: 0, max: 1000 } } });
        await drag(scheduler, flick);
        d.setBounds({ x: { min: 0, max: 100 } });
        scheduler.advance(10_000);
        expect(x.value).toBeCloseTo(352.187, 3);
      });

      it("keeps the bounds it was given when the caller's object changes later", async () => {
        const { scheduler, x, y, d } = setup({}, { x: 0, y: 0 });
        const bounds = { x: { min: 0, max: 100 }, y: { min: 0, max: 100 } };
        d.setBounds(bounds);
        bounds.x.max = 1000;
        bounds.y.min = 50;
        await drag(scheduler, flick);
        scheduler.advance(10_000);
        expect(x.value).toBe(100);
        expect(y.value).toBe(0);
      });

      it('leaves an element at Rest outside the new bounds where it is', async () => {
        const { scheduler, x, d } = setup({}, { x: 300, y: 0 });
        d.setBounds({ x: { min: 0, max: 100 } });
        scheduler.advance(1000);
        expect(x.value).toBe(300);
        expect(x.velocity).toBe(0);
      });
    });

    describe('setSnapPoints', () => {
      it('changes the Snap point a Release picks from the next press', async () => {
        const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200, 400] } });
        d.setSnapPoints({ x: [0, 300, 600] });
        await drag(scheduler, flick);
        // From 40 at 625 px/s, `slippery` projects to ≈ 352: nearest 300 now, not 400.
        expect(x.target).toBe(300);
      });

      it('changes the Snap point a Flick advances to', async () => {
        const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200, 400] }, deceleration: 'sticky' });
        d.setSnapPoints({ x: [0, 500, 1000] });
        await drag(scheduler, flick);
        // `sticky` projects to ≈ 71, nearest 0; a Flick advances one step, to 500 now.
        expect(x.target).toBe(500);
      });

      it('sets the bounds from the Snap points when given no bounds', async () => {
        const { scheduler, x, d } = setup({ rubberBand: 200 }, { x: 100, y: 0 });
        d.setSnapPoints({ x: [0, 100] });
        await drag(
          scheduler,
          [
            [150, 150],
            [250, 150], // to 200: 100 past the outermost Snap point
          ],
          { release: false },
        );
        expect(x.value).toBeCloseTo(143.137, 3);
      });

      it('Coasts again once the Snap points are taken away', async () => {
        const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200, 400] } });
        d.setSnapPoints({});
        d.setBounds({ x: { min: 0, max: 1000 } });
        await drag(scheduler, flick);
        expect(x.target).toBeCloseTo(352.187, 3);
      });

      it('leaves a press already in progress on the Snap points it started with', async () => {
        const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200, 400] } });
        await drag(scheduler, flick.slice(0, 3), { release: false });
        d.setSnapPoints({ x: [0, 300, 600] });
        for (const point of flick.slice(3)) {
          scheduler.advance(16);
          await commands.pointerMove(...point);
        }
        await commands.pointerUp();
        expect(x.target).toBe(400);
      });

      it("keeps the Snap points it was given when the caller's array changes later", async () => {
        const { scheduler, x, d } = setup();
        const points = [0, 300, 600];
        d.setSnapPoints({ x: points });
        points[1] = 400;
        await drag(scheduler, flick);
        expect(x.target).toBe(300);
      });

      it('leaves an element at Rest off the new Snap points where it is', async () => {
        const { scheduler, x, d } = setup({ snapPoints: { x: [0, 200] } }, { x: 200, y: 0 });
        d.setSnapPoints({ x: [0, 300] });
        scheduler.advance(1000);
        expect(x.value).toBe(200);
      });
    });
  });

  describe('a listener that throws', () => {
    it.each(['release', 'tap', 'cancel'] as const)('still settles after a %s listener throws', async (type) => {
      const errors = uncaught();
      const { el, scheduler, x, d } = setup({ snapPoints: { x: [0, 300] } });
      const results: Promise<SpringResult>[] = [];
      d.on(type, () => {
        throw new Error(type);
      });
      d.on('settle', ({ result }) => results.push(result));
      // Moving, so that a tap catches it.
      void x.setTarget(300);
      scheduler.advance(50);
      if (type === 'tap') await drag(scheduler, [[150, 150]]);
      else {
        await drag(
          scheduler,
          [
            [150, 150],
            [180, 150],
          ],
          { release: type === 'release' },
        );
      }
      if (type === 'cancel') el.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, pointerType: 'mouse' }));
      expect(errors).toEqual([type]);
      expect(results).toHaveLength(1);
      scheduler.advance(5000);
      await expect(results[0]).resolves.toEqual({ finished: true });
    });

    it('moves both Springs and still settles when a listener of one Spring throws', async () => {
      const errors = uncaught();
      const { scheduler, x, y, d } = setup({ snapPoints: { x: [0, 300], y: [0, 300] } });
      const results: Promise<SpringResult>[] = [];
      d.on('settle', ({ result }) => results.push(result));
      const off = x.on('change', () => {
        throw new Error('change');
      });
      x.on('start', () => {
        throw new Error('start');
      });
      await drag(
        scheduler,
        [
          [150, 150],
          [180, 170],
        ],
        { release: false },
      );
      expect([x.value, y.value]).toEqual([30, 20]);
      off();
      scheduler.advance(500);
      await commands.pointerUp();
      expect(errors).toEqual(['change', 'start']);
      expect([x.target, y.target]).toEqual([0, 0]);
      scheduler.advance(5000);
      expect(results).toHaveLength(1);
      await expect(results[0]).resolves.toEqual({ finished: true });
    });
  });
});
