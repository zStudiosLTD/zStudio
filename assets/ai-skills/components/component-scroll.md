---
name: component-scroll
description: Building and skinning a scroll view: what sets the visible area, filling scrollContent, editor mask, runtime quirks.
---

## Building and Skinning a Scroll

`create_component(component="scroll", name="scrollView")` gives a working `scrollBar` container with `scrollContent`, `scrollBar` (the track) and `beed` (the thumb). Those exact names are required. Scrolling is vertical only.

### What sets the layout

- **Visible height = the track's height.**
- **Visible width = `scrollBar.x - scrollContent.x`.** The track must sit to the right of the content.
- **Keep `scrollContent` and the track at y=0.** `beed` starts at y=0 too, at the top of the track.
- **Content must be taller than the track**, or scrolling turns off.

### Steps

The stock parts have offsets and sample text (`create_component` returns them as `parts`). `replace_image` with `resetTransforms=true` clears the offsets on the image and its wrapper, and returns the image's new `name`.

```
create_component(component="scroll", name="scrollView")
set_transform(name="scrollView", x=30, y=90, scaleX=1, scaleY=1)

replace_image(name="scrollView/scrollBar/scroll_bar_btn_focused.png", path="/abs/track.png", resetTransforms=true)
set_nine_slice(name="scrollView/scrollBar/track.png", left=6, right=6, top=6, bottom=6, width=16, height=340)
set_transform(name="scrollView/scrollBar", x=440, y=0)

replace_image(name="scrollView/beed/scroll_bar_btn_disabled.png", path="/abs/thumb.png", resetTransforms=true)
set_nine_slice(name="scrollView/beed/thumb.png", left=6, right=6, top=6, bottom=6, width=16, height=50)
set_transform(name="scrollView/beed", x=440, y=0)

set_transform(name="scrollView/scrollContent", x=0, y=0, scaleX=1, scaleY=1)
delete_element(name="scrollView/scrollContent/myText")
```

Use the image names `create_component` and `replace_image` return. Center a thumb wider than the track on it: x = trackX + (trackW - thumbW) / 2.

### Filling the content

`enter_container(name="scrollView/scrollContent")`, then add everything that should move: grid slots, highlights, items. Lay them out from (0,0). Repeated cells should be instances of one template (see skill `templates`). Do not add a background here, because its height counts as content.

### Keep the editor view tidy

The editor doesn't clip `scrollContent`, so overflow spills across the scene. Add a mask only the editor uses. Inside `scrollView`, import a plain white image, scale it to the visible area, then:

```
set_element_flags(name="scrollView/editorMask", editorOnly=true)
set_mask(name="scrollView/scrollContent", maskName="scrollView/editorMask")
```

The runtime masks by itself and never sees this one.

### Both orientations

From the parent, `imprint_orientation(names=["scrollView"])` copies the whole scroll. Then position it per orientation.

### Several scrolls

`duplicate_element` shares the template, so a copy has the same content. Use `create_component` again for different content.

### At runtime

- **Dark area:** the importer draws its drag area as 50% black over the visible area. It darkens light panels, and the editor doesn't show it.
- **Thumb speed:** the thumb moves twice as fast as the pointer.
- **Mouse wheel:** the wheel listens on the whole page, not the hovered scroll, so every scroll on screen responds. Prefer one per screen.
- **Content fits:** the track hides but the thumb stays visible, so game code should hide `beed`.
- **Buttons and toggles** inside `scrollContent` still work, and dragging on them scrolls.
- `scroll.scrollingEnabled = false` disables only the mouse wheel.
