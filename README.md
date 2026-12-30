# iina-stream-chat

An [IINA](https://iina.io) plugin that shows live Twitch and Kick chat in IINA's sidebar, beside the video.

**Status:** prototype. It checks that the approach works inside IINA; it is not a usable chat yet.

## Requirements

- IINA 1.5.0 or later
- "Edge-to-Edge Video" turned off in IINA, otherwise the sidebar covers the video

## Development

```sh
npm install
npm run check   # type check and unit tests
npm run build   # writes dist/iina-stream-chat.iinaplugin
npm run link    # symlinks the build into IINA's plugins folder
```

After the first `npm run link`, restart IINA and enable the plugin in Settings > Plugins.

## Credits

Chat behavior follows [Chatterino](https://github.com/Chatterino/chatterino2) and [Chatterino7](https://github.com/SevenTV/chatterino7) (MIT).

## License

[MIT](LICENSE)
