# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development build + launch Electron
npm run build-and-start

# Build only (TypeScript + webpack → bin/)
npm run build

# Start already-built app
npm start

# Production build (minified)
npm run build-prod

# Package for distribution
npm run package-mac   # macOS DMG (universal)
npm run package-win   # Windows NSIS installer
```

Unit tests use Jest (ts-jest + jsdom + jest-canvas-mock). Specs live next to the code as `*.test.ts`; shared helpers (headless PIXI factories, Model setup, controller stubs) are in `src/test-utils/`. CI (`.github/workflows/test.yml`) runs type-check + tests on every PR to `main` and before every release build (a failure stops the release). Pushes to `main` don't run CI.
```bash
npm test           # run all unit tests
npm run test:watch # watch mode
npx tsc --noEmit   # type-check without emitting
```

**Electron is pinned to v31** and must not be upgraded. Newer Electron removed `file.path` from drag-and-drop events, which breaks core asset import.

## Architecture Overview

zStudio is an Electron desktop app. All UI is rendered on a PIXI.js (v7.4.2) canvas — no HTML panels except for a few overlaid `<input>` elements.

### Process boundary

```
src/main.ts              Electron main process
src/renderer/renderer.ts Renderer entry point → webpack bundles to bin/renderer.js
```

IPC is via a custom bridge exposed as `window.electron`:
- **Renderer → Main**: `window.electron.fromBrowser({ message: PostMessageType, payload })` (typed in `PostMessageTypes.ts`)
- **Main → Renderer**: `window.electron.onMessage(callback)` dispatched through `MainMsgReceiver` which routes to `GlobalEventDispatcher`

### Singleton pattern

Three singletons drive almost everything:
- **`Model`** — global app state (mouse position, keysPressed, currentFrame, renderer, stage, licenseFeatures, etc.)
- **`GlobalEventDispatcher`** — cross-system event bus (strings like `"DRILL_DOWN"`, `"frameChange"`, `"SET_UNDO_TRANSFORM"`)
- **`HierarchyManager`** — a stack of `PIXI.Container`s representing the current drill-down depth. `getTop()` returns the currently-active container being edited.

### Controller / View pattern

Every scene object has a **controller** wrapping a **PIXI.Container** (the "view"):
- `BaseController` — drag, resize, select, keyboard movement, undo integration
- `ContainerController` extends BaseController — template name, animation type, drill-down
- `SpriteController`, `TextController`, `ParticleController`, `SpineController`, `BoneController` — asset-specific logic

**`AssetsMap`** (`Map<PIXI.Container, BaseController>`) is the lookup from any PIXI container to its controller.

### Template system

`TemplatesManager` maps template names → `ControllerObj`:
```
ControllerObj {
  controllers: ContainerController[]       // all live instances of this template
  childrenTimelines: Map<string, TimeLineAsset>  // animation data per child name
  cuePoints: Map<number, string>
}
```
When you change a property on one instance, `TemplatesManager` propagates the change to all controllers sharing the same `templateName`. Use `TemplatesManager.getChildTimeline(templateName, childName)` to get animation keyframe data.

### Game loop

`Updatables.update(dt)` is called every tick from `renderer.ts`. Classes register with `Updatables.addUpdateAble(this)` to receive `update(dt)` calls. All panels and controllers use this.

### Input / keyboard

`InputHandler` (singleton) fires:
- `Cmd/Ctrl + key` → `GlobalEventDispatcher` events (`"copySelection"`, `"undo"`, `"saveScene"`, etc.)
- All other keys → `Model.keysPressed[event.key] = true` + `"keyDown"` event
- Key up → `Model.keysPressed[key] = false` + `"keyup"` event
- On Meta release or window blur → `Model.keysPressed = {}` (full clear)

The timeline's key handler (`onKeyDownInputBinded`) guards with `!model.isInputFocused()` and `this.view.visible` before acting.

### Panels

All panels extend `Panel` (PIXI-based, draggable, resizable). `PanelsManager` owns instances. Panels are PIXI.Container hierarchies displayed over the canvas. The canvas cursor is controlled via `model.view.style.cursor` (CSS), which overrides PIXI's built-in cursor system. PIXI cursor wins when the CSS cursor is `""`.

### Timeline

- `TimelinePanel` — top-level panel, owns the playhead, orchestrates `Timeline` rows and `TimelineTopBar`
- `Timeline` — one row per layer; draws keyframe blocks, handles scrubbing
- `TimeLineAsset` — animation data for one layer: `frames: Map<number, AssetProps>` (keyframe start frame → props)
- `AssetProps` — x/y/rotation/scaleX/scaleY/alpha/pivotX/pivotY/skewX/skewY/easing/startFrame/endFrame
- `UIUtils.interpolate(container, startFrame, endFrame, currentFrame, startProps, endProps, easing)` — applies tween to a PIXI.Container
- `TimelineSelectionManager` — singleton for selected keyframes, supports add/remove/clear/setEasing/delete

The `TimelineTool.SELECTION` variant and selection-box drawing in `TimelinePanel` are currently commented out with `// SELECTION = "selection"` guards.

