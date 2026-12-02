---
name: image-prompts
description: How to write prompts for UI component images.
---

### Prompt guidelines for UI component images (CRITICAL)

AI models generate what the prompt describes — if you don't describe the shape and mechanics, you get a decorative emblem instead of a functional UI control. Always lead the prompt with the **physical form** of the component, then add style.

#### Buttons
A button must look like a **pressable rectangular surface** with clear visual depth, room for a text label in the center, and a defined border/frame. Do NOT describe decorative symbols or medallions.

Good prompt structure:
```
[style] rectangular game UI button, wide horizontal shape, embossed/raised surface,
ornate [style] border frame, centered empty area for text label, [color scheme],
transparent background, game HUD element, flat top-down view
```

Example (medieval):
```
Medieval fantasy game UI button, wide horizontal rectangular shape, raised stone or
gold embossed surface with ornate scroll-work border, empty center area for text,
dark reddish-brown with gold trim, transparent background, game HUD element, flat view
```

- **downState**: same prompt but add "slightly darker, inset/pressed appearance, deeper shadows"
- **overState**: same prompt but add "bright golden glow or highlight on the border"
- **disabledState**: generate the upState, then use `set_alpha(0.4)` — no separate image needed

#### Toggles
A toggle must look like a **horizontal sliding switch** — a pill-shaped or rectangular track with a round or square thumb that sits on the LEFT (OFF) or RIGHT (ON). Both states must have the same pixel dimensions. Do NOT describe emblems, gems, or decorative circles.

Good prompt structure:
```
[style] game UI toggle switch, horizontal pill-shaped track, round thumb positioned
[left (off) / right (on)], [color scheme for active/inactive], transparent background,
game HUD element, flat top-down icon view, same total width and height as companion state
```

Example (medieval, ON state):
```
Medieval fantasy game UI toggle switch ON state, horizontal rectangular gold-trimmed track,
round stone or jeweled thumb pushed to the RIGHT side, glowing green gem indicator,
warm gold and emerald colors, transparent background, flat game HUD icon
```

Example (medieval, OFF state):
```
Medieval fantasy game UI toggle switch OFF state, horizontal rectangular gold-trimmed track,
round stone or jeweled thumb pushed to the LEFT side, dull grey indicator, no glow,
muted grey and tarnished gold colors, transparent background, flat game HUD icon
```

**Important:** Request both states at identical width × height (e.g. 512×256) so they overlap cleanly inside the toggle container.
