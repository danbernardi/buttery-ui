---
'@buttery-ui/motion': patch
---

A Spring is one object with shared methods instead of about 20 closures, so it takes much less memory and a frame costs less, most of all with thousands of Springs. Methods still work when taken off the Spring (`const { setTarget } = x`). The Spring object itself looks different at runtime: its methods and readings are getters on its prototype, so `{ ...x }`, `Object.keys(x)` and `JSON.stringify(x)` no longer give them, and a method can't be replaced by assignment (`x.setTarget = fn` throws). The measured gain of this and the other speed changes in this release is in the [performance ledger](https://github.com/danbernardi/buttery-ui/blob/main/packages/motion/bench/LEDGER.md).
