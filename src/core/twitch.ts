// Ported from Chatterino7 (providers/twitch/IrcMessageHandler.cpp, messages/MessageBuilder.cpp).
// See THIRD_PARTY.md.
import { parseBadgeTag, type BadgeStore, type TwitchBadgeRef } from "./badges";
import { isHexColor, randomColor } from "./color";
import type { EmoteStore } from "./emotes";
import { makeHighlighter, type Highlighter } from "./highlights";
import { formatDuration, type Translate } from "./i18n";
import { makeIgnoreRules, type IgnoreRules } from "./ignores";
import type { IrcMessage } from "./irc";
import { newMessage, type Message, type MessageStore, type Reply } from "./messages";
import type { EventHighlight, Settings } from "./settings";
import { buildWords, parseSpecials, type Word } from "./words";

const DELETED_TEXT_LIMIT = 50;
const MAX_KNOWN_COLORS = 5000;
const ANONYMOUS_GIFTER = "274598607";
/** Notices whose text from the user becomes a message of its own. */
const TYPES_WITH_MESSAGE = new Set(["bitsbadgetier", "ritual", "announcement", "modiversary", "socialsharingbadge"]);
const CHANNEL_AUTHORITY = new Set(["moderator", "vip", "lead_moderator"]);
const SHARED_BADGE = { srcset: [{ url: "shared.svg", density: 1 }], animated: false, width: 18, height: 18 };

export function messageTime(message: IrcMessage): number {
  return Number(message.tags.get("rm-received-ts") ?? message.tags.get("tmi-sent-ts")) || Date.now();
}

/** Turns Twitch IRC messages into chat rows. */
export class TwitchChat {
  roomId = "";
  private readonly colors = new Map<string, string>();
  private highlight!: Highlighter;
  private ignores!: IgnoreRules;
  private settings!: Settings;

  constructor(
    private readonly emotes: EmoteStore,
    private readonly badges: BadgeStore,
    private readonly t: Translate,
    settings: Settings,
  ) {
    this.applySettings(settings);
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.highlight = makeHighlighter(settings);
    this.ignores = makeIgnoreRules(settings.ignorePhrases);
  }

  system(text: string, time = Date.now(), fields: Partial<Message> = {}): Message {
    return newMessage({ kind: "system", time, text, words: [{ type: "text", text }], ...fields });
  }

  handle(message: IrcMessage, store: MessageStore, recent = false): void {
    switch (message.command) {
      case "PRIVMSG": return this.privmsg(message, store, recent);
      case "USERNOTICE": return this.userNotice(message, store, recent);
      case "NOTICE": return this.notice(message, store, recent);
      case "CLEARCHAT": return this.clearChat(message, store, recent);
      case "CLEARMSG": return this.clearMessage(message, store, recent);
    }
  }

  /** Splits a message into words again, after more emotes have loaded. */
  rebuildWords(message: Message): void {
    if (message.source) message.words = this.words(message);
  }

  private words(message: Message): Word[] {
    return buildWords(message.text, message.source!.specials, {
      findEmote: (name) => this.emotes.find(name, message.userId),
      userColor: (login) => this.colors.get(login),
      gigantify: message.source!.gigantify,
    });
  }

  private privmsg(irc: IrcMessage, store: MessageStore, recent: boolean): void {
    let content = irc.params[1] ?? "";
    const action = /^\x01ACTION (.*?)\x01?$/s.exec(content);
    if (action) content = action[1]!;
    this.addChat(irc, store, recent, content, Boolean(action));
  }

  private userColor(irc: IrcMessage): string | undefined {
    const color = irc.tags.get("color") ?? "";
    if (isHexColor(color)) return color;
    const userId = irc.tags.get("user-id");
    return userId ? randomColor(userId) : undefined;
  }

