/// <reference lib="dom" />
// createElement stands in for JSX in this .ts file: it hands the ref to React, as JSX would, and
// never reads it during render. The rule can't tell it from a function that does.
/* eslint-disable react-hooks/refs */
import { act, cleanup, render } from '@testing-library/react';
import { createElement, StrictMode, useRef, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestScheduler } from '../index.js';
import { MotionProvider, useDraw, useLayout, useSpring } from './index.js';

afterEach(cleanup);

/** Where `el` is on screen, transform included. */
function seen(el: HTMLElement) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { left, top, width, height };
}

let renders = 0;

/** A 100×50 card, placed by its props, whose layout springs on every change a render makes. */
function Card({ left, top = 100, width = 100, note }: { left: number; top?: number; width?: number; note?: string }) {
  renders++;
  const ref = useRef<HTMLDivElement>(null);
  useLayout(ref, 'smooth');
  return createElement(
    'div',
    {
      ref,
      'data-testid': 'card',
      'data-note': note,
      style: { position: 'absolute', left, top, width, height: 50, background: '#ccc' },
    },
  );
}

function setup(props: Parameters<typeof Card>[0], wrap: (children: ReactNode) => ReactNode = (c) => c) {
  const scheduler = createTestScheduler();
  const tree = (p: Parameters<typeof Card>[0]) =>
    wrap(createElement(MotionProvider, { scheduler }, createElement(Card, p)));
  const view = render(tree(props));
  const card = view.getByTestId('card');
  return { scheduler, card, view, set: (p: Parameters<typeof Card>[0]) => view.rerender(tree(p)) };
}

