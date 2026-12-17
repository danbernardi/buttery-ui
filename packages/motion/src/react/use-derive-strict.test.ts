// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { createElement, StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { spring, type Derived } from '../index.js';
import { useDerive } from './index.js';

// Every Derived value useDerive makes, and whether it was disposed: a Derived value follows its
// sources from the moment it is made, so one never disposed stays subscribed to them.
const made = vi.hoisted(() => [] as { derived: { dispose(): void }; disposed: boolean }[]);

vi.mock('../index.js', async (importActual) => {
  const actual = await importActual<typeof import('../index.js')>();
  return {
    ...actual,
    derive: (...args: Parameters<typeof actual.derive>) => {
      const derived = actual.derive(...args);
      const entry = { derived, disposed: false };
      const dispose = derived.dispose;
      derived.dispose = () => {
        entry.disposed = true;
        dispose();
      };
      made.push(entry);
      return derived;
    },
  };
});

describe('useDerive in Strict Mode', () => {
  it('keeps only the Derived value it returns: any other made by a render React throws away is disposed', async () => {
    const x = spring(0);
    const seen: Derived[] = [];
    function Reader() {
      seen.push(useDerive({ x }, ({ x }) => x.value));
      return null;
    }
    const { unmount } = render(createElement(StrictMode, null, createElement(Reader)));
    await act(async () => {});
    const kept = seen[seen.length - 1];
    const leaked = made.filter((entry) => entry.derived !== kept && !entry.disposed);
    expect(leaked).toEqual([]);
    x.jump(3);
    expect(kept.value).toBe(3);
    unmount();
    await act(async () => {});
    expect(made.every((entry) => entry.disposed)).toBe(true);
  });
});
