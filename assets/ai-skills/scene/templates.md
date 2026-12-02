---
name: templates
description: Templates vs instances and how a change to one instance propagates to all.
---

## Core Concept: Templates and Instances

Every asset in zStudio is an **instance** of a **template**.

- A template is the blueprint — it defines what the children of an asset look like.
- Instances share the same template. **Editing the children of any instance edits ALL instances of that template simultaneously.**
- If you enter a container and move/add/delete a child, that change propagates to every other instance of the same template.
- `duplicate_element` adds another instance of the SAME template — its children stay linked to the original.
- To create a copy that does NOT share changes, use `duplicate_template` — it creates a brand-new template with identical contents and returns the new name.
- `list_templates` shows every template with its instances; `instantiate_template(template="CoinTemplate", name="coin2")` places another instance (Library '+'); `delete_template` removes a template and all its instances (not undoable).
- Every container has both an instance name (runtime ID) and a template name (blueprint ID). Most tool calls use the instance name.

## Template Propagation — How Changes Spread

**Any change made to a CHILD of an instance propagates automatically to the identically-named child in ALL other instances of the same template.**

This is managed by `TemplatesManager`, which listens for events dispatched by controllers and fans changes out to every sibling instance in the scene.

| Event dispatched | What propagates |
|-----------------|----------------|
| `PROPERTIES_CHANGED` | x, y, rotation, scale, pivot, filters, type, guide, editorOnly |
| `ALPHA_CHANGED` | alpha |
| `VISIBILITY_CHANGED` | visible |
| `TEXT_PROPERTIES_CHANGED` | text content and style |
| `SPINE_PROPERTIS_CHANGED` | animation, skin, play-on-start |
| `MASK_PROPERTIES_CHANGED` | mask assignment |
| `TIMELINE_PROPERTIES_CHANGED` | playOnStart, looping flags |

**Consequence:** if you `enter_container("settingsPopup")` and move its `header` child, every other instance of `SettingsPopupTemplate` on stage has its `header` moved by the same amount. To change a child in only ONE instance you must first `duplicate_template` to give it its own template.

**Propagation scope:** only changes to **direct children** fan out. Moving the instance itself on stage does not propagate. Top-level items with a single instance on stage are unaffected.

**For AI tool use:** every MCP call that modifies a child inside a multi-instance template is correctly propagated — `set_transform`, `set_text_content`, `set_text_style`, `set_drop_shadow`, `set_blur_filter`, `set_visibility`, `set_alpha`, etc. all dispatch the appropriate event so sibling instances stay in sync.

### Copying between elements and scenes; the user's components

- `copy_properties(from, to=[…])`: one element's transform (position, scale, rotation, alpha, pivot) onto others, or a text's style onto other texts.
- Another scene: `copy_to_scene_clipboard(names)`, open the other scene, then `paste_scene_clipboard()` — templates the target already has are kept, not overwritten.
- The user's own components (saved scenes they reuse): `list_user_components`, `create_user_component(component, name)`; `add_user_components(path)` / `remove_user_components(path)` change the list.