  private addChat(irc: IrcMessage, store: MessageStore, recent: boolean, rawContent: string, action: boolean): void {
    const { tags } = irc;
    const type = this.noticeType(irc);
    const isSub = type === "sub" || type === "resub";
    // U+E0002 stands for the zero-width joiner, which Twitch strips from messages.
    let content = rawContent.replace(/\u{E0002}/gu, "\u200D");
    if (!isSub && this.ignores.isBlocked(content)) return;

    const login = tags.get("login") || irc.prefix.split("!")[0]!;
    const displayName = tags.get("display-name")?.trim() || login;
    const sameName = displayName.toLowerCase() === login.toLowerCase();
    const color = this.userColor(irc);
    if (tags.get("color") && color) this.rememberColor(login, color);

    const offset = this.replyMentionLength(tags, content);
    content = content.slice(offset);
    const replaced = this.ignores.replace(content, parseSpecials(tags, content, offset));

    const time = messageTime(irc);
    const message = newMessage({
      kind: content ? "chat" : "system",
      time, recent, login, color, action,
      id: tags.get("id") ?? "",
      userId: tags.get("user-id") ?? "",
      displayName: sameName ? displayName : login,
      localizedName: sameName ? "" : displayName,
      disabled: tags.has("rm-deleted"),
      text: replaced.text,
      source: { specials: replaced.specials, gigantify: tags.get("msg-id") === "gigantified-emote-message" },
    });

    const events = new Set<EventHighlight>();
    if (isSub) {
      events.add("subscription");
      message.header = this.noticeWords(this.subscriptionText(irc, type), irc, displayName, login);
    } else if (type === "announcement") {
      events.add("announcement");
      message.header = [{ type: "text", text: this.t("announcement") }];
    } else if (type === "viewermilestone") {
      events.add("watchStreak");
      message.header = this.noticeWords(tags.get("system-msg") ?? "", irc, displayName, login);
    } else if (type === "modiversary") {
      events.add("watchStreak");
    } else if (type === "highlighted-message") {
      events.add("channelPoints");
    } else if (irc.command === "USERNOTICE") {
      events.add("notification");
    }

    if (content) {
      if (tags.get("first-msg") === "1") events.add("firstMessage");
      if (tags.has("custom-reward-id") || /^(?:animated|gigantified-emote)-message$/.test(tags.get("msg-id") ?? "")) {
        events.add("channelPoints");
      }
      message.reply = this.reply(tags, store);
      message.badges = this.twitchBadges(irc);
      message.words = this.words(message);
    } else {
      message.words = message.header;
      message.text = message.words.map((word) => ("text" in word ? word.text : "")).join(" ");
      message.header = [];
      message.source = undefined;
    }

    message.highlight = this.highlight({
      text: content, login, events,
      badges: this.authorBadges(irc),
      announcementColor: tags.get("msg-param-color"),
    });
    store.add(message);
  }

  private rememberColor(login: string, color: string): void {
    if (this.colors.size >= MAX_KNOWN_COLORS) this.colors.delete(this.colors.keys().next().value!);
    this.colors.set(login, color);
  }

  private isShared({ tags }: IrcMessage): boolean {
    const source = tags.get("source-room-id");
    return Boolean(source) && source !== tags.get("room-id");
  }

  private sharedBadges(irc: IrcMessage): TwitchBadgeRef[] {
    return this.isShared(irc)
      ? parseBadgeTag(irc.tags.get("source-badges")).filter(({ key }) => CHANNEL_AUTHORITY.has(key))
      : [];
  }

  /** The author's badges; in a shared chat, with moderator and VIP badges from the source channel first. */
  private authorBadges(irc: IrcMessage): TwitchBadgeRef[] {
    const shared = this.sharedBadges(irc);
    const own = parseBadgeTag(irc.tags.get("badges"));
    return [...shared, ...own.filter((b) => !shared.some((s) => s.key === b.key && s.value === b.value))];
  }

