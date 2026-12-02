---
name: single-asset-rule
description: Each image/text/spine/particle lives in its own wrapper; how to put text next to a panel.
---

## Single-Asset Container Rule (CRITICAL)

In zStudio every asset — image, text, spine, particle — is automatically placed inside a **dedicated single-asset wrapper container** when it is created or imported. That wrapper is exclusive: **it can only ever hold that one asset**. You cannot enter it and add another element alongside the original.

This means:

- **You cannot `enter_container("betPanel")` and then `create_text`** — if `betPanel` already wraps an image, `create_text` will fail with an error.
- **You cannot mix asset types inside a single-asset wrapper**, even if the container appears generic in `list_elements`.

### Correct pattern — text alongside an image panel

Create the text at the **parent level** (sibling of the image container), then wrap both into a new parent if they should travel together:

```
// WRONG — fails because betPanel is a single-asset image wrapper
enter_container("betPanel")
create_text("betLabel")       // ← ERROR

// CORRECT
exit_container()              // back to the level where betPanel lives

// 1. Create text at the same level as betPanel; it auto-wraps in its own container
create_text("betLabel", x=..., y=...)
create_text("betValue", x=..., y=...)

// 2. Wrap image container + text containers into one group so they move together
wrap_elements(["betPanel", "betLabel", "betValue"], name="betGroup", templateName="BetGroupTemplate")
```

After wrapping, all three live as siblings inside `betGroup`. Position them using `set_transform` in `betGroup`'s local space.

### Why this matters for text-on-panel layouts

Any time you want to display a numeric readout or label over a panel:
- Do NOT try to add text inside the panel container.
- Create the text at the parent level, position it over the panel using absolute coordinates, then wrap both.
- After wrapping, adjust child positions to the new container-local coordinates (the wrapper origin is placed at the bounding-box top-left of all wrapped elements).
