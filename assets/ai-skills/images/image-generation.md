---
name: image-generation
description: Generating images with AI: models, sizes, transparency, credits and failure codes; standalone, character-part and button-state workflows.
---

## Image generation

zStudio's AI image pipeline is the same one the AI Image panel uses. Every call **waits** for the image and returns it, or returns `ok: false` with a `code`. Nothing arrives later, so never poll for an image.

| Tool | Use |
|---|---|
| `list_image_models` | Sign-in state, credit balance, default model; per model: price, `transparent` support, `sizes` and `presets` |
| `generate_image` | **Image from text** — a brand-new image from a prompt, added as a new element |
| `image_to_image` | **Image from image** — a NEW image guided by references (style and/or layout), added as a new element; the references stay as they are |
| `reskin_images` | **Reskin in place** — restyle existing images; every sprite using one switches to the new file at the same on-screen size. Nothing new is added. Undoable |

These are the AI Image panel's three modes. Pick by what the user wants to end up with:

| The user says… | Mode |
|---|---|
| "make / add / generate a …" (nothing existing to base it on) | `generate_image` |
| "another symbol like this", "same style as the hero", "a variation of X", "use this as reference" | `image_to_image` — the original stays, a new image appears |
| "reskin / restyle / make this look like …", "turn these into winter versions", "change the art of X" | `reskin_images` — the existing image is replaced where it is |

If it's unclear whether they want the original replaced or a new image next to it, ask. A reskin of an image shared by many sprites changes all of them: say how many before running it.

**Choosing the source images** (`sources` for `image_to_image`, `images` for `reskin_images`): a list mixing absolute file paths and element names — an element name uses every sprite image inside it (`get_element` lists them under `images`). Or pass `fromSelection=true` for the images in what the user has selected in the editor (what "this", "these" or "the selected" usually mean).

**How close to the source** — `initStrength`: 0.1 keeps the source's structure, 0.9 mostly follows the prompt, 0 ignores the source layout and keeps only its style (the panel's "full replacement").

### Before generating

1. `list_image_models()` once per session. Check `signedIn` and `creditsBalance`. Prices are for 1024×1024; on `pricedByArea` models a bigger size costs (`credits` + the model's `transparentCredits` if transparent) × width×height / 1024², rounded up, and a smaller one costs the same as 1024×1024. If the balance can't cover a batch, tell the user before starting.
2. Pick the model by `id`. Cloud models cost credits and need sign-in. Local models (`local:…`) are free but can't make transparent backgrounds.
3. Decide on transparency first. Anything composited over other art (characters, body parts, icons, symbols, UI pieces) needs `transparentBackground=true` and a model with `transparent: true`. Backgrounds and panels don't.
4. Size depends on the model; use one of its `presets`. Classic models (Lightning XL, Diffusion XL, AlbedoBase, Phoenix, FLUX) take any 512–1536 per side in multiples of 8. GPT Image 2.6 (Sunburst for detail, Flare for faster edits; same price) takes any 512–1536 per side in multiples of 16, makes transparent backgrounds itself at no extra cost, and blends up to 4 references in `image_to_image`. Gemini Flash takes its own aspect pairs (e.g. 1344×768). Generate close to the shape you need (a rifle: landscape; a character: portrait) rather than cropping a square. For `image_to_image`, omit the size to follow the reference's shape.

### Calls

```
generate_image(prompt="…", width=1024, height=1024, transparentBackground=true, modelId="…", name="torso", templateName="TorsoTemplate")
image_to_image(sources=["torso"], prompt="upper arm, same style", transparentBackground=true, initStrength=0.5, name="upperArm")
reskin_images(fromSelection=true, prompt="frozen winter version, icy blue", transparentBackground=true)
```

With the default `addToScene=true`, the image is added to the current context (`enter_container` first to put it inside one), and `data.element` holds its name, templateName and path. With `addToScene=false` you get only `data.filePath`; use `import_image` later.

### Failure codes: stop and tell the user, never retry blindly

| code | Do this |
|---|---|
| `INSUFFICIENT_CREDITS` / `NOT_SIGNED_IN` / `NO_MODEL_AVAILABLE` | Cloud generation isn't available to this user. Stop the batch and put the result's `choices` to the user, as given: buy credits (what zStudio Cloud gives them), the free local model if one is installed, or your own image generation if you have it (save a PNG, then `import_image` / `replace_image`). Let the user choose; never pick for them or retry |
| `TRANSPARENCY_UNSUPPORTED` | Choose a model with `transparent: true` |
| `INVALID_SIZE` | Pick one of the model's `presets` |
| `UNKNOWN_MODEL` / `BAD_SOURCE` | Fix the id or the path |
| `GENERATION_FAILED` | Retry once with a simpler prompt, then report |

`reskin_images` stops at the first failure and returns `done` and `notDone` lists.

### Workflows

- **Standalone asset:** generate at a size near the target, scale with `set_transform`, then name it (skill `naming`).
- **Character parts for animation:** generate the hero part first, then each other part with `image_to_image` from it so the style matches. Use transparent backgrounds, one part per image, all in the same pose direction. Then rig and animate (skill `character-animation`). Never generate a separate image per animation frame: the style drifts between frames.
- **Button states:** generate the up state, then derive down/over/disabled with scale, filters and alpha. Generate separate art only when states must differ (skill `buttons`). Write prompts with skill `image-prompts`.
