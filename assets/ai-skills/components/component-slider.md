---
name: component-slider
description: Skinning the slider component: track width sets the range, the handle's origin is the knob's center.
---

## Skinning a Slider

`create_component(component="slider", name="sliderVolume")` gives a working `slider`. Its children must be named `track` and `handle` (lowercase, exact). `handle` is a `btn` with `upState`, `overState`, `downState` and `disabledState`.

`create_component` returns `parts`, listing the transforms the stock art uses. `replace_image` with `resetTransforms=true` clears them, and returns the image's new `name` and art size. Use that `name` from then on.

### Track

Its width is the drag range. Keep it at x=0, y=0. Stretchable art uses nine-slice (see skill `nineslice`):

```
replace_image(name="sliderVolume/track/slider_line_bg.png", path="/abs/track.png", resetTransforms=true)
set_nine_slice(name="sliderVolume/track/track.png", left=8, right=8, top=4, bottom=4, width=300, height=16)
```

### Handle: different from a button

**The runtime treats the handle's origin as the knob's center.** So unlike a button (skill `component-button`), every state stays at x=0, y=0 with its pivot at its own center. For each state, with art of size W × H:

```
replace_image(name="sliderVolume/handle/upState/slider_btn_normal.png", path="/abs/knob.png", resetTransforms=true)
set_pivot(name="sliderVolume/handle/upState", pivotX=W/2, pivotY=H/2)
set_transform(name="sliderVolume/handle/upState", x=0, y=0)
```

Then place the handle at the track's vertical center. Its x is its starting value:

```
set_transform(name="sliderVolume/handle", x=150, y=8)
```

For a 300-wide track, x=150 means 50%. At 0 the knob is centered on the track's start, and at 300 on its end, so leave half a knob of room on each side.

### Several sliders

Style one, then `duplicate_element(name="sliderVolume", newName="sliderMusic", x=0, y=70)`. They share one template but hold separate values at runtime.

### Both orientations

From the parent, `imprint_orientation(names=["sliderVolume"])` copies the slider and its children. Then position it per orientation.

### At runtime

- `slider.setCallback(fn)` receives 0 to 1 while dragging.
- `slider.setHandlePosition(0.5)` moves it from code and fires the callback.
- The handle clamps to the track, and dragging keeps working when the pointer leaves the knob.
- The range is measured once when the scene loads, so don't resize `track` at runtime.
