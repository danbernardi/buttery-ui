// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it, vi } from 'vitest';
import { createTestScheduler, derive, draw, onFrame, spring, timeControl, type PhysicsSetting, type Source } from './index.js';

const setting: PhysicsSetting = { stiffness: 300, damping: 20 };

/**
 * Counts the property writes to a real element's inline style since the last call. draw
 * writes through `style.setProperty`, which takes any property, custom ones included.
 */
function countWrites(el: HTMLElement) {
  const setProperty = vi.spyOn(el.style, 'setProperty');
  return () => {
    const count = setProperty.mock.calls.length;
    setProperty.mockClear();
    return count;
  };
}

describe('draw', () => {
  it('writes what fn returns from each source value and velocity, at once and on every frame a source moves', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    const seen: { value: number; velocity: number }[] = [];
    draw(el, { x }, ({ x }) => {
      seen.push(x);
      return { transform: `translateX(${Math.round(x.value)}px)`, opacity: x.velocity === 0 ? 1 : 0.5 };
    });
    expect(el.style.transform).toBe('translateX(0px)');
    expect(el.style.opacity).toBe('1');

    x.setTarget(100, { velocity: 50 });
    scheduler.frame();
    expect(seen[seen.length - 1]).toEqual({ value: x.value, velocity: x.velocity });
    expect(x.velocity).not.toBe(0);
    expect(el.style.transform).toBe(`translateX(${Math.round(x.value)}px)`);
    expect(el.style.opacity).toBe('0.5');
  });

  it('writes an element driven by several moving springs once per frame', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const y = spring(0, setting, { scheduler });
    const scale = spring(1, setting, { scheduler });
    const el = document.createElement('div');
    draw(el, { x, y, scale }, ({ x, y, scale }) => ({
      transform: `translate(${x.value}px, ${y.value}px) scale(${scale.value})`,
    }));
    const writes = countWrites(el);
    x.setTarget(100);
    y.setTarget(-50);
    scale.setTarget(2);
    let frames = 0;
    while (scheduler.pendingFrames > 0) {
      scheduler.frame();
      frames++;
      expect(writes()).toBe(1);
    }
    expect(frames).toBeGreaterThan(10);
    expect(el.style.transform).toBe('translate(100px, -50px) scale(2)');
  });

  it('writes only the properties that changed since the last write', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    draw(el, { x }, ({ x }) => ({
      transform: `translateX(${Math.round(x.value)}px)`,
      opacity: 1,
    }));
    const writes = countWrites(el);
    x.setTarget(1000);
    scheduler.frame();
    expect(writes()).toBe(1);
    expect(el.style.opacity).toBe('1');
    // Once the rounded position stops changing, nothing is written at all.
    scheduler.advance(5000);
    writes();
    x.setTarget(1000.2);
    scheduler.advance(1000);
    expect(writes()).toBe(0);
  });

  it('writes CSS custom properties as they are named, and camelCase properties as CSS', () => {
    const scheduler = createTestScheduler();
    const progress = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    draw(el, { progress }, ({ progress }) => ({
      '--progress': progress.value,
      '--Mixed-Case': 'kept',
      backgroundColor: progress.value < 1 ? 'red' : 'green',
    }));
    expect(el.style.getPropertyValue('--progress')).toBe('0');
    expect(el.style.getPropertyValue('--Mixed-Case')).toBe('kept');
    expect(el.style.backgroundColor).toBe('red');
    progress.setTarget(1);
    scheduler.advance(5000);
    expect(el.style.getPropertyValue('--progress')).toBe('1');
    expect(el.style.backgroundColor).toBe('green');
  });

  it('passes setProperty CSS names for camelCase properties, custom names unchanged, and removals as an empty string', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    // Two elements drawing the same names: every draw() writes them the same way.
    const elements = [document.createElement('div'), document.createElement('div')];
    const spies = elements.map((el) => vi.spyOn(el.style, 'setProperty'));
    for (const el of elements) {
      draw(el, { x }, ({ x }) =>
        x.value === 0
          ? { backgroundColor: 'red', borderTopLeftRadius: '4px', '--Mixed-Case': 'kept', opacity: 0 }
          : { backgroundColor: 'green', opacity: 1 },
      );
    }
    for (const setProperty of spies) {
      expect(setProperty.mock.calls).toEqual([
        ['background-color', 'red'],
        ['border-top-left-radius', '4px'],
        ['--Mixed-Case', 'kept'],
        ['opacity', '0'],
      ]);
      setProperty.mockClear();
    }
    x.setTarget(1);
    scheduler.frame();
    for (const setProperty of spies) {
      expect(setProperty.mock.calls).toEqual([
        ['border-top-left-radius', ''],
        ['--Mixed-Case', ''],
        ['background-color', 'green'],
        ['opacity', '1'],
      ]);
    }
  });

  it('removes a property fn stops returning, or returns as undefined', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    draw(el, { x }, ({ x }) => (x.value === 0 ? { opacity: 0, '--x': 0, color: 'red' } : { opacity: 1, color: undefined }));
    expect(el.style.getPropertyValue('--x')).toBe('0');
    x.setTarget(1);
    scheduler.frame();
    expect(el.style.opacity).toBe('1');
    expect(el.style.getPropertyValue('--x')).toBe('');
    expect(el.style.color).toBe('');
    expect(el.getAttribute('style')).toBe('opacity: 1;');
  });

  it('writes a value once however it is typed, removes one that goes away, and writes it again when it comes back', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const x = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    const setProperty = vi.spyOn(el.style, 'setProperty');
    // One style per frame, stepped through in order; x only makes the draw run each frame.
    const frames: Record<string, string | number | undefined>[] = [
      { opacity: 1, '--n': 0.5, color: 'red' },
      { opacity: '1', '--n': '0.5', color: 'red' },
      { opacity: 1, '--n': 0.5, color: 'red' },
      { opacity: 1, '--n': undefined },
      { opacity: 0.5, '--n': 0.5 },
      { opacity: 0.5, '--n': 0.5, color: 'red' },
      { opacity: Number.NaN },
      { opacity: Number.NaN },
    ];
    let frame = 0;
    draw(el, { x }, () => frames[frame]);
    const writesEachFrame = [setProperty.mock.calls.splice(0)];
    x.setTarget(100);
    time.pause();
    for (frame = 1; frame < frames.length; frame++) {
      time.step();
      writesEachFrame.push(setProperty.mock.calls.splice(0));
    }
    expect(writesEachFrame).toEqual([
      [
        ['opacity', '1'],
        ['--n', '0.5'],
        ['color', 'red'],
      ],
      // The same values as strings, then as numbers again: nothing new to write.
      [],
      [],
      // '--n' returned as undefined and 'color' not returned are both removed.
      [
        ['--n', ''],
        ['color', ''],
      ],
      // Each comes back, and is written again.
      [
        ['opacity', '0.5'],
        ['--n', '0.5'],
      ],
      [['color', 'red']],
      [
        ['--n', ''],
        ['color', ''],
        ['opacity', 'NaN'],
      ],
      // NaN is not equal to itself, but it is the same value written.
      [],
    ]);
  });

  it('writes a lone transform when it changes, through gaining and losing other properties, going away and coming back', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const x = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    const setProperty = vi.spyOn(el.style, 'setProperty');
    // Each frame's style, and the writes it should cause; x only makes the draw run each frame.
    const frames: { style: Record<string, string | number | undefined>; writes: [string, string][] }[] = [
      { style: { transform: 'scale(1)' }, writes: [['transform', 'scale(1)']] },
      { style: { transform: 'scale(1)' }, writes: [] },
      { style: { transform: 'scale(2)' }, writes: [['transform', 'scale(2)']] },
      // Gains properties: the unchanged transform is not written again.
      { style: { transform: 'scale(2)', opacity: 1, zIndex: 3 }, writes: [['opacity', '1'], ['z-index', '3']] },
      { style: { transform: 'scale(3)', opacity: 1, zIndex: 3 }, writes: [['transform', 'scale(3)']] },
      // Loses them, with the transform unchanged and then changed.
      { style: { transform: 'scale(3)' }, writes: [['opacity', ''], ['z-index', '']] },
      { style: { transform: 'scale(3)' }, writes: [] },
      { style: { transform: 'scale(4)' }, writes: [['transform', 'scale(4)']] },
      // A property that was removed is written again, even with the value it had.
      { style: { opacity: 1, transform: 'scale(5)' }, writes: [['opacity', '1'], ['transform', 'scale(5)']] },
      { style: { opacity: undefined, transform: 'scale(5)' }, writes: [['opacity', '']] },
      { style: { transform: 'scale(5)' }, writes: [] },
      // The transform goes away, as undefined, missing, or replaced, and comes back.
      { style: { transform: undefined }, writes: [['transform', '']] },
      { style: { transform: undefined }, writes: [] },
      { style: { transform: 'scale(5)' }, writes: [['transform', 'scale(5)']] },
      { style: {}, writes: [['transform', '']] },
      { style: { transform: 'scale(5)' }, writes: [['transform', 'scale(5)']] },
      { style: { opacity: 1 }, writes: [['transform', ''], ['opacity', '1']] },
      { style: { transform: 'scale(5)' }, writes: [['opacity', ''], ['transform', 'scale(5)']] },
      // Compared as written: a number and its string are the same value, and so is NaN.
      { style: { transform: 0 }, writes: [['transform', '0']] },
      { style: { transform: '0' }, writes: [] },
      { style: { transform: Number.NaN }, writes: [['transform', 'NaN']] },
      { style: { transform: Number.NaN }, writes: [] },
    ];
    let frame = 0;
    draw(el, { x }, () => frames[frame].style);
    const writesEachFrame = [setProperty.mock.calls.splice(0)];
    x.setTarget(100);
    time.pause();
    for (frame = 1; frame < frames.length; frame++) {
      time.step();
      writesEachFrame.push(setProperty.mock.calls.splice(0));
    }
    expect(writesEachFrame).toEqual(frames.map(({ writes }) => writes));
  });

  it('still removes what is left after a removal that throws, when only a transform is returned from then on', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const writes: [string, string][] = [];
    let fail = false;
    const element = {
      style: {
        setProperty(name: string, value: string) {
          if (fail) throw new Error('broken element');
          writes.push([name, value]);
        },
      },
    };
    draw(element, { x }, ({ x }) => (x.value === 0 ? { zIndex: 1, opacity: 1 } : { transform: `scale(${x.value})` }));
    writes.length = 0;
    fail = true;
    x.jump(1);
    expect(() => scheduler.frame()).toThrow('broken element');
    fail = false;
    x.jump(2);
    scheduler.frame();
    expect(writes).toEqual([
      ['opacity', ''],
      ['transform', 'scale(2)'],
    ]);
  });

  it('stops writing and leaves the frame loop once disposed, even mid-motion or with a frame pending', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    const fn = vi.fn(({ x }: { x: { value: number } }) => ({ opacity: x.value }));
    const dispose = draw(el, { x }, fn);
    x.setTarget(1);
    scheduler.frame();
    const writes = countWrites(el);
    fn.mockClear();
    // A Jump asks for a frame to draw it; disposing before that frame cancels the write.
    x.jump(0.5);
    dispose();
    scheduler.frame();
    x.setTarget(0);
    scheduler.advance(2000);
    expect(fn).not.toHaveBeenCalled();
    expect(writes()).toBe(0);
    expect(scheduler.pendingFrames).toBe(0);
    // Disposing twice is harmless.
    dispose();
  });

  it('draws a Jump on the next frame, once for several Springs jumped together', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const y = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    draw(el, { x, y }, ({ x, y }) => ({ transform: `translate(${x.value}px, ${y.value}px)` }));
    const writes = countWrites(el);
    x.jump(40);
    y.jump(30);
    scheduler.frame();
    expect(writes()).toBe(1);
    expect(el.style.transform).toBe('translate(40px, 30px)');
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('draws several elements from one Spring, and disposing one leaves the others drawing', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const [a, b] = [document.createElement('div'), document.createElement('div')];
    const stopA = draw(a, { x }, ({ x }) => ({ opacity: x.value }));
    draw(b, { x }, ({ x }) => ({ opacity: x.value }));
    stopA();
    x.jump(1);
    scheduler.frame();
    expect(a.style.opacity).toBe('0');
    expect(b.style.opacity).toBe('1');
  });

  it('writes in each frame a paused engine is stepped through, and not before', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const x = spring(0, setting, { scheduler });
    const el = document.createElement('div');
    draw(el, { x }, ({ x }) => ({ opacity: x.value }));
    x.setTarget(1);
    time.pause();
    scheduler.advance(500);
    expect(el.style.opacity).toBe('0');
    time.step();
    const stepped = Number(el.style.opacity);
    expect(stepped).toBeGreaterThan(0);
    // A Jump while paused is drawn by a step of no time.
    x.jump(0.25);
    time.step(0);
    expect(el.style.opacity).toBe('0.25');
  });
});

