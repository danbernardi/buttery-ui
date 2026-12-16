import type { BrowserCommand, BrowserCommandContext } from 'vitest/node';

/**
 * Real mouse input for browser tests, sent through Playwright, and so through the browser's own
 * input pipeline: real pointer events, real hit testing, real pointer capture.
 *
 * Coordinates are client coordinates of the test page. The test page runs in an iframe, so
 * they are offset by the iframe's position in the top-level page.
 *
 * Prefer these to synthetic events. A synthetic `PointerEvent` that should start a drag must
 * use `pointerId: 1`, the mouse's: `setPointerCapture` rejects any other id, and the drag then
 * fails silently.
 */
async function toPage(context: BrowserCommandContext, x: number, y: number) {
  const frame = await context.frame();
  const box = await (await frame.frameElement()).boundingBox();
  return { x: x + (box?.x ?? 0), y: y + (box?.y ?? 0) };
}

const pointerMove: BrowserCommand<[x: number, y: number]> = async (context, x, y) => {
  const point = await toPage(context, x, y);
  await context.page.mouse.move(point.x, point.y);
};

const pointerDown: BrowserCommand<[button?: 'left' | 'right']> = async (context, button = 'left') => {
  await context.page.mouse.down({ button });
};

const pointerUp: BrowserCommand<[button?: 'left' | 'right']> = async (context, button = 'left') => {
  await context.page.mouse.up({ button });
};

export const pointerCommands = { pointerMove, pointerDown, pointerUp };

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Moves the real mouse to client coordinates (x, y) of the test page. */
    pointerMove(x: number, y: number): Promise<void>;
    /** Presses a real mouse button (default left) where the mouse is. */
    pointerDown(button?: 'left' | 'right'): Promise<void>;
    /** Releases a real mouse button (default left). */
    pointerUp(button?: 'left' | 'right'): Promise<void>;
  }
}
