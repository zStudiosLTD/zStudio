---
name: image-generation
description: Generating images with AI: constraints, standalone and button-state workflows, credits and models.
---

## Image Generation

Image generation is available via the **AiImageInspector panel** in zStudio. Use it when artwork assets are missing or need to be created from a prompt.

### Available models

- **nano banana** — fast, good for quick iterations and simpler assets
- **openai image generation** — higher quality, better for complex detailed artwork

### Key constraints

- All generated images return as **1024 × 1024 pixels**. You must resize after import:
  ```
  set_transform("generatedAsset", scaleX = targetW / 1024, scaleY = targetH / 1024)
  ```
- Decide **before generating** whether you need a transparent background. If the asset will be composited over other content (icons, symbols, UI elements), request PNG with transparency. Solid backgrounds (backgrounds, panels) do not need transparency.

### Workflow for a standalone asset

```
1. Determine the target size (e.g. 200×200 for a symbol cell)
2. Generate with appropriate prompt (include style cues to match the scene)
3. import_image or use the generated asset returned from generate_image
4. set_transform to scale from 1024×1024 to target size
5. Rename with IndicativeNameTemplate convention
```

### Workflow for a button with states

Buttons need upState, downState (slightly smaller/darker), overState, and disabledState artwork. Options:

**Option A — Generate each state separately:**
```
generate_image(prompt="..., normal state")   → upState art
generate_image(prompt="..., pressed/dark")  → downState art
generate_image(prompt="..., hover glow")    → overState art
generate_image(prompt="..., desaturated")   → disabledState art
```

**Option B — Generate upState only, derive others programmatically:**
```
- upState: generated image at scale 1.0
- downState: same image at scaleX/Y = 0.95, slightly darker (set_color_matrix_filter)
- overState: same image with a brightness boost filter
- disabledState: same image at alpha = 0.4
```
Option B is faster and ensures visual consistency. Use Option A when states need distinct artwork.

### After generating, always:
- Scale from 1024×1024 to the intended display size with set_transform
- Check the asset looks correct in both portrait and landscape
- If it's a button state, follow the full button construction workflow (skill `buttons`)
- If it's a symbol, wrap it with a scaling container and mark as guide (skill `asset-sizing`, skill `guide-library`)

## Credits and Model Selection

The user must have sufficient credits in their zStudio account for AI image generation. Before generating many images:
- Prefer **nano banana** for test/iteration passes (lower cost)
- Switch to **openai image generation** for final production-quality assets
- Check the AiImageInspector panel to confirm credit balance before a large generation batch

### Handling insufficient credits

Image generation is asynchronous — `generate_image` fires a job and the image appears in the scene when ready. Credit failures may surface in two ways:

1. **Synchronous error** — `generate_image` returns `ok: false` with an error message. Stop immediately and tell the user: *"Image generation failed — you need to purchase more credits in zStudio before continuing."*
2. **Asynchronous failure** — the call returns `ok: true / status: generating` but after repeated `list_elements` polls the image never appears. Stop polling and tell the user: *"The image never appeared in the scene — this may be a credit issue. Please check your credit balance in the zStudio AiImageInspector panel and purchase more credits if needed."*

**Never silently continue** past a generation failure. Always surface the credit issue explicitly so the user knows to top up before retrying.
