import type { ReactNode } from 'react';
import { ReducedMotionContext, type ReducedMotionSetting } from './context';

/**
 * reducedMotion: 'user' follows prefers-reduced-motion (default),
 * 'always' forces cold butter mode, 'never' ignores the OS setting.
 */
export function ButteryProvider({
  reducedMotion = 'user',
  children,
}: {
  reducedMotion?: ReducedMotionSetting;
  children: ReactNode;
}) {
  return <ReducedMotionContext value={reducedMotion}>{children}</ReducedMotionContext>;
}
