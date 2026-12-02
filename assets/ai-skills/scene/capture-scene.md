---
name: capture-scene
description: Look at the stage as a small image. Costly: only when in doubt about a visual result, never routinely.
---

## Capture Scene

`capture_scene()` returns a small image of the stage. **It is costly, and nothing else returns an image, so you only get one by asking for it.**

### When to call it

Call it only when:
- you are in doubt about a visual result that the data tools can't settle, such as overlap, layering, composition or a match with a reference image, or
- the user asks you to look at the scene.

Do not call it:
- after every edit, or as a routine last step
- for a question about position, size or visibility: use `get_global_position` (see skill `global-position`)
- again before something has changed

Finish a batch of edits first, then capture once.

### What you get

- The whole stage for the **current orientation and animation frame**, whatever container you are inside and however the editor is zoomed.
- No panels, grid or selection handles. Anything outside the stage is cut off.
- Editor view, not the exported game: on-screen `guide` and `editorOnly` elements appear too.
- JSON beside the image with the `image` size, `stage` size and orientation, and `frame`. Stage coordinates = image pixels × `stage.width` / `image.width`.

The longest side defaults to 512px. Only if the detail really can't be judged, call `capture_scene(maxSize=1024)`, the largest size. To check the other orientation, `rotate_orientation()` first, and rotate back afterwards.

If it returns an error, the scene is fine but graphics failed: retry later, or rely on the data tools. Don't judge the scene from it. If your client can't show you images, tell the user and rely on the data tools.
