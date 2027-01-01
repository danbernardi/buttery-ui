// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { setReducedMotion } from '../index.js';
import { useReducedMotion } from './index.js';

// Its own file: the engine starts to follow the OS preference once, the first time it is needed,
// and here that must not happen before the hook mounts.
it('re-renders when the OS preference changes, though the setting was forced when it mounted', () => {
  const listeners = new Set<() => void>();
  const query = {
    matches: false,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  setReducedMotion(false);
  const { result, rerender } = renderHook(() => useReducedMotion());
  setReducedMotion('system');
  rerender();
  expect(result.current).toBe(false);
  act(() => {
    query.matches = true;
    listeners.forEach((listener) => listener());
  });
  expect(result.current).toBe(true);
  vi.unstubAllGlobals();
});
