---
name: runtime-scene
description: Scene root properties and the runtime cue point API.
---

## Scene Root Properties

The root of a `placements.json` file contains these top-level fields:

| Field | Description |
|-------|-------------|
| `resolution: { x, y }` | Stage dimensions in pixels. Common: 1920×1080 or 1136×640. |
| `fps` | Animation frame rate. Standard: 60. |
| `stage` | Root container with `type: "Container"`, `name: "stage"`, and `children` array. |
| `templates` | Map of all template definitions keyed by template name. |
| `animTracks` | All keyframe animation data (see skill `animation-rules`). Empty object if no animations. |
| `fonts` | Loaded custom font references. Empty array if no custom fonts. |
| `cuePoints` | Named timeline markers for runtime event triggers. Empty object if none. |
| `atlas` | Whether images are packed into a sprite atlas. Usually `false` in editor export. |
| `stageColor` | Background fill color as a decimal integer (e.g. 3621201 = 0x374491). |

## Runtime Cue Point API

Cue points are named markers at specific frames in a ZTimeline. At runtime, game code subscribes to them:

```
ZCuePointsManager.addCuePointListener("myLabel", () => {
    // fires when the timeline reaches the "myLabel" frame
});
```

Cue points are defined in the scene JSON `cuePoints` object and triggered by ZTimeline as it advances through frames. Use `add_cue_point` / `delete_cue_point` in the editor to manage them.
