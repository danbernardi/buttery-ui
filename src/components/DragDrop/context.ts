import { createContext, useContext, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

export type DropzoneItems = Record<string, string[]>;
export type DismissDirection = 'left' | 'right' | 'scale';

export interface DragDropContextValue {
  registerItem: (id: string, label: string, el: HTMLElement | null) => void;
  registerZone: (id: string, label: string, el: HTMLElement | null) => void;
  onItemPointerDown: (id: string, e: ReactPointerEvent<HTMLElement>) => void;
  onItemKeyDown: (id: string, e: ReactKeyboardEvent<HTMLElement>) => void;
  dismiss: (id: string, direction?: DismissDirection) => void;
  draggingId: string | null;
  instructionsId: string;
}

export const DragDropContext = createContext<DragDropContextValue | null>(null);

export function useDragDrop() {
  const ctx = useContext(DragDropContext);
  if (!ctx) throw new Error('Dropzone and Draggable must be used inside <DragDrop>');
  return ctx;
}

/** Id of the Draggable we're inside, for useDraggable. */
export const ItemContext = createContext<string | null>(null);
