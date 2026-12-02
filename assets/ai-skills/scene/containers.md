---
name: containers
description: Duplicating, entering/exiting containers, wrap_elements behaviour, z-order, imported asset structure.
---

## Duplicating Elements

`duplicate_element(name="sourceName", newName="targetName", x=…, y=…)` returns the copy's name, template and path — pass `newName` so no rename is needed.

The copy shares the source's template (see skill `templates`). For an independent copy use `duplicate_template`, which returns the new name directly.

## Moving an Element to Another Container

`move_element(name="coin", parent="hud")` reparents an element and keeps its on-screen position (`parent="root"` = scene root). No need to enter either container. It refuses moves into the element itself, its descendants, or an image/spine/particle wrapper.

## Container Navigation

- `enter_container(name)` — navigates INTO a container; all subsequent operations target its children.
- `exit_container()` — **always returns to the TOP LEVEL** (scene root), not one level up.
- Every `name` argument also takes a **path** like `"machineMC/reelsContainerMC/reel1_layer1"`, walked from the current container or the scene root. A bare name is looked up in the current container first, then the whole scene.
- When a bare name is used under different parents (e.g. two reel sets that each have a `strip`), the call fails and lists the matching paths — pass one of them. No temporary names needed.
- `list_elements(parent="machineMC")` lists just that container's direct children (`depth=2` for grandchildren too); every row carries its `path`.
- After `exit_container()`, calling `enter_container` again by name goes back into any container you specify.

## wrap_elements Behaviour

`wrap_elements([names])` groups elements into a new container:

- The new container is placed at the **bounding-box top-left** of all listed elements.
- Each child's position becomes **local** to the new container — visual positions are preserved.
- Pass `name` and `templateName` to name the wrapper in the same call; otherwise it gets an auto name (returned) that you must rename.
- After wrapping, listed elements are children of the new container and no longer appear at the old level.

**CRITICAL — wrap_elements operates in the current context.** If you call it from the stage root (no `enter_container` active), the new wrapper is placed at the stage root — even if the elements you name happen to live inside a sub-container. To wrap elements that live inside a sub-container (e.g. symbols inside a symbol library), first call `enter_container("libraryName")`, then `wrap_elements`, then `exit_container()`. Failing to enter the parent context first causes the new wrapper to appear at stage root, covering the scene.

## Z-Order (Rendering Order) — Background Must Be Bottommost

Elements render in hierarchy order: **earlier children (lower index) render behind later children**. The background must always be the first child so it renders behind everything else.

After any `wrap_elements` or `create_container` call that produces a new element, that element lands at the **top** of the stack. If it is the background wrapper (`bgWrap`), it will cover the entire scene.

**Fix:** call `lower_element("bgWrap")` repeatedly until it reaches the bottom of the stack. Count how many elements are above it and call `lower_element` that many times.

```
lower_element("bgWrap")   ← call once per step; repeat until it is the first child
```

**Rule:** always place `bgWrap` as the very first child of the stage. Do this immediately after wrapping the background — before placing any other elements.

## Imported Asset Structure

Importing an image creates **two elements**:
- A **wrapper container** (type `asset`) — this is what you transform, name, and wrap.
- An inner **image** (type `img`) — do not target this directly for positioning or wrapping.

Always operate on the wrapper, not the inner image.
