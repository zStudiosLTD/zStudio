---
name: container-types
description: Container types (asset, btn, state, toggle, slider, scrollBar, fullScreen, animation) and where to set them.
---

## Asset Types — Where to Set Them (CRITICAL)

**Types can only be meaningfully set on containers that act as wrappers — not on containers that directly hold an image, spine, or particle.**

When you import an image, it creates a two-level structure:
```
myAsset          ← wrapper container (type "asset") — set types HERE
  └── image.png  ← inner img — do NOT set types on this
```

If you want a container to be type `fullScreen`, `btn`, etc., it must be a container whose children are OTHER containers (state groups, label containers, etc.) — not a container directly wrapping raw media. If you find yourself needing to set a type on a container that directly holds an image, wrap it first:

### Background Always Needs a fullScreen Wrapper (CRITICAL)

The background image of every scene **must** be wrapped in a `fullScreen` container. This is a hard rule — never leave the bg image as a bare `asset` container at the scene root.

```
import_image("bg.png", name="bg")              ← type asset
wrap_elements(["bg"], name="bgWrap")
set_container_type("bgWrap", "fullScreen")
```

**Always generate a single SQUARE background image** (e.g. 1280×1280). Do NOT generate separate portrait and landscape versions — the `fullScreen` container handles both orientations automatically at runtime. One square image is all that is needed.

**Always place the bgWrap as the bottommost child of the stage immediately after creating it.** Call `lower_element("bgWrap")` repeatedly until it is the first child.

The `fullScreen` container scales and centers the bg automatically to cover the canvas on any device resolution. The inner asset container holds the raw image and keeps pivot at (0, 0).

**CRITICAL — the inner child of a fullScreen container must always be at x=0, y=0, scaleX=1, scaleY=1 in both orientations.** The fullScreen container applies its own scale/offset at runtime to cover the screen. If you also manually scale or offset the inner child, both transforms stack and the background is double-scaled and double-shifted — visually wrong at runtime. Never set `x`, `y`, or `scale` on the direct child of a fullScreen container.

```
wrap_elements(["myAsset"], name="myWrapper")
set_container_type("myWrapper", "fullScreen")   ← set type on the wrapper
// inner myAsset stays at x=0, y=0, scaleX=1, scaleY=1 — do not touch it
```

## Ready-Made Components

`create_component(component="simpleButton")` adds a working, correctly structured component to the current context — `simpleButton`, `complexButton` (with labels), `toggle`, `slider` or `scroll`. Prefer it over building states by hand, then restyle it. Pass `name` to set the instance name.

Each needs specific steps to skin correctly, so load its skill first: `component-button` (simpleButton, complexButton), `component-toggle`, `component-slider`, `component-scroll`.

## Asset Types

Set the type of a container with `set_container_type`. The type drives runtime class assignment and inspector guidance.

### asset (default)
Plain container. No special runtime behaviour. Wraps imported images, spines, particles.

### btn
Interactive button. Assigned `ZButton.ts` at runtime.

**Required children (case-sensitive instance names):**
- `upState`       — rest / default appearance
- `downState`     — pressed appearance
- `overState`     — hover appearance
- `disabledState` — disabled appearance

**Optional label children — two patterns:**

**Simple Button** — one shared label for all states:
- Add `labelContainer` as a direct child of the btn container (sibling of the state children).
- Optionally add `labelContainer2` for a second label.
- The button class shows the same text regardless of which state is active.

**Complex Button** — different label per state:
- Add `labelContainer` (and/or `labelContainer2`) inside EACH state container (upState, downState, overState, disabledState).
- The button class swaps the label with the state, allowing different text when pressed, hovered, or disabled.

The runtime changes to a pointer cursor, exposes click listener API, and shows/hides states automatically.

### state
A container where only ONE child is visible at runtime. Assigned `ZState.ts`.
Switch the visible child via the state API. No fixed child name convention.

### toggle
Two-state component. Assigned `ZToggle.ts`.

**Required children:**
- `onState`
- `offState`

Provides a callback when toggled. See skill `component-toggle`.

### slider
Drag-based percentage input. Assigned `ZSlider.ts`.

**Required children (lowercase, exact):**
- `handle` — draggable knob
- `track`  — the rail; its width defines the drag range

Returns a 0–1 percentage callback on drag. See skill `component-slider`.

### scrollBar
Scrollable container. Assigned `ZScroll.ts`.

**Required children:**
- `beed`          — the scrollbar thumb
- `scrollBar`     — the scrollbar track
- `scrollContent` — the container holding all scrollable content (can hold anything: text, buttons, spines, etc.)

The beed and scrollbar must be placed to the right of the scrollContent: the gap between them sets the visible width. See skill `component-scroll`.

### fullScreen
Scales uniformly at runtime to cover the entire device screen. In landscape: fits width, centers Y. In portrait: fits height, centers X.

### animation
Children of this container are eligible for keyframe timeline animation.
Enter its context in the editor to access the Animation panel.

**Important:** Keyframe animations apply to a single timeline shared across orientations. Do NOT use animation containers to store per-orientation position differences — use responsive positioning (skill `orientation`) for that.

### none
Neutral grouping container with no runtime behaviour.
