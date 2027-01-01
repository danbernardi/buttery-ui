---
'@buttery-ui/motion': patch
---

The README and TSDoc now cover what the 0.3.0 review found wrong or missing; behavior doesn't change. `tilt()` and `stretch()` stay neutral while their Spring is dragged, so the docs show a second Spring that chases it and drives the Effect. The `autoSize()` examples never draw a size below 0, and make collapsed content `inert`. Also documented: `touch-action` for touch drags, a wrapper element for `useLayout` with `useDraw`, when `useDerive` recomputes, which sources trigger a redraw, drawing while time is paused, and starting styles for server-rendered HTML. README links work from npm.
