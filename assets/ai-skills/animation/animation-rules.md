---
name: animation-rules
description: Keyframe rules summary and the animTracks JSON format.
---

### Keyframe Rules Summary

- `set_keyframe(name, frame?)` — records the named element's current transform at `frame` (uses current playhead frame if omitted).
- `delete_keyframe(name, frame)` — removes the keyframe at that exact frame.
- `list_keyframes(name)` — returns all keyframe frames and their stored transform values.
- `add_frame(frame, name?)` — inserts an empty frame, shifting all subsequent keyframes forward by 1.
- `remove_frame(frame, name?)` — removes a frame (≥ 1 only), contracting subsequent keyframes.
- `set_easing(name, frame, easing)` — sets the interpolation curve for the segment starting at or before `frame`.
- `set_fps(fps)` — sets the playback speed for the whole scene.
- `set_frame(frame)` — moves the playhead (does not record anything).
- `get_frame()` — returns the current playhead position and the timeline length.
- `get_timeline_info()` — timeline length, its min/max (100–799), the last keyframe, current frame and fps.
- `set_timeline_length(frames)` — sets how many frames the timeline shows; must be longer than the last keyframe. `set_keyframe` and `add_frame` grow it automatically, so you rarely need this.

**Animation keyframes are not orientation-aware.** The same timeline plays in both portrait and landscape. Do not use keyframes to store per-orientation layout differences; use responsive positioning (skill `orientation`) for that.

## animTracks Format Reference

The `animTracks` object in the scene JSON stores all keyframe data for animation containers.

**Key format:** `"{instanceName}_{parentTemplateName}"`
Example: `"cactusAnim_CactusWinTemplate"`

**First entry** in each track array is the initial keyframe and always includes all fields:
- `chilName`, `parentTemplate` — identity references
- `x`, `y`, `alpha`, `pivotX`, `pivotY`, `rotation`, `scaleX`, `scaleY` — full transform
- `keyFrame: true`, `currentFrame: 0`, `endFrame: N`, `easing` — keyframe metadata

**Subsequent entries** are sparse — only properties that changed are included. Entries marked with `keyFrame: true` define a new segment with its own `endFrame` and `easing`.

**Easing values:** `"easeIn"`, `"easeOut"`, `"linear"`, `"none"`
