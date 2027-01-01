/// <reference lib="dom" />

/**
 * Collects the errors that DOM listeners throw (the browser reports them to the window), as
 * messages, until the end of the test: `cleanups` are the functions it runs then.
 */
export function uncaught(cleanups: (() => void)[]) {
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => {
    event.preventDefault();
    // Handled here: the test runner must not fail the run for it.
    event.stopImmediatePropagation();
    errors.push((event.error as Error).message);
  };
  window.addEventListener('error', onError, true);
  cleanups.push(() => window.removeEventListener('error', onError, true));
  return errors;
}

/** Takes the pointer's capture away from `el` whenever it gets it, so a release outside it is lost. */
export const loseCapture = (el: HTMLElement) =>
  el.addEventListener('gotpointercapture', (e) => el.releasePointerCapture(e.pointerId));
