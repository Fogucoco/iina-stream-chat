# iina-stream-chat

An [IINA](https://iina.io) plugin that shows live Twitch and Kick chat in IINA's sidebar, beside the video.

**Status:** Twitch chat works read-only, without a login: history, Twitch, 7TV, BetterTTV and FrankerFaceZ emotes, badges, deletions, highlights and ignored words. Kick chat and sending messages are not built yet.

## Requirements

- IINA 1.5.0 or later
- "Edge-to-Edge Video" turned off in IINA, otherwise the sidebar covers the video

## Development

```sh
npm install
npm run check   # type check and unit tests
npm run build   # writes dist/iina-stream-chat.iinaplugin
npm run preview # writes dist/preview/index.html with every look and theme side by side
npm run link    # symlinks the build into IINA's plugins folder
```

After the first `npm run link`, restart IINA and enable the plugin in Settings > Plugins.

## Piped streams

The plugin reads the channel from the URL IINA is playing. If a launcher pipes the stream into IINA instead, for example from Streamlink, there is no URL to read. The launcher can pass it as an extra `iina-cli` argument:

```sh
--mpv-script-opts=iina-stream-chat-url=https://www.twitch.tv/some_channel
```

## Credits

Chat behavior follows [Chatterino](https://github.com/Chatterino/chatterino2) and [Chatterino7](https://github.com/SevenTV/chatterino7) (MIT). See [THIRD_PARTY.md](THIRD_PARTY.md) for the ported parts.

## License

[MIT](LICENSE)
