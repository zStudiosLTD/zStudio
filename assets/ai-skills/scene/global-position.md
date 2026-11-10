---
name: global-position
description: Find where a nested element really ends up on the stage, and whether it is on screen and visible.
---

## Global Position

`get_element` returns x/y relative to the element's parent. To know where an element really lands, call `get_global_position(name="machineMC/reelsContainerMC/reel1_layer1")`:

```
{ x: 420, y: 310,
  bounds: { x: 380, y: 270, width: 80, height: 80 },
  onScreen: "inside",
  visible: true, alpha: 1,
  stage: { width: 1920, height: 1080, orientation: "landscape" } }
```

- **Stage coordinates:** (0,0) to `stage.width` × `stage.height` is the screen. The editor's zoom and pan don't affect these numbers.
- **`x`, `y`:** the same point as the element's own x/y (its pivot), converted to stage space. For a top-level element they equal its x/y.
- **`bounds`:** the area it actually covers. Use this, not `x`/`y`, to judge overlap, alignment and spacing.
- **`onScreen`:** `"inside"`, `"partial"` or `"outside"`, from the bounds.
- **`visible`, `alpha`:** the final result including all ancestors. `visible: false` or `alpha: 0` means it can't be seen, even with the right position.
- An empty container has `bounds: null` and `onScreen: null`.

Results apply to the current orientation and animation frame only.

Use it when placement inside scaled or moved parents is uncertain, not after every edit (see skill `validation`). For whether a layout looks right, see skill `capture-scene`.
