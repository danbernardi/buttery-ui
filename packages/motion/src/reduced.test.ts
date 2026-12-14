import { afterEach, describe, expect, it, vi } from 'vitest';
import { isReducedMotion, setReducedMotion } from './index.js';

afterEach(() => {
  setReducedMotion('system');
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A fresh copy of the package, as a new page would import it. */
const freshImport = () => import('./index.js');

/** A stand-in for the OS preference: a media query whose answer a test changes by hand. */
const osPreference = (reduce: boolean) => {
  const query = { matches: reduce };
  const matchMedia = vi.fn((media: string) => {
    expect(media).toBe('(prefers-reduced-motion: reduce)');
    return query;
  });
  vi.stubGlobal('matchMedia', matchMedia);
  return { query, matchMedia };
};

describe('reduced motion: following the OS', () => {
  it('imports without a browser, and is off when there is no OS preference to read', async () => {
    expect('matchMedia' in globalThis).toBe(false);
    const motion = await freshImport();
    expect(motion.isReducedMotion()).toBe(false);
  });

  it('does not read the OS preference at import, only when asked', async () => {
    const { matchMedia } = osPreference(true);
    const motion = await freshImport();
    expect(matchMedia).not.toHaveBeenCalled();
    expect(motion.isReducedMotion()).toBe(true);
  });

  it('follows the OS preference as it changes', async () => {
    const { query } = osPreference(false);
    const motion = await freshImport();
    expect(motion.isReducedMotion()).toBe(false);
    query.matches = true;
    expect(motion.isReducedMotion()).toBe(true);
    query.matches = false;
    expect(motion.isReducedMotion()).toBe(false);
  });
});

describe('reduced motion: forcing it', () => {
  it('can be forced on or off for the whole engine, whatever the OS says, and handed back to the OS', async () => {
    const { query } = osPreference(true);
    const motion = await freshImport();
    motion.setReducedMotion(false);
    expect(motion.isReducedMotion()).toBe(false);
    motion.setReducedMotion(true);
    query.matches = false;
    expect(motion.isReducedMotion()).toBe(true);
    motion.setReducedMotion('system');
    expect(motion.isReducedMotion()).toBe(false);
    query.matches = true;
    expect(motion.isReducedMotion()).toBe(true);
  });

  it('can follow a given preference instead of the OS one', () => {
    const preference = { matches: true };
    setReducedMotion(preference);
    expect(isReducedMotion()).toBe(true);
    preference.matches = false;
    expect(isReducedMotion()).toBe(false);
  });
});
