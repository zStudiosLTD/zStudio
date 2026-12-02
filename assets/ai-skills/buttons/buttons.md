---
name: buttons
description: Building a button step by step: btn container, up/over/down/disabled states.
---

## Button Construction — Step-by-Step

Usually quicker: start from the ready-made component and skin it (see skill `component-button`). Use these steps when building a button entirely from your own images.

**Pivot rule for buttons:** Button containers must have their pivot at their visual center. The `downState` is scaled to ~0.95 to give a press feel — if the pivot is at (0,0) top-left the button shrinks toward the top-left corner instead of toward the center. Set the pivot on the final `myBtn` container after wrapping (step 8a below).

```
1.  Import or position the base image. This will be the upState.
    Rename it to something like "myBtn_upState".

2.  duplicate_element("myBtn_upState", newName="myBtn_downState")
    set_transform("myBtn_downState", x, y, scaleX=0.95, scaleY=0.95)  ← pressed feel

3.  duplicate_element("myBtn_upState", newName="myBtn_overState")   ← same position as upState

4.  duplicate_element("myBtn_upState", newName="myBtn_disabledState")
    set_alpha("myBtn_disabledState", 0.4)

5-6. wrap_elements(["myBtn_upState","myBtn_downState","myBtn_overState","myBtn_disabledState"],
                  name="myBtn", templateName="MyBtnTemplate")

7.  enter_container("myBtn")
    rename_element("myBtn_upState",        "upState")
    rename_element("myBtn_downState",      "downState")
    rename_element("myBtn_overState",      "overState")
    rename_element("myBtn_disabledState",  "disabledState")

7b. WHILE STILL INSIDE myBtn — set center pivot + position on every state so the
    downState press shrinks toward center (not toward top-left).

    Formula (W × H = raw template dimensions, s = upState's display scale):
      pivotX  = W / 2
      pivotY  = H / 2
      pos_x   = pivotX * s      ← places visual top-left at (0,0) in container space
      pos_y   = pivotY * s

    get_context()    ← MUST confirm currentContainer = "myBtn" before proceeding

    for each state in [upState, downState, overState, disabledState]:
        set_pivot(stateName, pivotX, pivotY)
        set_transform(stateName, x=pos_x, y=pos_y)   ← ALWAYS call set_transform after
            ← set_pivot auto-adjusts position based on the state's own scale, which
               differs across states; set_transform overrides to the shared reference
               position so every state's pivot lands at the same point in parent space

    IMPORTANT: use the SAME pos_x, pos_y for ALL states (including downState at ~0.95
    scale). This ensures all states share one visual center, and downState shrinks toward
    that shared center when the press scale is applied.

7c. WHILE STILL INSIDE myBtn — add the label (ALWAYS, unless the user says not to).

    MANDATORY RULE: button labels MUST be centered on the button. Never leave a label
    at a default (0,0) position. Always measure the text dimensions and offset the
    position so the label center lands exactly at the button's visual center.

    Centering workflow:
    1. create_text("labelContainer", text="PLAY", x=pivotX, y=pivotY)
       ← place the wrapper origin AT the button center immediately
       ← pivotX and pivotY are the button center coords from step 7b (W/2, H/2)
    2. Apply style: set_text_style("labelContainer", fontFamily, fontSize, ...)

    That is all. No get_element, no set_pivot, no offset arithmetic needed.

    WHY THIS WORKS — create_text produces center-anchored text (textAnchorX=0.5,
    textAnchorY=0.5). The text renders symmetrically AROUND the wrapper's origin (0,0).
    So placing the wrapper origin at the button center automatically centers the text.

    CRITICAL rules:
    - NEVER call set_pivot on labelContainer — it shifts the origin without moving
      the anchor, breaking the center-anchored math.
    - NEVER offset by -W/2, -H/2 — that would place the text center W/2 to the
      left and H/2 above the button center.
    - Pivot stays at (0,0). Position = button center. Done.

    Style guidelines for button labels:
    - Font: "Arial Black" or "Impact" — bold and legible
    - Color: match the scene palette (gold #FFD700 for warm themes)
    - fontSize: large enough to read at a glance (40–60px for a standard game button)
    - NEVER add wordWrap unless the label is known to be long

7d. Imprint to the other orientation from INSIDE the container:
    imprint_orientation(names=["upState","downState","overState","disabledState","labelContainer"])
    ← ALWAYS pass names — with no names and no selection it imprints the
       top-level scene elements, not the entered container's children
    ← DO NOT exit the container before imprinting — imprinting from outside
       copies the BUTTON'S STAGE POSITION to the other orientation, which is wrong
    ← DO NOT call imprint_orientation without names from inside the
       container — this overwrites ALL top-level button positions, breaking portrait

    exit_container()  ← also exits label/state context

8.  set_container_type("myBtn", "btn")   ← REQUIRED — do not skip

8a. Set center pivot on the CONTAINER itself (optional, for container-level transforms):
    get_element("myBtn")  ← read width and height
    set_pivot("myBtn", width/2, height/2)
    ← re-apply set_transform after to restore stage position

9.  Verify in both orientations: rotate_orientation(), check all states look correct.
```
