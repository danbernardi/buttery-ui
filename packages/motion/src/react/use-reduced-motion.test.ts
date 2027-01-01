// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { MotionProvider, useReducedMotion } from './index.js';

// Its own file: the engine reads the OS preference once, the first time it is asked, so the
// stand-in must be in place before anything in this module graph asks.
it('re-renders when the OS preference changes', () => {
  const listeners = new Set<() => void>();
  const query = {
    matches: false,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  const { result, unmount } = renderHook(() => useReducedMotion(), {
    wrapper: ({ children }) => createElement(MotionProvider, { reducedMotion: 'system' }, children),
  });
  expect(result.current).toBe(false);
  act(() => {
    query.matches = true;
    listeners.forEach((listener) => listener());
  });
  expect(result.current).toBe(true);
  unmount();
  // Only the engine's own listener is left, which it keeps for good.
  expect(listeners.size).toBe(1);
  vi.unstubAllGlobals();
});
