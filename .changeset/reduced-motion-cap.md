---
'@buttery-ui/motion': patch
---

In Reduced motion, a Spring never passes its Target, however fast it was thrown. Its velocity toward the Target is capped at the most that doesn't overshoot, at every start of a spring move: a Velocity handoff, a Retarget, a setting change, and a Coast that meets its bound (which now stops there) or starts beyond it. Position is still continuous, but velocity may drop at that moment. Velocity away from the Target, Springs with `reducedMotion: 'keep'`, and motion with Reduced motion off are unchanged.