  private twitchBadges(irc: IrcMessage) {
    const badges = this.badges.twitch(this.authorBadges(irc), parseBadgeTag(irc.tags.get("badge-info")));
    return this.isShared(irc) ? [{ title: this.t("sharedMessage"), images: SHARED_BADGE }, ...badges] : badges;
  }

  /** Length of the "@name " that Twitch puts before a reply; the reply line shows the name instead. */
  private replyMentionLength(tags: Map<string, string>, content: string): number {
    const name = tags.get("reply-parent-display-name");
    const mention = `@${name} `;
    return name && content.length > mention.length && content.startsWith(mention) ? mention.length : 0;
  }

  private reply(tags: Map<string, string>, store: MessageStore): Reply | undefined {
    const parentId = tags.get("reply-parent-msg-id");
    if (!parentId) return undefined;
    const parent = store.find(parentId);
    if (parent) {
      return { name: parent.localizedName || parent.displayName, color: parent.color, text: parent.text, action: parent.action };
    }
    const name = tags.get("reply-parent-display-name");
    const text = tags.get("reply-parent-msg-body");
    return name && text !== undefined ? { name, text, action: false } : undefined;
  }

  private noticeType({ tags }: IrcMessage): string {
    const type = tags.get("msg-id") ?? "";
    return type === "sharedchatnotice" ? (tags.get("source-msg-id") ?? "") : type;
  }

  private subscriptionText({ tags }: IrcMessage, type: string): string {
    const months = Number(tags.get("msg-param-multimonth-duration"));
    if (tags.get("msg-param-multimonth-tenure") !== "0" || !(months > 1)) return tags.get("system-msg") ?? "";
    const tier = Math.floor(Number(tags.get("msg-param-sub-plan")) / 1000) || 1;
    const text = `${tags.get("display-name")} subscribed at Tier ${tier} for ${months} months in advance`;
    return type === "resub"
      ? `${text}, reaching ${Number(tags.get("msg-param-cumulative-months")) || 0} months cumulatively so far!`
      : `${text}!`;
  }

  /** Splits a notice from Twitch into words and colors the names in it. */
  private noticeWords(text: string, irc: IrcMessage, displayName: string, login: string): Word[] {
    const people = new Map([[displayName, { login, color: this.colors.get(login) ?? this.userColor(irc) }]]);
    const recipient = irc.tags.get("msg-param-recipient-display-name");
    if (recipient) {
      const name = irc.tags.get("msg-param-recipient-user-name") || recipient.toLowerCase();
      people.set(recipient, { login: name, color: this.colors.get(name) });
    }

    const words: Word[] = [];
    const push = (text: string, glued = false) => {
      const previous = words.at(-1);
      if (previous?.type === "text") previous.text += (glued ? "" : " ") + text;
      else words.push({ type: "text", text, ...(glued && { glued }) });
    };
    for (const part of text.split(/\s+/).filter(Boolean)) {
      const name = people.has(part) ? part : part.endsWith("!") && people.has(part.slice(0, -1)) ? part.slice(0, -1) : "";
      if (!name) {
        push(part);
        continue;
      }
      words.push({ type: "mention", text: name, ...people.get(name)! });
      if (part !== name) push("!", true);
    }
    return words;
  }

