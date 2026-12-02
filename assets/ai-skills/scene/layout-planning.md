---
name: layout-planning
description: Examining assets and planning a layout before placing anything.
---

## Scene Layout Workflow — Examining Assets and Planning a Layout

When a user asks you to create or lay out a scene (e.g. "build a slot machine layout"), follow this process:

### Step 1 — Examine what is available

```
list_elements()     ← every element with its path (use parent="x" to look inside one container)
```

Look at every element name and templateName. From image filenames you can usually infer purpose:
- `bg.png`, `background.png` → background
- `reel_frame.png`, `reelBG.png` → reel area frame or background panel
- `bet_panel.png`, `ui_bottom.png` → bet/control panel
- `spin_normal.png`, `btnSpin.png` → spin button states
- `win_bg.png` → win display panel
- `balance_bg.png` → balance/credits panel

### Step 2 — Ask if purpose is unclear

If an asset name doesn't make its role obvious, ask the user before placing it:
"I see assets: reel_bg.png, panel_bottom.png, coin.png, frame.png — could you confirm what each is for so I place them correctly?"

Never silently guess for ambiguous assets — a misplaced element wastes time.

### Step 3 — Classify and plan

Sort assets into categories:
| Category | What to do |
|----------|-----------|
| Full-screen background | Place at (0,0), scale to fill canvas, bottommost layer |
| Panel / frame | Use nine-slice if it must stretch; place behind related controls |
| Buttons | Build with btn container + state children (skill `buttons`) |
| Display readouts | Place panel image + text element on top |
| Decorative / logos | Place and scale; usually no nine-slice needed |
| Symbol / template assets | Mark as guide, place off-screen (skill `guide-library`) |

### Step 4 — Use nine-slice for stretchable elements

Any panel or background that must fill a specific area (reel frame, control bar, pop-up) should use `set_nine_slice` rather than stretching a plain sprite — scaling a plain sprite distorts its borders. Measure the corner insets from the source image and apply (skill `nineslice`).

### Step 5 — Add text immediately after placing panels

Never finish a layout without text. Every display area (bet, balance, win, credits) needs:
- A numeric value text element (e.g. "0.00", "100")
- A label text element (e.g. "BET", "BALANCE", "WIN")

See skill `text`, for styling guidelines.

### Step 6 — Verify both orientations

After completing portrait layout: `rotate_orientation()`, adjust elements that don't fit, update nine-slice sizes as needed, save.

**Guide lines:** `set_guides(add=[{direction:"horizontal", position:320}], clear, visible, assetGuides)` draws editor-only lines at stage coordinates (not exported) — useful to show the user a planned grid or safe area.
