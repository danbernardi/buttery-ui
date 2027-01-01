// @vitest-environment jsdom
import { act, render, renderHook } from '@testing-library/react';
import { Activity, createElement, StrictMode, useEffect, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { createTestScheduler, spring, type Derived, type TestScheduler } from '../index.js';
import { MotionProvider, useDerive, useGroup } from './index.js';

const on = (scheduler: TestScheduler) => ({
  wrapper: ({ children }: { children: ReactNode }) => createElement(MotionProvider, { scheduler }, children),
});

describe('useGroup', () => {
  it('throws inside React for a target that is not a finite number, before any member moves', () => {
    const scheduler = createTestScheduler();
    const nan = 'It must be a finite number.';
    expect(() => renderHook(() => useGroup({ x: 0, y: NaN }), on(scheduler))).toThrow(`Invalid initial value for "y": NaN. ${nan}`);
    const { result, rerender } = renderHook(({ x, y }) => useGroup({ x, y }), { ...on(scheduler), initialProps: { x: 0, y: 0 } });
    const box = result.current;
    expect(() => rerender({ x: 50, y: NaN })).toThrow(`Invalid Target given to setTarget() for "y": NaN. ${nan}`);
    expect(box.target).toEqual({ x: 0, y: 0 });
  });

  it('Retargets only the members whose target changed, leaving the others undisturbed', () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ x, y }) => useGroup({ x, y }, 'bouncy'), {
      ...on(scheduler),
      initialProps: { x: 0, y: 0 },
    });
    const box = result.current;
    rerender({ x: 0, y: 100 });
    act(() => scheduler.advance(100));
    const retargets: string[] = [];
    box.springs.x.on('retarget', () => retargets.push('x'));
    box.springs.y.on('retarget', () => retargets.push('y'));
    const velocity = box.springs.y.velocity;
    rerender({ x: 50, y: 100 });
    expect(result.current).toBe(box);
    expect(retargets).toEqual([]);
    expect(box.target).toEqual({ x: 50, y: 100 });
    expect(box.springs.y.velocity).toBeCloseTo(velocity, 6);
    act(() => scheduler.advance(5000));
    expect(box.value).toEqual({ x: 50, y: 100 });
  });

  it('leaves a member that was Jumped where it is when only another member changes', () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ x, scale }) => useGroup({ x, scale }), {
      ...on(scheduler),
      initialProps: { x: 0, scale: 1 },
    });
    act(() => result.current.springs.x.jump(300));
    rerender({ x: 0, scale: 2 });
    expect(result.current.target).toEqual({ x: 300, scale: 2 });
    act(() => scheduler.advance(5000));
    expect(result.current.value).toEqual({ x: 300, scale: 2 });
  });

  it('does not interrupt a member Retargeted or Coasting when only another member changes', async () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ x, y, scale }) => useGroup({ x, y, scale }), {
      ...on(scheduler),
      initialProps: { x: 0, y: 0, scale: 1 },
    });
    const { x, y } = result.current.springs;
    const retargeted = x.setTarget(300);
    const coasted = y.coast({ velocity: 1000 });
    act(() => scheduler.advance(50));
    const before = { x: x.velocity, y: y.velocity };
    const projection = y.target;
    rerender({ x: 0, y: 0, scale: 2 });
    expect({ x: x.velocity, y: y.velocity }).toEqual(before);
    act(() => scheduler.advance(20000));
    await expect(retargeted).resolves.toEqual({ finished: true });
    await expect(coasted).resolves.toEqual({ finished: true });
    expect(x.value).toBe(300);
    expect(y.value).toBeCloseTo(projection, 6);
    expect(result.current.value.scale).toBe(2);
  });

  it('Retargets a member moved directly when its own target changes', () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ x }) => useGroup({ x }), { ...on(scheduler), initialProps: { x: 0 } });
    act(() => result.current.springs.x.jump(300));
    rerender({ x: 100 });
    expect(result.current.value.x).toBe(300);
    act(() => scheduler.advance(5000));
    expect(result.current.value.x).toBe(100);
    rerender({ x: 0 });
    act(() => scheduler.advance(5000));
    expect(result.current.value.x).toBe(0);
  });

  it('does not interrupt a member whose target changes to the Target it already has', async () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ x }) => useGroup({ x }), { ...on(scheduler), initialProps: { x: 0 } });
    const move = result.current.springs.x.setTarget(300);
    act(() => scheduler.advance(50));
    rerender({ x: 300 });
    act(() => scheduler.advance(5000));
    await expect(move).resolves.toEqual({ finished: true });
  });

  it('leaves a member moved directly alone in Strict Mode, until its own target changes', () => {
    const scheduler = createTestScheduler();
    let moved = false;
    const { result, rerender } = renderHook(
      ({ x, scale }) => {
        const box = useGroup({ x, scale });
        // Moved between the two runs of the mount effects.
        useEffect(() => {
          if (!moved) box.springs.x.jump(300);
          moved = true;
        }, [box]);
        return box;
      },
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(StrictMode, null, createElement(MotionProvider, { scheduler }, children)),
        initialProps: { x: 0, scale: 1 },
      },
    );
    expect(result.current.target).toEqual({ x: 300, scale: 1 });
    rerender({ x: 0, scale: 2 });
    expect(result.current.target).toEqual({ x: 300, scale: 2 });
    rerender({ x: 50, scale: 2 });
    act(() => scheduler.advance(5000));
    expect(result.current.value).toEqual({ x: 50, scale: 2 });
  });

  it('takes a changed setting mid-flight with no jump', () => {
    const scheduler = createTestScheduler();
    const reference = spring(0, 'gentle', { scheduler });
    const { result, rerender } = renderHook(({ setting }) => useGroup({ x: 0 }, setting), {
      ...on(scheduler),
      initialProps: { setting: 'gentle' as 'gentle' | 'snappy' },
    });
    act(() => {
      result.current.setTarget({ x: 100 });
      reference.setTarget(100);
      scheduler.advance(100);
    });
    const before = result.current.value.x;
    rerender({ setting: 'snappy' });
    reference.setSetting('snappy');
    expect(result.current.value.x).toBe(before);
    act(() => scheduler.advance(50));
    expect(result.current.value.x).toBeCloseTo(reference.value, 9);
  });

  it('stops every member on unmount', async () => {
    const scheduler = createTestScheduler();
    const { result, unmount } = renderHook(() => useGroup({ x: 0, y: 0 }), on(scheduler));
    act(() => {
      result.current.setTarget({ x: 100, y: 100 });
      scheduler.advance(50);
    });
    unmount();
    await act(async () => {});
    const stopped = result.current.value;
    scheduler.advance(100);
    expect(result.current.value).toEqual(stopped);
    expect(scheduler.pendingFrames).toBe(0);
  });
});

