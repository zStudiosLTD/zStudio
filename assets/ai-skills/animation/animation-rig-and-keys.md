---
name: animation-rig-and-keys
description: Rig setup, posing and setting keyframes; set_easing.
---

### Rig Setup Workflow

```
Step 1 — Import and name every part

  import_image("head.png", name="head", templateName="HeadTemplate")
  import_image("arm_upper_r.png", name="upperArmRight", templateName="UpperArmRightTemplate")

  ... repeat for every part ...

Step 2 — Position parts on stage to form the character

  set_transform("head", x, y)
  set_transform("upperArmRight", x, y)
  ... etc ...

Step 3 — Wrap all parts into the animation container

  wrap_elements(["head","upperArmRight","lowerArmRight","handRight",
                 "upperArmLeft","lowerArmLeft","handLeft",
                 "torso","thighRight","shinRight","footRight",
                 "thighLeft","shinLeft","footLeft"],
                name="character", templateName="CharacterTemplate")
  set_container_type("character", "animation")

Step 4 — Enter the container and set pivots

  enter_container("character")
  get_context()    ← confirm currentContainer = "character"

  // head pivots at its bottom-center (neck)
  get_element("head")                           → width=80, height=120
  set_pivot("head", 40, 115)                    ← near the bottom, centered

  // upper arm pivots at shoulder
  get_element("upperArmRight")                  → width=40, height=130
  set_pivot("upperArmRight", 20, 5)             ← near the top

  // lower arm pivots at elbow
  get_element("lowerArmRight")                  → width=35, height=110
  set_pivot("lowerArmRight", 18, 5)

  // ... repeat for every part ...

  exit_container()

Step 5 — Set FPS

  set_fps(24)    ← or 30 / 60 depending on the animation style
```

### Pose and Keyframe Workflow

A keyframe records a part's current transform (position, rotation, scale, alpha) at a specific frame. Between any two keyframes the runtime interpolates smoothly.

**Basic cycle:**

```
// Go to a frame
set_frame(0)

// Pose a part
enter_container("character")
set_transform("upperArmRight", rotation=-30)   ← arm raised
set_transform("lowerArmRight", rotation=15)
set_transform("head", rotation=5)
exit_container()

// Record the pose
set_keyframe("upperArmRight", frame=0)
set_keyframe("lowerArmRight", frame=0)
set_keyframe("head", frame=0)

// Advance to the next pose frame
set_frame(12)

// Pose the opposite position
enter_container("character")
set_transform("upperArmRight", rotation=30)    ← arm lowered
set_transform("lowerArmRight", rotation=-10)
set_transform("head", rotation=-5)
exit_container()

// Record again
set_keyframe("upperArmRight", frame=12)
set_keyframe("lowerArmRight", frame=12)
set_keyframe("head", frame=12)
```

The runtime will tween between frame 0 and frame 12 automatically.

**Adding and removing frames:**

```
add_frame(frame, name?)     ← insert an empty frame at position, shifting everything after it
                               omit name to apply to all parts; or pass name to target one part
remove_frame(frame, name?)  ← delete a frame; cannot remove frame 0
```

**Setting easing between keyframes:**

```
set_easing("upperArmRight", frame=0, easing="easeInOut")
```

| Easing value | Feel |
|-------------|------|
| `none` | Instant hold — no interpolation (snaps) |
| `linear` | Constant speed throughout |
| `easeIn` | Starts slow, accelerates |
| `easeOut` | Starts fast, decelerates — good for landing / settling |
| `easeInOut` | Slow start, fast middle, slow end — most natural for character limbs |

For organic motion (walking, breathing, waving) prefer `easeInOut`. For mechanical motion (gears, doors) use `linear`. For impact (a foot hitting the ground) use `easeIn` on the way down and `easeOut` after impact.