describe('useLayout', () => {
  it('draws nothing on the first render', () => {
    const { card, scheduler } = setup({ left: 100 });
    expect(seen(card)).toEqual({ left: 100, top: 100, width: 100, height: 50 });
    expect(card.style.transform).toBe('');
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('animates a change in position caused by a re-render', () => {
    const { card, scheduler, set } = setup({ left: 100 });
    set({ left: 300, top: 200 });
    expect(seen(card)).toEqual({ left: 100, top: 100, width: 100, height: 50 });
    act(() => scheduler.advance(100));
    const mid = seen(card);
    expect(mid.left).toBeGreaterThan(100);
    expect(mid.left).toBeLessThan(300);
    expect(mid.top).toBeGreaterThan(100);
    expect(mid.top).toBeLessThan(200);
    act(() => scheduler.advance(3000));
    expect(seen(card)).toEqual({ left: 300, top: 200, width: 100, height: 50 });
    expect(card.style.transform).toBe('');
  });

  it('animates a change in size', () => {
    const { card, scheduler, set } = setup({ left: 100 });
    set({ left: 100, width: 200 });
    expect(seen(card).width).toBe(100);
    act(() => scheduler.advance(100));
    expect(seen(card).width).toBeGreaterThan(100);
    expect(seen(card).width).toBeLessThan(200);
    act(() => scheduler.advance(3000));
    expect(seen(card).width).toBe(200);
  });

  it('continues smoothly when a re-render moves it mid-animation (a Shift)', () => {
    const { card, scheduler, set } = setup({ left: 100 });
    set({ left: 300 });
    act(() => scheduler.advance(100));
    const before = seen(card).left;
    act(() => scheduler.frame());
    const step = seen(card).left - before;
    expect(step).toBeGreaterThan(0);
    // A new layout mid-flight: no jump on screen, and the motion carries on at its pace.
    set({ left: 500 });
    expect(seen(card).left).toBeCloseTo(before + step, 1);
    act(() => scheduler.frame());
    const next = seen(card).left - (before + step);
    expect(next).toBeGreaterThan(step * 0.5);
    expect(next).toBeLessThan(step * 2);
    act(() => scheduler.advance(3000));
    expect(seen(card).left).toBe(500);
  });

  it('plays no motion for a re-render that changes no layout', () => {
    const { card, scheduler, set } = setup({ left: 100 });
    set({ left: 100, note: 'hello' });
    expect(scheduler.pendingFrames).toBe(0);
    expect(card.style.transform).toBe('');
  });

  it('plays no motion for a scroll, then an unrelated re-render', () => {
    const scroller = document.createElement('div');
    scroller.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:300px;overflow:auto';
    const tall = document.createElement('div');
    tall.style.cssText = 'position:relative;height:2000px';
    scroller.append(tall);
    document.body.append(scroller);
    try {
      const scheduler = createTestScheduler();
      const tree = (note: string) => createElement(MotionProvider, { scheduler }, createElement(Card, { left: 100, note }));
      const view = render(tree('a'), { container: tall });
      const card = view.getByTestId('card');
      scroller.scrollTop = 150;
      expect(seen(card).top).toBe(-50);
      view.rerender(tree('b'));
      expect(scheduler.pendingFrames).toBe(0);
      expect(seen(card).top).toBe(-50);
      expect(card.style.transform).toBe('');
    } finally {
      cleanup();
      scroller.remove();
    }
  });

  it('does not re-render per frame', () => {
    const { scheduler, set } = setup({ left: 100 });
    set({ left: 300 });
    const before = renders;
    act(() => {
      while (scheduler.pendingFrames > 0) scheduler.frame();
    });
    expect(renders).toBe(before);
  });

  it('animates under Strict Mode', () => {
    const { card, scheduler, set } = setup({ left: 100 }, (children) => createElement(StrictMode, null, children));
    set({ left: 300 });
    expect(seen(card).left).toBe(100);
    act(() => scheduler.advance(100));
    expect(seen(card).left).toBeGreaterThan(100);
    act(() => scheduler.advance(3000));
    expect(seen(card).left).toBe(300);
  });

  it('follows a new element when the ref moves to one, from where it renders', () => {
    const scheduler = createTestScheduler();
    function Swap({ which, left }: { which: 'a' | 'b'; left: number }) {
      const ref = useRef<HTMLElement>(null);
      useLayout(ref);
      const style = { position: 'absolute' as const, left, top: 0, width: 50, height: 50 };
      return which === 'a'
        ? createElement('div', { ref, key: 'a', 'data-testid': 'a', style })
        : createElement('section', { ref, key: 'b', 'data-testid': 'b', style });
    }
    const tree = (which: 'a' | 'b', left: number) => createElement(MotionProvider, { scheduler }, createElement(Swap, { which, left }));
    const view = render(tree('a', 0));
    view.rerender(tree('b', 200));
    const b = view.getByTestId('b');
    expect(seen(b).left).toBe(200);
    expect(scheduler.pendingFrames).toBe(0);
    view.rerender(tree('b', 300));
    act(() => scheduler.advance(100));
    expect(seen(b).left).toBeGreaterThan(200);
    expect(seen(b).left).toBeLessThan(300);
  });

  it('takes a changed setting mid-flight, and stops on unmount', () => {
    const scheduler = createTestScheduler();
    function Box({ left, setting }: { left: number; setting?: 'gentle' | 'snappy' }) {
      const ref = useRef<HTMLDivElement>(null);
      useLayout(ref, setting);
      return createElement('div', {
        ref,
        'data-testid': 'box',
        style: { position: 'absolute', left, top: 0, width: 50, height: 50 },
      });
    }
    const tree = (left: number, setting?: 'gentle' | 'snappy') =>
      createElement(MotionProvider, { scheduler }, createElement(Box, { left, setting }));
    const view = render(tree(0, 'gentle'));
    const box = view.getByTestId('box');
    view.rerender(tree(300, 'gentle'));
    act(() => scheduler.advance(150));
    const gentle = seen(box).left;
    view.rerender(tree(300, 'snappy'));
    expect(seen(box).left).toBeCloseTo(gentle, 1);
    act(() => scheduler.advance(150));
    // Snappy covers far more of the rest of the way in the same time.
    expect(seen(box).left - gentle).toBeGreaterThan(gentle);
    // No setting: back to the default, with no jump.
    const snappy = seen(box).left;
    view.rerender(tree(300));
    expect(seen(box).left).toBeCloseTo(snappy, 1);
    view.unmount();
    scheduler.frame();
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('animates a wrapper while useDraw draws a transform on the element inside', () => {
    const scheduler = createTestScheduler();
    function Raised({ left, raised }: { left: number; raised: boolean }) {
      const place = useRef<HTMLDivElement>(null);
      const card = useRef<HTMLDivElement>(null);
      const scale = useSpring(raised ? 2 : 1);
      useLayout(place);
      useDraw(card, { scale }, ({ scale }) => ({ transform: `scale(${scale.value})` }));
      return createElement(
        'div',
        { ref: place, 'data-testid': 'place', style: { position: 'absolute', left, top: 100, width: 100 } },
        createElement('div', { ref: card, 'data-testid': 'inner', style: { height: 50 } }),
      );
    }
    const tree = (left: number, raised: boolean) =>
      createElement(MotionProvider, { scheduler }, createElement(Raised, { left, raised }));
    const view = render(tree(100, false));
    view.rerender(tree(300, true));
    act(() => scheduler.advance(100));
    const { left } = seen(view.getByTestId('place'));
    expect(left).toBeGreaterThan(100);
    expect(left).toBeLessThan(300);
    const { width } = seen(view.getByTestId('inner'));
    expect(width).toBeGreaterThan(100);
    expect(width).toBeLessThan(200);
    act(() => scheduler.advance(3000));
    expect(seen(view.getByTestId('place')).left).toBe(300);
    expect(seen(view.getByTestId('inner')).width).toBe(200);
  });

  it('does nothing while the ref is empty', () => {
    const scheduler = createTestScheduler();
    function Maybe({ show }: { show: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      useLayout(ref);
      return show ? createElement('div', { ref, 'data-testid': 'm', style: { position: 'absolute', left: 10 } }) : null;
    }
    const tree = (show: boolean) => createElement(MotionProvider, { scheduler }, createElement(Maybe, { show }));
    const view = render(tree(false));
    view.rerender(tree(true));
    expect(view.getByTestId('m').style.transform).toBe('');
    view.rerender(tree(false));
    expect(scheduler.pendingFrames).toBe(0);
  });
});
