---
name: animation-hierarchy
description: Hand-posing connected parts with set_keyframe. For jointed characters use character-animation instead.
---

### Connecting Parts — Hierarchical Motion

**For jointed characters (limbs, walk cycles, jumps, flips), use skill `character-animation` instead of this page.** Its animate_character tool keeps every joint attached on every frame from a short spec. This page covers simple hand-posed motion only.

zStudio's animation rig is **flat** (all parts are direct siblings inside the animation container). There is no parent-child bone hierarchy like Spine. Each part moves independently in stage space.

This means:
- Rotating `upperArmRight` does NOT automatically carry `lowerArmRight` with it.
- You must explicitly keyframe every part that should appear connected.
- At each pose frame, rotate the upper arm AND re-position the lower arm to attach to it naturally.

**Practical strategy:** pose from root to tip. At each keyframe:
1. Pose the torso / body.
2. Pose the upper arms (shoulder joints).
3. Pose the lower arms (elbow joints) to attach to the upper arms.
4. Pose the hands (wrist joints).
5. Repeat for legs.

**Multi-select pivot trick** (editor-only, not available via MCP):

When multiple parts must swing together around one joint (e.g. the whole arm swings from the shoulder), use the editor:
1. Enable `multiSelectPivotResets`.
2. Select all parts in the chain (upper arm, lower arm, hand).
3. Reset their pivots to the shoulder position.
4. Rotate/pose as a group and keyframe all at once.
5. Deselect — each part's pivot snaps back to its own joint.

### Walking Cycle Example

A simple two-frame walk cycle (frame 0 = left leg forward, frame 12 = right leg forward, frame 24 = loop back to 0):

```
// Frame 0 — left leg forward, right leg back, left arm back, right arm forward
set_frame(0)
enter_container("character")
set_transform("thighLeft",  rotation=-35)   ← forward
set_transform("shinLeft",   rotation=15)    ← slight knee bend
set_transform("footLeft",   rotation=-10)   ← foot angled up
set_transform("thighRight", rotation=25)    ← back
set_transform("shinRight",  rotation=20)    ← knee bent (trailing leg)
set_transform("footRight",  rotation=10)
set_transform("upperArmLeft",  rotation=30)   ← back (opposite to leg)
set_transform("upperArmRight", rotation=-30)  ← forward
exit_container()
set_keyframe("thighLeft",  frame=0)
set_keyframe("shinLeft",   frame=0)
set_keyframe("footLeft",   frame=0)
set_keyframe("thighRight", frame=0)
set_keyframe("shinRight",  frame=0)
set_keyframe("footRight",  frame=0)
set_keyframe("upperArmLeft",  frame=0)
set_keyframe("upperArmRight", frame=0)

// Frame 12 — swap legs and arms
set_frame(12)
enter_container("character")
set_transform("thighLeft",  rotation=25)    ← now back
set_transform("shinLeft",   rotation=20)
set_transform("footLeft",   rotation=10)
set_transform("thighRight", rotation=-35)   ← now forward
set_transform("shinRight",  rotation=15)
set_transform("footRight",  rotation=-10)
set_transform("upperArmLeft",  rotation=-30)
set_transform("upperArmRight", rotation=30)
exit_container()
set_keyframe("thighLeft",  frame=12)
... etc ...

// Frame 24 — same as frame 0 (creates a seamless loop)
set_frame(24)
enter_container("character")
set_transform("thighLeft",  rotation=-35)
... repeat frame 0 poses ...
exit_container()
set_keyframe("thighLeft",  frame=24)
...

// Apply easeInOut to all keyframes for natural limb motion
set_easing("thighLeft",  frame=0,  easing="easeInOut")
set_easing("thighLeft",  frame=12, easing="easeInOut")
set_easing("thighRight", frame=0,  easing="easeInOut")
... etc ...
```
