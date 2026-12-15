// A first-time user's program, run against the packed tarball installed in a fresh project
// (see smoke/run.sh): every entry imports in plain Node, and a spring drawn with draw() reaches its Target.
import { createTestScheduler, draw, spring, type Drawable } from '@buttery-ui/motion';
import { draggable, gesture, selectSnapPoint } from '@buttery-ui/motion/gestures';
import { autoSize, layout } from '@buttery-ui/motion/layout';

// The fresh project has no Node types.
declare const console: { log(message: string): void };

const fail = (message: string): never => {
  throw new Error(message);
};

for (const [name, fn] of Object.entries({ draggable, gesture, selectSnapPoint, autoSize, layout })) {
  if (typeof fn !== 'function') fail(`${name} is not exported as a function`);
}

const written: Record<string, string> = {};
const card: Drawable = { style: { setProperty: (property, value) => (written[property] = value) } };

const scheduler = createTestScheduler();
const x = spring(0, 'snappy', { scheduler });
const stop = draw(card, { x }, ({ x }) => ({ transform: `translateX(${x.value}px)` }));
if (written.transform !== 'translateX(0px)') fail(`draw() wrote ${written.transform} at once`);

const toRest = x.setTarget(100);
scheduler.advance(2000);
const { finished } = await toRest;
stop();

if (!finished) fail('setTarget() did not finish');
if (written.transform !== 'translateX(100px)') fail(`draw() wrote ${written.transform} at Rest`);
console.log('ok: a fresh project ran a spring with draw()');
