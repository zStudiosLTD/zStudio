---
name: asset-sizing
description: Normalizing asset sizes with scaling wrappers; symbol/library assets must match.
---

## Normalizing Asset Sizes — Scaling Strategy

Imported assets often arrive at inconsistent sizes (e.g. ten slot symbols each a different dimension). You need to normalize them to a consistent size before adding them to a library.

**Key rule:** If an asset will be instantiated by game code at runtime, scaling must be baked into a **parent wrapper** — not left on the asset instance itself. A cloned instance starts from the template definition; any per-instance scale you set is lost when the game creates a new clone.

### Correct pattern

```
import_image("cactus.png", name="cactusImg", templateName="CactusImgTemplate")   ← the wrapper

get_element("cactusImg")                  → read width and height
set_transform("cactusImg", scaleX=targetW/width, scaleY=targetH/height)
                                          ← scale to normalized size (e.g. 200×200)
                                          (or set_size("cactusImg", width=200) — one side keeps aspect)

wrap_elements(["cactusImg"], name="cactus", templateName="CactusTemplate")   ← new parent
                                          ← this outer wrapper is what code clones;
                                            it always contains a correctly-sized child
```

The outer wrapper (`cactus`) is then placed into the symbol library with `guide=true`. When the runtime calls `ZContainer.clone("CactusTemplate")`, it gets the wrapper which already contains the scaled-down image child. The scaling is baked in permanently.

### Symbol / library assets must be the SAME size (slot machine rule)

All slot symbols in a reel game must fit inside a **uniform cell** (e.g. 200 × 200 px). The scale you apply to each inner asset must bring it to exactly that cell size — not just "fit within" the cell. Use the stricter **fit = min(targetW/w, targetH/h)** formula, which keeps the original aspect ratio intact and guarantees the largest dimension equals the target. Symbols will vary slightly in the smaller dimension but will all match in the dominant dimension. This is acceptable — do NOT distort (squish) them to force exact width AND height.

**After computing the scale, apply it in BOTH portrait AND landscape** — guide assets need consistent scales across orientations just like stage assets, because the runtime instantiates them in whichever orientation is active.

```
let s = Math.min(targetW / rawW, targetH / rawH)   // e.g. 200/304 = 0.658
set_transform("cactus", scaleX=s, scaleY=s)        // landscape (current orientation)
rotate_orientation()                                // switch to portrait
set_transform("cactus", scaleX=s, scaleY=s)        // portrait
rotate_orientation()                                // switch back
```

### When NOT to wrap

If the asset is placed directly on stage by the designer (not cloned by code), scaling the instance is fine — no extra wrapper needed. The per-instance scale will be saved in the scene file and applied on load.
