# zStudio

**The game scene editor your AI can drive.** Build responsive 2D scenes for Pixi.js, Phaser and HTML by hand, or let your AI build them through zStudio's built-in MCP server, then review and fine-tune visually.

Website: https://zstudiosltd.com

## Features
- Visual scene editor: hierarchy, containers, templates, anchors, portrait and landscape layouts
- Timeline animation, particles, Spine, bitmap fonts, animated sprites, PSD import
- Built-in **MCP server**: any MCP client (Claude, Gemini, Cursor and others) can create and edit scenes
- **Skill libraries**: teach the AI your studio's conventions
- **Local AI image models**: generate art on your own machine, no credits needed
- Export to JSON and load it with the open-source [zImporter](https://github.com/zStudiosLTD) runtimes (MIT)

Everything that runs on your machine is free, with no account and no plans. Signing in (free) lets you use **zStudio Cloud**: the in-app AI chat and cloud image models, paid for with credits.

## What zStudio sends over the network
- **Release check:** on startup the app reads `https://zstudiosltd.com/config.json` for settings and notices (for example "this version has a known problem, please update"). It can only show a dismissible message; it never blocks the editor, and the app works fully offline.
- **Analytics:** official builds send anonymous usage events (app version, platform, which features are used; never scene content or prompts). Builds without CI credentials, including forks, send nothing. Turn it off in **Help → Send Anonymous Usage Statistics**, or set `ZSTUDIO_DISABLE_TELEMETRY=1`.
- **Update check:** official builds ask the zStudio server (`/check-update`) on startup whether a newer version exists. Builds from forks never check.
- **Scene preview window:** loads the zImporter runtime from npm (`registry.npmjs.org`, then `cdn.jsdelivr.net` or `unpkg.com`) so the preview matches the latest release, and falls back to the copy bundled with the app.
- **Online services:** only when you sign in or use cloud AI.

## Getting started
```bash
npm install
npm run build-and-start
```
Run tests with `npm test`. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence
zStudio is dual-licensed:
- **[AGPL-3.0](LICENSE)**: free to use, study, modify and share. If you distribute a modified version, or offer it over a network, you must publish your changes under the AGPL-3.0. An [additional permission](LICENSE-EXCEPTION.md) lets zStudio be combined with the Spine Runtimes.
- **[Commercial licence](COMMERCIAL-LICENSE.md)**: for closed-source or proprietary use without the AGPL obligations. See [which licence you need](https://zstudiosltd.com/licensing) and get in touch there.

Contributions need a signed [CLA](CLA.md): a bot asks on your first pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

Your scenes and games are yours. The licence covers the editor, not what you make with it.

"zStudio" and its logo are trademarks of zStudios Ltd: a modified version may not use them. See [TRADEMARKS.md](TRADEMARKS.md).

## Building your own version (forks)
You're welcome to fork zStudio under the AGPL-3.0. Before you distribute your build, give it its own identity so it can't be confused with, or collide with, official zStudio:

| What | Where | Why |
|---|---|---|
| Product name | `productName` and `name` in `package.json`, window titles, `src/index.html` | You may not use the zStudio name ([TRADEMARKS.md](TRADEMARKS.md)) |
| App ID | `build.appId` in `package.json` (currently `com.zstudios.zstudio`) | Otherwise your installer replaces zStudio, and settings are shared |
| Icons and logo | `assets/icon.icns`, `assets/logo.ico`, `assets/logo.png`, `assets/logo.webp` | Trademark |
| Sign-in link scheme | `zstudio://` in `src/main.ts` and `src/electron/McpServer.ts` | Two apps registering the same scheme intercept each other's sign-in links |
| Update and notice URLs | `VERSION_URL` in `src/electron/AppUpdater.ts`, `src/electron/ServerValidator.ts` | Point them at your own release feed |
| Release target | `build.publish` in `package.json`, `.github/workflows/build-and-upload.yml` | So releases go to your repository |
| Signing | `notarize.js`, `sign.js`, `sign-pkg.sh` and the `build.mac` settings | Use your own Apple Developer ID |

**Updates are off in forks automatically:** only builds made by the official repository's release workflow check zstudiosltd.com for updates or show its notices, so your users are never "updated" to official zStudio.

**Cloud AI:** your build can keep using the zStudio server (`SERVER_URL` in `src/electron/auth/AuthManager.ts`). Your users sign in with a zStudio account and pay for cloud AI with zStudio credits. Or point it at your own server; everything else works without one.

## Third-party notes
- Licences of everything zStudio ships are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Run `npm run notices` after changing dependencies.
- Spine support uses the Spine Runtimes, which are not open source. [LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md) allows zStudio to be distributed with them, but the [Spine Runtimes License](https://esotericsoftware.com/spine-runtimes-license) still applies: if you build or distribute your own version of zStudio, you need your own [Spine licence](https://esotericsoftware.com/spine-purchase).
