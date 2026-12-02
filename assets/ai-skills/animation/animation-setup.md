---
name: animation-setup
description: Before animating: understand the assets, structure requirements, the joint rule for pivots.
---

## Animation Panel (keyframes)

**Animating a jointed character (walk, jump, flip, gesture)?** Set up the parts and pivots as below, then use skill `character-animation`; don't pose part by part.

zStudio's animation system works like classic Adobe Animate keyframe animation: you position each part, record a keyframe, advance the playhead, reposition, record again. The runtime interpolates (tweens) automatically between keyframes.

### Before You Start — Understand Your Assets

**This is the single most important prep step and the biggest token-saver.**

Before touching the timeline, read every image in the animation and build a mental model of what you are working with. Use the `Read` tool on each image file — Claude is multimodal and can see the artwork directly.

```
Read("/path/to/head.png")
Read("/path/to/arm_upper.png")
Read("/path/to/arm_lower.png")
...
```

From each image determine:
1. **What body part / object it represents** — head, upper arm, torso, foot, wheel, etc.
2. **Which edge connects to the parent** — the shoulder end of an upper arm, the hip end of a thigh, the base of a head
3. **Where the rotation joint sits** in the image's pixel space — this becomes the pivot

**Descriptive instance names are critical.** The AI needs to call tools by element name on every operation. Vague names like `instance_003` force extra `list_elements` and `get_element` calls to re-identify parts. Precise names like `head`, `upperArmRight`, `shinLeft` make every subsequent call cheaper and less error-prone. **Name every part the moment it is imported, before doing anything else.**

### Structure Requirements

- The **parent container** must have type `animation` (set via `set_container_type`).
- Its **direct children must be containers** (type `asset`) — not raw images. Each child is the two-level wrapper-over-image structure created by `import_image`.
- The animation system records keyframes for each **named child container**. The child name in the timeline data must exactly match the instance name — a mismatch silently skips that part.

### Pivot Placement — The Joint Rule

**The pivot of each part must be placed at the real-world joint that part rotates around.** This is the single most impactful decision in a character animation rig.

The pivot is expressed in the container's **local pixel space** — i.e., how far from the image's top-left corner the joint sits in the source artwork.

**Anatomy guide — where to put the pivot:**

| Body part | Pivot location |
|-----------|---------------|
| Head | Bottom-center — at the base of the neck, so the head nods and turns around the neck |
| Upper arm | Top of the arm — at the shoulder socket |
| Forearm / lower arm | Top of the forearm — at the elbow |
| Hand | Top of the wrist — at the wrist joint |
| Thigh / upper leg | Top of the thigh — at the hip socket |
| Shin / lower leg | Top of the shin — at the knee |
| Foot | Back of the foot / heel — at the ankle |
| Torso / body | Center or bottom — depends on the motion; if the body bobs, center is natural |
| Tail segment | The end that connects to the body / previous segment |
| Jaw / mouth | Corner of the jaw hinge |
| Door | The hinge edge (left or right) |
| Wheel | Center of the wheel |
| Pendulum | The top pivot point |

**Wrong pivot → wrong motion.** A foot with pivot at its center rocks awkwardly. A foot with pivot at the ankle swings naturally as the leg moves. Always derive pivot from the physics of real-world joint movement.

**How to find the joint pixel coordinates:**

```
get_element("upperArmRight")    ← returns width, height
```

Estimate from the image (use Read to look at it): the shoulder socket is typically near the top of the upper-arm image, slightly left or right of center depending on the art. Example: a 60×180 upper arm image → shoulder socket at approximately (30, 8).

```
set_pivot("upperArmRight", 30, 8)
```

`set_pivot` moves the pivot AND keeps the part visually in place — the element does not jump.
