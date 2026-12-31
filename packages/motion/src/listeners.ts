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

/** Calls an event's listeners synchronously, in the order they subscribed (internal). */
export function emitTo<Events, E extends keyof Events>(sets: ListenerSets<Events>, event: E, payload: Events[E]): void {
  sets[event]?.forEach((listener) => listener(payload));
}

/**
 * The listeners of one object, by event (internal): `on` subscribes and returns the
 * unsubscribe, and `emit` calls an event's listeners synchronously, in the order they subscribed.
 * A Spring uses the functions above directly, so as not to hold two closures of its own.
 */
export function listeners<Events>() {
  const sets: ListenerSets<Events> = {};
  return {
    on: <E extends keyof Events>(event: E, listener: (payload: Events[E]) => void) => subscribe(sets, event, listener),
    emit: <E extends keyof Events>(event: E, payload: Events[E]) => emitTo(sets, event, payload),
  };
}
