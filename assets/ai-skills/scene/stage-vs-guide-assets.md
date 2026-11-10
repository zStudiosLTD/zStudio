---
name: stage-vs-guide-assets
description: Stage assets vs guide/template assets the runtime clones; when to flag as guide.
---

## Stage Assets vs Guide/Template Assets

Before laying out a scene, classify every asset into one of two categories:

**Stage assets** — visible on screen when the game starts. Examples: background, reels, UI buttons, logo, balance text.
- Must be positioned for **both portrait and landscape** orientations.
- These are the assets you place, transform, and make interactive.

**Guide/Template assets** — not visible at startup; exist as blueprints for dynamic instantiation at runtime. Examples: slot symbols, projectiles, popup panels.
- Mark with `set_element_flags("name", guide=true)` — this causes the runtime to **skip** instantiating them during scene loading. They are not merely hidden — they do not exist in the display tree at all. The runtime accesses them only via `ZContainer.clone(templateName)`.
- Position them off-screen (e.g. x = −2000) so they don't clutter the canvas.
- **Do NOT set `editorOnly=true` on assets the runtime needs to clone** — that flag strips them from the export entirely and makes them unreachable at runtime.
- Only use `editorOnly=true` for purely editorial helpers (annotations, grids, reference frames) that the runtime should never see.
- Guide assets do **not** need portrait/landscape orientation layout — they are off-screen and instantiated by code.

**Decision rule:** Ask — "Is this asset placed by the designer, or spawned by code?" If spawned by code → guide asset. If placed by the designer → stage asset with both orientation transforms.
