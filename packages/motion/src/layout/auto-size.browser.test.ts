/// <reference lib="dom" />
import { afterEach, describe, expect, it } from 'vitest';
import { uncaught } from '../../test/browser-helpers.js';
import { createTestScheduler, draw } from '../index.js';
import { autoSize } from './index.js';

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

/** A block of content `width`×`height` px, laid out in the page. */
function content(height: number, width = 200) {
  const el = document.createElement('div');
  el.style.cssText = `width:${width}px;height:${height}px`;
  document.body.append(el);
  cleanups.push(() => el.remove());
  return el;
}

describe('autoSize', () => {
  it('starts at the content’s measured height, at Rest', () => {
    const scheduler = createTestScheduler();
    const size = autoSize(content(120), 'smooth', { scheduler });
    cleanups.push(size.dispose);
    expect(size.height.value).toBe(120);
    expect(size.height.target).toBe(120);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('throws for an invalid setting or Rest threshold', () => {
    const el = content(120);
    expect(() => autoSize(el, { duration: 0 })).toThrow('Invalid duration: 0.');
    expect(() => autoSize(el, 'smooth', { restDistance: 0 })).toThrow('Invalid restDistance: 0.');
  });

  it('springs to the content’s new height when it resizes, from where it was', async () => {
    const scheduler = createTestScheduler();
    const el = content(120);
    const size = autoSize(el, 'smooth', { scheduler });
    cleanups.push(size.dispose);
    el.style.height = '300px';
    await expect.poll(() => size.height.target).toBe(300);
    expect(size.height.value).toBe(120);
    scheduler.frame();
    expect(size.height.value).toBeGreaterThan(120);
    expect(size.height.value).toBeLessThan(150);
    scheduler.advance(2000);
    expect(size.height.value).toBe(300);
  });

  it('Retargets with no jump when the content resizes mid-flight', async () => {
    const scheduler = createTestScheduler();
    const el = content(100);
    const size = autoSize(el, 'smooth', { scheduler });
    cleanups.push(size.dispose);
    el.style.height = '300px';
    await expect.poll(() => size.height.target).toBe(300);
    scheduler.advance(100);
    const { value, velocity } = size.height;
    expect(velocity).toBeGreaterThan(0);
    const retargets: unknown[] = [];
    size.height.on('retarget', (event) => retargets.push(event));

    el.style.height = '50px';
    await expect.poll(() => size.height.target).toBe(50);
    expect(retargets).toEqual([{ previousTarget: 300, target: 50 }]);
    expect(size.height.value).toBe(value);
    expect(size.height.velocity).toBe(velocity);
    scheduler.frame();
    // Still carried upward by its momentum for a moment, not snapped down.
    expect(size.height.value).toBeGreaterThan(value);
    scheduler.advance(3000);
    expect(size.height.value).toBe(50);
  });

  it('follows the width too when asked', async () => {
    const scheduler = createTestScheduler();
    const el = content(100, 150);
    el.style.display = 'inline-block';
    const size = autoSize(el, 'smooth', { axis: 'both', scheduler });
    cleanups.push(size.dispose);
    expect([size.width.value, size.height.value]).toEqual([150, 100]);
    el.style.width = '250px';
    await expect.poll(() => size.width.target).toBe(250);
    expect(size.height.target).toBe(100);
    scheduler.advance(2000);
    expect([size.width.value, size.height.value]).toEqual([250, 100]);
  });

  it('follows the width only, when asked', async () => {
    const scheduler = createTestScheduler();
    const el = content(100, 150);
    const size = autoSize(el, 'smooth', { axis: 'width', scheduler });
    cleanups.push(size.dispose);
    expect(size).not.toHaveProperty('height');
    el.style.width = '250px';
    await expect.poll(() => size.width.target).toBe(250);
  });

  describe('collapse and expand', () => {
    it('collapses to zero and expands back to the content’s height', async () => {
      const scheduler = createTestScheduler();
      const size = autoSize(content(120), 'smooth', { scheduler });
      cleanups.push(size.dispose);
      expect(size.expanded).toBe(true);

      const collapsed = size.collapse();
      expect(size.expanded).toBe(false);
      expect(size.height.target).toBe(0);
      scheduler.advance(2000);
      expect(size.height.value).toBe(0);
      await expect(collapsed).resolves.toEqual({ finished: true });

      const expanded = size.expand();
      expect(size.expanded).toBe(true);
      scheduler.advance(2000);
      expect(size.height.value).toBe(120);
      await expect(expanded).resolves.toEqual({ finished: true });
    });

    it('never draws below 0 or sticks in a bouncy collapse, drawn with Math.max(0, height)', () => {
      const scheduler = createTestScheduler();
      const panel = content(200);
      const size = autoSize(content(200), 'bouncy', { scheduler });
      cleanups.push(size.dispose);
      cleanups.push(
        draw(panel, { height: size.height }, ({ height }) => ({ height: `${Math.max(0, height.value)}px` })),
      );
      void size.collapse();
      let lowest = 0;
      while (scheduler.pendingFrames > 0) {
        scheduler.frame();
        lowest = Math.min(lowest, size.height.value);
        // What the browser lays out is what was drawn: no write was ignored.
        expect(panel.getBoundingClientRect().height).toBeCloseTo(Math.max(0, size.height.value), 1);
      }
      expect(lowest).toBeLessThan(-10);
      expect(panel.style.height).toBe('0px');
    });

    it('can start collapsed, at Rest at zero', () => {
      const scheduler = createTestScheduler();
      const size = autoSize(content(120), 'smooth', { expanded: false, scheduler });
      cleanups.push(size.dispose);
      expect(size.expanded).toBe(false);
      expect(size.height.value).toBe(0);
      expect(scheduler.pendingFrames).toBe(0);
    });

    it('reverses mid-flight with no jump when interrupted', async () => {
      const scheduler = createTestScheduler();
      const size = autoSize(content(200), 'smooth', { scheduler });
      cleanups.push(size.dispose);
      const collapsed = size.collapse();
      scheduler.advance(100);
      const { value, velocity } = size.height;
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(200);

      size.expand();
      await expect(collapsed).resolves.toEqual({ finished: false });
      expect(size.height.value).toBe(value);
      expect(size.height.velocity).toBe(velocity);
      expect(size.height.target).toBe(200);
      scheduler.advance(3000);
      expect(size.height.value).toBe(200);
    });

    it('stays collapsed while the content resizes, and expands to its new size', async () => {
      const scheduler = createTestScheduler();
      const el = content(120);
      const size = autoSize(el, 'smooth', { expanded: false, scheduler });
      cleanups.push(size.dispose);
      el.style.height = '180px';
      await layoutSettled();
      expect(size.height.target).toBe(0);
      expect(scheduler.pendingFrames).toBe(0);
      size.expand();
      expect(size.height.target).toBe(180);
    });

    it('collapses and expands both sizes when it follows both', () => {
      const scheduler = createTestScheduler();
      const el = content(100, 150);
      el.style.display = 'inline-block';
      const size = autoSize(el, 'smooth', { axis: 'both', scheduler });
      cleanups.push(size.dispose);
      size.collapse();
      scheduler.advance(2000);
      expect([size.width.value, size.height.value]).toEqual([0, 0]);
      size.expand();
      scheduler.advance(2000);
      expect([size.width.value, size.height.value]).toEqual([150, 100]);
    });
  });

  it('moves both sizes even if a listener of one throws', async () => {
    const scheduler = createTestScheduler();
    const el = content(100, 150);
    el.style.display = 'inline-block';
    const size = autoSize(el, 'smooth', { axis: 'both', scheduler });
    cleanups.push(size.dispose);
    const broken = () => {
      throw new Error('broken');
    };
    const offs = [size.height.on('start', broken), size.height.on('retarget', broken)];
    expect(() => size.collapse()).toThrow('broken');
    expect([size.height.target, size.width.target]).toEqual([0, 0]);
    expect(() => size.expand()).toThrow('broken');
    expect([size.height.target, size.width.target]).toEqual([100, 150]);
    await layoutSettled();

    const errors = uncaught(cleanups);
    el.style.cssText += ';height:300px;width:250px';
    await expect.poll(() => size.height.target).toBe(300);
    expect(size.width.target).toBe(250);
    expect(errors).toEqual(['broken']);
    offs.forEach((off) => off());
    scheduler.advance(3000);
    expect([size.height.value, size.width.value]).toEqual([300, 250]);
  });

  it('moves with the given setting', async () => {
    const run = async (setting: 'snappy' | 'gentle') => {
      const scheduler = createTestScheduler();
      const el = content(100);
      const size = autoSize(el, setting, { scheduler });
      cleanups.push(size.dispose);
      el.style.height = '300px';
      await expect.poll(() => size.height.target).toBe(300);
      scheduler.advance(150);
      return size.height.value;
    };
    expect(await run('snappy')).toBeGreaterThan(await run('gentle'));
  });

  it('defaults to following the height, expanded, moving smoothly', () => {
    const size = autoSize(content(120));
    cleanups.push(size.dispose);
    expect(size.height.value).toBe(120);
    expect(size.expanded).toBe(true);
  });

  it('stops observing the content on dispose', async () => {
    const scheduler = createTestScheduler();
    const el = content(100);
    const size = autoSize(el, 'smooth', { scheduler });
    size.dispose();
    el.style.height = '300px';
    await layoutSettled();
    expect(size.height.target).toBe(100);
    expect(scheduler.pendingFrames).toBe(0);
  });
});

/** Waits until the browser has laid out the page and delivered resize observations. */
const layoutSettled = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