  private userNotice(irc: IrcMessage, store: MessageStore, recent: boolean): void {
    const { tags } = irc;
    const type = this.noticeType(irc);
    const mirrored = tags.get("msg-id") === "sharedchatnotice" || this.isShared(irc);
    // Payments to other channels in a shared chat would only confuse.
    if (mirrored && type !== "announcement") return;

    const content = irc.params[1] ?? "";
    if (this.ignores.isBlocked(content)) return;

    if (type === "sub" || type === "resub" || type === "viewermilestone") {
      return this.addChat(irc, store, recent, content, false);
    }
    if (content && TYPES_WITH_MESSAGE.has(type)) this.addChat(irc, store, recent, content, false);
    if (type === "announcement") return;

    let text = tags.get("system-msg");
    if (text === undefined) return;
    const login = tags.get("login") ?? "";
    const displayName = (type === "raid" ? tags.get("msg-param-displayName") : tags.get("display-name")) || login;

    if (type === "subgift") {
      text = this.giftText(tags) ?? text;
    } else if (type === "bitsbadgetier") {
      const bits = Number(tags.get("msg-param-threshold"));
      text = `${displayName} just earned a new ${bits < 1000 ? bits : `${Math.floor(bits / 1000)}K`} Bits badge!`;
    } else if (type === "socialsharingbadge") {
      text = `${displayName} earned a Level ${Number(tags.get("msg-param-current-badge-level")) || 0} Social Media Badge!`;
    } else if (type === "modiversary" && !text.startsWith(login) && !text.startsWith(displayName)) {
      text = `${displayName} ${text}`;
    }

    const events = new Set<EventHighlight>([
      type === "subgift" || type === "submysterygift" ? "subscription" : type === "modiversary" ? "watchStreak" : "notification",
    ]);
    store.add(this.system(text, messageTime(irc), {
      recent,
      words: this.noticeWords(text, irc, displayName, login),
      highlight: this.highlight({ text: type === "subgift" ? "" : text, login, badges: this.authorBadges(irc), events }),
    }));
  }

  private giftText(tags: Map<string, string>): string | undefined {
    const months = Number(tags.get("msg-param-gift-months"));
    if (!(months > 1)) return undefined;
    const name = tags.get("user-id") === ANONYMOUS_GIFTER ? "An anonymous user" : tags.get("display-name");
    const tier = tags.get("msg-param-sub-plan")?.[0] ?? "1";
    const count = Number(tags.get("msg-param-sender-count"));
    return `${name} gifted ${months} months of a Tier ${tier} sub to ${tags.get("msg-param-recipient-display-name")}!` +
      (count > months ? ` They've gifted ${count} months in the channel.` : "");
  }

  private notice(irc: IrcMessage, store: MessageStore, recent: boolean): void {
    const text = irc.params[1];
    if (text) store.add(this.system(text, messageTime(irc), { recent }));
  }

  private clearChat(irc: IrcMessage, store: MessageStore, recent: boolean): void {
    const time = messageTime(irc);
    const login = irc.params[1];
    const countText = (text: string, count: number) => (count > 1 ? `${text} ${this.t("times", count)}` : text);
    if (!login) {
      // The history service marks the messages that a clear removed by itself.
      if (!recent) store.disableAll();
      store.addClear(time, (count) =>
        this.system(countText(this.t("cleared"), count), time, { recent, moderation: { type: "clear", user: "", count } }));
      return;
    }
    const seconds = irc.tags.get("ban-duration");
    const text = seconds ? this.t("timedOut", login, formatDuration(Number(seconds), this.t)) : this.t("banned", login);
    store.addTimeout(login, time, (count) =>
      this.system(countText(text, count), time, { recent, moderation: { type: "timeout", user: login, count } }));
  }

  private clearMessage(irc: IrcMessage, store: MessageStore, recent: boolean): void {
    const id = irc.tags.get("target-msg-id") ?? "";
    const target = store.find(id);
    if (!target) return;
    store.update((message) => message === target, (message) => (message.disabled = true));
    const cut = target.text.length > DELETED_TEXT_LIMIT ? `${target.text.slice(0, DELETED_TEXT_LIMIT)}…` : target.text;
    store.add(this.system(this.t("deleted", target.displayName, cut), messageTime(irc), {
      recent, moderation: { type: "deletion", user: target.login, count: 1 },
    }));
  }

  /** Whether the settings hide this message. */
  isHidden(message: Message): boolean {
    return (message.disabled && this.settings.hideDeleted) ||
      (message.moderation !== undefined && this.settings.hideModerationNotices);
  }
}
