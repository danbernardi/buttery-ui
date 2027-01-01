/// <reference lib="dom" />
import { afterEach, describe, expect, it } from 'vitest';
import { createTestScheduler } from '../index.js';
import { layout, type LayoutOptions } from './index.js';

const cleanups: (() => void)[] = [];

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});

/** A 100×50 box at (100, 100) of the page, absolutely placed so a test can move it. */
function box() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:100px;top:100px;width:100px;height:50px;background:#ccc';
  document.body.append(el);
  cleanups.push(() => el.remove());
  return el;
}

/** Animates `el`'s layout on a fresh test scheduler. */
function setup(el: HTMLElement, options: Omit<LayoutOptions, 'scheduler'> = {}) {
  const scheduler = createTestScheduler();
  const l = layout(el, 'smooth', { scheduler, ...options });
  cleanups.push(l.dispose);
  return { scheduler, l };
}

/** Where `el` is on screen, transform included. */
function seen(el: HTMLElement) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { left, top, width, height };
}

describe('layout', () => {
  it('springs from where the element was to where it now is', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    el.style.top = '200px';
    void l.play();
    expect(seen(el)).toEqual({ left: 100, top: 100, width: 100, height: 50 });
    scheduler.advance(100);
    const mid = seen(el);
    expect(mid.left).toBeGreaterThan(100);
    expect(mid.left).toBeLessThan(300);
    expect(mid.top).toBeGreaterThan(100);
    expect(mid.top).toBeLessThan(200);
    scheduler.advance(3000);
    expect(seen(el)).toEqual({ left: 300, top: 200, width: 100, height: 50 });
    expect(el.style.transform).toBe('');
  });

  it('throws for an invalid setting or Rest threshold, leaving the element alone', () => {
    const el = box();
    el.style.transform = 'rotate(5deg)';
    expect(() => layout(el, { duration: 0.3, bounce: 1 })).toThrow('Invalid bounce: 1.');
    expect(() => layout(el, 'smooth', { restSpeed: 0 })).toThrow('Invalid restSpeed: 0.');
    expect(el.style.transform).toBe('rotate(5deg)');
  });

  it('moves every Spring of the Layout delta, and draws it, even if a listener of one throws', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    const off = l.delta.springs.x.on('change', () => {
      throw new Error('broken');
    });
    l.snapshot();
    el.style.left = '300px';
    el.style.top = '200px';
    expect(() => l.play()).toThrow('broken');
    expect(seen(el)).toEqual({ left: 100, top: 100, width: 100, height: 50 });
    off();
    scheduler.advance(3000);
    expect(seen(el)).toEqual({ left: 300, top: 200, width: 100, height: 50 });
  });

  it('stops and gives the element its own transform back even if a listener throws on dispose', () => {
    const el = box();
    const { l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    el.style.top = '200px';
    void l.play();
    l.delta.springs.x.on('rest', () => {
      throw new Error('broken');
    });
    expect(() => l.dispose()).toThrow('broken');
    expect(l.delta.value).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(el.style.transform).toBe('');
    // Nothing draws it any more.
    l.delta.springs.y.jump(50);
    expect(el.style.transform).toBe('');
  });

  it('starts from where the element was, however long after it last moved', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    void l.play();
    scheduler.advance(3000);
    scheduler.advance(5000);
    l.snapshot();
    el.style.left = '100px';
    void l.play();
    scheduler.frame();
    expect(seen(el).left).toBeGreaterThan(290);
  });

  it('springs from the old size to the new one', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.width = '200px';
    el.style.height = '25px';
    void l.play();
    expect(seen(el)).toEqual({ left: 100, top: 100, width: 100, height: 50 });
    scheduler.advance(100);
    const mid = seen(el);
    expect(mid.left).toBe(100);
    expect(mid.width).toBeGreaterThan(100);
    expect(mid.width).toBeLessThan(200);
    expect(mid.height).toBeGreaterThan(25);
    expect(mid.height).toBeLessThan(50);
    scheduler.advance(3000);
    expect(seen(el)).toEqual({ left: 100, top: 100, width: 200, height: 25 });
  });

  it('continues with no jump and the same velocity when the layout changes again mid-flight (a Shift)', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    el.style.width = '200px';
    void l.play();
    scheduler.advance(100);
    const before = seen(el);
    const velocity = l.delta.velocity;
    expect(velocity.x).not.toBe(0);

    l.snapshot();
    el.style.left = '0px';
    el.style.width = '50px';
    void l.play();
    expect(seen(el)).toEqual(before);
    expect(l.delta.velocity).toEqual(velocity);
    // Still heading right for a frame: the velocity it had carries on, then it turns for its new box.
    scheduler.frame();
    expect(seen(el).left).toBeGreaterThan(before.left);
    scheduler.advance(3000);
    expect(seen(el)).toEqual({ left: 0, top: 100, width: 50, height: 50 });
  });

  it("doesn't animate an element whose layout didn't change", () => {
    const el = box();
    const { scheduler, l } = setup(el);
    const starts: number[] = [];
    l.delta.on('start', () => starts.push(scheduler.time));
    l.snapshot();
    el.style.left = '100.25px';
    void l.play();
    expect(starts).toEqual([]);
    expect(el.style.transform).toBe('');
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('animates only the edges that moved, leaving one mid-flight on its course', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    void l.play();
    scheduler.advance(100);
    const x = l.delta.springs.x;
    const course = { value: x.value, velocity: x.velocity, target: x.target };

    l.snapshot();
    el.style.top = '200px';
    void l.play();
    expect({ value: x.value, velocity: x.velocity, target: x.target }).toEqual(course);
    expect(l.delta.springs.y.value).toBe(-100);
  });

  it('resolves { finished: true } at Rest in the new box, or { finished: false } when a later change interrupts it', async () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    const first = l.play();
    scheduler.advance(100);
    l.snapshot();
    el.style.left = '0px';
    const second = l.play();
    expect(await first).toEqual({ finished: false });
    scheduler.advance(3000);
    expect(await second).toEqual({ finished: true });
  });

  it('resolves { finished: true } at once when nothing changed and nothing moves', async () => {
    const { l } = setup(box());
    l.snapshot();
    expect(await l.play()).toEqual({ finished: true });
  });

  it('measures the box without the transform it draws', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    el.style.width = '200px';
    void l.play();
    scheduler.advance(100);
    l.snapshot();
    expect(l.box).toEqual({ left: 300, top: 100, width: 200, height: 50 });
    expect(seen(el).left).toBeLessThan(300);
  });

  it('plays against the last measurement when there was no snapshot since', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    expect(l.box).toEqual({ left: 100, top: 100, width: 100, height: 50 });
    el.style.left = '300px';
    void l.play();
    expect(seen(el).left).toBe(100);
    scheduler.advance(3000);
    el.style.left = '200px';
    void l.play();
    expect(seen(el).left).toBe(300);
  });

  it('jumps to a size of zero, which no scale can draw from', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.width = '0px';
    el.style.height = '0px';
    el.style.left = '300px';
    void l.play();
    expect(seen(el)).toEqual({ left: 100, top: 100, width: 0, height: 0 });
    scheduler.advance(3000);
    expect(seen(el)).toEqual({ left: 300, top: 100, width: 0, height: 0 });
  });

  it('springs up from a size of zero, scaled from nothing', () => {
    const el = box();
    el.style.width = '0px';
    el.style.height = '0px';
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.width = '100px';
    el.style.height = '50px';
    void l.play();
    expect(seen(el)).toEqual({ left: 100, top: 100, width: 0, height: 0 });
    scheduler.advance(100);
    const mid = seen(el);
    expect(mid.width).toBeGreaterThan(0);
    expect(mid.width).toBeLessThan(100);
    expect(mid.height).toBeGreaterThan(0);
    expect(mid.height).toBeLessThan(50);
    scheduler.advance(3000);
    expect(seen(el)).toEqual({ left: 100, top: 100, width: 100, height: 50 });
  });

  it('never mirrors the element when a bouncy shrink overshoots past zero size', () => {
    const el = box();
    const scheduler = createTestScheduler();
    const l = layout(el, { duration: 0.6, bounce: 0.9 }, { scheduler });
    cleanups.push(l.dispose);
    l.snapshot();
    el.style.width = '2px';
    el.style.height = '1px';
    void l.play();
    const scales: number[] = [];
    for (let i = 0; i < 60; i++) {
      scheduler.frame();
      const { a, d } = new DOMMatrix(getComputedStyle(el).transform);
      scales.push(a, d);
    }
    expect(Math.min(...scales)).toBe(0);
  });

  it("keeps the element's own inline transform: composed while it moves, and back as it was at Rest", () => {
    const el = box();
    el.style.transform = 'rotate(10deg)';
    el.style.transformOrigin = '10px 20px';
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    void l.play();
    expect(el.style.transform).toMatch(/rotate\(10deg\)$/);
    scheduler.advance(3000);
    expect(el.style.transform).toBe('rotate(10deg)');
    expect(el.style.transformOrigin).toBe('10px 20px');
    expect(l.box.left).toBe(300);
  });

  it("follows a change to the element's own inline transform made at Rest", () => {
    const el = box();
    const { scheduler, l } = setup(el);
    el.style.transform = 'scale(2)';
    l.snapshot();
    el.style.left = '300px';
    void l.play();
    scheduler.advance(3000);
    expect(el.style.transform).toBe('scale(2)');
    expect(el.style.transformOrigin).toBe('');
  });

  it("puts the element's own inline transform back when disposed mid-flight", () => {
    const el = box();
    el.style.transform = 'rotate(10deg)';
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    void l.play();
    scheduler.advance(100);
    l.dispose();
    expect(el.style.transform).toBe('rotate(10deg)');
    expect(el.style.transformOrigin).toBe('');
  });

  it('draws the element in its layout box once disposed, and stops', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.snapshot();
    el.style.left = '300px';
    void l.play();
    scheduler.advance(100);
    l.dispose();
    expect(seen(el).left).toBe(300);
    expect(el.style.transform).toBe('');
    expect(el.style.transformOrigin).toBe('');
    scheduler.frame();
    expect(scheduler.pendingFrames).toBe(0);
    expect(el.style.transform).toBe('');
  });

  it('draws its Layout delta before any play', () => {
    const el = box();
    const { scheduler, l } = setup(el);
    l.delta.springs.x.jump(40);
    scheduler.frame();
    expect(seen(el).left).toBe(140);
  });

  it('changes nothing visible when created', () => {
    const el = box();
    el.style.transform = 'rotate(10deg)';
    el.style.transformOrigin = '10px 20px';
    const before = seen(el);
    const { scheduler } = setup(el);
    expect(el.style.transform).toBe('rotate(10deg)');
    expect(el.style.transformOrigin).toBe('10px 20px');
    expect(seen(el)).toEqual(before);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it("keeps the element's own inline transform changed after creation when its Layout delta is then written", () => {
    const el = box();
    const { scheduler, l } = setup(el);
    el.style.transform = 'scale(2)';
    el.style.transformOrigin = '10px 20px';
    l.delta.springs.x.jump(40);
    scheduler.frame();
    expect(el.style.transform).toMatch(/^translate\(40px, 0px\).*scale\(2\)$/);
    l.delta.springs.x.jump(0);
    scheduler.frame();
    expect(el.style.transform).toBe('scale(2)');
    expect(el.style.transformOrigin).toBe('10px 20px');
  });

  it('moves with the given setting', () => {
    const run = (setting: 'snappy' | 'gentle') => {
      const el = box();
      const scheduler = createTestScheduler();
      const l = layout(el, setting, { scheduler });
      cleanups.push(l.dispose);
      l.snapshot();
      el.style.left = '300px';
      void l.play();
      scheduler.advance(150);
      return seen(el).left;
    };
    expect(run('snappy')).toBeGreaterThan(run('gentle'));
  });

  describe('ignores scrolling: it animates a change in Layout box only', () => {
    /** Makes the page `height` px tall, so it scrolls; back to the top afterwards. */
    function tallPage(height = 5000) {
      const spacer = document.createElement('div');
      spacer.style.cssText = `position:absolute;left:0;top:0;width:1px;height:${height}px`;
      document.body.append(spacer);
      cleanups.push(() => {
        window.scrollTo(0, 0);
        spacer.remove();
      });
    }

    /** A 100×50 box at (100, 100) of `parent`, placed in its flow so the page or `parent` scrolls it. */
    function inFlow(parent: HTMLElement = document.body) {
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;left:100px;top:100px;width:100px;height:50px;background:#ccc';
      parent.append(el);
      cleanups.push(() => el.remove());
      return el;
    }

    it('plays no animation when the page scrolls between snapshot() and play()', () => {
      tallPage();
      const el = inFlow();
      const { scheduler, l } = setup(el);
      const starts: number[] = [];
      l.delta.on('start', () => starts.push(scheduler.time));
      l.snapshot();
      window.scrollTo(0, 120);
      void l.play();
      expect(starts).toEqual([]);
      expect(el.style.transform).toBe('');
      expect(seen(el).top).toBe(-20);
    });

    it('plays no animation when a container the element sits in scrolls between snapshot() and play()', () => {
      const scroller = document.createElement('div');
      scroller.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px;overflow:auto';
      const content = document.createElement('div');
      content.style.cssText = 'position:relative;width:2000px;height:2000px';
      scroller.append(content);
      document.body.append(scroller);
      cleanups.push(() => scroller.remove());
      const el = inFlow(content);
      const { scheduler, l } = setup(el);
      const starts: number[] = [];
      l.delta.on('start', () => starts.push(scheduler.time));
      l.snapshot();
      scroller.scrollTo(30, 60);
      void l.play();
      expect(starts).toEqual([]);
      expect(el.style.transform).toBe('');
      expect(seen(el)).toEqual({ left: 70, top: 40, width: 100, height: 50 });
    });

    it('plays no animation for a position: fixed element when the page scrolls between snapshot() and play()', () => {
      tallPage();
      const el = box();
      const { scheduler, l } = setup(el);
      const starts: number[] = [];
      l.delta.on('start', () => starts.push(scheduler.time));
      l.snapshot();
      window.scrollTo(0, 120);
      void l.play();
      expect(starts).toEqual([]);
      expect(el.style.transform).toBe('');
      expect(seen(el).top).toBe(100);
    });

    it('plays no animation for an element in a position: fixed ancestor when the page scrolls between snapshot() and play()', () => {
      tallPage();
      const panel = document.createElement('div');
      panel.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px';
      document.body.append(panel);
      cleanups.push(() => panel.remove());
      const el = document.createElement('div');
      el.style.cssText = 'margin:100px;width:100px;height:50px';
      panel.append(el);
      const { scheduler, l } = setup(el);
      const starts: number[] = [];
      l.delta.on('start', () => starts.push(scheduler.time));
      l.snapshot();
      window.scrollTo(0, 120);
      void l.play();
      expect(starts).toEqual([]);
      expect(el.style.transform).toBe('');
      expect(seen(el).top).toBe(100);
    });

    it("plays no animation for an absolute element when a container it sits in, but isn't placed by, scrolls", () => {
      // The positioned `frame` places the element: scrolling `scroller`, between the two, doesn't move it.
      const frame = document.createElement('div');
      frame.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px';
      const scroller = document.createElement('div');
      scroller.style.cssText = 'width:300px;height:300px;overflow:auto';
      const content = document.createElement('div');
      content.style.cssText = 'width:2000px;height:2000px';
      scroller.append(content);
      frame.append(scroller);
      document.body.append(frame);
      cleanups.push(() => frame.remove());
      const el = inFlow(content);
      const { scheduler, l } = setup(el);
      const starts: number[] = [];
      l.delta.on('start', () => starts.push(scheduler.time));
      l.snapshot();
      scroller.scrollTo(30, 60);
      void l.play();
      expect(starts).toEqual([]);
      expect(el.style.transform).toBe('');
      expect(seen(el)).toEqual({ left: 100, top: 100, width: 100, height: 50 });
    });

    it('animates only the layout change when the page scrolls too', () => {
      tallPage();
      const el = inFlow();
      const { scheduler, l } = setup(el);
      l.snapshot();
      window.scrollTo(0, 120);
      el.style.left = '300px';
      el.style.top = '200px';
      void l.play();
      // Drawn where it was in the page: its old Layout box, scrolled up by 120.
      expect(seen(el)).toEqual({ left: 100, top: -20, width: 100, height: 50 });
      expect(l.delta.springs.x.value).toBe(-200);
      expect(l.delta.springs.y.value).toBe(-100);
      scheduler.advance(3000);
      expect(seen(el)).toEqual({ left: 300, top: 80, width: 100, height: 50 });
    });

    it('reports box as the viewport box measured last, scroll included', () => {
      tallPage();
      const el = inFlow();
      const { l } = setup(el);
      l.snapshot();
      window.scrollTo(0, 120);
      void l.play();
      expect(l.box).toEqual({ left: 100, top: -20, width: 100, height: 50 });
    });
  });
});