describe('useDerive', () => {
  it('follows its sources with the latest fn, as one instance for the life of the component', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, 'smooth', { scheduler });
    const { result, rerender } = renderHook(({ scale }) => useDerive({ x }, ({ x }) => x.value * scale), {
      initialProps: { scale: 1 },
    });
    const derived = result.current;
    rerender({ scale: 2 });
    expect(result.current).toBe(derived);
    x.jump(10);
    expect(derived.value).toBe(20);
  });

  it('keeps its value when only a prop used by fn changes, until a source moves', () => {
    const scheduler = createTestScheduler();
    const x = spring(10, 'smooth', { scheduler });
    const { result, rerender } = renderHook(({ scale }) => useDerive({ x }, ({ x }) => x.value * scale), {
      initialProps: { scale: 1 },
    });
    expect(result.current.value).toBe(10);
    rerender({ scale: 2 });
    expect(result.current.value).toBe(10);
    x.jump(20);
    expect(result.current.value).toBe(40);
  });

  it('is disposed on unmount: it no longer follows sources that outlive it', async () => {
    const scheduler = createTestScheduler();
    const x = spring(0, 'smooth', { scheduler });
    const { result, unmount } = renderHook(() => useDerive({ x }, ({ x }) => x.value));
    x.jump(5);
    expect(result.current.value).toBe(5);
    unmount();
    await act(async () => {});
    x.jump(10);
    expect(result.current.value).toBe(5);
  });

  it('is made again when a hidden subtree is shown again, after the first was disposed', async () => {
    const x = spring(0);
    const seen: Derived[] = [];
    function Reader() {
      seen.push(useDerive({ x }, ({ x }) => x.value));
      return null;
    }
    const tree = (mode: 'visible' | 'hidden') => createElement(Activity, { mode, children: createElement(Reader) });
    const { rerender } = render(tree('visible'));
    const first = seen[seen.length - 1];
    await act(async () => rerender(tree('hidden')));
    await act(async () => rerender(tree('visible')));
    const second = seen[seen.length - 1];
    expect(second).not.toBe(first);
    x.jump(7);
    expect(second.value).toBe(7);
    expect(first.value).toBe(0);
  });
});
