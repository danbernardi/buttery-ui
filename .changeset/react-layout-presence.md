---
'@buttery-ui/motion': minor
---

`@buttery-ui/motion/react` gains `useLayout` and `usePresence`. `useLayout(ref, setting?, options?)` measures an element after every commit and plays a Layout animation for any change in its Layout box, with no manual snapshot: a change mid-animation is a Shift, and scrolling plays nothing. `usePresence(open, springs)` keeps a subtree mounted after `open` turns `false` until the given Springs and Groups reach Rest, then unmounts it with one re-render; opening again mid-exit keeps it mounted. Neither re-renders per frame. The React entry's size budget rises to 4.1 kB.
