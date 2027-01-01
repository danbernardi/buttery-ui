# Buttery UI

A spring-based motion engine, built so that every animation can be interrupted mid-flight without a jump, plus a set of **Recipes** that show how to use it.

## Language

### Motion

**Spring**:
A value that moves toward its **Target** following damped spring physics, or **Coasts** on its velocity, so its position and velocity are known at every instant.
_Avoid_: Tween, animation, transition

**Target**:
The value a **Spring** is currently moving toward.
_Avoid_: Destination, end value, to

**Retarget**:
Giving a moving **Spring** a new **Target**: it continues from its current position and velocity, with no jump and no restart. In **Reduced motion**, velocity toward the new Target may drop so it never overshoots.
_Avoid_: Restart, cancel, override

**Interruption**:
Any input that changes a **Spring**'s course before it reaches **Rest**: a **Retarget**, a **Coast**, a **Jump**, or a **Catch**.

**Jump**:
Moving a **Spring** straight to a value, with no motion and zero velocity.
_Avoid_: Set, snap, teleport

**Shift**:
Moving a **Spring**'s position and **Target** by the same amount while keeping its velocity, so a change of reference frame (such as a layout change) causes no visible jump.
_Avoid_: Displace, rebase, offset

**Rest**:
The state of a **Spring** that has stopped, at its **Target** or at the end of a **Coast**, close enough in both position and speed to count as stopped.
_Avoid_: Done, complete, finished, idle (the one exception: the `{ finished }` result of a `setTarget` promise, whose shape the spec fixes)

**Coast**:
A move in which a **Spring** glides on its velocity and slows at a steady deceleration rate until it stops at its **Projection**, with no spring force pulling it.
_Avoid_: Decay, inertia, glide, momentum, fling

**Group**:
Several **Springs** that share one physics setting and are set together, counting as at **Rest** only once all of them are.
_Avoid_: Vector spring, multi-spring

**Derived value**:
A value computed from the position and velocity of one or more **Springs** (or other **Derived values**), recomputed whenever they move.
_Avoid_: Computed, transform, mapped value

**Sample**:
The position and velocity of a **Spring** or **Derived value** at one instant, as drawn in one frame.
_Avoid_: Snapshot, state, frame, motion

**Effect**:
A ready-made **Derived value** driven by velocity, such as stretch or tilt, that makes motion feel physical.
_Avoid_: Modifier, filter

**Preset**:
A named spring physics setting described by how it feels (snappy, smooth, bouncy, gentle).
_Avoid_: Temperature, easing, curve

**Velocity handoff**:
Starting a **Spring** with velocity measured elsewhere, usually from a **Release**, so motion continues instead of starting from a standstill. In **Reduced motion**, velocity toward the **Target** may drop so it never overshoots.
_Avoid_: Momentum transfer, inertia

**Layout animation**:
Turning a change in an element's **Layout box** into spring motion from where it was to where it now is.
_Avoid_: FLIP, auto-animate, magic move

**Layout box**:
An element's position and size within its scroll containers, so scrolling the page or a container it sits in doesn't change it. A change in Layout box is what a **Layout animation** animates.
_Avoid_: Bounding box, rect, viewport position

**Layout delta**:
How far a **Layout animation** draws an element from its **Layout box**: the difference in position and size, which springs to zero as the element reaches its box.
_Avoid_: Offset, displacement, inverse

**Presence**:
An element staying on screen after it has been removed, until its exit motion comes to **Rest** where it was last sent. A **Catch** holds it on screen: being stopped on the way is not arriving.
_Avoid_: Exit animation, unmount delay

**Time scale**:
How fast time passes for the engine relative to real time, used to slow down, pause or step through motion.
_Avoid_: Speed, playback rate

### Gesture

**Catch**:
Pressing on an element while its **Spring** is moving, which stops it under the pointer.
_Avoid_: Grab, interrupt

**Release**:
The end of a drag, carrying the pointer's velocity at that moment.
_Avoid_: Drop, drag end, let go

**Projection**:
Where a **Coast** with a given velocity comes to **Rest**; used to choose a **Snap point** on **Release**.
_Avoid_: Prediction, momentum target

**Snap point**:
One of the positions a dragged element may come to **Rest** at.
_Avoid_: Stop, detent, anchor

**Flick**:
A **Release** faster than the flick velocity, which advances at least one **Snap point** in its direction, even when its **Projection** lands back on the Snap point it started nearest to.
_Avoid_: Swipe, fling

**Rubber band**:
Resistance applied when a drag goes past its allowed range, so the element follows less and less the further it goes.
_Avoid_: Overscroll, elastic, overdrag

### Library

**Reduced motion**:
The mode, following the user's OS setting by default, in which **Springs** settle with no overshoot, losing any velocity toward the **Target** that would carry them past it, and velocity-driven effects are switched off.
_Avoid_: Cold butter mode

**Buttery element**:
An HTML or SVG element whose styles are bound to **Springs** and **Derived values**, so it shows their motion without re-rendering. It never names a **Target**.
_Avoid_: Motion component, animated component, wrapper

**Recipe**:
A complete, documented component or interaction built on the motion engine to show one way of using it; an example to learn from, not the product.
_Avoid_: Component library, widget

**Configurator**:
The interactive docs tool where a person tunes a spring by feel against a live preview and gets a **Snippet** back.
_Avoid_: Visualizer, playground, editor

**Snippet**:
The short, paste-ready code the **Configurator** produces: a spring setting plus the minimum setup to use it.
_Avoid_: Recipe, template, example
