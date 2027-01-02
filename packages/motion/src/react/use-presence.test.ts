// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { createElement, startTransition, StrictMode, useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTestScheduler,
  setReducedMotion,
  spring,
  type Group,
  type Spring,
  type TestScheduler,
} from '../index.js';
import { MotionProvider, useDraw, useGroup, usePresence, useSpring } from './index.js';

afterEach(() => {
  cleanup();
  setReducedMotion('system');
});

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

  describe('while an exiting element is caught', () => {
    /** The sheet, caught on its way out. */
    const caught = () => {
      const sheet = setup(true);
      sheet.set(false);
      act(() => sheet.scheduler.advance(80));
      act(() => sheet.y().jump(sheet.y().value));
      return sheet;
    };

    it('stays mounted for as long as it is held, and while it is dragged', () => {
      const { scheduler, set, sheet, y } = setup(true);
      set(false);
      act(() => scheduler.advance(80));
      act(() => y().jump(y().value)); // A Catch.
      act(() => scheduler.advance(5000));
      expect(sheet()).not.toBeNull();
      act(() => y().jump(30)); // A drag.
      act(() => scheduler.advance(5000));
      expect(sheet()).not.toBeNull();
    });

    it('unmounts once let go toward the closed position, when it comes to Rest there', () => {
      const { scheduler, set, sheet, y } = caught();
      act(() => y().jump(30));
      act(() => void y().setTarget(100, { velocity: 200 }));
      act(() => scheduler.advance(50));
      expect(sheet()).not.toBeNull();
      act(() => scheduler.advance(5000));
      expect(sheet()).toBeNull();
      // And it can open again.
      set(true);
      expect(sheet()).not.toBeNull();
    });

    it('unmounts on arrival when it settles open while `open` is still false', () => {
      const { scheduler, sheet, y } = caught();
      act(() => void y().setTarget(0));
      act(() => scheduler.advance(50));
      expect(sheet()).not.toBeNull();
      act(() => scheduler.advance(5000));
      expect(y().value).toBe(0);
      expect(sheet()).toBeNull();
    });

    it('stays mounted, with no re-mount, when `open` is set as it is let go toward open', () => {
      const { scheduler, set, sheet, y } = caught();
      const element = sheet();
      act(() => void y().setTarget(0));
      set(true);
      act(() => scheduler.advance(5000));
      expect(y().value).toBe(0);
      expect(sheet()).toBe(element);
    });

    it('stays where it was left when let go with nowhere to go, until it is moved', () => {
      const { scheduler, sheet, y } = caught();
      act(() => void y().coast({ velocity: 0 }));
      act(() => scheduler.advance(5000));
      expect(sheet()).not.toBeNull();
      act(() => void y().setTarget(100));
      act(() => scheduler.advance(5000));
      expect(sheet()).toBeNull();
    });

    it('unmounts when dragged all the way to where it was sent, and let go there', () => {
      const { scheduler, sheet, y } = caught();
      act(() => y().jump(100));
      // Nowhere to move, so no event tells of it.
      act(() => void y().setTarget(100));
      act(() => scheduler.frame());
      expect(sheet()).toBeNull();
    });

    it('stays mounted while dragged exactly onto where it was sent, until released there', () => {
      const { scheduler, sheet, y } = caught();
      act(() => y().jump(30));
      act(() => y().jump(100)); // Held against the closed position.
      act(() => scheduler.advance(5000));
      expect(sheet()).not.toBeNull();
      // A Release with no Snap points and no velocity: it already is where it was sent.
      act(() => void y().coast({ velocity: 0 }));
      act(() => scheduler.frame());
      expect(sheet()).toBeNull();
    });

    it('unmounts when released exactly at the open position while `open` is still false', () => {
      const { scheduler, sheet, y } = caught();
      act(() => y().jump(0));
      act(() => scheduler.advance(1000));
      expect(sheet()).not.toBeNull();
      act(() => void y().setTarget(0));
      act(() => scheduler.frame());
      expect(sheet()).toBeNull();
    });

    it('keeps waiting for the closed position after a Shift while held', () => {
      const { scheduler, sheet, y } = caught();
      act(() => y().shift(-20));
      act(() => scheduler.advance(1000));
      expect(sheet()).not.toBeNull();
      act(() => y().jump(80)); // Where the Shift moved the closed position.
      act(() => void y().coast({ velocity: 0 }));
      act(() => scheduler.frame());
      expect(sheet()).toBeNull();
    });

    it('renders only once to close and once to unmount', () => {
      const { scheduler, seen, set, y } = setup(true);
      const before = seen.renders;
      set(false);
      act(() => scheduler.advance(80));
      act(() => y().jump(y().value));
      act(() => y().jump(30));
      act(() => void y().setTarget(100));
      act(() => scheduler.advance(5000));
      expect(seen.renders - before).toBe(2);
    });

    it('holds under Strict Mode', () => {
      const scheduler = createTestScheduler();
      let y: Spring | undefined;
      function Sheet({ open }: { open: boolean }) {
        y = useSpring(open ? 0 : 100);
        return usePresence(open, [y]) ? createElement('div', { 'data-testid': 'sheet' }) : null;
      }
      const tree = (open: boolean) => createElement(StrictMode, null, provide(scheduler, createElement(Sheet, { open })));
      const view = render(tree(true));
      view.rerender(tree(false));
      act(() => scheduler.advance(80));
      act(() => y!.jump(y!.value));
      act(() => scheduler.advance(5000));
      expect(view.queryByTestId('sheet')).not.toBeNull();
      act(() => void y!.setTarget(100));
      act(() => scheduler.advance(5000));
      expect(view.queryByTestId('sheet')).toBeNull();
    });

    it('is held by one caught member of a Group, even when the others have arrived', () => {
      const scheduler = createTestScheduler();
      let box: Group<'x' | 'scale'> | undefined;
      function Toast({ open }: { open: boolean }) {
        box = useGroup({ x: open ? 0 : 300, scale: open ? 1 : 0.9 }, 'smooth');
        return usePresence(open, [box]) ? createElement('output', { 'data-testid': 'toast' }) : null;
      }
      const view = render(provide(scheduler, createElement(Toast, { open: true })));
      view.rerender(provide(scheduler, createElement(Toast, { open: false })));
      act(() => scheduler.advance(80));
      const { x, scale } = box!.springs;
      act(() => x.jump(x.value));
      act(() => scheduler.advance(5000));
      expect(scale.value).toBe(0.9);
      expect(view.queryByTestId('toast')).not.toBeNull();
      act(() => void x.setTarget(300));
      act(() => scheduler.advance(5000));
      expect(view.queryByTestId('toast')).toBeNull();
    });
  });

  it('ends an exit retargeted midway at its new Target', () => {
    const { scheduler, set, sheet, y } = setup(true);
    set(false);
    act(() => scheduler.advance(80));
    act(() => void y().setTarget(200));
    act(() => scheduler.advance(5000));
    expect(y().value).toBe(200);
    expect(sheet()).toBeNull();
  });

  it('ends an exit Shifted midway where the Shift moved its Target', () => {
    const { scheduler, set, sheet, y } = setup(true);
    set(false);
    act(() => scheduler.advance(80));
    act(() => y().shift(-20));
    act(() => scheduler.advance(5000));
    expect(y().value).toBe(80);
    expect(sheet()).toBeNull();
  });

  it('is held by a drag straight onto the closed position, with no Catch before it', () => {
    const { scheduler, set, sheet, y } = setup(true);
    act(() => y().jump(20));
    set(false);
    act(() => scheduler.frame());
    act(() => y().jump(100));
    act(() => scheduler.advance(5000));
    expect(sheet()).not.toBeNull();
    act(() => void y().setTarget(100));
    act(() => scheduler.frame());
    expect(sheet()).toBeNull();
  });

  it('still ends when a Spring that has arrived is Shifted while another one moves', () => {
    const scheduler = createTestScheduler();
    let box: Group<'x' | 'scale'> | undefined;
    function Toast({ open }: { open: boolean }) {
      box = useGroup({ x: open ? 0 : 300, scale: open ? 1 : 0.9 }, 'snappy');
      const members = box;
      useEffect(() => members.springs.scale.setSetting('gentle'), [members]);
      return usePresence(open, [box]) ? createElement('output', { 'data-testid': 'toast' }) : null;
    }
    const view = render(provide(scheduler, createElement(Toast, { open: true })));
    view.rerender(provide(scheduler, createElement(Toast, { open: false })));
    const { x, scale } = box!.springs;
    act(() => {
      while (!x.atRest) scheduler.frame();
    });
    expect(scale.atRest).toBe(false);
    act(() => x.shift(-20));
    act(() => scheduler.frame());
    expect(view.queryByTestId('toast')).not.toBeNull();
    act(() => scheduler.advance(5000));
    expect(x.value).toBe(280);
    expect(view.queryByTestId('toast')).toBeNull();
  });

  it('stays mounted when closed while dragged, even if a drag event comes before the next frame', () => {
    const { scheduler, set, sheet, y } = setup(true);
    act(() => y().jump(20));
    set(false);
    act(() => y().jump(30));
    act(() => scheduler.advance(5000));
    expect(sheet()).not.toBeNull();
    act(() => void y().setTarget(100));
    act(() => scheduler.advance(5000));
    expect(sheet()).toBeNull();
  });

  describe('with an exit that a later effect makes', () => {
    /** A sheet whose exit, `exit(y)`, runs in an effect after the one of usePresence. */
    function lateExit(exit: (y: Spring) => void) {
      const scheduler = createTestScheduler();
      const y = spring(0, 'smooth', { scheduler });
      let setOpen!: (open: boolean) => void;
      let exits = 0;
      function Sheet() {
        const [open, set] = useState(true);
        useEffect(() => void (setOpen = set), []);
        const present = usePresence(open, [y]);
        useEffect(() => {
          if (open) return;
          exit(y);
          exits++;
        }, [open]);
        return present ? createElement('div', { 'data-testid': 'sheet' }) : null;
      }
      return { scheduler, y, Sheet, close: () => setOpen(false), exits: () => exits };
    }

    it('unmounts at the next frame when the exit is a Jump', () => {
      const { scheduler, Sheet, close } = lateExit((y) => y.jump(100));
      const view = render(provide(scheduler, createElement(Sheet)));
      act(close);
      expect(view.queryByTestId('sheet')).not.toBeNull();
      act(() => scheduler.frame());
      expect(view.queryByTestId('sheet')).toBeNull();
    });

    // React outside act(), as in an app: it runs effects in the same task as the commit after
    // a click, and in a later one after a transition.
    it.each([
      ['a sync update', (update: () => void) => flushSync(update)],
      ['a transition', (update: () => void) => startTransition(update)],
    ])('knows where it was sent before a drag event, after %s', async (_, flush) => {
      const { scheduler, y, Sheet, close, exits } = lateExit((y) => y.jump(100));
      const host = document.createElement('div');
      const root = createRoot(host);
      root.render(provide(scheduler, createElement(Sheet)));
      await vi.waitFor(() => expect(host.childElementCount).toBe(1));
      flush(close);
      await vi.waitFor(() => expect(exits()).toBe(1));
      y.jump(30); // A drag, before the next frame.
      scheduler.advance(1000);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(host.childElementCount).toBe(1);
      void y.setTarget(100);
      scheduler.advance(5000);
      await vi.waitFor(() => expect(host.childElementCount).toBe(0));
      root.unmount();
    });
  });

  describe('with a Spring that is instant in Reduced motion', () => {
    /** A sheet drawn with a Spring that moves, `y`, and an instant one, `fade`. */
    function instant() {
      setReducedMotion(true);
      const scheduler = createTestScheduler();
      const springs: { y?: Spring; fade?: Spring } = {};
      function Sheet({ open, still }: { open: boolean; still?: boolean }) {
        const y = (springs.y = useSpring(open || still ? 0 : 100));
        const fade = (springs.fade = useSpring(open ? 1 : 0, 'smooth', { reducedMotion: 'instant' }));
        return usePresence(open, [y, fade]) ? createElement('div', { 'data-testid': 'sheet' }) : null;
      }
      const tree = (open: boolean, still?: boolean) => provide(scheduler, createElement(Sheet, { open, still }));
      const view = render(tree(true));
      return {
        scheduler,
        close: (still?: boolean) => view.rerender(tree(false, still)),
        sheet: () => view.queryByTestId('sheet'),
        y: () => springs.y!,
        fade: () => springs.fade!,
      };
    }

    it('unmounts at the next frame when nothing else moves', () => {
      const { scheduler, close, sheet } = instant();
      close(true);
      expect(sheet()).not.toBeNull();
      act(() => scheduler.frame());
      expect(sheet()).toBeNull();
    });

    it('still ends when that Spring is given a new Target while another one moves', () => {
      const { scheduler, close, sheet, y, fade } = instant();
      close();
      act(() => scheduler.advance(50));
      act(() => void fade().setTarget(0.5));
      expect(y().atRest).toBe(false);
      act(() => scheduler.advance(50));
      expect(sheet()).not.toBeNull();
      act(() => scheduler.advance(5000));
      expect(sheet()).toBeNull();
    });

    it('is held by a drag of the instant one', () => {
      const { scheduler, close, sheet, fade } = instant();
      close();
      act(() => scheduler.advance(50));
      act(() => fade().jump(0.5));
      act(() => scheduler.advance(5000));
      expect(sheet()).not.toBeNull();
      act(() => void fade().setTarget(0));
      act(() => scheduler.frame());
      expect(sheet()).toBeNull();
    });

    it('unmounts when the instant one Coasts to its end, and not when it has no velocity', () => {
      const { scheduler, close, sheet, fade } = instant();
      close();
      act(() => scheduler.advance(50));
      act(() => fade().jump(0.5));
      act(() => void fade().coast({ velocity: 0 }));
      act(() => scheduler.advance(5000));
      expect(sheet()).not.toBeNull();
      act(() => void fade().coast({ velocity: 1 }));
      act(() => scheduler.frame());
      expect(sheet()).toBeNull();
    });

    it('still ends when Reduced motion is switched on mid-exit, then it is given a new Target', () => {
      const { scheduler, close, sheet, y, fade } = instant();
      setReducedMotion(false);
      close();
      act(() => scheduler.advance(50));
      expect([y().atRest, fade().atRest]).toEqual([false, false]);
      setReducedMotion(true);
      act(() => void fade().setTarget(0.5));
      act(() => scheduler.advance(50));
      expect(sheet()).not.toBeNull();
      act(() => scheduler.advance(5000));
      expect(sheet()).toBeNull();
    });

    it('is still held by a Catch of the one that moves', () => {
      const { scheduler, close, sheet, y } = instant();
      close();
      act(() => scheduler.advance(50));
      act(() => y().jump(y().value));
      act(() => y().jump(30));
      act(() => scheduler.advance(5000));
      expect(sheet()).not.toBeNull();
      act(() => void y().setTarget(100));
      act(() => scheduler.advance(5000));
      expect(sheet()).toBeNull();
    });
  });
});
