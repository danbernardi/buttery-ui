---
'@buttery-ui/motion': minor
---

Springs and Groups gain `atRest`, which reads whether they are at Rest now (for a Group, every member). `usePresence` waits on it, and its parameter type is named `ExitMotion`. `useDerive` no longer leaves a Derived value subscribed when React throws a render away (Strict Mode's second call, a render that never commits). The core entry's size budget rises to 3 kB.
