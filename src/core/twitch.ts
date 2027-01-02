// Ported from Chatterino7 (providers/twitch/IrcMessageHandler.cpp, messages/MessageBuilder.cpp).
// See THIRD_PARTY.md.
import { parseBadgeTag, type Badge, type TwitchBadgeRef } from "./badges";
import { Chat } from "./chat";
import { isHexColor, randomColor } from "./color";
import { formatDuration } from "./i18n";
import type { IrcMessage } from "./irc";
import { newMessage, type MessageStore, type Reply } from "./messages";
import type { EventHighlight } from "./settings";
import { parseSpecials, type Word } from "./words";

const ANONYMOUS_GIFTER = "274598607";
/** Notices whose text from the user becomes a message of its own. */
const TYPES_WITH_MESSAGE = new Set(["bitsbadgetier", "ritual", "announcement", "modiversary", "socialsharingbadge"]);
const CHANNEL_AUTHORITY = new Set(["moderator", "vip", "lead_moderator"]);
const FAST_SENDERS = new Set(["moderator", "lead_moderator", "vip", "broadcaster", "staff"]);
const SHARED_BADGE = { srcset: [{ url: "shared.svg", density: 1 }], animated: false, width: 18, height: 18 };

export function messageTime(message: IrcMessage): number {
  return Number(message.tags.get("rm-received-ts") ?? message.tags.get("tmi-sent-ts")) || Date.now();
}

/** Turns Twitch IRC messages into chat rows. */
export class TwitchChat extends Chat<IrcMessage> {
  roomId = "";
  /** The logged-in user moderates here or is a VIP, so Twitch lets them write faster. */
  privileged = false;
  /** Reply threads that the logged-in user takes part in, by the id of their first message. */
  private readonly ownThreads = new Set<string>();

  idOf(message: IrcMessage): string {
    return message.tags.get("id") ?? "";
  }

  timeOf(message: IrcMessage): number {
    return messageTime(message);
  }

  override isOwn({ tags }: IrcMessage): boolean {
    return this.self.id !== "" && tags.get("user-id") === this.self.id;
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
    const own = this.isOwn(irc);
    const message = newMessage({
      kind: content ? "chat" : "system",
      time, recent, login, color, action,
      id: tags.get("id") ?? "",
      userId: tags.get("user-id") ?? "",
      displayName: sameName ? displayName : login,
      localizedName: sameName ? "" : displayName,
      disabled: tags.has("rm-deleted"),
      text: replaced.text,
      source: { specials: replaced.specials, gigantify: tags.get("msg-id") === "gigantified-emote-message", bits: Number(tags.get("bits")) || 0 },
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
      message.source!.badges = this.badgeMaker(irc);
      message.badges = message.source!.badges();
      if (this.inOwnThread(tags, own) && !own) events.add("thread");
      if (!this.blocked.has(message.userId)) this.rememberChatter(login, message.displayName);
      if (own) this.privileged = this.authorBadges(irc).some(({ key }) => FAST_SENDERS.has(key));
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
      self: own,
    });
    store.add(message);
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

  /** Gives the badges as far as they have loaded; keeps only what it needs of the message. */
  private badgeMaker(irc: IrcMessage): () => Badge[] {
    const refs = this.authorBadges(irc);
    const infos = parseBadgeTag(irc.tags.get("badge-info"));
    const shared = this.isShared(irc) ? [{ title: this.t("sharedMessage"), images: SHARED_BADGE }] : [];
    return () => [...shared, ...this.badges.twitch(refs, infos)];
  }

  /** Whether the message is in a thread that the user has written in or was answered in. */
  private inOwnThread(tags: Map<string, string>, own: boolean): boolean {
    const thread = tags.get("reply-thread-parent-msg-id") ?? tags.get("reply-parent-msg-id");
    if (!thread || !this.self.id) return false;
    if (own || tags.get("reply-parent-user-id") === this.self.id) this.ownThreads.add(thread);
    return this.ownThreads.has(thread);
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
      return { id: parentId, userId: parent.userId, name: parent.localizedName || parent.displayName, color: parent.color, text: parent.text, action: parent.action };
    }
    const name = tags.get("reply-parent-display-name");
    const text = tags.get("reply-parent-msg-body");
    return name && text !== undefined ? { id: parentId, userId: tags.get("reply-parent-user-id"), name, text, action: false } : undefined;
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
      userId: tags.get("user-id") ?? "",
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
    if (!login) {
      // The history service marks the messages that a clear removed by itself.
      if (!recent) store.disableAll();
      return this.addClear(time, store, recent);
    }
    const seconds = irc.tags.get("ban-duration");
    const text = seconds ? this.t("timedOut", login, formatDuration(Number(seconds), this.t)) : this.t("banned", login);
    this.addTimeout(login, text, time, store, recent);
  }

  private clearMessage(irc: IrcMessage, store: MessageStore, recent: boolean): void {
    this.deleteMessage(irc.tags.get("target-msg-id") ?? "", messageTime(irc), store, recent);
  }
}
