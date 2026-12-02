---
name: reference-image-analysis
description: Mandatory before layout work: read reference + asset images, build a layout map, derive scale.
---

## Reference Image Analysis (MANDATORY before any layout work)

When the user provides reference images (portrait.png, landscape.png, or any visual mockup), you MUST do this analysis BEFORE importing or placing any asset.

### Step 1 — Read every reference image

Use the `Read` tool on each image file. Claude is multimodal and can see the image content directly.

```
Read("/path/to/portrait.png")
Read("/path/to/landscape.png")
```

### Step 2 — Read the asset images too

Before importing any asset, read it with the `Read` tool to understand what it depicts (background, button, icon, etc.) and note its visual dimensions. This tells you what scale makes sense.

### Step 3 — Build a layout map from the reference

For each element visible in the reference image, estimate:

| Element | Approx % from left | Approx % from top | Relative size |
|---------|--------------------|--------------------|---------------|
| logo    | 30%                | 3%                 | medium         |
| reelArea| 5%                 | 25%                | large, full-width |
| spinBtn | 55%                | 80%                | large          |
| ...     | ...                | ...                | ...            |

Convert percentages to pixels using canvas dimensions:
- Portrait 720×1280: x = 0.30 × 720 = 216, y = 0.03 × 1280 = 38
- Landscape 1280×720: recalculate from the landscape reference separately

### Step 4 — Derive scale from visual size

Scale = (element visual width in reference pixels) ÷ (asset actual pixel width)

Example: logo appears ~235px wide in a 720px-wide portrait reference, asset is 314px wide → scale = 235/314 ≈ 0.75

### Step 5 — Do NOT skip this for "obvious" layouts

Even if positions seem intuitive, always derive them from the reference. Do NOT re-use positions from a previous session context or conversation summary — those may be from a different scene or different canvas size.

### Step 6 — Batch placements, then validate

Compute all positions from the reference image first, then call `set_transform` for all elements in a single response batch. Do not call `get_element` after each individual placement — only do a validation pass at the end if something looks uncertain or if a `wrap_elements` call shifted the coordinate origin.
