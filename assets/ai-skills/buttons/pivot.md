---
name: pivot
description: Registration point and pivot — how x/y relate to the pivot.
---

## Registration and Pivot

The pivot point is the reference corner for an element's x/y position. It defaults to the top-left (0, 0) of the element's bounding box, but can be placed anywhere.

**Pivot rules by context:**

- **fullScreen direct children** — must have pivot at (0, 0) top-left. The fullScreen scaling code relies on this; any other pivot breaks runtime layout.
- **Button states** (upState / downState / overState / disabledState) — set pivot to the **center** of the element so all states are centered on the same point in the parent container. Use `set_pivot("upState", w/2, h/2)` after measuring the element's dimensions.
- **Anchored elements** — pivot is the point that snaps to the anchor percentage. Move it to match intent: pivot at the right edge of an element anchored to 95% screen width keeps it flush to the right on any device.
- **All other elements** — pivot is a design choice. Top-left is a sensible default, but center or any other point is valid.

**Multi-select pivot sharing (editor only):**

When multiple elements are selected, each one rotates and scales around its own individual pivot. However, you can reset all selected pivots to a single shared point — they will then all rotate/scale as a group around that one point.

The **`multiSelectPivotResets`** toggle controls what happens when you deselect:
- **OFF (default)**: pivot points stay at the shared location after deselecting.
- **ON**: pivot points snap back to their original individual positions when you deselect.

Enable `multiSelectPivotResets` when animating connected body parts (e.g. shoulder → arm → hand). Workflow:
```
1. Select the shoulder, arm, and hand elements together.
2. Reset their pivots to the shoulder joint position (shared pivot).
3. Rotate them all together around the shoulder — keyframe the pose.
4. Deselect → each element's pivot snaps back to its own joint
   (shoulder piece → shoulder joint, forearm piece → elbow, hand piece → wrist).
5. Now animate the forearm alone: its pivot is already at the elbow.
```

This is not available via MCP — it is an editor-only interaction mode.

**Two pivot tools — always use `set_pivot` (which calls `setNewPivot` internally):**

- `set_pivot(name, pivotX, pivotY)` — moves the pivot **and** automatically adjusts the element's position so it appears to stay in the same place on screen. **This is the correct tool to use.**
- The underlying `setPivot` method (not exposed directly) shifts the pivot without compensating position — the element visually jumps. Never use this via MCP.

**Coordinate system reminder:** x, y in `set_transform` always refer to where the pivot lands in the parent's local space. After changing the pivot, the same x/y will place the element differently — re-set the transform if needed.
