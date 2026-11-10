---
name: component-button
description: Skinning simpleButton and complexButton with your own art: state reset, labels, press feel, runtime behavior.
---

## Skinning a Button Component

`create_component(component="simpleButton", name="btnPlay")` gives a working `btn`. Use `simpleButton` when one label is enough. Use `complexButton` when the text changes per state. To build a button from your own images with no component, see skill `buttons`.

`create_component` returns `parts`: every part with its transforms. **Components ship with offsets, scales and pivots that suit their stock art**, so they will distort new art unless cleared. Paths below assume you are in the button's parent.

`replace_image` with `resetTransforms=true` clears them on the image and its wrapper, in both orientations and on all instances. It returns the image's new `name` (it takes the new file's name) and its art size as `width` and `height`. Use that `name` from then on.

### simpleButton

Children: `upState`, `overState`, `downState`, `disabledState`, `labelContainer`. For art of display size W × H, do this for each state:

```
replace_image(name="btnPlay/upState/button.png", path="/abs/up.png", resetTransforms=true)
set_pivot(name="btnPlay/upState", pivotX=W/2, pivotY=H/2)
set_transform(name="btnPlay/upState", x=W/2, y=H/2, scaleX=1, scaleY=1)
```

- **Same center:** every state uses the same x and y. Give `downState` scale 0.95 so it presses inward.
- **Art not W × H:** stretchable art uses `set_nine_slice` on the image (see skill `nineslice`). Otherwise set the state's scale to W / artWidth and the pivot to the art's own center.

Then the label, which is center-anchored:

```
set_transform(name="btnPlay/labelContainer", x=W/2, y=H/2)
set_text_content(name="btnPlay/labelContainer", text="PLAY")
set_text_style(name="btnPlay/labelContainer", fontSize=24, color=16777215)
set_text_stroke(name="btnPlay/labelContainer", thickness=0)
```

The stock label has a thick black outline, which `thickness=0` removes.

### complexButton

Each state holds its own `bg` (the image) and `labelContainer`. `resetTransforms` clears `bg`, but the state above it has its own offset, so set that too. For each state:

```
replace_image(name="btnPlay/upState/bg/button.png", path="/abs/up.png", resetTransforms=true)
set_pivot(name="btnPlay/upState/bg", pivotX=artW/2, pivotY=artH/2)
set_transform(name="btnPlay/upState/bg", x=W/2, y=H/2, scaleX=W/artW, scaleY=H/artH)
set_transform(name="btnPlay/upState/labelContainer", x=W/2, y=H/2)
set_text_content(name="btnPlay/upState/labelContainer", text="PLAY")
set_pivot(name="btnPlay/upState", pivotX=W/2, pivotY=H/2)
set_transform(name="btnPlay/upState", x=W/2, y=H/2, scaleX=1, scaleY=1)
```

Every state needs a `labelContainer`. If any is missing, the runtime treats the button as having no labels.

### Last steps

- **Both orientations:** `imprint_orientation(names=["btnPlay"])` from the parent copies the whole button, then place it per orientation.
- **Editor view:** all four states show stacked. `upState` should be on top, and the runtime shows one at a time.

### At runtime

- `button.setCallback(fn)` fires on release, unless the pointer moved over 20px or held for 500ms (a long press).
- `button.disable()` shows `disabledState`, `button.enable()` restores it.
- `simpleButton`'s label fades to 50% while pressed or disabled. To avoid that, use `complexButton`.
