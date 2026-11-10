---
name: align-distribute
description: align_elements and distribute_elements.
---

## Align and Distribute Tools

Use `align_elements` to align elements relative to each other. All operations work on the current drag-target selection (or pass explicit `names`).

| `alignment` value | What it does |
|---------------------|-------------|
| `"left"`          | Align left visual edges to the leftmost left edge |
| `"center-x"`      | Align vertical centers to the same X midpoint |
| `"right"`         | Align right visual edges to the rightmost right edge |
| `"top"`           | Align top visual edges to the topmost top edge |
| `"center-y"`      | Align horizontal centers to the same Y midpoint |
| `"bottom"`        | Align bottom visual edges to the bottommost bottom edge |

All alignments use visual bounds (`getBounds()`) — pivot is irrelevant.

```
align_elements({ alignment: "left" })            ← align selected elements' left edges
align_elements({ alignment: "top", names: ["a","b","c"] })
distribute_elements({ axis: "horizontal" })      ← even X spacing (needs ≥3 elements)
distribute_elements({ axis: "vertical" })        ← even Y spacing
```
