import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { createVelocityTracker } from './velocity';

export interface DragRelease {
  /** True if the pointer moved past the threshold: a drag, not a tap. */
  dragged: boolean;
  /** Total movement along the axis, in px. */
  offset: number;
  /** Release velocity along the axis, px/s. */
  velocity: number;
  /** Pointer position at release (client coordinates). */
  clientX: number;
  clientY: number;
}

export interface DragHandlers {
  /** Pointer went down. Fires before we know whether it's a tap or a drag. */
  onPress?: () => void;
  /** Pointer moved past the threshold: a drag started. */
  onDragStart?: () => void;
  /** Called on every move once dragging, with the offset since press. */
  onDrag?: (offset: number) => void;
  /** Pointer released or the browser took over the gesture (e.g. vertical scroll). */
  onRelease?: (release: DragRelease) => void;
}

export interface DragOptions {
  axis?: 'x' | 'y';
  /** Px of movement before a press becomes a drag. Default 5. */
  threshold?: number;
}

/**
 * Pointer drag along one axis with velocity tracking. Taps fall through to
 * the content (links and buttons inside still work); the click that ends a
 * drag is swallowed.
 */
export function useDrag(
  /** A ref, or the element itself (pass element state when it mounts late, e.g. in a portal). */
  target: RefObject<HTMLElement | null> | HTMLElement | null,
  handlers: DragHandlers,
  { axis = 'x', threshold = 5 }: DragOptions = {},
) {
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const el = target && 'current' in target ? target.current : target;
    if (!el) return;
    const tracker = createVelocityTracker();
    let pointerId: number | null = null;
    let start = 0;
    let startCross = 0;
    let dragged = false;
    let swallowClick = false;

    const pos = (e: PointerEvent) => (axis === 'x' ? e.clientX : e.clientY);
    const cross = (e: PointerEvent) => (axis === 'x' ? e.clientY : e.clientX);

    const onDown = (e: PointerEvent) => {
      if (pointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      pointerId = e.pointerId;
      start = pos(e);
      startCross = cross(e);
      dragged = false;
      tracker.reset();
      tracker.add(e.timeStamp, start);
      latest.current.onPress?.();
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const offset = pos(e) - start;
      tracker.add(e.timeStamp, pos(e));
      if (!dragged) {
        if (Math.abs(offset) < threshold) return;
        // Mostly moving across our axis: not our gesture.
        if (Math.abs(cross(e) - startCross) > Math.abs(offset)) return end(e, false);
        dragged = true;
        // Capture only once it's a drag, so taps still click the content underneath.
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // Pointer already gone (released this frame): nothing to capture.
        }
        latest.current.onDragStart?.();
      }
      latest.current.onDrag?.(offset);
    };

    const end = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      swallowClick = dragged;
      latest.current.onRelease?.({
        dragged,
        offset: pos(e) - start,
        velocity: dragged && !cancelled ? tracker.velocity(e.timeStamp) : 0,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };

    const onUp = (e: PointerEvent) => end(e, false);
    const onCancel = (e: PointerEvent) => end(e, true);
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onDragStartNative = (e: DragEvent) => e.preventDefault(); // no ghost-image drag of imgs/links

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('click', onClick, true);
    el.addEventListener('dragstart', onDragStartNative);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('click', onClick, true);
      el.removeEventListener('dragstart', onDragStartNative);
    };
  }, [target, axis, threshold]);
}
