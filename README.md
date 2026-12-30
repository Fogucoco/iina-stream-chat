# iina-stream-chat

An [IINA](https://iina.io) plugin that shows live Twitch and Kick chat in IINA's sidebar, beside the video.

**Status:** Twitch and Kick chats can be read without a login: history, Twitch, 7TV, BetterTTV and FrankerFaceZ emotes, badges, deletions, highlights and ignored words. With a Twitch login you can also write in Twitch chats, and get your Twitch block list, channel badges and Cheer emotes. With a Kick login you can write in Kick chats.

## Requirements

- IINA 1.5.0 or later
- "Edge-to-Edge Video" turned off in IINA, otherwise the sidebar covers the video. The plugin shows how

## Stream info

The line under the channel name shows the viewers, how long the stream lasts, and how long you have watched: since you opened the stream, and this channel in all. Pauses do not count. Watch times stay on your Mac, in the plugin's preferences. "Statistics" in the settings shows them as curves for a week, a month, a year or all time, and can reset them. It also counts the messages that you send from the plugin. Twitch tells viewers and duration only after a login.

## Themes

The settings have one theme for dark mode and one for light mode, with twenty-one built in: Twitch, Kick, Chatterino, Catppuccin, Gruvbox, Solarized, GitHub, Discord, YouTube, Contrast, Espresso, Terminal, three between dark and light with light text: Slate, Sage and Mocha, and six with a gradient: Deep Sage, Charcoal, Ocean, Aurora, Dusk and Sunset. The list shows the main colors of each theme and, in a bubble beside it, a preview of the one under the pointer. "Create or edit a theme" lets you start from basic colors, a copy or an imported theme, and opens an editor with a preview of every kind of message. A theme has a dark and a light version, or only one of them. Three colors are enough for each; the other colors, the font and the row layout can be changed too. Names keep the colors of their users, with more contrast if you want, or all get one color. Every color can also be a gradient of two or three colors.

The Liquid Glass checkbox shows the glass of IINA's own sidebar instead, with the video behind it if Edge-to-Edge Video is on. Only IINA decides whether its glass is dark or light, so the chat then follows IINA. A theme of your own can also be a glass theme. Themes can be shared as text, and so can all settings, with or without your themes and watch times. kick.com has no light theme, so the light Kick theme is this plugin's own.

## Twitch login

Open the plugin's settings, choose "Log in with Twitch" and confirm the code in the browser. The plugin asks only for permission to send messages, to read your block list and to read your emotes. The login is stored in the macOS Keychain. Twitch ends it after 30 days without use.

## Kick login

Kick gives out tokens only to apps with a secret, which a plugin cannot keep. So you create an app of your own, once:

1. Turn on two-factor authentication on Kick and create an app in the [developer settings](https://kick.com/settings/developer), with the redirect address `http://localhost:38275`.
2. In the plugin's settings, choose "Log in with Kick" and enter the Client ID and the Client Secret of the app.
3. Confirm the login in the browser. It then shows an error page, because nothing listens at that address. Copy the whole address of the page into the plugin.

The plugin asks only for permission to read your user name and to send messages. The keys and the login are stored in the macOS Keychain. The keys stay there after a logout; empty both fields to remove them. Of Kick's own emotes, you can send those that everybody has.

## Writing

In the message field:

- Return sends, Control-Return sends and keeps the text, Up and Down browse earlier messages.
- The smiley button opens a menu with the emotes you can send and a search.
- Tab completes emotes and names; `:` and `@` open a list.
- To reply, use the button that appears over a message. Right-click a name to mention that person.

## Development

```sh
npm install
npm run check   # type check and unit tests
npm run build   # writes dist/iina-stream-chat.iinaplugin
npm run preview # writes dist/preview/index.html with the built-in themes side by side
npm run link    # symlinks the build into IINA's plugins folder
```

After the first `npm run link`, restart IINA and enable the plugin in Settings > Plugins.

## Piped streams

The plugin reads the channel from the URL IINA is playing. If a launcher pipes the stream into IINA instead, for example from Streamlink, there is no URL to read. The launcher can pass it as an extra `iina-cli` argument:

```sh
--mpv-script-opts=iina-stream-chat-url=https://www.twitch.tv/some_channel
```

## Credits

Chat behavior follows [Chatterino](https://github.com/Chatterino/chatterino2) and [Chatterino7](https://github.com/SevenTV/chatterino7) (MIT). See [THIRD_PARTY.md](THIRD_PARTY.md) for the ported parts and for the color palettes of Catppuccin, Gruvbox, Solarized and GitHub.

## License

[MIT](LICENSE)
