---
name: validation
description: Read result and warnings in each change reply; verify with get_element only when warned or unsure.
---

## Validating Changes — Read the Reply, Verify Only When Warned

**Change tools already verify for you.** `set_transform`, `set_size`, `move_element`, the create and import tools, `duplicate_element`, `wrap_elements` and `create_component` reply with:

- `result` — where the element really ended up: `bounds` (stage pixels, current orientation), `onScreen` (`inside` / `partial` / `outside`), `visible` (through every ancestor), `parent`.
- `warnings` — present **only** when something looks wrong: `OFF_SCREEN`, `PARTLY_OFF_SCREEN` (says which edge and by how much), `HIDDEN` (names the hidden ancestor), `ZERO_SIZE`, `EXTREME_SCALE`, `NAME_CLASH`, `TEXTURE_MISSING` (an image failed to load), `EMPTY_TEXT`, `SHARED_TEMPLATE` (you added a child inside an instance of a shared template, so every instance got it — undo, and place it as a sibling instead), and `OFF_SCREEN_OTHER_ORIENTATION` (entirely off screen in the orientation you're not viewing — `rotate_orientation` to fix it there).

Read them on every reply. **No `warnings` means the change landed as intended — do not call `get_element` to double-check.** When a warning appears, fix it right away (it usually tells you how), or tell the user if it is intended. A not-found error suggests the closest existing name ("did you mean …").

**Batch all transforms for a task into a single response.** Do not call `set_transform`, pause, call `get_element` to verify, then move to the next element. That pattern multiplies round-trips by 2× for every element and is the primary cause of slow sessions.

### Default approach — batch then spot-check

1. Compute all positions from the reference image or task description.
2. Call `set_transform` (and any other transforms) for **all** elements in one response.
3. Read each reply's `result` and `warnings`. Only follow up on the elements that came back with warnings.

### When to verify individually

Only call `get_element` immediately after an action when the action has **unpredictable side effects**:

| Action | Verify because... |
|--------|------------------|
| `wrap_elements` | New container is placed at bounding-box top-left — its `result.bounds` shows where; check children only if you will reposition them |
| `enter_container` + structural changes | Confirm context and that children landed correctly |
| Element reported "off screen" by user | Check both orientation slots with `get_element` |

**Do NOT call `get_element` after every `set_transform`, `set_pivot`, or `imprint_orientation`.** These are deterministic operations — if you set x:100 it lands at x:100.

### wrap_elements position check

After `wrap_elements`, read the new wrapper's `result.bounds` before positioning it — the bounding-box origin may surprise you.

### "Elements running off screen" root cause

The most common cause of elements disappearing or appearing at wrong positions:
1. `set_transform` was called in the wrong orientation (landscape vs portrait slot)
2. `imprint_orientation` was called without a selection, overwriting all top-level positions
3. `wrap_elements` shifted the coordinate origin and child positions were not recalculated

When an element is "completely off" — call `get_global_position(name=…)` in each orientation and read `onScreen`. `get_element`'s x/y are relative to the parent, so only for a top-level element can you compare them with the canvas size.

### When still in doubt

Use the cheapest check that can answer the question:

1. A tool's own reply: `ok`, `result` and `warnings`.
2. `get_element` or `get_global_position`: exact values (see skill `global-position`).
3. `capture_scene`: the costly last resort, for visual doubts the data can't settle (see skill `capture-scene`). Never routine.
