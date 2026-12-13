import { useContext } from 'react';
import { ToastContext, type ToastApi } from './context';

/** `const { toast, dismiss } = useToast()` from anywhere inside a <Toaster>. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <Toaster>');
  return api;
}
