---
name: spine
description: Importing Spine assets; animation, skin and play-on-start.
---

## Spine Assets

Use `import_spine(folderPath, name=…, templateName=…)` to add a Spine skeletal animation to the scene. It returns the new name plus the skeleton's animations and skins.

- After import, the spine asset is a wrapper container (same two-level structure as images).
- Use `set_spine_animation` to select the animation to preview in the editor.
- Use `set_spine_skin` to switch the active skin.
- Use `set_spine_play_on_start` to configure what plays automatically at runtime:
  - Turn it on, name the animation, and say whether it loops. Each field is optional, so one can change alone.
  - Example: `set_spine_play_on_start(name="mySpine", playOnStart=true, animation="idle", loop=true)` — plays "idle" looping from the start.
  - Unknown animation names are rejected with the list of valid ones.
- Use `get_spine_info` to list all animations, skins, and slots available on a spine asset, plus its current and play-on-start settings.
