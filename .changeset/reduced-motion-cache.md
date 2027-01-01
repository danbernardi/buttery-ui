---
'@buttery-ui/motion': patch
---

Read the OS Reduced motion preference once, on first use, and keep it current from the media query's `change` event, instead of asking the browser on every Derived read and every `setTarget()`. Importing the core still has no side effects.
