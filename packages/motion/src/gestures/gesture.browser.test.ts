/// <reference lib="dom" />
import { afterEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { createTestScheduler, setReducedMotion, spring, type TestScheduler } from '../index.js';
import { gesture, type GestureEvents, type GestureOptions } from './index.js';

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

/** A 200×200 box at (100, 100) of the page, with a button in its top-left corner. */
function surface() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:100px;top:100px;width:200px;height:200px;background:#ccc;touch-action:none';
  const button = document.createElement('button');
  button.textContent = 'Inner';
  button.style.cssText = 'position:absolute;left:0;top:0;width:100px;height:100px';
  el.append(button);
  document.body.append(el);
  cleanups.push(() => el.remove());
  return { el, button };
}

/** Starts a gesture on `el` on a test scheduler, recording every event in order. */
function record(el: HTMLElement, options: Omit<GestureOptions, 'scheduler'> = {}) {
  const scheduler = createTestScheduler();
  const g = gesture(el, { ...options, scheduler });
  cleanups.push(g.dispose);
  const log: { type: keyof GestureEvents; payload: unknown }[] = [];
  for (const type of ['press', 'catch', 'dragStart', 'drag', 'release', 'tap', 'cancel'] as const) {
    g.on(type, (payload) => log.push({ type, payload }));
  }
  return {
    g,
    scheduler,
    /** The type of every event so far, in order. */
    types: () => log.map((entry) => entry.type),
    /** The payload of every `type` event so far, in order. */
    payloads: <E extends keyof GestureEvents>(type: E) =>
      log.filter((entry) => entry.type === type).map((entry) => entry.payload as GestureEvents[E]),
  };
}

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

