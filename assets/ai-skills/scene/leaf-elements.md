---
name: leaf-elements
description: Leaf element types (img, 9slice, text, spine, particle, inputField) and their rules.
---

## Leaf Element Types (non-container)

These are the raw media / interactive elements that live inside container templates. They are defined directly in the JSON and are NOT container types — never call `set_container_type` on them.

### img
A static bitmap image. Created automatically when you import an image. Fields: `filePath`, `width`, `height`, `pivotX`, `pivotY`.

### 9slice
A scalable image where corners are preserved and only the middle stretches. Used for resizable UI panels, dialog backgrounds, progress bars.

Fields: `filePath`, `width`, `height`, `origWidth`, `origHeight`, `left`, `right`, `top`, `bottom`.
- `left/right/top/bottom` — pixel sizes of the non-stretching border regions.
- In portrait/landscape blocks, `width` and `height` override the displayed size per orientation (the 9slice stretches to fill this size).

### textField
An inline text element. Fields:
- `text` — display string (often placeholder; runtime replaces it)
- `size` — font size in px
- `fontName` — e.g. "Noto Sans", "Arial Black"
- `color` — hex color string e.g. "#ffffff"
- `align` — "left" / "center" / "right"
- `fontWeight` — "normal" / "Bold"
- `wordWrap`, `wordWrapWidth` — wrap long strings
- `textAnchorX`, `textAnchorY` — pivot for text layout (0.5 / 0.5 = center-center)
- `stroke`, `strokeThickness` — outline color and width
- `dropShadow`, `dropShadowAngle`, `dropShadowBlur`, `dropShadowColor`, `dropShadowDistance`
- `fillType` — "solid" for flat color; "gradient" for gradient fills
- `letterSpacing`, `leading`, `lineHeight`

### inputField
A user-editable text input. Used for numeric entry (bet amounts, win limits, etc.). Fields:
- `text` — placeholder / initial value
- `props.input` — fontFamily, fontSize, padding, width, color (decimal int), fontWeight, textAlign
- `props.box.default` / `.focused` / `.disabled` — background fill (decimal color), rounded (border-radius), stroke: { color, width }

### spine
A Spine skeletal animation. Fields: `spineJson`, `spineAtlas`, `pngFiles[]`, `animations[]`, `skins[]`, `playOnStart: { value, animation, loop }`.
Use `set_spine_play_on_start` to configure runtime playback after import.
