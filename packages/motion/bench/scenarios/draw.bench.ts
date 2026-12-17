// N Springs, each with one draw() returning a transform string.
import { benchScenario } from '../harness.js';
import { createScheduler, engine, fakeElement, moving, ringingSprings } from '../world.js';

benchScenario({
  name: 'draw',
  setup(n) {
    const scheduler = createScheduler();
    const springs = ringingSprings(scheduler, n);
    for (const x of springs) engine.draw(fakeElement(), { x }, ({ x }) => ({ transform: `translateX(${x.value}px)` }));
    return { step: () => scheduler.frame(), isMoving: moving(scheduler, springs) };
  },
});
