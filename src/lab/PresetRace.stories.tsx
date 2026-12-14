import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { PresetRace } from './PresetRace';
import { RACERS, TRACK, translateX } from './presetRaceLayout';

const meta = {
  component: PresetRace,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof PresetRace>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Reads where a dot is drawn along its track, from its transform. */
function drawnAt(dot: HTMLElement): number {
  const match = /translateX\(([-\d.e]+)px\)/.exec(dot.style.transform);
  if (!match) throw new Error(`Unexpected transform: ${dot.style.transform}`);
  return Number(match[1]);
}

/** Every Preset's dot, top to bottom. */
const dotsOf = (canvas: { getByRole: (role: string, options: { name: string }) => HTMLElement }) =>
  RACERS.map((preset) => canvas.getByRole('img', { name: `${preset} dot` }));

/**
 * Records each dot's position every frame until all of them are drawn exactly at `x`, which
 * only happens at Rest there. Returns each dot's path and the frame it arrived in.
 */
async function watchUntilAllAt(dots: HTMLElement[], x: number, timeout = 4000) {
  const paths: number[][] = dots.map(() => []);
  const arrived: number[] = dots.map(() => -1);
  const started = performance.now();
  for (let frame = 0; arrived.includes(-1); frame++) {
    if (performance.now() - started > timeout) throw new Error('Gave up waiting for every dot to come to Rest');
    dots.forEach((dot, i) => {
      const at = drawnAt(dot);
      paths[i].push(at);
      if (arrived[i] === -1 && dot.style.transform === translateX(x)) arrived[i] = frame;
    });
    await new Promise(requestAnimationFrame);
  }
  return { paths, arrived };
}

/**
 * Race sends every dot across the track at once, each on its own Preset. The play function
 * checks how each feel shows: snappy and gentle never overshoot, bouncy overshoots most,
 * snappy comes to Rest first, and gentle (slow, for large surfaces) only after smooth.
 */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const dots = dotsOf(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Race' }));
    const { paths, arrived } = await watchUntilAllAt(dots, TRACK);
    const [snappy, smooth, bouncy, gentle] = paths.map((path) => Math.max(...path));
    await expect(snappy).toBeLessThanOrEqual(TRACK);
    await expect(gentle).toBeLessThanOrEqual(TRACK);
    await expect(smooth).toBeGreaterThan(TRACK);
    await expect(bouncy).toBeGreaterThan(smooth);
    await expect(Math.min(...arrived)).toBe(arrived[0]);
    await expect(arrived[3]).toBeGreaterThan(arrived[1]);
  },
};

/** Race again from the far end: every dot goes back to the start, where it comes to Rest. */
export const RaceBack: Story = {
  play: async ({ canvas, userEvent }) => {
    const dots = dotsOf(canvas);
    const race = canvas.getByRole('button', { name: 'Race' });
    await userEvent.click(race);
    await watchUntilAllAt(dots, TRACK);
    await userEvent.click(race);
    await watchUntilAllAt(dots, 0);
    for (const dot of dots) await expect(dot.style.transform).toBe(translateX(0));
  },
};

/**
 * Every dot is sent across, then back after 150ms: the same Retarget for all. Each one turns
 * around carrying its momentum, so none of them is back at the start right away.
 */
export const RetargetMidFlight: Story = {
  play: async ({ canvas, userEvent }) => {
    const dots = dotsOf(canvas);
    await userEvent.click(canvas.getByRole('button', { name: /retarget at 150ms/i }));
    // The dots are still drawn at the start until the next frame: wait for them to set off.
    while (dots.every((dot) => dot.style.transform === translateX(0))) await new Promise(requestAnimationFrame);
    const { paths } = await watchUntilAllAt(dots, 0);
    // Each dot got some way across before turning back.
    for (const path of paths) await expect(Math.max(...path)).toBeGreaterThan(TRACK / 20);
  },
};

/**
 * Reset Jumps every dot back to the start with no motion (drawn on the next frame), and cancels
 * a pending Retarget.
 */
export const ResetJumps: Story = {
  play: async ({ canvas, userEvent }) => {
    const dots = dotsOf(canvas);
    await userEvent.click(canvas.getByRole('button', { name: /retarget at/i }));
    await userEvent.click(canvas.getByRole('button', { name: 'Reset' }));
    await new Promise(requestAnimationFrame);
    for (const dot of dots) await expect(dot.style.transform).toBe(translateX(0));
    await new Promise((resolve) => setTimeout(resolve, 400));
    for (const dot of dots) await expect(dot.style.transform).toBe(translateX(0));
  },
};
