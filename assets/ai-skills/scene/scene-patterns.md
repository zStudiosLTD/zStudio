---
name: scene-patterns
description: Common scene patterns (HUDs, popups, reels, symbol libraries).
---

## Common Scene Patterns

These patterns work well for game scenes. The bundled **wildWest** example uses most of them — open it to see each one in context.

### Pattern: State + Animation pairing (slot symbols, multi-state items)

A `state` container holds two children:
1. An `asset` child — the static visual (idle appearance).
2. An `animation` child — the win/active animation.

The runtime switches between them via the state API. Example (wildWest):
```
Symbol8                  [state, guide=true]   ← placed on stage as guide
  └─ normal              [asset]               ← static reel sprite
  └─ win                 [animation]           ← win celebration animation
```

Use this pattern for any element that needs both a resting state and an animated state without swapping the entire asset.

### Pattern: Popup / Dialog overlay

Full-screen overlay panels use a wrapper template placed at the stage root. The wrapper holds:
- A background image (often a 9slice for the panel frame)
- Inner content (labels, buttons, scroll views)
- A close button with its pivot at its center

The wrapper is positioned centered on screen in both portrait and landscape. Hide/show it at runtime via the state API or by toggling visibility.
```
SettingsPopupTemplate    [asset]   ← stage root child
  └─ panel               [asset]
       └─ bg             [asset, 9slice]
       └─ optionsList    [scrollBar]
       └─ closeBTN       [btn]
       └─ titleTXT       [asset > textField]
```

### Pattern: Item library (repeated template instances)

To display a grid or list of identical items (symbols, cards, level tiles), place multiple instances of the same template as siblings inside a container, each with a unique instanceName and different positions:
```
LevelGridTemplate        [asset]
  └─ level1   [LevelTileTemplate]   x=0,   y=0
  └─ level2   [LevelTileTemplate]   x=160, y=0
  └─ level3   [LevelTileTemplate]   x=320, y=0
  ...
  └─ level12  [LevelTileTemplate]   x=480, y=320
```
All instances share the same template — editing the template children edits every tile at once. wildWest does the same with its 25 `ReelHolder` instances inside `reelsContainerMC`.

### Pattern: Guide symbol library (dynamic spawning)

Place all dynamically-spawned assets on stage with `guide=true`. They are exported in the JSON but hidden at runtime. The runtime engine clones them on demand.
```
Stage children (wildWest):
  slotMachineRoot        [asset, guide=false]  ← visible game UI
  symbol8                [state, guide=true]   ← guide: runtime clones this
  symbol7                [state, guide=true]
  bigWin                 [animation, guide=true]
  highlight1x1           [asset, guide=true]
```

### Pattern: Off-screen parking for runtime-controlled assets

Assets that the runtime positions dynamically (flying coins, popups that slide in) can be parked off-screen (e.g. a negative x well past the left edge). The runtime moves them into view. Do NOT park them at (0,0) — they would appear on screen before the runtime has a chance to hide them.
