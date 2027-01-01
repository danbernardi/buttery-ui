---
'@buttery-ui/motion': patch
---

Invalid input now throws a `RangeError` or `TypeError` where it is given, in production too, with a message that names the option, the value received and what is valid. Calls such as `setTarget(NaN)`, `duration: 0`, `bounce: 1` and `restDistance: 0` used to run the frame loop forever with no error. Checked are initial values, Targets, Jumps, Shifts and velocities (finite numbers), `duration`, `stiffness`, `damping`, `mass`, `restDistance` and `restSpeed` (finite and above 0), `bounce` (between -1 and 1, both excluded) and Preset names. A call that throws changes nothing, and a Group checks every member before it moves any. For a change with no motion, call `jump()` instead of passing `duration: 0`. A `NaN` passed to `useSpring` or `useGroup` throws inside React.
