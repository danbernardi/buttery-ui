import { useContext } from 'react';
import { ItemContext, useDragDrop, type DismissDirection } from './context';

/**
 * Inside a Draggable: dismiss it (animate out, then remove from `items`).
 * `dismiss()` scales the card away; `dismiss('left' | 'right')` slides it off.
 */
export function useDraggable() {
  const id = useContext(ItemContext);
  const { dismiss, draggingId } = useDragDrop();
  if (id === null) throw new Error('useDraggable must be used inside <Draggable>');
  return {
    id,
    isDragging: draggingId === id,
    dismiss: (direction?: DismissDirection) => dismiss(id, direction),
  };
}
