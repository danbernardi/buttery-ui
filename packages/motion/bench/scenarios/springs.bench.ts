// N Springs stepping, nothing reading them.
import { benchScenario } from '../harness.js';
import { createScheduler, moving, ringingSprings } from '../world.js';

benchScenario({
  name: 'springs',
  setup(n) {
    const scheduler = createScheduler();
    const springs = ringingSprings(scheduler, n);
    return { step: () => scheduler.frame(), isMoving: moving(scheduler, springs) };
  },
});