describe('gesture', () => {
  it('lets a tap below the threshold reach a button inside, as a press and a tap', async () => {
    const { el, button } = surface();
    const { scheduler, types, payloads } = record(el, { threshold: 5 });
    let clicks = 0;
    button.addEventListener('click', () => clicks++);

    await drag(scheduler, [
      [150, 150],
      [152, 151],
    ]);

    expect(clicks).toBe(1);
    expect(types()).toEqual(['press', 'tap']);
    expect(payloads('tap')).toEqual([{ clientX: 152, clientY: 151, offset: { x: 2, y: 1 } }]);
  });

  it('turns movement past the threshold into a drag, and swallows the click that ends it', async () => {
    const { el, button } = surface();
    const { scheduler, types, payloads } = record(el, { axis: 'x', threshold: 5 });
    let clicks = 0;
    button.addEventListener('click', () => clicks++);

    await drag(scheduler, [
      [150, 150],
      [160, 150],
      [180, 150],
    ]);

    expect(clicks).toBe(0);
    expect(types()).toEqual(['press', 'dragStart', 'drag', 'drag', 'release']);
    expect(payloads('drag').map((drag) => drag.offset)).toEqual([
      { x: 10, y: 0 },
      { x: 30, y: 0 },
    ]);
  });

  it('drags along y, reporting vertical movement only', async () => {
    const { el } = surface();
    const { scheduler, types, payloads } = record(el, { axis: 'y' });

    await drag(scheduler, [
      [150, 150],
      [151, 170],
      [153, 200],
    ]);

    expect(types()).toEqual(['press', 'dragStart', 'drag', 'drag', 'release']);
    expect(payloads('drag').map((drag) => drag.offset)).toEqual([
      { x: 0, y: 20 },
      { x: 0, y: 50 },
    ]);
  });

  it('drags along both axes, starting once the pointer has moved the threshold in any direction', async () => {
    const { el } = surface();
    const { scheduler, types, payloads } = record(el, { axis: 'both', threshold: 10 });

    await drag(scheduler, [
      [150, 150],
      [156, 156], // 8.5 px away: still a press
      [158, 158], // 11.3 px away: a drag
      [190, 120],
    ]);

    expect(types()).toEqual(['press', 'dragStart', 'drag', 'drag', 'release']);
    expect(payloads('dragStart')).toEqual([{ clientX: 158, clientY: 158, offset: { x: 8, y: 8 } }]);
    expect(payloads('drag').map((drag) => drag.offset)).toEqual([
      { x: 8, y: 8 },
      { x: 40, y: -30 },
    ]);
    expect(payloads('release')[0]).toMatchObject({ clientX: 190, clientY: 120, offset: { x: 40, y: -30 } });
  });

  it('keeps following a drag outside the element, by capturing the pointer once the drag begins', async () => {
    const { el } = surface();
    const { scheduler, payloads } = record(el, { axis: 'x' });

    await drag(scheduler, [
      [250, 150],
      [270, 150],
      [400, 150], // past the element's right edge, at 300
    ]);

    expect(payloads('drag').map((drag) => drag.offset.x)).toEqual([20, 150]);
    expect(payloads('release')[0].offset.x).toBe(150);
  });

  it('fires catch right after press when the press lands on a moving Spring', async () => {
    const { el } = surface();
    const time = createTestScheduler();
    const x = spring(0, 'smooth', { scheduler: time });
    x.setTarget(100);
    time.advance(50); // mid-flight
    const { scheduler, types } = record(el, { axis: 'x', springs: [x] });

    await drag(scheduler, [
      [150, 150],
      [170, 150],
    ]);

    expect(types()).toEqual(['press', 'catch', 'dragStart', 'drag', 'release']);
  });

  it('does not fire catch when every Spring is at Rest', async () => {
    const { el } = surface();
    const scheduler = createTestScheduler();
    const x = spring(0, 'smooth', { scheduler });
    const y = spring(0, 'smooth', { scheduler });
    x.setTarget(100);
    scheduler.advance(5000); // long enough to come to Rest
    const { types } = record(el, { springs: [x, y] });

    await drag(scheduler, [
      [150, 150],
      [151, 150],
    ]);

    expect(types()).toEqual(['press', 'tap']);
  });

  describe('release', () => {
    // 10 px every 16 ms of virtual time: 625 px/s.
    const flick: [number, number][] = [
      [150, 150],
      [160, 150],
      [170, 150],
      [180, 150],
      [190, 150],
    ];

    it('reports the velocity of the last few frames, and the Projection of a Coast at that velocity', async () => {
      const { el } = surface();
      const { scheduler, payloads } = record(el, { axis: 'x' });

      await drag(scheduler, flick);

      const [release] = payloads('release');
      expect(release.velocity).toEqual({ x: 625, y: 0 });
      // `slippery` keeps 0.998 of its velocity per ms: 625 px/s ÷ (−1000 · ln 0.998) ≈ 312.187 px further.
      expect(release.projection.x).toBeCloseTo(40 + 312.1874, 3);
      expect(release.projection.y).toBe(0);
    });

    it('reports the velocity of both axes along both', async () => {
      const { el } = surface();
      const { scheduler, payloads } = record(el);

      await drag(scheduler, [
        [150, 150],
        [160, 145],
        [170, 140],
      ]);

      expect(payloads('release')[0].velocity).toEqual({ x: 625, y: -312.5 });
    });

    it('reports zero velocity, and the offset as Projection, when the pointer is held still before letting go', async () => {
      const { el } = surface();
      const { scheduler, payloads } = record(el, { axis: 'x' });

      await drag(scheduler, flick, { release: false });
      scheduler.advance(100);
      await commands.pointerUp();

      const [release] = payloads('release');
      expect(release.velocity).toEqual({ x: 0, y: 0 });
      expect(release.projection).toEqual({ x: 40, y: 0 });
    });

    it('counts only the latest movement, so a late change of direction wins', async () => {
      const { el } = surface();
      const { scheduler, payloads } = record(el, { axis: 'x' });

      const back: [number, number][] = [180, 170, 160, 150, 140].map((x) => [x, 150]);
      await drag(scheduler, [...flick, ...back]);

      // Out to 190 at 625 px/s, then back the same way: only the way back counts.
      expect(payloads('release')[0].velocity.x).toBeCloseTo(-625, 6);
    });

    it('projects a shorter way on a less slippery surface', async () => {
      const { el } = surface();
      const firm = record(el, { axis: 'x', deceleration: 'firm' });
      await drag(firm.scheduler, flick);
      firm.g.dispose();
      const rate = record(el, { axis: 'x', deceleration: 0.98 });
      await drag(rate.scheduler, flick);

      // `firm` (0.99): 625 ÷ (−1000 · ln 0.99) ≈ 62.187 px further; 0.98: 625 ÷ (−1000 · ln 0.98) ≈ 30.936.
      expect(firm.payloads('release')[0].projection.x).toBeCloseTo(40 + 62.187, 3);
      expect(rate.payloads('release')[0].projection.x).toBeCloseTo(40 + 30.9364, 3);
    });

    it('projects with the sticky surface in Reduced motion', async () => {
      setReducedMotion(true);
      cleanups.push(() => setReducedMotion('system'));
      const { el } = surface();
      const { scheduler, payloads } = record(el, { axis: 'x' });

      await drag(scheduler, flick);

      expect(payloads('release')[0].projection.x).toBeCloseTo(40 + 30.9364, 3);
    });
  });

  describe('cancel', () => {
    it('gives up a press that moves mostly along the other axis, leaving its click to the content', async () => {
      const { el, button } = surface();
      const { scheduler, types, payloads } = record(el, { axis: 'x' });
      let clicks = 0;
      button.addEventListener('click', () => clicks++);

      await drag(scheduler, [
        [150, 150],
        [156, 165],
        [250, 260],
      ]);

      expect(types()).toEqual(['press', 'cancel']);
      expect(payloads('cancel')).toEqual([{ clientX: 156, clientY: 165, offset: { x: 6, y: 0 } }]);
      expect(clicks).toBe(0); // it went up outside the button
    });

    it('gives up a vertical gesture that moves mostly sideways', async () => {
      const { el } = surface();
      const { scheduler, types } = record(el, { axis: 'y' });

      await drag(scheduler, [
        [150, 150],
        [170, 156],
      ]);

      expect(types()).toEqual(['press', 'cancel']);
    });

    it('reports cancel when the browser takes the pointer over mid-drag', async () => {
      const { el } = surface();
      const { scheduler, types, payloads } = record(el, { axis: 'x' });
      let pointerId = -1;
      el.addEventListener('pointerdown', (e) => (pointerId = e.pointerId));

      await drag(scheduler, [
        [150, 150],
        [170, 150],
      ], { release: false });
      el.dispatchEvent(new PointerEvent('pointercancel', { pointerId, clientX: 170, clientY: 150 }));
      await commands.pointerUp();

      expect(types()).toEqual(['press', 'dragStart', 'drag', 'cancel']);
      expect(payloads('cancel')).toEqual([{ clientX: 170, clientY: 150, offset: { x: 20, y: 0 } }]);
    });
  });

  it('ignores buttons other than the main one, and other pointers during a gesture', async () => {
    const { el } = surface();
    const { scheduler, types } = record(el);

    await commands.pointerMove(150, 150);
    await commands.pointerDown('right');
    await commands.pointerUp('right');
    expect(types()).toEqual([]);

    await commands.pointerDown();
    const other = { pointerId: 99, pointerType: 'touch', clientX: 200, clientY: 200 };
    el.dispatchEvent(new PointerEvent('pointerdown', other));
    el.dispatchEvent(new PointerEvent('pointermove', { ...other, clientX: 250 }));
    el.dispatchEvent(new PointerEvent('pointercancel', other));
    el.dispatchEvent(new PointerEvent('pointerup', other));
    scheduler.advance(16);
    await commands.pointerUp();

    expect(types()).toEqual(['press', 'tap']);
  });

  it('still drags when the pointer is gone before it can be captured', async () => {
    const { el } = surface();
    const { types } = record(el);
    const ghost = { pointerId: 42, pointerType: 'touch', clientX: 150, clientY: 150 };

    el.dispatchEvent(new PointerEvent('pointerdown', ghost));
    el.dispatchEvent(new PointerEvent('pointermove', { ...ghost, clientX: 170 }));
    el.dispatchEvent(new PointerEvent('pointerup', { ...ghost, clientX: 170 }));

    expect(types()).toEqual(['press', 'dragStart', 'drag', 'release']);
  });

  it('prevents native dragging of images and links inside', () => {
    const { el } = surface();
    record(el);
    const link = document.createElement('a');
    link.href = '#';
    el.append(link);

    const dragStart = new DragEvent('dragstart', { bubbles: true, cancelable: true });
    link.dispatchEvent(dragStart);

    expect(dragStart.defaultPrevented).toBe(true);
  });

  it('cancels a drag whose release never reached the element at the next press, and lets that tap click', async () => {
    const { el, button } = surface();
    const { scheduler, types } = record(el, { axis: 'x' });
    let clicks = 0;
    button.addEventListener('click', () => clicks++);
    // Leaves the element and lets go in one move, before the capture takes hold: Chromium
    // sends the pointerup and its click elsewhere.
    await drag(scheduler, [
      [250, 150],
      [400, 150],
    ]);
    await drag(scheduler, [[150, 150]]);

    expect(types()).toEqual(['press', 'dragStart', 'drag', 'cancel', 'press', 'tap']);
    expect(clicks).toBe(1);
  });

  it('stops listening once disposed', async () => {
    const { el } = surface();
    const { g, scheduler, types } = record(el);
    g.dispose();
    g.dispose();

    await drag(scheduler, [
      [150, 150],
      [170, 150],
    ]);

    expect(types()).toEqual([]);
  });

  it('still fires the events after one whose listener throws, and reports the error', async () => {
    const errors = uncaught();
    const { el } = surface();
    const moving = { value: 0, velocity: 100, target: 1 };
    const { g, scheduler, types } = record(el, { springs: [moving] });
    for (const type of ['press', 'dragStart'] as const) {
      g.on(type, () => {
        throw new Error(type);
      });
    }
    await drag(scheduler, [
      [150, 150],
      [180, 150],
    ]);
    expect(types()).toEqual(['press', 'catch', 'dragStart', 'drag', 'release']);
    expect(errors).toEqual(['press', 'dragStart']);
  });
});
