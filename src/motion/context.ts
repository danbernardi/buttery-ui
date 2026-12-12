import { createContext } from 'react';

export type ReducedMotionSetting = 'user' | 'always' | 'never';

export const ReducedMotionContext = createContext<ReducedMotionSetting>('user');
