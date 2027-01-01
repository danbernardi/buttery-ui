---
'@buttery-ui/motion': patch
---

`useGroup` leaves a member that was moved directly (dragged, Jumped, Retargeted or Coasting) alone when a render changes only another member. It used to send that member back to its own unchanged target. The member still Retargets when its own target changes.
