---
name: animation-spec
description: The JSON spec animate_character takes - keys of joint angles, root motion, IK-pinned feet, easing, loops - with a jump example.
---

## animate_character spec

A JSON object, passed as a string. Angles are **degrees, as changes from the rest pose** (frame 0 of the rigged template). Offsets are px; +y is down.

```json
{
 "rig": {"restFrom": "RobotTemplate"},
 "frames": 90, "loop": true,
 "rootPivot": [50, 110],
 "bend": {"rightFoot": -1, "leftFoot": -1},
 "keys": [
  {"f": 0,  "ease": "easeInOut", "reset": true, "ik": {"rightFoot": "rest", "leftFoot": "rest"}},
  {"f": 18, "ease": "easeIn", "root": [0, 30, 6],
   "j": {"head": -8, "rightArmTop": 40, "leftArmTop": 40},
   "ik": {"rightFoot": "rest", "leftFoot": "rest"}},
  {"f": 40, "ease": "easeIn", "root": [0, -95, 0],
   "j": {"rightArmTop": -160, "leftArmTop": -150, "rightLegTop": -55, "rightLegBtm": 85, "leftLegTop": -45, "leftLegBtm": 75}},
  {"f": 60, "ease": "easeOut", "root": [0, 4, 2], "j": {"rightArmTop": -50, "leftArmTop": -45},
   "ik": {"rightFoot": "rest", "leftFoot": "rest"}},
  {"f": 90, "reset": true, "ik": {"rightFoot": "rest", "leftFoot": "rest"}}
 ]
}
```

| Field | Meaning |
|---|---|
| `rig` | Optional. `restFrom`: the original template whose frame 0 is the rest pose (set it on copies). `hierarchy`: child → parent fixes. `root`: root part |
| `frames` | Timeline length; frames 0..frames-1 are written |
| `loop` | With true, a key at `f = frames` is allowed: the wrap target, matching frame 0, and not written |
| `rootPivot` | Point the root turns around, in template space at rest; use the hips. Default: the root's own pivot |
| `keys[].f` | Frame. The first key must be 0 |
| `keys[].ease` | Shapes the segment AFTER this key: linear, easeIn, easeOut, easeInOut, none |
| `keys[].reset` | Return every joint and the root to rest before applying this key |
| `keys[].root` | `[dx, dy, rotation]` of the root (body). Rotation is cumulative: a backflip goes to -360, two spins to -720 |
| `keys[].j` | Part → angle relative to its parent's. Parts not listed keep their previous key's value |
| `keys[].ik` | End part of an IK chain → `"rest"`, `"hold"` (where it is at this key) or `[x, y]` |
| `bend` | IK chain end → +1/-1: which way the knee or elbow bends. Without it, a straight limb's bend can flip |
| `keys[].place` | Part → `[x, y, rotation]`: detach the part and put its pivot here (template space), turned that many degrees from its rest angle (cumulative). Its children follow it |

### IK (pinned hands and feet)

The IK chains are listed by rig_character, e.g. `rightFoot: rightLegTop > rightLegBtm > rightFoot`.
- Between two keys that pin the same part, its target is interpolated and IK runs on every frame. Same target = planted.
- Pinning on one key but not the next (or the reverse) blends out of (or into) the pin across that segment: a foot lifting off or touching down, with no snap.
- **In-place walk:** move the standing foot's target backward along the ground (a treadmill), and arc the swinging foot's target through 3–4 keys.
- While pinned, the end part's `j` is its angle relative to its REST WORLD angle (0 = foot flat on the ground).

### Detached parts (throw, drop, hand over, pick up)

`place` takes a part off its joint, e.g. a robot taking its head off and tossing it.
- Between two keys that both place a part, it moves freely: up with `easeOut`, down with `easeIn` for a throw arc, and spin by growing the rotation (360, 720…).
- A key without `place` after one with it blends the part back onto its joint. Set its last placement exactly at its rest spot so it lands cleanly.
- To carry it, pin both hands with `ik` to points beside it on the same keys.
- animate_character's check ignores a joint while it's deliberately open. check_animation, which has no spec, reports it as drift.

### Tips

- A turn of more than 25° per frame looks snappy: spread big swings over more frames.
- Arms swing opposite to the legs in a walk. The body bobs: lowest at contact, highest when passing.
- After a flip, the landing keys keep the cumulative rotation (e.g. -360); the final reset brings it back to rest.
