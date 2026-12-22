// N Springs, each with one draw() returning a transform that changes every frame and five values
// that never do: numbers shared by every element, numbers of its own, and a string.
import { benchScenario } from '../harness.js';
import { createScheduler, engine, fakeElement, moving, ringingSprings } from '../world.js';

benchScenario({
  name: 'draw-constant',
  setup(n) {
    const scheduler = createScheduler();
    const springs = ringingSprings(scheduler, n);
    springs.forEach((x, i) => {
      const offset = i * 0.37;
      engine.draw(fakeElement(), { x }, ({ x }) => ({
        transform: `translateX(${x.value}px)`,
        opacity: 1,
        zIndex: 2,
        '--index': i,
        '--offset': offset,
        color: 'red',
      }));
    });
    return { step: () => scheduler.frame(), isMoving: moving(scheduler, springs) };
  },
});
