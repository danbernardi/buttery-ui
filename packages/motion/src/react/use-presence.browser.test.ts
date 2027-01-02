/// <reference lib="dom" />
import { act, cleanup, render } from '@testing-library/react';
import { createElement, useEffect, useRef, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { draggable, type DraggableOptions } from '../gestures/index.js';
import { createTestScheduler, type Spring } from '../index.js';
import { MotionProvider, useDraw, usePresence, useSpring } from './index.js';

afterEach(async () => {
  await commands.pointerUp().catch(() => {});
  cleanup();
});

/** The README's draggable sheet, 400 px tall, open. */
function setup(options: Omit<DraggableOptions, 'scheduler' | 'x' | 'y'> = {}) {
  const scheduler = createTestScheduler();
  const seen = {} as { y: Spring; open: boolean; setOpen: (open: boolean) => void };
  function DragSheet({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    const y = useSpring(open ? 0 : 400, 'snappy');
    const present = usePresence(open, [y]);
    useDraw(ref, { y }, ({ y }) => ({ transform: `translateY(${y.value}px)` }));
    useEffect(() => {
      seen.y = y;
      if (!present) return;
      const drag = draggable(ref.current!, { y, snapPoints: { y: [0, 400] }, scheduler, ...options });
      drag.on('settle', () => setOpen(y.target === 0));
      return drag.dispose;
    }, [present, y, setOpen]);
    const style = { position: 'fixed', left: 0, top: 0, width: 200, height: 400, background: '#ccc', touchAction: 'none' } as const;
    return present ? createElement('div', { ref, 'data-testid': 'sheet', style }) : null;
  }
  function App() {
    const [open, setOpen] = useState(true);
    useEffect(() => void Object.assign(seen, { open, setOpen }), [open]);
    return createElement(DragSheet, { open, setOpen });
  }
  const view = render(createElement(MotionProvider, { scheduler }, createElement(App)));
  return { scheduler, seen, sheet: () => view.queryByTestId('sheet') };
}

/** Closes the sheet, and presses it with the real mouse on its way out. */
async function catchClosing(options?: Parameters<typeof setup>[0]) {
  const sheet = setup(options);
  act(() => sheet.seen.setOpen(false));
  act(() => sheet.scheduler.advance(80));
  expect(sheet.seen.y.atRest).toBe(false);
  await commands.pointerMove(100, 350);
  await act(() => commands.pointerDown());
  expect(sheet.seen.y.atRest).toBe(true);
  act(() => sheet.scheduler.advance(2000));
  expect(sheet.sheet()).not.toBeNull();
  return sheet;
}

/** Drags the caught sheet to `y`, and releases it there, still. */
async function dragTo({ scheduler }: { scheduler: ReturnType<typeof createTestScheduler> }, y: number) {
  await act(() => commands.pointerMove(100, y));
  act(() => scheduler.advance(500));
  await act(() => commands.pointerUp());
}

describe('usePresence with draggable()', () => {
  it('keeps a closing sheet that is caught, dragged and released toward open, and opens it', async () => {
    const view = await catchClosing();
    const element = view.sheet();
    await dragTo(view, 200);
    expect(view.seen.open).toBe(true);
    act(() => view.scheduler.advance(5000));
    expect(view.seen.y.value).toBe(0);
    expect(view.sheet()).toBe(element);
  });

  it('unmounts a closing sheet that is caught, dragged and released toward closed, once it arrives', async () => {
    const view = await catchClosing();
    await dragTo(view, 590);
    expect(view.sheet()).not.toBeNull();
    act(() => view.scheduler.advance(5000));
    expect(view.sheet()).toBeNull();
  });

  it('holds a sheet dragged exactly onto its closed position until it is released there', async () => {
    const view = await catchClosing({ rubberBand: false });
    await act(() => commands.pointerMove(100, 590));
    expect(view.seen.y.value).toBe(400);
    act(() => view.scheduler.advance(5000));
    expect(view.sheet()).not.toBeNull();
    await act(() => commands.pointerUp());
    act(() => view.scheduler.frame());
    expect(view.sheet()).toBeNull();
  });
});
