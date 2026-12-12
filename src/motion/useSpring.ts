import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SpringConfig, SpringPrecision } from './spring';
import { springValue, type SpringValue } from './springValue';
import { useResolvedSpring } from './reducedMotion';
import { springs } from './tokens';

/**
 * Animate toward `target` with a spring. Returns a SpringValue that updates
 * outside React: subscribe to it (see useSpringEffect) and write to a ref.
 * Changing `target` mid-flight retargets with momentum preserved.
 */
export function useSpring(
  target: number,
  config: SpringConfig = springs.roomTemp,
  precision?: SpringPrecision,
): SpringValue {
  const resolved = useResolvedSpring(config);
  const [value] = useState(() => springValue(target, resolved, precision));

  const { stiffness, damping, mass } = resolved;
  useEffect(() => {
    value.setConfig({ stiffness, damping, mass });
  }, [value, stiffness, damping, mass]);

  useEffect(() => {
    if (value.getTarget() !== target) value.set(target);
  }, [value, target]);

  return value;
}

/** Run `effect` on every frame of one or more spring values. No re-renders. */
export function useSpringEffect(
  value: SpringValue,
  effect: (value: number, velocity: number) => void,
) {
  const latest = useRef(effect);
  useLayoutEffect(() => {
    latest.current = effect;
  });
  useLayoutEffect(() => value.subscribe((v, vel) => latest.current(v, vel)), [value]);
}
