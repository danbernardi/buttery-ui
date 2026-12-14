/**
 * The listeners of one object, by event (internal): `on` subscribes and returns the
 * unsubscribe, and `emit` calls an event's listeners synchronously, in the order they subscribed.
 */
export function listeners<Events>() {
  const sets: { [E in keyof Events]?: Set<(payload: Events[E]) => void> } = {};
  return {
    on<E extends keyof Events>(event: E, listener: (payload: Events[E]) => void): () => void {
      const set = (sets[event] ??= new Set());
      set.add(listener);
      return () => set.delete(listener);
    },
    emit<E extends keyof Events>(event: E, payload: Events[E]): void {
      sets[event]?.forEach((listener) => listener(payload));
    },
  };
}
