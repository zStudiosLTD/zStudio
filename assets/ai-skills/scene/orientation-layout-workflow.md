---
name: orientation-layout-workflow
description: Step-by-step workflow for laying out a scene in both orientations.
---

### Recommended Scene Layout Workflow

**When building a new scene from scratch, both portrait AND landscape are required. Proceed to the second orientation automatically without waiting for the user to ask.**

**When editing an existing scene (repositioning, resizing, or adjusting existing elements), work in the current orientation only unless the user explicitly requests both.**

For new scene creation, use this sequence:

```
1. set_resolution(720, 1280)                      ← start in portrait
2. Layout all TOP-LEVEL stage assets in portrait (position, scale, pivot)
   — internal children (button states, img inside asset, etc.) need no special treatment
3. rotate_orientation()                            ← switch to landscape (1280×720) — DO THIS AUTOMATICALLY, DO NOT STOP
4. imprint_orientation()                          ← copies every top-level element's
                                                    portrait transform to landscape as
                                                    a starting baseline (recursively
                                                    stamps children too so their
                                                    landscape slot is also populated)
5. Adjust landscape transforms for TOP-LEVEL elements only with set_transform
   — landscape is wider and shorter, so:
     • bg: refit scale/position to fill 1280×720
     • UI clusters: move from bottom to sides
     • reelArea: center horizontally, move up
     • buttons: redistribute horizontally
   — do NOT call set_transform on button states, img children, etc.
   — do NOT call save_scene or test_scene here; that is the user's decision
6. rotate_orientation()                            ← switch back to portrait to verify
7. Verify portrait layout still looks correct
```

**After finishing step 5, rotate back to portrait and check it before reporting complete.** Use `get_global_position` on the key elements; call `capture_scene` only if you're still in doubt about how it looks (see skill `capture-scene`).

**`imprint_orientation`** — what gets imprinted:

| Call | What gets imprinted |
|------|---------------------|
| `imprint_orientation(names=[...])` | Only the named elements (preferred) |
| No names, elements selected | Only the selected elements |
| No names, nothing selected | All top-level scene children (`assetsHolder.children`) |

Without names, the entered container context does NOT restrict its scope — it imprints top-level elements wherever you are.

**Imprinting button internals (MANDATORY rule):**

**After making ANY transform changes inside a `btn`, `toggle`, or `scrollbar` container, you MUST call `imprint_orientation(names=[...the children...])` before exiting the container. This is required every time, unless the user explicitly says to skip it.**

When you finish setting up the internal layout of a button (state pivots, positions, scales) in one orientation and want to propagate to the other:

1. **Enter the button container**: `enter_container("spinBtn")`
2. **Imprint the direct child states by name**: `imprint_orientation(names=["upState","downState","overState","disabledState"])` → ONLY those children are copied to the other orientation
3. **Exit**: `exit_container()`

**CRITICAL warnings:**
- **Always pass the children's names to `imprint_orientation` from inside a container.** Without names (and no selection), the call will imprint ALL top-level scene elements, overwriting the other orientation's button/element stage positions regardless of where you are in the hierarchy.
- **Never call `imprint_orientation()` without names while inside a button context** — it will copy the button containers' landscape positions to portrait (or vice versa), placing them off-screen.
- If you exit the button first and then imprint the button instance from its parent context, `imprint_orientation()` will copy the **button's position on the stage** to the other orientation — not its internal state layout. The two orientations need different button positions, so this would be wrong.
- Correct rule: imprint from INSIDE the container, naming the state children.
