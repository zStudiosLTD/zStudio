---
name: guide-library
description: Building the off-screen guide/symbol library; testing vs saving.
---

## Guide / Template Asset Library

Guide assets are blueprints the runtime clones dynamically (see skill `stage-vs-guide-assets`). Group them as follows:

1. Create the library container first: `create_container("symbolLibrary")`, then flag it: `set_element_flags("symbolLibrary", guide=true)`.
2. Set it off-screen in **both orientations**:
   ```
   set_transform("symbolLibrary", x=-2000, y=0)   ← current orientation
   rotate_orientation()
   set_transform("symbolLibrary", x=-2000, y=0)   ← other orientation
   rotate_orientation()                            ← back to original
   ```
3. Import or build each guide asset, then to move it into the library: `enter_container("symbolLibrary")` → `wrap_elements([...])` → `exit_container()`. **If you wrap from outside the container, the new wrapper goes to the stage root, not inside the library (see skill `containers`).**
4. Each guide asset inside the library also needs its position set in **both orientations** using the same rotate-set-rotate pattern (step 2 above).
5. Set the normalized scale on each inner asset in **both orientations** (see skill `asset-sizing` — symbol sizing rule).

**Flag reference:**
- `guide=true` — asset is exported in the JSON but **completely skipped** during scene loading (not merely hidden — it is never instantiated as a display object). Game code accesses it via `ZContainer.clone(templateName)`. **Use this for all dynamically instantiated assets.**
- `editorOnly=true` — asset is stripped from the export entirely and is invisible to the runtime. **Only use this for pure editor helpers** (annotations, reference frames, grids) that the game never needs.

Do NOT combine both flags on assets the runtime must clone — `editorOnly=true` would make them unreachable.

## Testing vs Saving

| Tool | What it does |
|------|-------------|
| `test_scene` | Exports to `~/Documents/zStudioTest/placements.json` (macOS) / comparable path on Windows & Linux, then opens a browser preview. Fast, non-destructive. **Use this for iteration.** |
| `save_scene` | Saves to the project file on disk and returns the objects removed/added since the last save — report them to the user. A never-saved scene needs `path` (a folder). It saves PNG images and no atlas by default; pass `exportFormat="webp"` or `atlas=true` (Save & Export Atlas) only when the user asks. |

**NEVER call `save_scene` or `test_scene` unless the user explicitly asks you to.** Saving and exporting are user decisions — do not do them automatically as part of a layout or creation workflow. Only call these tools when the user says "save", "export", or "test".
