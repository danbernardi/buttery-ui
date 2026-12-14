---
'@buttery-ui/motion': minor
---

Add Reduced motion at the engine level.

- `isReducedMotion()` reports whether it is in effect. By default it follows the OS `prefers-reduced-motion` preference, read live, so it reacts when the preference changes. The preference is read only when first needed, never at import, and is `false` where there is no browser.
- `setReducedMotion(setting)` sets it for the whole engine: `true` or `false` forces it on or off, `'system'` follows the OS again, and any `{ matches }` object (such as a `MediaQueryList`, or a fake in tests) can be followed instead.
- A new `reducedMotion` option on `spring()` and `group()` picks what each Spring does in Reduced motion: `'snappy'` (the default) moves with the `snappy` Preset, with no overshoot; `'instant'` Jumps straight to each Target, resolving `{ finished: true }` at once; `'keep'` moves as usual, for motion that is itself the content. It applies from each new Target, so a move already under way finishes as it started.
- `stretch` and `tilt` stay neutral (`1`/`1` and `0`) in Reduced motion, and turn neutral the moment it turns on, even mid-flight or while time is paused: a Derived value now also recomputes once when Reduced motion turns on or off.

The core size budget rises from 2.4 kB to 2.5 kB.
