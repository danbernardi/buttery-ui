// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { createTestScheduler, spring, type SpringSetting, type TestScheduler } from '../index.js';
import { MotionProvider, useSpring } from './index.js';

/** Renders hooks inside a MotionProvider that runs them on `scheduler`. */
const on = (scheduler: TestScheduler) => ({
  wrapper: ({ children }: { children: ReactNode }) => createElement(MotionProvider, { scheduler }, children),
});

describe('useSpring', () => {
  it('returns one Spring, at Rest at the first Target, for the life of the component', () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ target }) => useSpring(target), { ...on(scheduler), initialProps: { target: 40 } });
    const first = result.current;
    expect(first.value).toBe(40);
    expect(first.velocity).toBe(0);
    rerender({ target: 40 });
    rerender({ target: 40 });
    expect(result.current).toBe(first);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('throws inside React for a target that is not a finite number, or an invalid setting', () => {
    const scheduler = createTestScheduler();
    const nan = 'It must be a finite number.';
    expect(() => renderHook(() => useSpring(NaN), on(scheduler))).toThrow(`Invalid initial value: NaN. ${nan}`);
    const { rerender } = renderHook(({ target }) => useSpring(target), { ...on(scheduler), initialProps: { target: 0 } });
    expect(() => rerender({ target: NaN })).toThrow(`Invalid Target given to setTarget(): NaN. ${nan}`);

    expect(() => renderHook(() => useSpring(0, { duration: 0 }), on(scheduler))).toThrow('Invalid duration: 0.');
    const changed = renderHook(({ bounce }) => useSpring(0, { duration: 0.3, bounce }), { ...on(scheduler), initialProps: { bounce: 0 } });
    expect(() => changed.rerender({ bounce: 1 })).toThrow('Invalid bounce: 1.');
  });

  it('Retargets when the target changes, keeping the velocity it had', () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ target }) => useSpring(target, 'bouncy'), {
      ...on(scheduler),
      initialProps: { target: 0 },
    });
    const x = result.current;
    rerender({ target: 100 });
    act(() => scheduler.advance(100));
    const before = { value: x.value, velocity: x.velocity };
    expect(before.velocity).toBeGreaterThan(0);
    rerender({ target: -100 });
    expect(result.current).toBe(x);
    expect(x.target).toBe(-100);
    expect(x.value).toBeCloseTo(before.value, 9);
    expect(x.velocity).toBeCloseTo(before.velocity, 6);
    act(() => scheduler.advance(5000));
    expect(x.value).toBe(-100);
  });

  it('takes a changed setting mid-flight with no jump, and moves with it from there', () => {
    const scheduler = createTestScheduler();
    const reference = spring(0, 'gentle', { scheduler });
    const { result, rerender } = renderHook(({ setting }: { setting: SpringSetting }) => useSpring(100, setting), {
      ...on(scheduler),
      initialProps: { setting: 'gentle' },
    });
    const x = result.current;
    act(() => {
      x.jump(0);
      x.setTarget(100);
      reference.setTarget(100);
      scheduler.advance(100);
    });
    const before = x.value;
    rerender({ setting: { duration: 0.2, bounce: 0 } });
    reference.setSetting({ duration: 0.2, bounce: 0 });
    expect(x.value).toBe(before);
    act(() => scheduler.advance(50));
    expect(x.value).toBeCloseTo(reference.value, 9);
  });

  it('does not take an equal setting written as a new object as a change', () => {
    const scheduler = createTestScheduler();
    const reference = spring(0, { duration: 0.5, bounce: 0.2 }, { scheduler });
    const { result, rerender } = renderHook(() => useSpring(100, { duration: 0.5, bounce: 0.2 }), on(scheduler));
    const x = result.current;
    act(() => {
      x.jump(0);
      x.setTarget(100);
      reference.setTarget(100);
      scheduler.advance(100);
    });
    rerender();
    act(() => scheduler.advance(100));
    expect(x.value).toBe(reference.value);
  });

  it('stops on unmount: no more frames, and its pending move resolves unfinished', async () => {
    const scheduler = createTestScheduler();
    const { result, unmount } = renderHook(() => useSpring(0), on(scheduler));
    let move: Promise<unknown> | undefined;
    act(() => {
      move = result.current.setTarget(100);
      scheduler.advance(50);
    });
    unmount();
    await act(async () => {});
    const stopped = result.current.value;
    expect(stopped).toBeGreaterThan(0);
    scheduler.advance(100);
    expect(result.current.value).toBe(stopped);
    expect(scheduler.pendingFrames).toBe(0);
    await expect(move).resolves.toEqual({ finished: false });
  });
});
