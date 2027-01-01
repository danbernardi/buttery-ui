---
'@buttery-ui/motion': patch
---

Springs compute their curve's natural frequency and damping ratio once when a curve starts (a Retarget, a settings change, or crossing a bound), not on every solve. Motion is unchanged.
