---
'@buttery-ui/motion': minor
---

Add `group(initial, setting?, options?)`: several named Springs (such as x, y, scale) that share one setting, are set together, and rest together.

- `group.setTarget({ x, y })` moves only the keys given, with an optional per-key Velocity handoff (`{ velocity: { x } }`). It returns a promise that resolves `{ finished: true }` once the whole Group is at Rest, or `{ finished: false }` as soon as a member it set is interrupted. It never rejects.
- `group.on('start' | 'rest', listener)`: `rest` fires once per motion, when the last moving member comes to Rest.
- `group.setSetting(setting)` changes every member's setting mid-flight.
- `group.springs.x` is a full Spring: it can be read, set or given its own physics, and the Group still tracks it.
- `group.value`, `group.velocity` and `group.target` read every member by key.
- New types: `Group`, `GroupEvents`, `GroupOptions`, `GroupSetTargetOptions`.

The core size budget rises from 1.5 kB to 1.8 kB.
