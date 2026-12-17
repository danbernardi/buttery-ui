// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { createElement, StrictMode, useEffect, useRef, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestScheduler, type Group, type Spring, type TestScheduler } from '../index.js';
import { MotionProvider, useDraw, useGroup, usePresence, useSpring } from './index.js';

afterEach(cleanup);

const provide = (scheduler: TestScheduler, children: ReactNode) => createElement(MotionProvider, { scheduler }, children);

/** A sheet that slides in when open, and stays mounted while it slides out. */
function setup(open: boolean) {
  const scheduler = createTestScheduler();
  const seen: { y?: Spring; renders: number } = { renders: 0 };
  function Sheet({ open }: { open: boolean }) {
    seen.renders++;
    const ref = useRef<HTMLDivElement>(null);
    const y = useSpring(open ? 0 : 100, 'snappy');
    seen.y = y;
    const present = usePresence(open, [y]);
    useDraw(ref, { y }, ({ y }) => ({ transform: `translateY(${y.value}%)` }));
    return present ? createElement('div', { ref, 'data-testid': 'sheet' }) : null;
  }
  const view = render(provide(scheduler, createElement(Sheet, { open })));
  const set = (next: boolean) => view.rerender(provide(scheduler, createElement(Sheet, { open: next })));
  const sheet = () => view.queryByTestId('sheet');
  return { scheduler, seen, set, sheet, view, y: () => seen.y! };
}

describe('usePresence', () => {
  it('is present while open, and absent from the start when closed', () => {
    expect(setup(true).sheet()).not.toBeNull();
    cleanup();
    expect(setup(false).sheet()).toBeNull();
  });

  it('keeps the subtree mounted until the exit Springs reach Rest, then unmounts it', () => {
    const { scheduler, set, sheet, y } = setup(true);
    set(false);
    expect(sheet()).not.toBeNull();
    act(() => scheduler.advance(100));
    expect(y().value).toBeGreaterThan(0);
    expect(y().value).toBeLessThan(100);
    expect(sheet()).not.toBeNull();
    act(() => {
      while (y().value !== 100 || y().velocity !== 0) scheduler.frame();
    });
    expect(sheet()).toBeNull();
  });

  it('mounts at once when opened, and plays the enter motion on it', () => {
    const { scheduler, set, sheet, y } = setup(false);
    set(true);
    expect(sheet()).not.toBeNull();
    act(() => scheduler.advance(50));
    const drawn = parseFloat(sheet()!.style.transform.slice('translateY('.length));
    expect(drawn).toBeCloseTo(y().value, 3);
    expect(drawn).toBeLessThan(100);
    act(() => scheduler.advance(3000));
    expect(sheet()!.style.transform).toBe('translateY(0%)');
  });

  it('re-opening during the exit keeps it mounted and Retargets with its velocity kept', () => {
    const { scheduler, set, sheet, y } = setup(true);
    set(false);
    act(() => scheduler.advance(80));
    const before = { value: y().value, velocity: y().velocity };
    expect(before.velocity).toBeGreaterThan(0);
    set(true);
    expect(sheet()).not.toBeNull();
    expect(y().target).toBe(0);
    expect(y().value).toBeCloseTo(before.value, 9);
    expect(y().velocity).toBeCloseTo(before.velocity, 6);
    act(() => scheduler.advance(3000));
    expect(sheet()).not.toBeNull();
    expect(y().value).toBe(0);
    // And it can still close after that.
    set(false);
    act(() => scheduler.advance(3000));
    expect(sheet()).toBeNull();
  });

  it('does not re-render per frame: once to close, once to unmount', () => {
    const { scheduler, seen, set } = setup(true);
    const before = seen.renders;
    set(false);
    act(() => {
      while (scheduler.pendingFrames > 0) scheduler.frame();
    });
    expect(seen.renders - before).toBe(2);
  });

  it('waits for every Spring of a Group', () => {
    const scheduler = createTestScheduler();
    let box: Group<'x' | 'scale'> | undefined;
    function Toast({ open }: { open: boolean }) {
      box = useGroup({ x: open ? 0 : 300, scale: open ? 1 : 0.9 }, 'smooth');
      const members = box;
      // Scale settles much later than x.
      useEffect(() => members.springs.scale.setSetting('gentle'), [members]);
      return usePresence(open, [box]) ? createElement('output', { 'data-testid': 'toast' }) : null;
    }
    const view = render(provide(scheduler, createElement(Toast, { open: true })));
    view.rerender(provide(scheduler, createElement(Toast, { open: false })));
    act(() => {
      while (box!.springs.x.velocity !== 0 || box!.springs.x.value !== 300) scheduler.frame();
    });
    expect(box!.springs.scale.velocity).not.toBe(0);
    expect(view.queryByTestId('toast')).not.toBeNull();
    act(() => scheduler.advance(5000));
    expect(view.queryByTestId('toast')).toBeNull();
  });

  it('unmounts at the next frame when the exit has nowhere to move', () => {
    const scheduler = createTestScheduler();
    function Tip({ open }: { open: boolean }) {
      const opacity = useSpring(1);
      return usePresence(open, [opacity]) ? createElement('span', { 'data-testid': 'tip' }) : null;
    }
    const view = render(provide(scheduler, createElement(Tip, { open: true })));
    view.rerender(provide(scheduler, createElement(Tip, { open: false })));
    expect(view.queryByTestId('tip')).not.toBeNull();
    act(() => scheduler.frame());
    expect(view.queryByTestId('tip')).toBeNull();
  });

  it('waits for Springs that start moving in a later effect of the same commit', () => {
    const scheduler = createTestScheduler();
    let y: Spring | undefined;
    function Panel({ open }: { open: boolean }) {
      // usePresence before the Spring whose effect Retargets it.
      const springs = useRef<Spring[]>([]);
      const present = usePresence(open, springs.current);
      y = useSpring(open ? 0 : 100);
      springs.current = [y];
      return present ? createElement('div', { 'data-testid': 'panel' }) : null;
    }
    const view = render(provide(scheduler, createElement(Panel, { open: true })));
    view.rerender(provide(scheduler, createElement(Panel, { open: false })));
    act(() => scheduler.advance(100));
    expect(y!.value).toBeLessThan(100);
    expect(view.queryByTestId('panel')).not.toBeNull();
    act(() => scheduler.advance(5000));
    expect(view.queryByTestId('panel')).toBeNull();
  });

  it('works under Strict Mode', () => {
    const scheduler = createTestScheduler();
    function Sheet({ open }: { open: boolean }) {
      const y = useSpring(open ? 0 : 100);
      return usePresence(open, [y]) ? createElement('div', { 'data-testid': 'sheet' }) : null;
    }
    const tree = (open: boolean) => createElement(StrictMode, null, provide(scheduler, createElement(Sheet, { open })));
    const view = render(tree(true));
    view.rerender(tree(false));
    act(() => scheduler.advance(100));
    expect(view.queryByTestId('sheet')).not.toBeNull();
    act(() => scheduler.advance(5000));
    expect(view.queryByTestId('sheet')).toBeNull();
    view.rerender(tree(true));
    expect(view.queryByTestId('sheet')).not.toBeNull();
  });

  it('stops waiting when the component unmounts mid-exit', () => {
    const { scheduler, set, view, seen } = setup(true);
    set(false);
    act(() => scheduler.advance(50));
    const renders = seen.renders;
    view.unmount();
    act(() => scheduler.advance(5000));
    expect(seen.renders).toBe(renders);
  });
});
