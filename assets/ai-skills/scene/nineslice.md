---
name: nineslice
description: Nine-slice panels: measuring insets, set_nine_slice, sizing per orientation.
---

## Nine-Slice (Stretchy Panels and Backgrounds)

Nine-slice lets a single texture stretch to any size without distorting its corners. Use it for panels, frames, background plates, and any UI element that must fill a variable area.

### When to use nine-slice

- **Background panels** behind reels, win displays, bet areas
- **UI frames/borders** that need to fit different widths in portrait vs landscape
- **Dialog boxes, pop-up overlays** whose size varies
- Any image where stretching as a plain sprite would distort corners or border artwork

### How insets work

The insets (left, top, right, bottom) define pixel distances inward from each edge of the source texture. Everything INSIDE those insets is the stretchable center — the corners and edges defined by the insets never stretch.

```
Source texture (e.g. 200×100, with 20px rounded corners):
   left=20, top=20, right=20, bottom=20
   → the 20px corners are fixed; the middle stretches freely
```

If you don't know the exact inset values, inspect the image visually: measure how many pixels of border/corner art there is on each side.

### Tool: set_nine_slice

```
set_nine_slice({
    name:   "reelBG",          ← must be a sprite (image) element
    left:   20,                ← source-texture pixels
    top:    20,
    right:  20,
    bottom: 20,
    width:  640,               ← final rendered width in scene units
    height: 480,               ← final rendered height in scene units
})
```

All parameters except `name` are optional. Omit `width`/`height` to keep the current size.

### Workflow

```
1. Import or locate the panel/background sprite
2. Measure the corner inset in the source image (e.g. 30px rounded corner → inset=30)
3. set_nine_slice(name, left, top, right, bottom, width, height)
4. Position with set_transform to place it correctly on stage
5. For portrait/landscape differences, call set_nine_slice again after rotating orientation
   to set a different width/height for the new canvas size
```

### Portrait vs landscape nine-slice sizing

Nine-slice width/height is stored **per orientation** (like any transform). After setting up in one orientation you must explicitly handle the other orientation:

**Same size in both orientations** — imprint just that element:
```
set_nine_slice("reelBG", width=640, height=480)   ← set in current orientation
imprint_orientation(names=["reelBG"])              ← copies width+height to the other slot
```

**Different size per orientation** — set each one separately:
```
set_nine_slice("reelBG", width=640, height=480)   ← portrait size
rotate_orientation()
set_nine_slice("reelBG", width=900, height=480)   ← landscape size
```
The inset values are the same in both — they describe the source texture, not the display size.

### Propagation to other template instances

Nine-slice type changes and width/height changes both propagate automatically to all other instances of the same template:
- **Type change** (img → 9slice): propagated via `SPRITE_TYPE_CHANGED`
- **Width/height change**: propagated via `PROPERTIES_CHANGED` → `setFromOriginal` on sibling instances
- **Imprint (width/height to other orientation)**: propagated via `COPY_ORIENTATION` → `copyOrientationPropsRecursive`

No extra steps needed — changing one instance updates all.
