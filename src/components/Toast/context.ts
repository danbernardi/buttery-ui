import { createContext, type ReactNode } from 'react';

export interface ToastAction {
  label: string;
  onClick: () => void;
  /** How a screen reader user performs the action without the toast, e.g. "Go to Trash to undo". Default: label. */
  altText?: string;
}

export interface ToastOptions {
  /** Reuse an id to replace a toast in place instead of stacking a new one. */
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ToastAction;
  /** Ms before it dismisses itself. Infinity keeps it until closed. Default: the Toaster's duration. */
  duration?: number;
}

export interface ToastApi {
  /** Show a toast. Returns its id. */
  toast: (options: ToastOptions) => string;
  /** Dismiss one toast, or all of them when called without an id. */
  dismiss: (id?: string) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);
