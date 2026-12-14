---
'@buttery-ui/motion': minor
---

Add `timeControl(scheduler?)`, which controls engine time for every Spring on a scheduler (the default one when none is given). Set `timeScale` to slow motion down (`0.25`) or speed it up (`2`); changing it mid-flight keeps every Spring's position and velocity continuous. `pause()` freezes all motion and stops requesting frames, `resume()` continues from where it was, and `step(ms?)` pauses if needed and advances exactly one frame (1000 / 60 ms at the current Time scale by default).
