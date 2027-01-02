# iina-stream-chat

IINA plugin: live Twitch and Kick chat in the sidebar. The rules for changes are in @CONTRIBUTING.md.

## Commands

- `npm run check`: type check and unit tests. Run it before every push.
- `npm run build`: builds the plugin into `dist/`. `npm run package` also packs the `.iinaplgz`.

## Structure

- `src/main`: runs in IINA's JavaScript, without a DOM.
- `src/sidebar`: the page in the sidebar.
- `src/core`: logic without a DOM, covered by the unit tests.
- `src/theme`: a hidden page that reports whether macOS is dark.

## IINA (checked with 1.5.2)

- Trust the source code of IINA over its documentation.
- `menu.forceUpdate()` while the main script is first evaluated crashes IINA.
- `sidebar.loadFile` clears the message listeners.
- Messages from the main script to the page must go through `pack()`.
- Do not touch `mpv` after `window-will-close`.
- The Keychain API cannot overwrite a value with an empty string.
- Plugins cannot open IINA's settings and get no video frames.

## Interface

- Before anything moves, ask `moves()` in `motion.ts`. Use `fold`, `fade` and `morph` from `expand.ts`, `glide.ts` and `highlight.ts` instead of new animations.
- Let WebKit run animations that repeat all the time. A transform set in every frame took about 20% of a CPU core more.

## Releases

- Raise the version in `Info.json`, `package.json` and `package-lock.json`, and `ghVersion` in `Info.json` by 1. IINA compares only `ghVersion`, read from `main`, so publish the GitHub release `v<version>` with the `.iinaplgz` right after the merge.
