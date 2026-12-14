/** The layout of the preset race, shared by the component and its stories. */
import type { PresetName } from '@buttery-ui/motion';

/** The Presets, raced in this order, top to bottom. */
export const RACERS: readonly PresetName[] = ['snappy', 'smooth', 'bouncy', 'gentle'];
/** Width of the track the dots run along, in px. */
export const TRACK = 520;
/** Where a dot is drawn when its Spring is at `x`. */
export const translateX = (x: number) => `translateX(${x}px)`;
