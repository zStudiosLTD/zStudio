---
name: character-animation
description: Animate jointed characters (walk, jump, flip, wave…) from a joint-angle spec with animate_character. Use instead of posing parts by hand.
---

## Character animation: the fast path

A character is an `animation` container whose children are jointed parts (body, upper arm, forearm, hand, thigh, shin, foot…). The timeline tweens each part on its own, so posing part by part with set_frame / set_transform / set_keyframe makes joints come apart between keyframes and takes hundreds of calls. Don't. Use these four tools instead. They work purely on the timeline: they write ordinary keyframes and never use the editor's bones.

| Tool | What it does |
|---|---|
| `rig_character` | Shows which part hangs off which (worked out from the art in the rest pose), and the IK chains. Changes nothing |
| `animate_character` | Bakes a short spec of joint angles into the timelines; joints stay attached on every frame |
| `check_animation` | Measures joint detachment, rotation spikes and the loop seam |
| `preview_animation` | One contact-sheet image of several frames, with red lines where joints come apart |

The spec is the creative part: a few keys of joint angles in degrees. The tool does the math. Spec format: skill `animation-spec`.

### Workflow

1. **Check the tree once per character.** The rest pose that every angle is measured from is frame 0 of the character's original, hand-made template:
   ```
   rig_character(name="robot")
   rig_character(name="robot", hierarchy="{\"leftHand\":\"leftArmBtm\"}")   ← try a fix
   ```
   If a fix is needed, put the same fix in every spec as `"rig": {"hierarchy": {…}}`.
2. **Make a copy for each new animation**, so the original stays intact. Exit the container first:
   ```
   duplicate_template(name="robot")       → returns the copy's name and templateName
   rename_template(oldName="<copy's templateName>", newName="RobotJumpTemplate")
   ```
   In every spec for the copy, set `"rig": {"restFrom": "RobotTemplate"}` (the original). Then re-baking stays measured from the true rest pose even after the copy's own frame 0 has changed.
3. **Write the spec and bake it:**
   ```
   animate_character(name="RobotJumpTemplate", spec="{\"rig\":{\"restFrom\":\"RobotTemplate\"},\"frames\":90,\"loop\":true,\"keys\":[…]}")
   ```
   The result includes `check` (as the editor plays it) and `keyframes` (how many were written). `maxDriftPx` should be about 2× the tolerance or less. A `ik_reach` warning means a pinned foot or hand can't reach its target: lower the root (bigger dy) or move the target.
4. **Look once:** `preview_animation(name="RobotJumpTemplate", count=10, restFrom="RobotTemplate")`. Judge the poses, adjust angles in the spec, and run animate_character again; it replaces the previous bake. Don't preview after every tweak.
5. **Check z-order before calling it done.** Baking never changes layering, and duplicate_element / move_element put new parts on top of the stack. List the container's children (`list_elements(parent=…)`, index 0 = back) and order them by depth: far-side limbs → body/torso → near-side limbs, with arms over any body mass they swing in front of. For added body parts (e.g. a centaur's horse body), the far legs go behind it, the near legs and both arms in front. Then look at one or two frames where limbs cross the body (enter the container, set_frame, capture_scene) to confirm. If parts were reordered or moved, check that the `restFrom` template's frame 0 is still the rest pose (rig_character) and bake again.
6. Save when the user is happy (save_scene).

### Rules of thumb

- **Learn the signs on a new character before choreographing.** Bake a 2-key spec that turns one joint +30 and preview it. + is clockwise on screen. For a hanging limb on a character facing right, + swings it backward.
- **Pin feet** with `ik` whenever they touch the ground (crouch, landing, walking), and hands on the floor (handstands, push-ups). Pinning that starts or stops at a key blends in or out over that segment.
- **Set `bend`** for every pinned chain. A nearly straight arm or leg can otherwise flip its elbow or knee in one frame.
- **Loops:** set `loop: true` and make the last key `f = frames` with frame 0's pose, for a seamless loop with no duplicate frame.
- **Fixing an existing animation:** check_animation shows how bad it is. Then write a spec for the motion you want and bake over it; don't nudge parts by hand.
- **Never announce an animation as done without the z-order check (step 5).** A walk with perfect joints still looks wrong if an arm slides behind the body or a far leg draws over it.
- **Keyframes go only where they're needed.** Each part gets a key wherever zStudio's own tween would stray more than `tolerance` px (default 1); in between, the editor tweens with the easing that fits. `tolerance=0` puts a key on every frame (exact), and a larger value gives lighter timelines with a little joint drift. To change the motion, change the spec and bake again rather than editing keys by hand.