### Rendering pipeline

`linesHolder` is a `PIXI.Graphics` added to `model.stage` and used for selection handles, skew/resize indicators, and anchors — it always renders on top of scene objects. `SelectionManager` manages drag targets, resize detection, and skew detection.

### Undo

`UndoManager.addFunction({ type: UndoTaskType, timestamp, data })` pushes an undo task. Each task type has a typed data interface (e.g. `UndoTimelineChangeData { controller, obj: Map<number,AssetProps> }`). Timeline mutations should always push an undo task with a `duplicateFramesObject()` snapshot before mutating.

### Feature flags and accounts

There are no tiers: every editor feature is free. `featuresFor(signedIn)` in `src/shared/OpenSourceFeatures.ts` builds the flags, and `model.licenseFeatures` holds them in the renderer. Only `aiGeneration` depends on the account: cloud AI (chat and image generation) needs a signed-in user and is paid for with server-side credits. Check flags directly (e.g. `model.licenseFeatures?.aiGeneration`); `LicenseFeaturesManager.canUseAiGeneration()` / `canUseAiChat()` gate the menus, and a signed-out user gets the "Sign in to use cloud AI" modal (`upgradeRequired`).

### AI skills (MCP docs)

AI-facing how-to docs live as small markdown "skills" in `assets/ai-skills/<area>/<name>.md` (frontmatter: `name`, one-line `description`). `src/electron/AiSkills.ts` loads them; the MCP tool `get_zstudio_docs` returns a one-line-per-skill index, then only the skills the AI asks for. Keep each skill focused (< ~1.5K tokens) and link others as ``skill `name` `` — `src/electron/AiPrompts.test.ts` enforces sizes, valid links, and that example tool calls match real tool schemas.

Users can connect their own skill libraries (Help → AI Skill Libraries…, `SkillLibrariesWindow.ts`): any folder of `.md` files or a single `.md` file. Paths are stored in `userData/zstudio_skill_libraries.json` (`SkillLibraries.ts`); missing paths are hidden but kept. `AiSkills.loadAllSkills()` merges them in, listed first in the index; a name clashing with a built-in becomes `<library>/<name>`. Nothing user-specific ships in the app.

### User components

Users can add their own scenes to the Components menu (Components → Add/Remove…, `UserComponentsWindow.ts`): a `placements.json`-style file, a scene folder, or a folder of scene folders. Paths are stored in `userData/zstudio_user_components.json` (`UserComponents.ts`); nothing is copied. Missing or corrupt sources stay in the window so they can be removed, but only valid ones reach the menu. Validity is `FileUtils.isValidSceneFile` plus a non-empty stage. The menu uses a per-launch scan, and a click re-checks its file. Not exposed through MCP `create_component`, which is built-ins only.

### Local AI image models

Users can generate images with models they download themselves (Panels → Local Image Models…, `LocalImageModelsWindow.ts`), with no login, credits or license gate. `src/electron/ai/LocalImageModels.ts` stores model configs (a model is a set of component files — diffusion model / checkpoint, text encoder, VAE; family + companions are auto-detected from a ComfyUI-style `models/` folder) and runs them with the bundled stable-diffusion.cpp runner `sd-cli`. The runner is NOT in git: `scripts/fetch-sd-cpp.js` downloads a pinned, checksum-verified release into `vendor/sd-cpp/<os>/` (run `npm run fetch-sd` once for dev; packaging scripts do it automatically and `extraResources` copies it into the app). Local model ids are `local:<id>` and are routed in the `imagePrompt` / `reskinSelection` handlers; they appear in the AI Image panel's model dropdown and in MCP `list_image_models`. Override the runner with `ZSTUDIO_SD_RUNNER=/path/to/sd-cli`.

### MCP server compatibility

`McpServer.ts` serves Streamable HTTP at `/mcp` and legacy SSE at `/sse` + `/messages`, on 127.0.0.1 (port 3845, or the next free one up to +4). Clients include Antigravity, Cursor, VS Code, Windsurf, Gemini CLI and Claude — not just Claude. Advertised tool schemas pass through `toPortableSchema()` (no `$schema`, exclusive bounds or nullable `anyOf`, which Gemini rejects); prefer `.min(1)` over `.positive()` and `.optional()` over `.nullable()` in tool zod schemas. Requests with a non-local `Host`/`Origin` are refused (DNS-rebinding guard). Per-client setup snippets live in the `mcp-modal` in `src/index.html`.

### MCP tool layout

`McpServer.ts` only holds the transports, the scene-tab guard and the renderer bridge. Tool names are consts in `src/electron/mcp/ToolNames.ts`: `CoreTool` is advertised in tools/list (keep it small), `ActionTool` is reached only through `run_action` / `describe_actions`. Core tools are registered in `mcp/core/`, actions in `mcp/actions/`. The registrars are typed by name, so a core module can't register an action. A registration with no handler relays its validated args to the renderer under the tool's name. To promote or demote a tool, move its const and its registration.

### IPC message types

All browser→main and main→browser messages are typed in `src/electron/PostMessageTypes.ts` as `PostMessageType`. Adding a new message requires updating this union type.