describe('draw and the frame loop', () => {
  it.each(['shift', 'jump'] as const)(
    'starts a Target set right after a %s at Rest from the current time, as with no draw',
    (move) => {
      /** Where a Spring is one frame after a move at Rest and a new Target, long after it last moved. */
      const oneFrameAfter = (drawn: boolean) => {
        const scheduler = createTestScheduler();
        const x = spring(0, setting, { scheduler });
        if (drawn) draw(document.createElement('div'), { x }, ({ x }) => ({ '--x': x.value }));
        void x.setTarget(100);
        scheduler.advance(2000);
        scheduler.advance(5000); // At Rest, nothing running.
        // Its draw is told it moved, and asks for a frame.
        if (move === 'shift') x.shift(50);
        else x.jump(150);
        void x.setTarget(100);
        scheduler.frame();
        return x.value;
      };
      // One frame into the move from 150 back to 100: barely moved.
      expect(oneFrameAfter(false)).toBeGreaterThan(145);
      expect(oneFrameAfter(true)).toBe(oneFrameAfter(false));
    },
  );
});

describe('draw jobs in the frame loop', () => {
  it('runs once in each frame a source moves, after every source stepped, even one started later', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const y = spring(0, { stiffness: 100, damping: 20 }, { scheduler });
    const calls: { time: number; x: number; y: number }[] = [];
    onFrame({ x, y }, ({ x, y }) => calls.push({ time: scheduler.time, x: x.value, y: y.value }));
    x.setTarget(100);
    scheduler.frame();
    scheduler.frame();
    // y starts moving while x and the draw are already running.
    y.setTarget(50);
    while (scheduler.pendingFrames > 0) {
      const before = calls.length;
      scheduler.frame();
      expect(calls.length - before).toBe(1);
      expect(calls[calls.length - 1]).toEqual({ time: scheduler.time, x: x.value, y: y.value });
    }
    expect(calls[calls.length - 1]).toMatchObject({ x: 100, y: 50 });
  });

  it('does not run in a frame where none of its sources moved, and the loop stops once all are at Rest', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const still = spring(0, setting, { scheduler });
    const fn = vi.fn();
    onFrame({ still }, fn);
    fn.mockClear();
    x.setTarget(100);
    scheduler.advance(500);
    expect(fn).not.toHaveBeenCalled();
    still.jump(5);
    scheduler.frame();
    expect(fn).toHaveBeenCalledTimes(1);
    scheduler.advance(5000);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('draws a source moved by another draw in the same frame', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const y = spring(0, setting, { scheduler });
    const seen: number[] = [];
    onFrame({ x }, ({ x }) => {
      if (x.value !== 0) y.jump(x.value);
    });
    onFrame({ y }, ({ y }) => seen.push(y.value));
    x.jump(7);
    scheduler.frame();
    expect(seen).toEqual([0, 7]);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('runs the draws left after one that throws on the next frame', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    let fail = true;
    onFrame({ x }, () => {
      if (fail && x.value !== 0) throw new Error('broken callback');
    });
    const fn = vi.fn();
    onFrame({ x }, fn);
    fn.mockClear();
    x.jump(1);
    expect(() => scheduler.frame()).toThrow('broken callback');
    expect(fn).not.toHaveBeenCalled();
    fail = false;
    scheduler.frame();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(scheduler.pendingFrames).toBe(0);
  });
});

