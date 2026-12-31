---
'@buttery-ui/motion': patch
---

A Spring is one object with shared methods instead of about 20 closures, so it takes much less memory and a frame costs less, most of all with thousands of Springs. Methods still work when taken off the Spring (`const { setTarget } = x`). They and the readings now live on the Spring's prototype, so copying a Spring with `{ ...x }` no longer copies them.
