---
name: component-toggle
description: Skinning the toggle component with on/off art, sharing it across rows, and how it starts at runtime.
---

## Skinning a Toggle

`create_component(component="toggle", name="toggleSound")` gives a working `toggle` with two children, `onState` and `offState`. Those exact names are required.

Both states overlap at one position. `create_component` returns `parts`, listing any transforms the stock art uses. `resetTransforms=true` clears them, and `replace_image` returns the image's new `name` and art size.

```
replace_image(name="toggleSound/onState/toggleA.png", path="/abs/on.png", resetTransforms=true)
replace_image(name="toggleSound/offState/toggleB.png", path="/abs/off.png", resetTransforms=true)
```

- **Size:** give both states the same display size. Scale each state to targetSize / artSize, or use `set_nine_slice` on stretchable art (see skill `nineslice`).
- **Check both states:** the editor stacks them, so it shows only the top one. An off state can be nearly invisible against its panel and still look fine in the editor. Temporarily hide `onState` with `set_visibility` to see it, then show it again.

### Several toggles

Style one, then `duplicate_element(name="toggleSound", newName="toggleMusic", x=0, y=60)`. They share one template, so restyling one restyles all, while each still holds its own on/off value at runtime.

### Both orientations

From the parent, `imprint_orientation(names=["toggleSound"])` copies the toggle and its children. Then set its position in each orientation.

### At runtime

- **It always starts off**, whichever state the editor shows on top. To start it on, game code calls `toggle.toggle(true, false)`, where `false` skips the callback.
- `toggle.setCallback(fn)` receives `true` or `false` on each click.
- `toggle.isOn()` reads the value.
- `toggle.disable()` and `toggle.enable()` control clicking. The art doesn't change when disabled.
- A click past the 20px drag limit doesn't flip it.
