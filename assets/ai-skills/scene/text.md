---
name: text
description: Creating, styling and placing text elements.
---

## Text Elements in a Scene

### Proactive rule — always add text unless told not to or if not required...

**You should always scan the scene for missing text and add it without being asked.** After placing or reviewing image assets, look at every display panel, readout area, and button label in the design. If a UI panel clearly needs a numeric readout or a label and no text element exists there yet, create it. The only exception is if the user has explicitly told you not to add text.

### When to add text

After placing image assets, scan the scene for UI areas that need live text. Typical slot machine text elements:

- **Bet panel**: current bet amount (e.g. "1.00"), "BET" label
- **Balance / credits display**: current balance value, "BALANCE" or "CREDITS" label
- **Win display**: win amount (e.g. "0.00"), "WIN" label
- **Coin value / lines**: denomination and active-line count
- **Spin button**: "SPIN" label if not baked into artwork
- **Paytable entries**: symbol multipliers

### Single-asset container rule — text cannot go inside an image container

**Do NOT attempt to `enter_container` into a panel that holds an image and then call `create_text` there — it will fail.** Every asset type (image, text, spine, particle) lives in its own exclusive single-asset wrapper. To place text alongside a panel, create the text at the same level as the panel container, then wrap both together (see skill `single-asset-rule`, for the full pattern).

### How to create and style a text element

```
1. create_text("elementName")           ← creates a ZText node; text is CENTER-ANCHORED
                                          the wrapper origin (0,0) IS the text visual center
2. set_text_content("elementName", "0.00")
3. set_text_style("elementName", {
       fontFamily: "Arial",             ← match the game's font (check other text elements)
       fontSize: 48,
       fill: "#FFFFFF",                 ← or a hex color that fits the design palette
       fontWeight: "bold",
       align: "center",
       dropShadow: true,
       dropShadowColor: "#000000",
       dropShadowBlur: 4,
       dropShadowDistance: 2
   })
4. set_transform("elementName", x, y)   ← x,y = the point where the text CENTER should appear
                                          keep pivot at (0,0) — DO NOT call set_pivot on text
                                          elements; the center-anchor already handles centering
```

### Style guidelines

- Match the color palette of the surrounding artwork (gold / amber for slot machines is common)
- Use a bold, readable font — "Arial Black", "Impact", or a custom font if available
- Add a dark drop shadow for legibility on busy backgrounds
- Make value texts larger than label texts (e.g. value 52px, label 24px)
- After placing in portrait, imprint_orientation and adjust position in landscape

### Text types, bitmap fonts, default font

- `set_text_type(name, type)`: `textField` (normal), `bitmapText` (rendered into a font atlas on export — cheaper at runtime) or `inputField` (editable by the player, for forms).
- Imported bitmap fonts: `import_bitmap_font(folderPath)` (a folder with a `.fnt` and its image). Set the string with `set_text_content`; tune spacing with `set_bitmap_font_metrics(name, xOffset, yOffset, letterSpacing, lineHeight)` (pixel deltas on every character; the font file is untouched).
- `set_default_font(from)`: new text fields start with that text's style. It applies across projects, so only when the user asks.
