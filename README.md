# Stream Chat for IINA: Twitch and Kick chat on macOS

[![IINA: Community Plugin](https://img.shields.io/badge/IINA-Community%20Plugin-blue)](https://github.com/iina/iina/blob/develop/plugins.json)
[![Latest release](https://img.shields.io/github/v/release/Fogucoco/iina-stream-chat?label=release)](https://github.com/Fogucoco/iina-stream-chat/releases/latest)
[![License: MIT](https://img.shields.io/github/license/Fogucoco/iina-stream-chat)](LICENSE)

An [IINA](https://iina.io) plugin that shows live Twitch and Kick chat in the player's sidebar: beside the video, never over it, also in full screen. With 7TV, BTTV and FFZ emotes.

![Twitch chat with emotes and badges in the sidebar beside the video](docs/chat.png)

| Chat with emotes | Settings and themes | Your own theme |
| --- | --- | --- |
| ![Writing a message with emotes from the suggestions and from the emote menu](docs/chat.gif) | ![Choosing a theme with a preview and adding a word to highlight](docs/settings.gif) | ![Changing the colors of a theme in the editor](docs/theme-editor.gif) |

<sub>The chat is drawn by the plugin with sample messages. The window and the game are an illustration.</sub>

## Requirements

- **[IINA](https://iina.io) 1.5.0 or later.** The chat itself needs nothing else.
- **[Streamlink to IINA](https://github.com/Fogucoco/streamlink-to-iina-gui)**, recommended for playing the streams: a small app by the same author that opens the stream from your browser in IINA. It uses [`streamlink`](https://streamlink.github.io), a separate command-line program.

The plugin contains no third-party libraries and has no server of its own. It connects directly to Twitch or Kick, to 7TV, BetterTTV and FrankerFaceZ for emotes, to Chatterino for badges, to pajbot.com and Giphy for emoji and GIF pictures, and to [recent-messages](https://recent-messages.robotty.de) for the Twitch message history. Once a day it asks GitHub whether a new version is out; you can turn this off in its settings.

## Quick start

1. In IINA, open **Settings > Plugins > Get Plugins…**, choose **Stream Chat** under **Community Plugins** and click **Install**.

   <details>
   <summary>Or install it from the link</summary>

   Paste this link into the field at the top of the same window and click **Install**:

   ```
   https://github.com/Fogucoco/iina-stream-chat
   ```

   </details>

2. Enable the plugin.
3. Turn off **Edge-to-Edge Video** in IINA, otherwise the sidebar covers the video. The plugin shows how.
4. Quit IINA with Command-Q, then open a Twitch or Kick channel in your browser and start it with [Streamlink to IINA](https://github.com/Fogucoco/streamlink-to-iina-gui).

   <details>
   <summary>Or open the link in IINA, without other apps</summary>

   Choose **File > Open URL…** in IINA and paste the link to the channel, such as `https://www.twitch.tv/some_channel`.

   Even a short loss of connection can then end the stream. [Streamlink to IINA](https://github.com/Fogucoco/streamlink-to-iina-gui) reconnects by itself.

   </details>

   <details>
   <summary>Or start it from the terminal, with <code>streamlink</code> alone</summary>

   Change only the first line:

   ```sh
   url="https://www.twitch.tv/some_channel"

   streamlink \
     --player /Applications/IINA.app/Contents/MacOS/iina-cli \
     --player-args "--stdin --mpv-script-opts=iina-stream-chat-url=$url" \
     "$url" best
   ```

   </details>

5. Click the plugins button in IINA to see the chat. To open it by itself for every stream, turn on "Open the chat when a stream starts" in the plugin's settings.

## About

> [!NOTE]
> This plugin is entirely vibe-coded. Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

- **No login needed to read.** Add one to write in chat.
- **Emotes:** Twitch, Kick, 7TV, BetterTTV and FrankerFaceZ.
- **Chat tools:** message history, badges, deletions, highlights and ignored words.
- **Stream info:** viewers, stream duration and your own watch time, with statistics.
- **Themes:** 21 built in, an editor for your own, and Liquid Glass.

![Eight of the built-in chat themes](docs/themes.png)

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
| Click the line above a reply | Go to the original message |

## Piped streams

<details>
<summary>For <code>streamlink</code> and other launchers that pipe video into IINA</summary>

The plugin finds the channel from the URL that IINA plays. A piped stream has no URL, so pass it as an extra `iina-cli` argument:

```sh
--mpv-script-opts=iina-stream-chat-url=https://www.twitch.tv/some_channel
```

A full example for `streamlink`. Change only the first line:

```sh
url="https://www.twitch.tv/some_channel"

streamlink \
  --player /Applications/IINA.app/Contents/MacOS/iina-cli \
  --player-args "--stdin --mpv-script-opts=iina-stream-chat-url=$url" \
  "$url" best
```

</details>

## Development

You need Node.js. To use your own build, link it into IINA and restart IINA:

```sh
npm install
npm run link     # builds the plugin and links it into IINA
```

Other commands:

```sh
npm run check    # type check and unit tests
npm run build    # writes dist/iina-stream-chat.iinaplugin
npm run preview  # writes dist/preview/index.html with the built-in themes side by side
npm run package  # writes the installable .iinaplgz file for a release
```

## Credits

Chat behavior follows [Chatterino](https://github.com/Chatterino/chatterino2) and [Chatterino7](https://github.com/SevenTV/chatterino7) (MIT). Ported code and theme palettes are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

Licensed under [MIT](LICENSE).
