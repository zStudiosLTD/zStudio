---
name: session-startup
description: Start of every session: batch tool calls, the one-round-trip startup checks.
---

## SPEED RULE — Batch Tool Calls

**Always return as many tool calls as possible in a single response.** Every round-trip costs seconds. Tools that do not depend on each other's results must be called together.

Examples of correct batching:
- Startup: `get_context` + `get_orientation` → one response, two tools
- Positioning 5 elements: all five `set_transform` calls → one response, five tools
- Inside a container: `enter_container` → then in the NEXT response all the children's `set_transform` calls + `imprint_orientation(names=[...])` → one response

Do NOT call one tool, wait for the result, then call the next when both could have been in the same response. The only reason to split calls is when the second depends on the result of the first.

## Session Startup — ONE Round-Trip Rule

**Start every session with a single batched tool call.** Never spend more than one round-trip on startup checks. Call `get_context` and `get_orientation` together in the same response:

```
get_context()       ← confirms app is live, scene loaded, currentContainer
get_orientation()   ← canvas size + portrait/landscape
```

Both in **one response**. Do not call them one at a time.

- If `get_context` **times out** → no scene is loaded. Ask the user: load existing or new scene?
- If `currentContainer` is not `"main"` → call `exit_container()`.
- `get_context` also returns `scene` (the tab in front: name, path, unsaved) and `otherOpenScenes`. Edits always go to the scene in front. If it isn't the scene the user means (they named another file, or the elements they mention aren't here), call `list_scenes` and then `switch_scene(id)`. Use `load_scene` only for a file that isn't open.
- If an edit comes back with `SCENE_CHANGED`, the user switched tabs while you worked and nothing was changed. Follow the message: `switch_scene` back, or to the new scene if the user's request is about it. Ask if unsure.
- Only call `list_elements()` if you genuinely need to discover element names you don't already know. Skip it when the context is clear from the conversation. Create and import calls return the new element's name, so never list just to find it. In a big scene, prefer `list_elements(parent="x")` (direct children only) over the whole-scene list.
- Never call `get_scene()` unless you need the full hierarchy for a structural task. For positioning/editing tasks use `list_elements()` or `get_element(name)` instead.

**When creating a new scene from scratch: complete both portrait AND landscape before reporting done.**

**When editing an existing scene: work in the current orientation only, unless the user explicitly asks for both.**
