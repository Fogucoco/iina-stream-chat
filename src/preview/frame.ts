import { BadgeStore } from "../core/badges";
import { EmoteStore, parseBttvEmote, type Emote } from "../core/emotes";
import { languageOf, translator } from "../core/i18n";
import { parseIrc } from "../core/irc";
import { MessageStore } from "../core/messages";
import { PaintStore } from "../core/paints";
import { DEFAULT_SETTINGS, HIGHLIGHT_COLOR, type Settings } from "../core/settings";
import { TwitchChat } from "../core/twitch";
import { buildRow } from "../sidebar/rows";

const query = new URLSearchParams(location.search);
const theme = query.get("theme") === "light" ? "light" : "dark";
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  look: query.get("look") === "twitch" ? "twitch" : "chatterino",
  theme,
  highlightPhrases: [{ pattern: "iina", regex: false, caseSensitive: false, color: HIGHLIGHT_COLOR }],
};

const START = new Date(2026, 0, 1, 20, 15).getTime();
let id = 0;
const say = (name: string, color: string, text: string, tags = "") =>
  `@id=${++id};user-id=${id};tmi-sent-ts=${START + id * 7000};display-name=${name};color=${color}${tags} :${name.toLowerCase()}!u@u PRIVMSG #demo :${text}`;

const HISTORY = [
  say("OldTimer", "#5F9EA0", "this message was sent before the chat was opened"),
  say("Mira", "#FF69B4", "so was this one Kappa", ";badges=subscriber/3;emotes=25:16-20"),
];
const LIVE = [
  say("Streamer", "#FF4500", "Hello everyone, welcome to the stream! 👋", ";badges=broadcaster/1,subscriber/12;badge-info=subscriber/30"),
  say("Mira", "#FF69B4", "hi! :tf: :tf:", ";badges=subscriber/3"),
  say("night_owl", "#0000FF", "a longer message to see how lines wrap when the sidebar is narrow and the text does not fit"),
  say("Helper", "#2E8B57", "@Mira rules are at example.com/rules", ";badges=moderator/1,premium/1"),
  say("FirstTimer", "#DAA520", "first time here, looks great", ";first-msg=1"),
  say("Dima", "#1E90FF", "@Mira согласен, картинка отличная 😂", ";reply-parent-msg-id=4;reply-parent-display-name=Mira"),
  say("Viewer42", "#9ACD32", "watching in IINA right now", ";badges=vip/1"),
  `@id=s1;tmi-sent-ts=${START + 80000};msg-id=resub;login=loyal;display-name=Loyal;color=#8A2BE2;badges=subscriber/6;system-msg=Loyal\\ssubscribed\\sat\\sTier\\s1.\\sThey've\\ssubscribed\\sfor\\s14\\smonths! :tmi.twitch.tv USERNOTICE #demo :fourteen months already PogChamp`,
  `@id=s2;tmi-sent-ts=${START + 85000};msg-id=announcement;msg-param-color=BLUE;login=helper;display-name=Helper;color=#2E8B57;badges=moderator/1 :tmi.twitch.tv USERNOTICE #demo :Giveaway starts in 10 minutes`,
  say("Dancer", "#D2691E", "\x01ACTION dances to the music :tf:\x01"),
  say("Spammer", "#B22222", "buy cheap followers now"),
  `@ban-duration=600;tmi-sent-ts=${START + 95000} :tmi.twitch.tv CLEARCHAT #demo spammer`,
  say("Mira", "#FF69B4", "thanks mods"),
];

const emotes = new EmoteStore();
const sample = parseBttvEmote({ id: "54fa8f1401e468494b85b537", code: ":tf:" }, "Global") as Emote;
emotes.global.bttv.set(sample.name, sample);
const badges = new BadgeStore();
const t = translator(languageOf(navigator.language));
const chat = new TwitchChat(emotes, badges, t, settings);
const store = new MessageStore(100);
for (const line of HISTORY) chat.handle(parseIrc(line)!, store, true);
for (const line of LIVE) chat.handle(parseIrc(line)!, store);

document.documentElement.dataset.look = settings.look;
document.documentElement.dataset.theme = theme;
document.getElementById("chat")!.append(
  ...store.messages.map((message) => buildRow(message, { settings, theme, t, badges, paints: new PaintStore() })),
);
