---
name: skill-library-from-scenes
description: How to write a user skill library — e.g. a studio's hierarchy and image conventions — by studying their existing zStudio scenes.
---

# Building a skill library from existing scenes

A skill library is a folder of Markdown files that teaches AI tools a studio's own conventions for building zStudio scenes. The user connects it in zStudio (Help → AI Skill Libraries…) and its skills then appear in this index. The best source is the studio's existing scene files: derive the rules from what is actually there.

## 1. Find and read the scenes

zStudio scenes are `.json` files (often named `placements.json`), with image folders next to them. Each holds:

- `resolution` (`x`, `y`), `stageColor`, `fps`.
- `stage.children` — the top-level instances.
- `templates` — every template by name, each with `type` and `children`. An instance's contents are `templates[instance.name].children`; follow that recursively to get the full tree.
- Container instances: `type` (`asset`, `btn`, `state`, `toggle`, `slider`, `scrollBar`, `fullScreen`, `animation`), `name` (template), `instanceName`, `guide`, `editorOnly`, `usedInCode`, and `portrait` / `landscape` transforms (`x`, `y`, `scaleX`, `scaleY`, `rotation`, `pivotX`, `pivotY`, `visible`, `isAnchored`, `anchorType`).
- Leaf elements: `img` (`filePath`, `width`, `height`, `pivotX/Y`), `9slice` (adds `left/top/right/bottom` insets), `textField` (`text`, `fontName`, `size`, `color`), `spine`, `particle`, `animatedSprite`.
- `animTracks` (keyframes per child) and `cuePoints` (per template).

Read every scene before writing anything. For each, note the full instance tree with types, which container wraps each image, image file names and folders, guide/library containers, text elements, and animations — and for **every** container, its position, scale and anchor in **both** `portrait` and `landscape` (they are stored separately and usually differ).

## 2. Find what is consistent

Compare scenes and write down only patterns that hold across most of them. Record how many scenes support each rule ("8 of 9 scenes"), and treat one-offs as examples, not rules. Look for:

- **Hierarchy** — the top-level layout, and what always lives inside what (reels, frame, HUD, popups, symbol library).
- **Naming** — prefixes and suffixes, casing, numbering (`reel1` vs `reelA`), state names.
- **Images** — file-name patterns per role (backgrounds, symbols, button states), which folders they come from, typical sizes, which container type wraps each kind of image, and when nine-slice is used.
- **Container types** — which elements are `btn` / `state` / `toggle` / `fullScreen` / `animation`, and which are `guide` or not `usedInCode`.
- **Positioning, in both orientations** — for each element role, where it sits and how big it is in portrait *and* in landscape. Express positions relative to the canvas (`resolution`) or the parent — "centered horizontally, 8% from the top", "anchored bottom-right" — rather than raw pixels, since resolutions differ between scenes. Note which elements are anchored (`isAnchored`, `anchorType`), which keep the same position in both orientations, and which move or rescale (e.g. reels shrink and move up in portrait, HUD wraps to two rows).
- **Text** — fonts, sizes, where labels sit.
- **Animation** — what is animated, and the timeline and cue-point naming.

## 3. Write the skills

One topic per file, under about 1,500 words. Start each with:

```
---
name: kebab-case-name
description: One line saying when an AI should load this skill.
---
```

Good topics: an overview/start-here, one per major area (layout, reels, HUD, buttons, popups, symbol library), images and naming, a dedicated portrait-vs-landscape positioning skill, and a checklist. Every skill that places something must give its position for **both** orientations — a table with Portrait and Landscape columns works well — and say to set each with `set_transform` in one orientation, `rotate_orientation`, then the other. Write rules as instructions ("Wrap every symbol image in its own `asset` container named `sym<Name>`"), give a short example tree, and use exact zStudio tool names (`create_container`, `set_container_type`, `set_element_flags`, `wrap_elements`, `import_image`). Link related skills by writing the word skill followed by the skill's name in backticks.

Folder layout: any subfolders are fine; README.md files are ignored by zStudio, so use one to explain the library to people.

## 4. Check it

- Every rule traces back to the scenes; say where scenes differ instead of inventing one answer.
- Every placed element has a portrait *and* a landscape position; none is left to "same as the other orientation" unless the scenes show that.
- Descriptions say when to load the skill, so an AI can pick from the index alone.
- No skill depends on reading another first without linking it.
- If zStudio's MCP server is available: connect the folder with `add_skill_library(path="/abs/path/to/library")` (or the user does it via Help → AI Skill Libraries…), call `get_zstudio_docs` to see the skills listed, and try building one scene from the skills alone. Edits to files in a connected folder show up on the next `get_zstudio_docs` call.
