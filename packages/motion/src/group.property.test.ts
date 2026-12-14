import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createTestScheduler, group } from './index.js';

const KEYS = ['x', 'y', 'z'] as const;
type Key = (typeof KEYS)[number];

const setting = fc.record({
  stiffness: fc.double({ min: 10, max: 2000, noNaN: true }),
  damping: fc.double({ min: 1, max: 200, noNaN: true }),
  mass: fc.double({ min: 0.1, max: 10, noNaN: true }),
});
const value = fc.double({ min: -1000, max: 1000, noNaN: true });
const key = fc.constantFrom(...KEYS);

/** One thing that can happen to a Group: through the Group, through one member, or time passing. */
const action = fc.oneof(
  fc.record({ kind: fc.constant('set' as const), targets: fc.dictionary(key, value, { maxKeys: 3 }) }),
  fc.record({ kind: fc.constant('memberSet' as const), key, target: value, velocity: fc.option(value, { nil: undefined }) }),
  fc.record({ kind: fc.constant('jump' as const), key, value }),
  fc.record({ kind: fc.constant('shift' as const), key, delta: value }),
  fc.record({ kind: fc.constant('setSetting' as const), key, setting }),
  fc.record({ kind: fc.constant('advance' as const), ms: fc.double({ min: 0, max: 2000, noNaN: true }) }),
);

describe('Group Rest (property)', () => {
  it('fires rest once per motion, only once every member is at Rest, whatever the members do', () => {
    fc.assert(
      fc.property(setting, fc.array(action, { maxLength: 20 }), (shared, actions) => {
        const scheduler = createTestScheduler();
        const g = group({ x: 0, y: 0, z: 0 }, shared, { scheduler });
        const events: string[] = [];
        g.on('start', () => events.push('start'));
        g.on('rest', () => {
          events.push('rest');
          // At Rest, every member sits exactly at its Target with zero velocity.
          for (const k of KEYS) {
            expect(g.springs[k].value).toBe(g.springs[k].target);
            expect(g.springs[k].velocity).toBe(0);
          }
        });

        for (const a of actions) {
          if (a.kind === 'set') g.setTarget(a.targets as Partial<Record<Key, number>>);
          else if (a.kind === 'memberSet') g.springs[a.key].setTarget(a.target, { velocity: a.velocity });
          else if (a.kind === 'jump') g.springs[a.key].jump(a.value);
          else if (a.kind === 'shift') g.springs[a.key].shift(a.delta);
          else if (a.kind === 'setSetting') g.springs[a.key].setSetting(a.setting);
          else scheduler.advance(a.ms);
        }
        for (let i = 0; i < 100_000 && scheduler.pendingFrames > 0; i++) scheduler.frame();

        // start and rest alternate, so rest never fires twice for one motion, and every
        // motion ends in exactly one rest once all members have settled.
        expect(events.join(' ')).toBe('start rest '.repeat(events.length / 2).trim());
      }),
    );
  });
});
