---
name: scene-structure
description: Recommended scene structure and common pitfalls.
---

## Recommended Scene Structure

```
main
├── background               (fullScreen or scaled to cover canvas)
├── logo
├── winDisplay
├── reelArea                 (type: none — groups reel boxes + dividers + symbols)
│   ├── reel0, reel1, reel2
│   └── dividers
├── ui                       (type: none — groups interactive controls)
│   ├── betDownBtn           (type: btn — children: upState/downState/overState/disabledState)
│   ├── betPanel
│   ├── betUpBtn             (type: btn)
│   └── spinBtn              (type: btn)
├── effects                  (spark, overlays — visible=false at rest)
├── symbolLibrary            (guide=true, editorOnly=true — off-screen reference assets)
└── text elements            (winText, betText, balanceText …)
```

## Common Pitfalls

- **Skipping `set_container_type`** — wrapping states into a container is not enough. Without `set_container_type("name","btn")` the runtime treats it as a plain container.
- **Wrong state child names** — `upState` / `downState` / `overState` / `disabledState` are case-sensitive and must be DIRECT children of the btn container.
- **Only laying out one orientation** — always switch with `rotate_orientation` and set transforms for both portrait and landscape.
- **`exit_container` goes to root** — after exiting, you are at the scene root, not the parent of the container you were in.
- **Auto-named copies** — pass `newName` to `duplicate_element` (and `name`/`templateName` to create, import and wrap calls) instead of renaming afterwards.
- **Editing template children affects all instances** — if a template has multiple instances on stage, entering any instance and changing its children changes ALL of them.
- **Anchored positions are screen-relative** — anchored elements use percentage of device screen, not stage dimensions. Do not mix up stage coordinates with anchored percentages.
- **Animation containers are not orientation switches** — do not put portrait-only or landscape-only transforms in animation keyframes; use responsive positioning instead.
- **Spine play-on-start requires explicit setup** — importing a spine does not automatically configure runtime playback. Always call `set_spine_play_on_start` to define the animation and loop behaviour.
