import { BadgeStore } from "../core/badges";
import { EmoteStore, parseBttvEmote, type Emote } from "../core/emotes";
import { formatMinutes, type Translate } from "../core/i18n";
import { parseIrc } from "../core/irc";
import { kickBadge } from "../core/kick";
import { MessageStore } from "../core/messages";
import { PaintStore } from "../core/paints";
import { HIGHLIGHT_COLOR, type Settings } from "../core/settings";
import { TwitchChat } from "../core/twitch";
import type { ThemeColors } from "../core/themes";
import { make } from "./dom";
import { buildRow } from "./rows";

const START = new Date(2026, 0, 1, 20, 15).getTime();

const say = (id: number, name: string, color: string, text: string, tags = "") =>
  `@id=${id};user-id=${id};tmi-sent-ts=${START + id * 7000};display-name=${name};color=${color}${tags} :${name.toLowerCase()}!u@u PRIVMSG #demo :${text}`;

const HISTORY = [
  say(1, "OldTimer", "#5F9EA0", "this message was sent before the chat was opened"),
];
const LIVE = [
  say(2, "Streamer", "#FF4500", "Hello everyone, welcome to the stream! 👋", ";badges=broadcaster/1,subscriber/12;badge-info=subscriber/30"),
  say(3, "Mira", "#FF69B4", "hi! Kappa :tf: SourPls", ";badges=subscriber/3;emotes=25:4-8"),
  say(4, "night_owl", "#0000FF", "a longer message to see how lines wrap when the sidebar is narrow and the text does not fit"),
  say(5, "Helper", "#2E8B57", "@Mira rules are at example.com/rules", ";badges=moderator/1,premium/1"),
  say(6, "FirstTimer", "#DAA520", "first time here, looks great", ";first-msg=1"),
  say(7, "Dima", "#1E90FF", "@Mira согласен, картинка отличная 😂", ";reply-parent-msg-id=3;reply-parent-display-name=Mira;reply-parent-user-id=3;reply-parent-msg-body=hi!"),
  say(8, "Viewer42", "#9ACD32", "watching in IINA right now", ";badges=vip/1"),
  say(9, "KickFan", "#00CED1", "Kick badges look like this"),
  say(10, "Rainbow", "#8A2BE2", "my name has a 7TV paint"),
  say(11, "Generous", "#CD853F", "Cheer100 great game", ";bits=100"),
  `@id=s1;tmi-sent-ts=${START + 80000};msg-id=resub;login=loyal;display-name=Loyal;color=#8A2BE2;badges=subscriber/6;system-msg=Loyal\\ssubscribed\\sat\\sTier\\s1.\\sThey've\\ssubscribed\\sfor\\s14\\smonths! :tmi.twitch.tv USERNOTICE #demo :fourteen months already`,
  `@id=s2;tmi-sent-ts=${START + 85000};msg-id=announcement;msg-param-color=BLUE;login=helper;display-name=Helper;color=#2E8B57;badges=moderator/1 :tmi.twitch.tv USERNOTICE #demo :Giveaway starts in 10 minutes`,
  say(13, "Dancer", "#D2691E", "\x01ACTION dances to the music\x01"),
  say(14, "Spammer", "#B22222", "buy cheap followers now"),
  `@ban-duration=600;tmi-sent-ts=${START + 105000} :tmi.twitch.tv CLEARCHAT #demo spammer`,
];

const cheerImages = (kind: string, type: string) => Object.fromEntries([1, 2, 4].map((size) =>
  [size, `https://d3aqoihi2n8ty8.cloudfront.net/actions/cheer/dark/${kind}/100/${size}.${type}`]));

function demoEmotes(): EmoteStore {
  const emotes = new EmoteStore();
  for (const json of [
    { id: "54fa8f1401e468494b85b537", code: ":tf:" },
    { id: "566ca38765dbbdab32ec0560", code: "SourPls", imageType: "gif", animated: true },
  ]) {
    emotes.global.bttv.set(json.code, parseBttvEmote(json, "Global") as Emote);
  }
  emotes.cheers.load({ data: [{ prefix: "Cheer", tiers: [{
    id: "100", min_bits: 100, color: "#9c3ee8", images: { dark: { animated: cheerImages("animated", "gif"), static: cheerImages("static", "png") } },
  }] }] });
  return emotes;
}

/** Chat rows of every kind, made by the same code as the real ones. `logins` limits them to those users. */
export function demoRows(settings: Settings, colors: ThemeColors, t: Translate, logins: Set<string> | null = null): HTMLElement[] {
  const shown: Settings = {
    ...settings, hideDeleted: false, hideModerationNotices: false, ignorePhrases: [],
    highlightPhrases: [{ pattern: "iina", regex: false, caseSensitive: false, color: HIGHLIGHT_COLOR }],
  };
  const badges = new BadgeStore();
  const paints = new PaintStore();
  paints.add({ id: "demo", function: "LINEAR_GRADIENT", angle: 90, stops: [{ at: 0, color: 0xff5f6dff }, { at: 1, color: 0x2fb5ffff }] });
  paints.assign("demo", "rainbow");
  const chat = new TwitchChat(demoEmotes(), badges, t, shown);
  const store = new MessageStore(100);
  for (const line of HISTORY) chat.handle(parseIrc(line)!, store, true);
  for (const line of LIVE) chat.handle(parseIrc(line)!, store);
  const kick = store.messages.find(({ login }) => login === "kickfan");
  if (kick) kick.badges = [kickBadge("Moderator", "moderator"), kickBadge("OG", "og")];
  return store.messages.filter(({ login }) => !logins || logins.has(login ?? "")).map((message, i) =>
    buildRow({ ...message, key: i }, { settings: shown, colors, t, badges, paints, canReply: true }));
}

/** The parts of the page around the chat, for looks only. */
export function demoFrame(rows: HTMLElement[], t: Translate): HTMLElement[] {
  const button = (text: string, className = "") => make("button", { type: "button", tabIndex: -1, textContent: text, className });
  return [
    make("div", { className: "info" },
      make("span", { className: "viewers", textContent: "13 254" }),
      make("span", { textContent: t("liveFor", formatMinutes(11_640, t)) }),
      make("span", { textContent: t("watched", formatMinutes(1500, t)) })),
    make("div", { className: "messages" }, ...rows),
    make("div", { className: "demoCompose" },
      make("span", { className: "demoInput", textContent: t("messageField") }), button(t("send")), button(t("emoteMenu"), "active")),
  ];
}
