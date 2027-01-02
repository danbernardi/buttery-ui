/** The listeners of one object, by event; an event has no set until its first one (internal). */
export type ListenerSets<Events> = { [E in keyof Events]?: Set<(payload: Events[E]) => void> };

/** Adds `listener` to `sets`, and returns the function that removes it (internal). */
export function subscribe<Events, E extends keyof Events>(
  sets: ListenerSets<Events>,
  event: E,
  listener: (payload: Events[E]) => void,
): () => void {
  const set = (sets[event] ??= new Set());
  set.add(listener);
  return () => set.delete(listener);
}

/** An error that a callback threw (internal): boxed, since anything can be thrown, even `undefined`. */
export interface Failure {
  error: unknown;
}

// Where a call in progress (see `deferErrors`) keeps the first failure until it is done, if one is.
let deferred: { failure?: Failure } | undefined;

/**
 * Calls an event's listeners synchronously, in the order they subscribed, all of them even if
 * some throw (internal).
 *
 * @returns The first failure, if any, to pass to {@link rethrow} once the emitter's state is
 * complete.
 */
export function emitTo<Events, E extends keyof Events>(
  sets: ListenerSets<Events>,
  event: E,
  payload: Events[E],
): Failure | undefined {
  let failure: Failure | undefined;
  // A call that a listener makes throws to that listener, not to the call in progress here.
  const outer = deferred;
  deferred = undefined;
  sets[event]?.forEach((listener) => {
    try {
      listener(payload);
    } catch (error) {
      failure ??= { error };
    }
  });
  deferred = outer;
  return failure;
}

/** Throws the error of `failure`, if any: now, or at the end of the {@link deferErrors} in progress (internal). */
export function rethrow(failure: Failure | undefined): void {
  if (!failure) return;
  if (!deferred) throw failure.error;
  deferred.failure ??= failure;
}

/**
 * Runs `run` to its end even if listeners throw on the way, then throws the first of their
 * errors (internal). For a call that emits more than once, or moves several Springs.
 */
export function deferErrors<T>(run: () => T): T {
  const outer = deferred;
  const own: { failure?: Failure } = (deferred = {});
  let result: T;
  try {
    result = run();
  } finally {
    deferred = outer;
  }
  rethrow(own.failure);
  return result;
}

/**
 * The listeners of one object, by event (internal): `on` subscribes and returns the
 * unsubscribe, and `emit` calls an event's listeners synchronously, in the order they subscribed,
 * then throws the first error one of them threw.
 * A Spring uses the functions above directly, so as not to hold two closures of its own.
 */
export function listeners<Events>() {
  const sets: ListenerSets<Events> = {};
  return {
    on: <E extends keyof Events>(event: E, listener: (payload: Events[E]) => void) => subscribe(sets, event, listener),
    emit: <E extends keyof Events>(event: E, payload: Events[E]) => rethrow(emitTo(sets, event, payload)),
  };
}
