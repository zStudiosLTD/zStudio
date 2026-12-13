# What zStudio sends over the network

zStudio is a desktop editor: scenes, images, fonts and everything else you work on stay on your machine. This page lists every network connection the app makes, what it sends, and how to turn it off. It's kept in step with the code; the links point to where each one happens.

Organisations can turn off each group below for every user with a policy file: see [ENTERPRISE.md](ENTERPRISE.md).

## Summary

| Destination | Why | When | Off by |
|---|---|---|---|
| `www.google-analytics.com` | Anonymous usage statistics | Official builds, unless the user opts out | Help → Send Anonymous Usage Statistics, or policy `disableTelemetry` |
| `zstudiolicenseserver.onrender.com` (zStudio server) | Sign-in, cloud AI and credits; crash reports; update check | Sign-in and cloud AI only when the user uses them; crash reports only with usage statistics on | Policy `disableCloudFeatures` (also `disableTelemetry` for crash reports, `disableAutoUpdate` for the update check) |
| `zstudiosltd.com` | Service status (`config.json`), latest version (`latest-release.json`) | At startup, official builds | Policy `disableCloudFeatures` / `disableAutoUpdate` |
| `github.com` (release downloads) | Downloading an update installer | Only after the user accepts an update | Policy `disableAutoUpdate` |
| `api.openai.com` | AI scene generation with the user's **own** OpenAI key | Only when the user uses it | Policy `disableCloudFeatures` |
| `127.0.0.1` (local only) | MCP server for AI agents on the same machine | While zStudio runs | Policy `disableMcpServer` |

Links the user clicks (website, tutorials, privacy policy) open in their browser and aren't listed.

## Details

### Usage statistics: Google Analytics 4
[`src/electron/Analytics.ts`](../src/electron/Analytics.ts)

- **Sent:** a random install ID (generated on first launch, not tied to the user or machine), a session ID, the zStudio version and OS platform, and these events:
  `app_open`, `session_end` (duration), `new_canvas`, `scene_opened`, `scene_saved` (save type), `asset_imported` (asset type, e.g. image or spine), `component_created` (component type), `resolution_changed` (category and resolution), `ai_image_generated` (model ID), `ai_hierarchy_generated`, `mcp_tool_called` (tool name, ok/error).
- **Not sent:** scene content, file names or paths, images, prompts, email or account details.
- **When:** only in official release builds (development builds and forks send nothing).
- **Off:** Help → Send Anonymous Usage Statistics, `ZSTUDIO_DISABLE_TELEMETRY=1`, or policy `disableTelemetry`.

### zStudio server
`https://zstudiolicenseserver.onrender.com` (hosted on Render). [`src/electron/auth/AuthManager.ts`](../src/electron/auth/AuthManager.ts), [`src/electron/ai/AiManager.ts`](../src/electron/ai/AiManager.ts), [`src/electron/messages/AiChatHandler.ts`](../src/electron/messages/AiChatHandler.ts)

Signing in is optional; every local feature works without an account. The account is only for cloud AI, which is paid for with credits.

| Endpoint | Sent | When |
|---|---|---|
| `/register`, `/login`, `/forgot-password` | Email, password (over HTTPS) | When the user signs up / in |
| `/user/me` | Sign-in token | After signing in |
| `/generate` | Image prompt, size, model, transparent background; for image-to-image, the source image(s) | When the user generates an AI image |
| `/mcp-chat` | The AI Chat conversation: the user's messages and attached files, and the scene information the assistant reads with its tools | When the user uses AI Chat |
| `/credits/balance`, `/credits/packs`, `/credits/purchase-checkout`, prices | Sign-in token | Showing credits and buying them |
| `/check-update` | App version, OS platform | At startup (official builds) and Help → Check for Updates |
| `/report-error` | Crash report: where it happened, time, app version, OS and OS version, error message and stack trace | When the app hits an unexpected error, only if usage statistics are on |

Cloud AI requests are passed by the server to the AI provider the user picked (image models via Leonardo.ai; chat via Anthropic, OpenAI or Google). Crash reports are also kept locally in the app's data folder.

**Off:** policy `disableCloudFeatures` stops all of the above: users can't sign in, saved sign-ins are ignored, and nothing is sent to the server. Crash reports also stop with `disableTelemetry` or when the user turns off usage statistics.

### zstudiosltd.com
[`src/electron/ServerValidator.ts`](../src/electron/ServerValidator.ts), [`src/electron/AppUpdater.ts`](../src/electron/AppUpdater.ts)

- `config.json`: service status, so the app can show a notice if online services are down. No data is sent beyond the request itself.
- `latest-release.json`: latest version and download links, used if the zStudio server can't be reached.
- Official builds only; forks never contact these.
- **Off:** policy `disableCloudFeatures` (status check), `disableAutoUpdate` (version check).

### Updates
[`src/electron/AppUpdater.ts`](../src/electron/AppUpdater.ts)

When a newer version exists, official builds ask the user, and only then download the installer from the GitHub release. **Off:** policy `disableAutoUpdate`: no checks, downloads or prompts, so IT can deploy updates.

### OpenAI with the user's own key
[`src/electron/ai/AiHierarchyGeneration.ts`](../src/electron/ai/AiHierarchyGeneration.ts), [`src/electron/ai/OpenAiImageGeneration.ts`](../src/electron/ai/OpenAiImageGeneration.ts)

The "generate scene from a prompt" feature sends the prompt (and the image prompts it produces) straight to OpenAI with an API key the user enters. The key is stored encrypted on the user's machine. **Off:** policy `disableCloudFeatures`.

### Local MCP server
[`src/electron/McpServer.ts`](../src/electron/McpServer.ts)

Lets AI agents on the same machine (Claude Code, Cursor…) work with the open scene. Listens on `127.0.0.1` port 3845 (or the next free port up to 3849), is never reachable from the network, and rejects requests with a non-local `Host` or `Origin` (DNS-rebinding protection). It accepts any program running on the same machine, as AI tools connect to it without extra setup. Nothing leaves the machine through it. **Off:** policy `disableMcpServer`.

### Local image models
Image generation with models the user has downloaded runs entirely on the machine (stable-diffusion.cpp). Nothing is sent.
