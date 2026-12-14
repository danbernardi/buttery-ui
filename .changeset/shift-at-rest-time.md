---
'@buttery-ui/motion': patch
---

Fix a leap on the first frame of a move that starts right after a Shift or Jump at Rest of a drawn Spring: the draw's frame job held the loop at the time of its last frame, however long ago, so the new move started from that stale time. A Jump or Shift at Rest now reads the time first, as any reading does.
