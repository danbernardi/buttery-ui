/** Helpers for the play functions of the lab's drag demos: frames, pointer coordinates, Rest. */
import { readPosition, type Point } from './point';

/** Waits for the next frame; resolves with its time, in ms. */
export const frame = () => new Promise<number>(requestAnimationFrame);

/** Where `el` is drawn, from the transform its `draw` writes. */
export const positionOf = (el: HTMLElement) => readPosition(el.style.transform);

/** Client coordinates `dx`, `dy` px from the middle of `el`. */
export function from(el: HTMLElement, dx = 0, dy = 0) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { clientX: left + width / 2 + dx, clientY: top + height / 2 + dy };
}

/** Where an element was drawn in one frame, and that frame's time in ms. */
export interface Sample extends Point {
  time: number;
}

/**
 * Records where `el` is drawn every frame until it has been drawn the same for several frames
 * in a row, which only happens at Rest. Returns the path, ending where it rests.
 */
export async function path(el: HTMLElement, timeout = 4000): Promise<Sample[]> {
  const started = performance.now();
  const samples = [{ ...positionOf(el), time: await frame() }];
  let still = 0;
  while (still < 5) {
    if (performance.now() - started > timeout) throw new Error(`Gave up waiting for Rest at ${el.style.transform}`);
    const time = await frame();
    const last = samples[samples.length - 1];
    const now = positionOf(el);
    still = now.x === last.x && now.y === last.y ? still + 1 : 0;
    samples.push({ ...now, time });
  }
  return samples;
}

/** Where a path recorded by {@link path} ends: where the element rests. */
export const restOf = (samples: Sample[]): Point => {
  const { x, y } = samples[samples.length - 1];
  return { x, y };
};

/** Waits until `el` comes to Rest, and returns where it rests. */
export const rest = async (el: HTMLElement, timeout?: number) => restOf(await path(el, timeout));
