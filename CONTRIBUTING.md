# Contributing to zStudio

Thanks for helping make zStudio better.

## Before you start
- Open an issue to discuss bigger changes before writing code.
- All contributors must agree to the [Contributor Licence Agreement](CLA.md). On your first pull request a bot asks you to sign by replying with one sentence; pull requests can't be merged until every author has signed.
- Forks are welcome, and stay under the [AGPL-3.0](LICENSE). Using zStudio in a closed-source product or service needs a [commercial licence](https://zstudiosltd.com/licensing).

## Development
```bash
npm install
npm run build-and-start   # build and launch the editor
npm test                  # run unit tests
npx tsc --noEmit          # type-check
```

## Pull requests
- Keep changes focused; one feature or fix per pull request.
- Add or update tests where it makes sense.
- Make sure `npm test` and `npx tsc --noEmit` pass.

## Plugins and studio-specific needs
Studio-specific exporters, panels, skill packs and validators belong in plugins or skill libraries, not in the core editor.
