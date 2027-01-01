// @vitest-environment jsdom
import { act, render, renderHook } from '@testing-library/react';
import { Activity, createElement, type ReactNode } from 'react';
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
