---
name: scene-validation
description: Check the scene still has every element the game's code uses (validation.json) before handing it back.
---

## Scene validation: does the code still find what it needs?

Game code reaches into the scene by name (instances flagged "used in code" — see `set_element_flags(usedInCode)`). A redesign that renames, deletes or retypes one of them breaks the game at runtime. A `validation.json` next to the saved scene records what the code relies on.

- `generate_validation_file()` — snapshot of the scene as it is now. Do this on a scene the game already works with, before a redesign.
- `attach_validation_file(path, replace)` — use a file the developers keep instead. If one is already attached, ask the user before passing `replace=true`.
- `validate_scene()` — compare the scene with it. `matches: true` means nothing the code relies on broke. Otherwise it lists `missing` (gone or renamed), `typeChanged`, `missingSpineData` (animations/skins), and `newElements` (harmless; the code just doesn't use them yet).

All three need a saved scene. After a layout change to a scene that has a validation file, run `validate_scene` and fix anything `missing` or `typeChanged` before reporting done.
