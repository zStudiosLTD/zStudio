---
name: runtime-leaves
description: What the runtime builds for ZTimeline, nine-slice, images, Spine and text inputs.
---

### ZTimeline (type: animation)

- Frame-count driven — not time-based. Playback speed is controlled by the scene-root `fps` value.
- `timeline.gotoAndPlay(frame)` — seeks to a frame and starts playing.
- `timeline.gotoAndStop(frame)` — seeks to a frame and pauses.
- `timeline.play()` / `timeline.stop()` — resume / pause from the current frame.
- **Child name matching is exact** (case-sensitive): the `chilName` field in each `animTracks` entry must match the child's display object name exactly. A mismatch means that child is never animated — no error is thrown.
- **applyTransform is blocked while playing**: while a ZTimeline is active, its children's transform updates from external code are suppressed. Stop the timeline before repositioning children programmatically.
- **Cue point API**: `ZCuePointsManager.addCuePointListener("label", callback)` — registers a handler that fires when the timeline reaches the named cue point frame. Cue points are defined in `cuePoints` in the scene JSON.

### ZNineSlice (type: 9slice leaf element)

- The instance name has its `_9S` suffix stripped when looking up the texture at runtime: an instance named `panelBG_9S` looks for texture `panelBG`. Name your 9slice instances with the `_9S` suffix in the editor.
- `left`, `right`, `top`, `bottom` define the non-stretching border sizes in pixels — only the center region stretches.
- `width` / `height` in the portrait and landscape blocks set the rendered display size.

### img (leaf element)

- The instance name has its `_IMG` suffix stripped when looking up the texture: an instance named `logo_IMG` looks for texture `logo`. Name img instances with the `_IMG` suffix.

### ZSpine (spine leaf element)

- `playOnStart` in the JSON configures which animation plays (and whether it loops) as soon as the Spine is added to the display tree. Set this with `set_spine_play_on_start` in the editor before export.
- **Slot attachments**: other scene templates can be embedded into Spine attachment slots. The runtime instantiates the referenced template and attaches it to the Spine skeleton at the named slot. This allows game UI elements to follow Spine bone movement.

### ZTextInput (type: inputField)

- Renders an HTML `<input>` element overlaid on the canvas at the element's screen position.
- `props.box.default / focused / disabled` control background fill color, border radius, and stroke of the input box per state.
- `props.input` controls font family, size, color (as decimal integer), text alignment, and padding inside the input.
