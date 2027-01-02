# Contributing

Bug reports, ideas and pull requests are welcome.

- **Bigger changes:** please open an issue first, so that nobody works in vain.
- **Pull requests:** one topic each, from a branch. They are squashed into one commit on `main`. Push finished changes, not every small step: each push runs CI.
- **Setup:** see [Development](README.md#development) in the README. Run `npm run check` before you push; CI runs it too.

## What to keep in mind

- Chat behavior follows [Chatterino7](https://github.com/SevenTV/chatterino7). If you port code, say so at the top of the file, as the others do.
- The plugin must stay light on the CPU: only visible messages are in the page.
- It asks for as few IINA permissions as possible. File-system access is not an option.
- Never insert chat text as HTML.
- Every text in the interface exists in English and Russian, in `src/core/i18n.ts`. If you do not speak one of them, say so in the pull request.
- No sudden jumps. If a click leads to another place on the same page, scroll there smoothly with `glide` (0.35 to 0.8 seconds, however long the way), let the user's own scrolling stop it, and then fade a highlight in and out with `highlight`. If the place is already in sight, only highlight it. Nothing moves when "Reduce motion" is on in macOS.
- Tests use saved sample messages, not the live network. Remove names and other personal data from new samples.
- No tokens, secrets or personal data in the code, issues or screenshots.
