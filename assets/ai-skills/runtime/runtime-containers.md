---
name: runtime-containers
description: What the runtime builds for containers: ZContainer, ZButton, ZState, ZToggle, ZSlider, ZScroll.
---

## Runtime Behavior — What the Game Engine Does With Each Type

This section documents what the importer and runtime classes do with each element type so you know what the game developer can call and what constraints exist.

### ZContainer (type: asset / none)

- `container.get(childName)` — BFS search for a named descendant at any depth. This is the primary way game code accesses child elements by name after scene load.
- Anchoring is computed at runtime: `anchorPercentage.x * window.innerWidth`, converted to the parent's local coordinate space via `parent.toLocal()`.
- `guide=true` containers are **completely skipped** during scene loading — they are not instantiated at all. They live only in the JSON. Game code retrieves them via `ZContainer.clone(templateName)`.
- `editorOnly=true` strips the element from the exported JSON — the runtime never sees it.

### ZButton (type: btn)

- Required child names (exact, case-sensitive): `upState`, `downState`, `overState`, `disabledState`.
- `button.setCallback(fn)` — registers a click handler.
- `button.enable()` / `button.disable()` — toggles interactivity and switches between upState / disabledState.
- Cursor changes to pointer on hover automatically.
- **Drag guard**: if the pointer travels past a small movement threshold after pointerdown, the click event is suppressed. Prevents accidental taps during scroll.
- **Single label mode**: `labelContainer` is a direct child of the btn (sibling of the four state children). The same label is shown above all states.
- **Multi label mode**: `labelContainer` lives INSIDE each state child (upState, downState, etc.). The label swaps with the state, allowing different text when pressed, hovered, or disabled.
- Optional second label: `labelContainer2` follows the same single-vs-multi pattern.
- Skinning the ready-made buttons: skill `component-button`.

### ZState (type: state)

- `state.setState(stateName)` — makes one named child visible and hides the rest.
- **Fallback chain**: if `stateName` is not found → tries `"idle"` → uses the first child. Never throws; always shows something.
- If the activated child is type `animation` (ZTimeline), `setState` automatically plays that child's timeline after making it visible.
- No fixed child naming conventions (unlike btn which requires specific state names).

### ZToggle (type: toggle)

- Required children: `onState`, `offState`.
- `toggle.setCallback(fn)` — called with the new boolean state on each toggle.
- Flips between on/off on each tap/click.
- Always starts off when the scene loads; `toggle.toggle(true, false)` turns it on without firing the callback. Skinning: skill `component-toggle`.

### ZSlider (type: slider)

- Required children (lowercase, exact): `handle`, `track`.
- `slider.setCallback(fn)` — called with a `0`–`1` percentage value on each drag position change.
- The drag range is derived from the `track` child's width, and the handle's origin is the knob's center. Skinning: skill `component-slider`.

### ZScroll (type: scrollBar)

- Required children: `beed` (thumb), `scrollBar` (track), `scrollContent` (the scrollable content container).
- **Content that fits**: if `scrollContent` fits within the track's height, `scrollBar` is hidden and scrolling is off. `beed` stays visible, so game code should hide it.
- The drag area is drawn as 50% black over the visible area, which darkens light panels. The mask is computed from the track's height and `scrollBar.x - scrollContent.x`. Do not add a background inside `scrollContent`, because it counts as content.
- Game code that adds items to `scrollContent` at runtime must then re-measure it: the scroll bar is only calculated at load and on resize.
- Building and skinning: skill `component-scroll`.
