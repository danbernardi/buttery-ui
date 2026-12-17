// N Springs with a { duration, bounce } setting, every one retargeted every frame, then the frame.
import { benchScenario } from '../harness.js';
import { createScheduler, engine, moving } from '../world.js';

benchScenario({
  name: 'setTarget-storm',
  setup(n) {
    const scheduler = createScheduler();
    const springs = Array.from({ length: n }, () => engine.spring(0, { duration: 0.4, bounce: 0.2 }, { scheduler }));
    let frame = 0;
    return {
      step() {
        frame++;
        // Alternate between two Targets, offset per Spring, so every call is a real Retarget.
        for (let i = 0; i < n; i++) springs[i].setTarget((frame + i) % 2 === 0 ? 100 : -100);
        scheduler.frame();
      },
      isMoving: moving(scheduler, springs),
    };
  },
});