describe('onFrame', () => {
  it('keeps the frame loop running past a callback that throws, until it is disposed', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    let fail = false;
    const dispose = onFrame({ x }, () => {
      if (fail) throw new Error('broken callback');
    });
    x.setTarget(1);
    fail = true;
    expect(() => scheduler.frame()).toThrow('broken callback');
    dispose();
    scheduler.advance(5000);
    expect(x.value).toBe(1);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('calls back at once, then once per frame while any source moves, and stops once disposed', () => {
    const scheduler = createTestScheduler();
    const a = spring(0, setting, { scheduler });
    const b = spring(0, { stiffness: 100, damping: 20 }, { scheduler });
    const calls: [number, number, number][] = [];
    const dispose = onFrame({ a, b }, ({ a, b }) => {
      calls.push([scheduler.time, a.value, b.velocity]);
    });
    expect(calls).toEqual([[0, 0, 0]]);

    a.setTarget(1);
    b.setTarget(1);
    let frames = 0;
    while (scheduler.pendingFrames > 0) {
      scheduler.frame();
      frames++;
    }
    // One call per frame, until the slower Spring comes to Rest.
    expect(calls).toHaveLength(1 + frames);
    expect(new Set(calls.map(([time]) => time)).size).toBe(calls.length);
    expect(calls[calls.length - 1]).toEqual([scheduler.time, 1, 0]);

    dispose();
    a.setTarget(0);
    scheduler.advance(1000);
    expect(calls).toHaveLength(1 + frames);
  });
});

describe('watching a source', () => {
  it('keeps every draw, onFrame and derive of one Spring following it until each is disposed', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const drawn = document.createElement('div');
    const viaDerived = document.createElement('div');
    const stopDraw = draw(drawn, { x }, ({ x }) => ({ '--x': x.value }));
    const frames: number[] = [];
    const stopFrame = onFrame({ x }, ({ x }) => {
      frames.push(x.value);
    });
    const double = derive({ x }, ({ x }) => x.value * 2);
    draw(viaDerived, { double }, ({ double }) => ({ '--double': double.value }));

    x.jump(1);
    scheduler.frame();
    expect(drawn.style.getPropertyValue('--x')).toBe('1');
    expect(frames).toEqual([0, 1]);
    expect(viaDerived.style.getPropertyValue('--double')).toBe('2');

    stopDraw();
    x.jump(2);
    scheduler.frame();
    expect(drawn.style.getPropertyValue('--x')).toBe('1');
    expect(frames).toEqual([0, 1, 2]);
    expect(viaDerived.style.getPropertyValue('--double')).toBe('4');

    stopFrame();
    double.dispose();
    x.jump(3);
    scheduler.frame();
    expect(frames).toEqual([0, 1, 2]);
    expect(viaDerived.style.getPropertyValue('--double')).toBe('4');
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('draws one Spring passed under two names once per frame, and stops once disposed', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const calls: number[] = [];
    const stop = onFrame({ a: x, b: x }, ({ a, b }) => {
      calls.push(a.value + b.value);
    });
    x.jump(1);
    scheduler.frame();
    expect(calls).toEqual([0, 2]);
    stop();
    x.jump(2);
    scheduler.frame();
    expect(calls).toEqual([0, 2]);
  });

  it('draws a Source of your own at once, and again only when an engine source beside it moves', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    let offset = 10;
    const own: Source = {
      get value() {
        return offset;
      },
      velocity: 0,
    };
    const el = document.createElement('div');
    const alone = document.createElement('div');
    draw(alone, { own }, ({ own }) => ({ '--own': own.value }));
    const stop = draw(el, { x, own }, ({ x, own }) => ({ '--sum': x.value + own.value }));
    expect(el.style.getPropertyValue('--sum')).toBe('10');

    offset = 20;
    scheduler.frame();
    expect(el.style.getPropertyValue('--sum')).toBe('10');
    expect(alone.style.getPropertyValue('--own')).toBe('10');

    x.jump(1);
    scheduler.frame();
    expect(el.style.getPropertyValue('--sum')).toBe('21');
    expect(alone.style.getPropertyValue('--own')).toBe('10');

    stop();
    x.jump(2);
    scheduler.frame();
    expect(el.style.getPropertyValue('--sum')).toBe('21');
  });
});
