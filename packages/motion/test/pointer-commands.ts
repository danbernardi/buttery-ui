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

type Page = BrowserCommandContext['page'];
type Session = Awaited<ReturnType<ReturnType<Page['context']>['newCDPSession']>>;
const sessions = new WeakMap<Page, Promise<Session>>();
/** The page's one DevTools session: a touch must move and end in the session it started in. */
const devtools = ({ page }: BrowserCommandContext) => {
  let session = sessions.get(page);
  if (!session) sessions.set(page, (session = page.context().newCDPSession(page)));
  return session;
};

/** One step of a real touch, sent over the DevTools protocol: Playwright can only tap. */
const touch: BrowserCommand<[type: 'start' | 'move' | 'end', x?: number, y?: number]> = async (context, type, x = 0, y = 0) => {
  const session = await devtools(context);
  await session.send('Input.dispatchTouchEvent', {
    type: ({ start: 'touchStart', move: 'touchMove', end: 'touchEnd' } as const)[type],
    touchPoints: type === 'end' ? [] : [await toPage(context, x, y)],
  });
};

/** One step of a real pen, sent over the DevTools protocol: Playwright has no pen. */
const pen: BrowserCommand<[type: 'down' | 'move' | 'up', x: number, y: number, held?: boolean]> = async (
  context,
  type,
  x,
  y,
  held = false,
) => {
  const session = await devtools(context);
  await session.send('Input.dispatchMouseEvent', {
    type: ({ down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' } as const)[type],
    ...(await toPage(context, x, y)),
    button: type === 'move' && !held ? 'none' : 'left',
    buttons: type === 'down' || held ? 1 : 0,
    clickCount: type === 'move' ? 0 : 1,
    pointerType: 'pen',
  });
};

export const pointerCommands = { pointerMove, pointerDown, pointerUp, touch, pen };

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Moves the real mouse to client coordinates (x, y) of the test page. */
    pointerMove(x: number, y: number): Promise<void>;
    /** Presses a real mouse button (default left) where the mouse is. */
    pointerDown(button?: 'left' | 'right'): Promise<void>;
    /** Releases a real mouse button (default left). */
    pointerUp(button?: 'left' | 'right'): Promise<void>;
    /** Starts, moves or ends a real touch, at client coordinates (x, y) of the test page. */
    touch(type: 'start' | 'move' | 'end', x?: number, y?: number): Promise<void>;
    /** Presses, moves or lifts a real pen at client coordinates (x, y); `held` keeps it in contact through a move. */
    pen(type: 'down' | 'move' | 'up', x: number, y: number, held?: boolean): Promise<void>;
  }
}
