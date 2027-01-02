// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { createElement, StrictMode, useRef, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createTestScheduler, type Spring, type TestScheduler } from '../index.js';
import { MotionProvider, useDerive, useDraw, useGroup, useSpring } from './index.js';

const provide = (scheduler: TestScheduler, children: ReactNode) => createElement(MotionProvider, { scheduler }, children);

describe('useDraw', () => {
  it('draws a Spring onto the element every frame, with zero re-renders while it moves', () => {
    const scheduler = createTestScheduler();
    let renders = 0;
    let x: Spring | undefined;
    function Card({ to }: { to: number }) {
      renders++;
      const ref = useRef<HTMLDivElement>(null);
      x = useSpring(to);
      useDraw(ref, { x }, ({ x }) => ({ transform: `translateX(${x.value}px)` }));
      return createElement('div', { ref, 'data-testid': 'card' });
    }
    const { getByTestId, rerender } = render(provide(scheduler, createElement(Card, { to: 0 })));
    const card = getByTestId('card');
    expect(card.style.transform).toBe('translateX(0px)');
    rerender(provide(scheduler, createElement(Card, { to: 100 })));
    const rendered = renders;
    const drawn: string[] = [];
    act(() => {
      while (scheduler.pendingFrames > 0) {
        scheduler.frame();
        drawn.push(card.style.transform);
      }
    });
    expect(renders).toBe(rendered);
    expect(new Set(drawn).size).toBeGreaterThan(10);
    expect(card.style.transform).toBe('translateX(100px)');
    expect(x!.value).toBe(100);
  });

  it('draws with what the latest render closed over, at once', () => {
    const scheduler = createTestScheduler();
    function Dot({ color }: { color: string }) {
      const ref = useRef<HTMLDivElement>(null);
      const x = useSpring(10);
      useDraw(ref, { x }, ({ x }) => ({ left: `${x.value}px`, backgroundColor: color }));
      return createElement('div', { ref, 'data-testid': 'dot' });
    }
    const { getByTestId, rerender } = render(provide(scheduler, createElement(Dot, { color: 'red' })));
    expect(getByTestId('dot').style.backgroundColor).toBe('red');
    rerender(provide(scheduler, createElement(Dot, { color: 'blue' })));
    expect(getByTestId('dot').style.backgroundColor).toBe('blue');
    expect(getByTestId('dot').style.left).toBe('10px');
  });

  it('leaves a starting style set by hand in server-rendered HTML, and draws over it from hydration on', () => {
    const scheduler = createTestScheduler();
    function Drawer({ open }: { open: boolean }) {
      const ref = useRef<HTMLElement>(null);
      const x = useSpring(open ? 0 : -320, 'snappy');
      useDraw(ref, { x }, ({ x }) => ({ transform: `translateX(${x.value}px)` }));
      return createElement('nav', { ref, style: { transform: `translateX(${open ? 0 : -320}px)` } });
    }
    const tree = (open: boolean) => provide(scheduler, createElement(Drawer, { open }));
    const container = document.createElement('div');
    container.innerHTML = renderToString(tree(false));
    const nav = container.querySelector('nav')!;
    expect(nav.style.transform).toBe('translateX(-320px)');

    const { rerender } = render(tree(false), { container, hydrate: true });
    expect(container.querySelector('nav')).toBe(nav);
    // The commit that opens it still draws where the Spring is, not where React put it.
    rerender(tree(true));
    expect(nav.style.transform).toBe('translateX(-320px)');
    act(() => scheduler.advance(2000));
    expect(nav.style.transform).toBe('translateX(0px)');
  });

  it('removes a property a later render no longer returns', () => {
    const scheduler = createTestScheduler();
    function Panel({ reduced }: { reduced: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      const x = useSpring(0.5);
      useDraw(ref, { x }, ({ x }) =>
        reduced ? { opacity: x.value, transform: undefined } : { transform: `scale(${x.value})` },
      );
      return createElement('div', { ref, 'data-testid': 'panel' });
    }
    const { getByTestId, rerender } = render(provide(scheduler, createElement(Panel, { reduced: false })));
    const panel = getByTestId('panel');
    expect(panel.style.transform).toBe('scale(0.5)');
    rerender(provide(scheduler, createElement(Panel, { reduced: true })));
    expect(panel.style.transform).toBe('');
    expect(panel.style.opacity).toBe('0.5');
  });

  it('draws nothing while the ref holds no element, and the element once it is rendered', () => {
    const scheduler = createTestScheduler();
    function Maybe({ shown }: { shown: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      const x = useSpring(3);
      useDraw(ref, { x }, ({ x }) => ({ width: `${x.value}px` }));
      return shown ? createElement('div', { ref, 'data-testid': 'maybe' }) : null;
    }
    const { getByTestId, queryByTestId, rerender } = render(provide(scheduler, createElement(Maybe, { shown: false })));
    expect(queryByTestId('maybe')).toBeNull();
    rerender(provide(scheduler, createElement(Maybe, { shown: true })));
    expect(getByTestId('maybe').style.width).toBe('3px');
  });

  it('stops drawing on unmount', () => {
    const scheduler = createTestScheduler();
    let x: Spring | undefined;
    let element: HTMLDivElement | null = null;
    function Card() {
      const ref = useRef<HTMLDivElement>(null);
      const own = useSpring(0);
      x = own;
      useDraw(ref, { x: own }, ({ x }) => ({ opacity: x.value }));
      return createElement('div', { ref: (node: HTMLDivElement | null) => {
        ref.current = node;
        if (node) element = node;
      } });
    }
    const { unmount } = render(provide(scheduler, createElement(Card)));
    unmount();
    x!.jump(1);
    expect(element!.style.opacity).toBe('0');
  });

  it('keeps every instance through Strict Mode, and draws Groups and Derived values too', () => {
    const scheduler = createTestScheduler();
    const seen = new Set<unknown>();
    function Box({ to }: { to: number }) {
      const ref = useRef<HTMLDivElement>(null);
      const box = useGroup({ x: to, y: 0 });
      const far = useDerive(box.springs, ({ x, y }) => Math.hypot(x.value, y.value));
      seen.add(box);
      seen.add(far);
      useDraw(ref, { far }, ({ far }) => ({ '--far': far.value }));
      return createElement('div', { ref, 'data-testid': 'box' });
    }
    const tree = (to: number) => createElement(StrictMode, null, provide(scheduler, createElement(Box, { to })));
    const { getByTestId, rerender } = render(tree(0));
    rerender(tree(30));
    act(() => scheduler.advance(5000));
    expect(getByTestId('box').style.getPropertyValue('--far')).toBe('30');
    expect(seen.size).toBe(2);
  });
});
