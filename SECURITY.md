# Security

## Reporting a vulnerability

Please report security issues privately. Don't open a public issue.

- **GitHub:** use [private vulnerability reporting](https://github.com/zStudiosLTD/zStudio/security/advisories/new) on this repository, or
- **Email:** jonzohar@zstudiosltd.com with "SECURITY" in the subject.

Include the zStudio version (Help → About), your OS, and steps to reproduce.

What to expect:

| | Target |
|---|---|
| Acknowledgement | within 3 working days |
| Assessment and severity | within 10 working days |
| Fix for critical / high issues | in a release within 30 days |
| Fix for medium / low issues | in a following release |

We'll keep you updated, credit you in the release notes if you'd like, and ask you not to disclose the issue publicly until a fix has been released.

## Supported versions

Security fixes are made in the latest release only. Official builds update themselves (unless your organisation has turned that off, see [docs/ENTERPRISE.md](docs/ENTERPRISE.md)); please keep zStudio up to date.

## For security reviewers

A summary of how zStudio handles security, for organisations assessing it before rolling it out.

**Source and builds**
- zStudio is open source (AGPL-3.0). Official installers are built by GitHub Actions from tagged commits of this repository ([`.github/workflows/build-and-upload.yml`](.github/workflows/build-and-upload.yml)).
- macOS builds are code signed with an Apple Developer ID, notarised by Apple, and run with the hardened runtime.
- Every release includes an SBOM (`zStudio-sbom.cdx.json`, CycloneDX) of everything shipped in the app, including the Electron runtime, and `SHA256SUMS.txt` for the installers. Generate the SBOM yourself with `npm run sbom`.
- Third-party binaries fetched at build time (stable-diffusion.cpp) are pinned by SHA-256 ([`scripts/fetch-sd-cpp.js`](scripts/fetch-sd-cpp.js)).

**Dependencies**
- Every pull request and release runs `npm audit` and fails on any high or critical advisory, both in what ships in the app and in the build and test tools ([`.github/workflows/test.yml`](.github/workflows/test.yml)). What ships in the app has no known vulnerabilities at any severity (`npm audit --omit=dev`).
- The app runs on a current, supported Electron release.
- `package.json` `overrides` pin two build-time packages to patched versions until electron-builder updates them: `tar` 8 (electron-builder unpacks downloads with it) and `brace-expansion` 1.1.22.
- Known and accepted: moderate advisories in `glob` and `minimatch` pulled in by jest and electron-builder (both on their latest versions). They concern file-pattern matching and are only reachable through patterns in this repository's own build and test configuration, in CI; neither package ships in the app. They'll clear when those projects update.

**App hardening**
- No page in the app has Node.js access. The editor and its webviews run with context isolation, and the small tool windows (skill libraries, local image models, components, validation reports) are also sandboxed, reaching the app only through a preload limited to their own IPC channels ([`src/popup-preload.js`](src/popup-preload.js)). A test fails the build if any window turns Node.js on.
- Release builds ship the compiled source as is (no obfuscation), so they can be compared with this repository.

**Data and network**
- Everything zStudio does with your scenes and assets happens on your machine. Network use is limited to optional features, all listed with what they send in [docs/DATA-FLOWS.md](docs/DATA-FLOWS.md).
- Organisations can turn off telemetry, automatic updates, the local MCP server and all cloud features with a machine-wide policy: [docs/ENTERPRISE.md](docs/ENTERPRISE.md).

**Secrets on the user's machine**
- The zStudio sign-in token and password and the user's own OpenAI API key are encrypted at rest with the OS credential store (Keychain on macOS, DPAPI on Windows, libsecret/kwallet on Linux) via Electron's `safeStorage` ([`src/electron/SecureStore.ts`](src/electron/SecureStore.ts)). Where no OS encryption is available they're kept in memory for the session only and never written to disk. Plain-text files from older versions are migrated and deleted.

**Local MCP server**
- For AI agents (Claude Code, Cursor…), zStudio can run an MCP server. It listens on `127.0.0.1` only (never on the network) and rejects requests whose `Host` or `Origin` isn't local, which blocks DNS-rebinding attacks from web pages. Like other local developer tools, it trusts programs running as the same user on the same machine; organisations that don't use it can turn it off by policy ([docs/ENTERPRISE.md](docs/ENTERPRISE.md)).
