---
'@buttery-ui/motion': patch
---

A Spring converts its setting to physics once per setting, not on every `setTarget()`, `coast()` or settings change, which makes interrupt storms cheaper. A setting is now read once, when given: to change it, call `setSetting()` rather than changing the object passed.
