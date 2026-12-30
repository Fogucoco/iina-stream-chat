# iina-stream-chat

Live Twitch and Kick chat in [IINA](https://iina.io)'s sidebar: beside the video, never over it.

> [!NOTE]
> This plugin is entirely vibe-coded. Contributions are welcome. There are no specific rules for them, so just follow common best practices.

- **No login needed to read.** Add one to write in chat.
- **Emotes:** Twitch, Kick, 7TV, BetterTTV and FrankerFaceZ.
- **Chat tools:** message history, badges, deletions, highlights and ignored words.
- **Stream info:** viewers, stream duration and your own watch time, with statistics.
- **Themes:** 21 built in, an editor for your own, and Liquid Glass.

## Install

You need IINA 1.5.0 or later and Node.js. There are no releases yet, so build it yourself:

```sh
npm install
npm run link   # builds the plugin and links it into IINA
```

Restart IINA, enable the plugin in **Settings > Plugins** and open a live stream.

> [!IMPORTANT]
> Turn off **Edge-to-Edge Video** in IINA, otherwise the sidebar covers the video. The plugin shows how.

## Log in to write

Logins are stored in the macOS Keychain.

**Twitch:** choose "Log in with Twitch" in the plugin's settings and confirm the code in the browser. This also adds viewer counts, stream duration, your block list, channel badges and Cheer emotes.

**Kick:** needs a one-time setup with an app of your own.

<details>
<summary>Kick setup, step by step</summary>

1. Turn on two-factor authentication on Kick.
2. Create an app in the [developer settings](https://kick.com/settings/developer) with the redirect address `http://localhost:38275`.
3. In the plugin's settings, choose "Log in with Kick" and enter the app's Client ID and Client Secret.
4. Confirm in the browser. It then shows an error page, which is expected: copy the full address of that page into the plugin.

The keys stay in the Keychain after a logout. To remove them, empty both fields.

Of Kick's own emotes, you can send only those that everybody has.

</details>

## Shortcuts

| Do this | To |
| --- | --- |
| Return | Send |
| Control-Return | Send and keep the text |
| Up / Down | Browse earlier messages |
| Tab, `:` or `@` | Complete emotes and names |
| Right-click a name | Mention that person |
| Hover over a message | Show the reply button |

## Piped streams

<details>
<summary>For Streamlink and other launchers that pipe video into IINA</summary>

The plugin finds the channel from the URL that IINA plays. A piped stream has no URL, so pass it as an extra `iina-cli` argument:

```sh
--mpv-script-opts=iina-stream-chat-url=https://www.twitch.tv/some_channel
```

A full example for Streamlink, with the channel in both places:

```sh
streamlink \
  --player /Applications/IINA.app/Contents/MacOS/iina-cli \
  --player-args "--stdin --mpv-script-opts=iina-stream-chat-url=https://www.twitch.tv/some_channel" \
  https://www.twitch.tv/some_channel best
```

</details>

## Development

```sh
npm run check    # type check and unit tests
npm run build    # writes dist/iina-stream-chat.iinaplugin
npm run preview  # writes dist/preview/index.html with the built-in themes side by side
```

## Credits

Chat behavior follows [Chatterino](https://github.com/Chatterino/chatterino2) and [Chatterino7](https://github.com/SevenTV/chatterino7) (MIT). Ported code and theme palettes are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

Licensed under [MIT](LICENSE).
