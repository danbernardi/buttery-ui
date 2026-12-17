// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTestScheduler,
  setReducedMotion,
  spring,
  type ReducedMotionSetting,
  type Spring,
  type TestScheduler,
} from '../index.js';
import { MotionProvider, useReducedMotion, useSpring } from './index.js';

afterEach(() => {
  setReducedMotion('system');
  vi.unstubAllGlobals();
});

/** Every value a Spring draws on its way to Rest. */
const path = (x: Spring, scheduler: TestScheduler) => {
  const values: number[] = [];
  act(() => {
    while (scheduler.pendingFrames > 0) {
      scheduler.frame();
      values.push(x.value);
    }
  });
  return values;
};

/** The path the snappy Preset takes from 0 to 100. */
const snappyPath = () => {
  const scheduler = createTestScheduler();
  const x = spring(0, 'snappy', { scheduler });
  x.setTarget(100);
  return path(x, scheduler);
};

describe('MotionProvider: Reduced motion', () => {
  it('forces Reduced motion on for the Springs in its subtree only', () => {
    setReducedMotion(false);
    const scheduler = createTestScheduler();
    const inside = renderHook(({ target }) => useSpring(target, 'bouncy'), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler, reducedMotion: true }, children),
    });
    inside.rerender({ target: 100 });
    expect(path(inside.result.current, scheduler)).toEqual(snappyPath());

    const outside = renderHook(({ target }) => useSpring(target, 'bouncy'), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler }, children),
    });
    outside.rerender({ target: 100 });
    expect(Math.max(...path(outside.result.current, scheduler))).toBeGreaterThan(110);
  });

  it('forces it off for its subtree when the engine has it on', () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ target }) => useSpring(target, 'bouncy'), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler, reducedMotion: false }, children),
    });
    rerender({ target: 100 });
    expect(Math.max(...path(result.current, scheduler))).toBeGreaterThan(110);
  });

  it('lets the nearest provider win, and inherits from the outer one what it does not set', () => {
    setReducedMotion(false);
    const scheduler = createTestScheduler();
    const nested = renderHook(({ target }) => useSpring(target, 'bouncy'), {
      initialProps: { target: 0 },
      wrapper: ({ children }) =>
        createElement(
          MotionProvider,
          { reducedMotion: true, scheduler },
          createElement(MotionProvider, { reducedMotion: false }, children),
        ),
    });
    nested.rerender({ target: 100 });
    expect(Math.max(...path(nested.result.current, scheduler))).toBeGreaterThan(110);

    const fresh = createTestScheduler();
    const inherited = renderHook(({ target }) => useSpring(target, 'bouncy'), {
      initialProps: { target: 0 },
      wrapper: ({ children }) =>
        createElement(MotionProvider, { reducedMotion: true }, createElement(MotionProvider, { scheduler: fresh }, children)),
    });
    inherited.rerender({ target: 100 });
    expect(path(inherited.result.current, fresh)).toEqual(snappyPath());
  });

  it('applies a changed setting to Springs already made, from their next Target', () => {
    setReducedMotion(false);
    const scheduler = createTestScheduler();
    let reduced = false;
    const { result, rerender } = renderHook(({ target }) => useSpring(target, 'bouncy', { reducedMotion: 'instant' }), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler, reducedMotion: reduced }, children),
    });
    reduced = true;
    rerender({ target: 100 });
    expect(result.current.value).toBe(100);
  });

  it('follows the engine setting when no provider sets it', () => {
    const scheduler = createTestScheduler();
    setReducedMotion(true);
    const { result, rerender } = renderHook(({ target }) => useSpring(target, 'bouncy', { reducedMotion: 'instant' }), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler }, children),
    });
    rerender({ target: 100 });
    expect(result.current.value).toBe(100);
  });
});

describe('MotionProvider: scheduler', () => {
  it('runs the Springs under it on the given scheduler', () => {
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ target }) => useSpring(target), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler }, children),
    });
    rerender({ target: 100 });
    expect(scheduler.pendingFrames).toBe(1);
    act(() => scheduler.advance(5000));
    expect(result.current.value).toBe(100);
  });
});

describe('useReducedMotion', () => {
  it("reads the nearest provider's setting, or else the engine one", () => {
    setReducedMotion(true);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true);
    const wrapped = (reducedMotion: ReducedMotionSetting) => ({
      wrapper: ({ children }: { children: ReactNode }) => createElement(MotionProvider, { reducedMotion }, children),
    });
    expect(renderHook(() => useReducedMotion(), wrapped(false)).result.current).toBe(false);
    setReducedMotion(false);
    expect(renderHook(() => useReducedMotion(), wrapped(true)).result.current).toBe(true);
    expect(renderHook(() => useReducedMotion(), wrapped({ matches: true })).result.current).toBe(true);
  });
});
