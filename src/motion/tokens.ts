import type { SpringConfig } from './spring';

/** Springs by temperature. Starting values from the brief, tune by feel. */
export const springs = {
  /** Stiff, no overshoot. Focus rings, menus, and the reduced-motion fallback. */
  fridge: { stiffness: 700, damping: 55, mass: 1 },
  /** Default. One gentle overshoot, then settle. */
  roomTemp: { stiffness: 400, damping: 30, mass: 1 },
  /** Jiggly, several wobbles. Delight moments only. */
  softened: { stiffness: 300, damping: 14, mass: 1 },
  /** Heavy and viscous. Big surfaces: dialogs, drawers. */
  melted: { stiffness: 120, damping: 22, mass: 1 },
} as const satisfies Record<string, SpringConfig>;

export type SpringToken = keyof typeof springs;
