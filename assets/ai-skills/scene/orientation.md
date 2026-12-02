---
name: orientation
description: Portrait and landscape slots, imprint_orientation, coordinate system and anchoring.
---

## Responsive Positioning — Portrait AND Landscape (CRITICAL)

zStudio maintains **two separate transforms** for every container — one for portrait and one for landscape.

- **Only top-level stage elements need deliberate portrait AND landscape placement.** Internal children (button states, image children inside a container, etc.) are identical in both orientations — their local transforms relative to their parent do not change.
- Use `rotate_orientation` to toggle between portrait (720 × 1280) and landscape (1280 × 720).
- Setting `set_transform` in portrait does NOT affect the landscape slot, and vice versa.
- **Never assume positioning one orientation covers the other for top-level elements.**
- Guide/template assets must still have their **off-screen position set in both orientations**. A position of x=−2000 written in portrait stays at x=0 in landscape (and vice-versa) unless you explicitly set it in each orientation. **Immediately after creating or flagging a guide asset, set its offstage position in the current orientation, then `rotate_orientation`, set it again, then `rotate_orientation` back.** Skipping this leaves the asset sitting at (0, 0) on the stage in whichever orientation you didn't set, covering the scene in the editor.

### Orientation and context

You already called `get_orientation()` at startup — do not call it again before each `set_transform`. Use the value you already have. Only call it again if you have rotated the orientation mid-session and need the new canvas dimensions.

Call `get_context()` only if you genuinely do not know which container you are currently inside. If you just called `enter_container("X")`, you are inside X — do not waste a round-trip confirming it.

**Exception:** When multiple containers share identical child names (e.g. every btn has `upState`, `downState`) and you need to be certain which one is active, call `get_context()` once before the operation.

## Coordinate System

- (0, 0) is the **top-left corner of the canvas**.
- Children live in the **local coordinate space** of their parent. A parent at x:100, y:100 — its child at x:0, y:0 appears at stage position x:100, y:100.
- After using `wrap_elements`, child positions become relative to the new container's origin.
- `set_transform` coordinates are always in the parent's local space.

## Anchoring (Stage vs Device Coordinates)

By default, all assets are positioned relative to the **stage** (the fixed-size canvas).

When an asset is marked as **anchored**, its position is expressed as a **percentage of the device screen dimensions** — not the stage. At runtime, the actual pixel position is computed from the real device size.

- Use anchoring for UI elements that must stick to screen edges on all device sizes.
- Anchoring is per-orientation: an asset can be anchored in portrait but not in landscape.
- The **pivot point** is crucial when anchoring. The x/y position refers to the pivot's location. To anchor content to the right edge of the screen, place the pivot to the right of all content and set the anchor to 100% of screen width.
- To anchor: position the element (set_transform), then `set_screen_anchor(name="hud", anchored=true)` at frame 0. Its current position becomes the stored screen percentage (returned as `screenPercent`). It applies to the current orientation only — `rotate_orientation` and anchor again for the other one. Children of an animation container cannot be anchored.
