// @vitest-environment jsdom
import { act, render, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTestScheduler,
  isReducedMotion,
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
  it('sets the engine-wide setting once it mounts, for Springs inside and outside React', () => {
    setReducedMotion(false);
    render(createElement(MotionProvider, { reducedMotion: true }));
    expect(isReducedMotion()).toBe(true);
    const scheduler = createTestScheduler();
    const outside = spring(0, 'bouncy', { scheduler });
    outside.setTarget(100);
    expect(path(outside, scheduler)).toEqual(snappyPath());
  });

  it('drives the hooks under it through the engine setting', () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const { result, rerender } = renderHook(({ target }) => useSpring(target, 'bouncy'), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler, reducedMotion: false }, children),
    });
    rerender({ target: 100 });
    expect(Math.max(...path(result.current, scheduler))).toBeGreaterThan(110);
  });

  it('applies a changed prop to the engine, and so to Springs already made, from their next Target', () => {
    setReducedMotion(false);
    const scheduler = createTestScheduler();
    let reduced = false;
    const { result, rerender } = renderHook(({ target }) => useSpring(target, 'bouncy', { reducedMotion: 'instant' }), {
      initialProps: { target: 0 },
      wrapper: ({ children }) => createElement(MotionProvider, { scheduler, reducedMotion: reduced }, children),
    });
    expect(isReducedMotion()).toBe(false);
    reduced = true;
    rerender({ target: 100 });
    expect(isReducedMotion()).toBe(true);
    expect(result.current.value).toBe(100);
  });

  it("puts the engine back to 'system' (the default) when it unmounts", () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }));
    const { unmount } = render(createElement(MotionProvider, { reducedMotion: true }));
    expect(isReducedMotion()).toBe(true);
    unmount();
    expect(isReducedMotion()).toBe(false);
    setReducedMotion(true); // 'system' follows the OS: proven by the stand-in answering false
  });

  it('leaves the engine setting alone when it has no reducedMotion prop', () => {
    setReducedMotion(true);
    const { unmount } = render(createElement(MotionProvider, { scheduler: createTestScheduler() }));
    expect(isReducedMotion()).toBe(true);
    unmount();
    expect(isReducedMotion()).toBe(true);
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
  it('reports the engine-wide setting', () => {
    setReducedMotion(true);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true);
    setReducedMotion(false);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(false);
  });

  it("reports the provider's setting from the first commit, and re-renders when the prop changes", () => {
    setReducedMotion(false);
    let reduced: ReducedMotionSetting = true;
    const { result, rerender } = renderHook(() => useReducedMotion(), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(MotionProvider, { reducedMotion: reduced }, children),
    });
    expect(result.current).toBe(true);
    reduced = { matches: false };
    rerender();
    expect(result.current).toBe(false);
  });

  it('re-renders a component outside the provider when the provider changes the setting', () => {
    setReducedMotion(false);
    const outside = renderHook(() => useReducedMotion());
    expect(outside.result.current).toBe(false);
    const { unmount } = render(createElement(MotionProvider, { reducedMotion: true }));
    expect(outside.result.current).toBe(true);
    unmount();
  });
});
