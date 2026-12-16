/**
 * @buttery-ui/motion/gestures: connecting pointers to Springs.
 *
 * This entry has no import side effects and touches no browser globals.
 */
export { decelerations, projection } from '../deceleration.js';
export type { Deceleration, DecelerationName } from '../deceleration.js';
export { selectSnapPoint } from './snap.js';
export type { SnapOptions } from './snap.js';
export { rubberBand } from './rubber-band.js';
export type { Bounds } from '../bounds.js';
export { gesture } from './gesture.js';
export type {
  Gesture,
  GestureAxis,
  GestureElement,
  GestureEvents,
  GestureMove,
  GestureOptions,
  GesturePress,
  GestureRelease,
  Vector,
} from './gesture.js';
export { draggable } from './draggable.js';
export type {
  Draggable,
  DraggableBounds,
  DraggableEvents,
  DraggableOptions,
  DraggableSettle,
  DraggableSnapPoints,
} from './draggable.js';
