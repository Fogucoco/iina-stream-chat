// Ported from Chatterino7 (providers/kick). See THIRD_PARTY.md.
import type { Badge } from "./badges";
import { Chat, plainText, shorten } from "./chat";
import { isHexColor } from "./color";
import { kickEmote } from "./emotes";
import { formatDuration, type TextKey } from "./i18n";
import { newMessage, type Message, type MessageStore, type Reply } from "./messages";
import type { EventHighlight } from "./settings";
import type { Special } from "./words";

/** An event from Kick's socket, or a message from its history as a `ChatMessageEvent`. */
export interface KickEvent {
  name: string;
  data: any;
  time: number;
}

export interface KickModes {
  subscribers: boolean;
  emotes: boolean;
  /** Seconds, or null when the mode is off. */
  slow: number | null;
  followers: number | null;
}

const BADGE_TITLES: Record<string, string> = {
  bot: "Bot", broadcaster: "Broadcaster", founder: "Founder", moderator: "Moderator", og: "OG", sidekick: "Sidekick",
  staff: "Staff", sub_gifter: "Sub Gifter", subscriber: "Subscriber", trainwreckstv: "TrainwrecksTV", verified: "Verified",
  vip: "VIP",
};
/** Numbers of gifted subscriptions that have their own badge. */
const GIFT_STEPS = [1, 5, 10, 25, ...Array.from({ length: 20 }, (_, i) => (i + 1) * 50), 2000, 3000, 4000, 5000];
/** Roles with looser limits for sending. */
const FAST_SENDERS = new Set(["moderator", "vip", "broadcaster"]);
const EMOTE = /\[emote:(\d+):([^\]]*)\]/g;

const MAX_THREADS = 5000;

const items = (value: any): any[] => (Array.isArray(value) ? value : []);
const simplify = (text: any) => String(text ?? "").replace(/\s+/g, " ").trim();
const parseJson = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Kick sends some objects as JSON text. */
const unwrap = (value: any): any => (typeof value === "string" ? parseJson(value) : value);

/** Reads the event of a Pusher message or a Centrifugo publication. */
export function kickEvent(publication: any, time = Date.now()): KickEvent {
  const name = String(publication?.event ?? "").replace(/^App\\Events\\/, "");
  return { name, data: unwrap(publication?.data) ?? {}, time };
}

/** Turns the history, which starts with the newest message, into events in order of time. */
export function kickHistory(json: any): KickEvent[] {
  return items(json?.data?.messages)
    .filter((message) => message?.type === "message" || message?.type === "reply")
    .map((data) => ({ name: "ChatMessageEvent", data, time: Date.parse(data.created_at) || Date.now() }))
    .reverse();
}

/** Replaces `[emote:id:name]` with the name, set apart by spaces, and remembers where the emotes are. */
export function parseKickText(content: any): { text: string; specials: Special[] } {
  const source = simplify(content);
  const specials: Special[] = [];
  let text = "";
  const space = () => {
    if (text && !text.endsWith(" ")) text += " ";
  };
  let done = 0;
  for (const match of source.matchAll(EMOTE)) {
    text += source.slice(done, match.index);
    space();
    const [, id, name] = match as unknown as [string, string, string];
    specials.push({ kind: "emote", start: text.length, length: name.length, id, name });
    text += name;
    done = match.index + match[0].length;
    if (done < source.length && source[done] !== " ") text += " ";
  }
  return { text: text + source.slice(done), specials };
}

export function modesOfChannel(chatroom: any): KickModes {
  return {
    subscribers: Boolean(chatroom?.subscribers_mode),
    emotes: Boolean(chatroom?.emotes_mode),
    slow: chatroom?.slow_mode ? Number(chatroom.message_interval) || 0 : null,
    followers: chatroom?.followers_mode ? (Number(chatroom.following_min_duration) || 0) * 60 : null,
  };
}

function modesOfEvent(data: any): KickModes {
  return {
    subscribers: Boolean(data.subscribers_mode?.enabled),
    emotes: Boolean(data.emotes_mode?.enabled),
    slow: data.slow_mode?.enabled ? Number(data.slow_mode.message_interval) || 0 : null,
    followers: data.followers_mode?.enabled ? (Number(data.followers_mode.min_duration) || 0) * 60 : null,
  };
}

export function kickBadge(title: string, file: string): Badge {
  const srcset = [18, 36].map((size) => ({ url: `kick/${file}-${size}.webp`, density: size / 18 }));
  return { title, images: { srcset, animated: false, width: 18, height: 18 } };
}

function remoteBadge(title: string, url: string): Badge {
  return { title, images: { srcset: [{ url, density: 1 }], animated: false, width: 0, height: 0, fit: 18 } };
}

/** Turns Kick's chat events into chat rows. */
export class KickChat extends Chat<KickEvent> {
  protected override readonly nativeEmote = kickEmote;
  modes: KickModes | null = null;
  /** The logged-in user may send faster here; known from the badges of their messages. */
  privileged = false;
  /** Reply threads that the logged-in user takes part in, by the id of their first message. */
  private readonly ownThreads = new Set<string>();
  /** The first message of the thread that each reply belongs to. */
  private readonly threadOf = new Map<string, string>();
  private subscriberBadges: { months: number; url: string }[] = [];

  idOf({ name, data }: KickEvent): string {
    return name === "ChatMessageEvent" ? String(data.id ?? "") : "";
  }

  timeOf(event: KickEvent): number {
    return event.time;
  }

  override isOwn({ name, data }: KickEvent): boolean {
    return name === "ChatMessageEvent" && this.self.id !== "" && String(data.sender?.id) === this.self.id;
  }

  loadSubscriberBadges(json: any): void {
    this.subscriberBadges = items(json)
      .map((badge) => ({ months: Number(badge?.months), url: String(badge?.badge_image?.src ?? "") }))
      .filter(({ months, url }) => months > 0 && url.startsWith("https://"))
      .sort((a, b) => a.months - b.months);
  }

  handle({ name, data, time }: KickEvent, store: MessageStore, recent = false): void {
    switch (name) {
      case "ChatMessageEvent": return this.chatMessage(data, time, store, recent);
      case "MessageDeletedEvent": return this.deleteMessage(String(data.message?.id ?? ""), time, store, recent);
      case "ChatroomClearEvent":
        store.disableAll();
        return this.addClear(time, store, recent);
      case "UserBannedEvent": return this.banned(data, time, store, recent);
      case "UserUnbannedEvent": return this.unbanned(data, time, store);
      case "SubscriptionEvent": return this.subscribed(data, time, store);
      case "GiftedSubscriptionsEvent": return this.gifted(data, time, store);
      case "RewardRedeemedEvent":
        return this.paid(time, store, data.username, data.user_input, "redeemed", "redeemedHeader", String(data.reward_title ?? ""));
      case "KicksGifted": {
        const amount = Number(data.gift?.amount) || 0;
        const gift = `${data.gift?.name ?? ""} (${amount.toLocaleString()} ${amount === 1 ? "Kick" : "Kicks"})`;
        return this.paid(time, store, data.sender?.username, data.message, "kicksGifted", "kicksGiftedHeader", gift);
      }
      case "StreamHostEvent":
        return this.line(time, store, "hosted", [String(data.host_username ?? "")], [Number(data.number_viewers) || 0]);
      case "PinnedMessageCreatedEvent": {
        const known = store.find(String(data.message?.id ?? ""));
        const text = shorten(known?.text ?? parseKickText(data.message?.content ?? data.message?.text).text);
        return this.line(time, store, "pinned", [String(data.pinnedBy?.username ?? "")], [text]);
      }
      case "PinnedMessageDeletedEvent": return this.line(time, store, "unpinned", []);
      case "ChatroomUpdatedEvent": return this.updateModes(modesOfEvent(data), time, store);
    }
  }

  private line(
    time: number, store: MessageStore, key: TextKey, people: string[], values: (string | number)[] = [], fields: Partial<Message> = {},
  ): void {
    const words = this.sentence(key, people, ...values);
    store.add(this.system(plainText(words), time, { words, ...fields }));
  }

  private chatMessage(data: any, time: number, store: MessageStore, recent: boolean): void {
    const id = String(data.id ?? "");
    if (store.find(id)) return;
    const parsed = parseKickText(data.content);
    if (this.ignores.isBlocked(parsed.text)) return;
    const { text, specials } = this.ignores.replace(parsed.text, parsed.specials);

    const { sender } = data;
    const own = this.isOwn({ name: "ChatMessageEvent", data, time });
    const metadata = data.type === "reply" ? unwrap(data.metadata) : null;
    const displayName = String(sender?.username ?? "");
    const login = displayName.toLowerCase();
    const color = isHexColor(sender?.identity?.color ?? "") ? String(sender.identity.color) : undefined;
    if (color) this.rememberColor(login, color);

    const message = newMessage({
      kind: "chat",
      time: Date.parse(data.created_at) || time,
      id, recent, login, displayName, color, text,
      userId: String(sender?.id ?? ""),
      badges: this.kickBadges(sender?.identity),
      reply: metadata ? this.reply(metadata, store) : undefined,
      source: { specials, gigantify: false },
    });
    this.rememberChatter(login, displayName);
    if (own) this.privileged = items(sender?.identity?.badges).some((badge) => FAST_SENDERS.has(String(badge?.type)));
    message.words = this.words(message);
    message.highlight = this.highlight({
      text: parsed.text, login, self: own,
      events: new Set<EventHighlight>(metadata && this.inOwnThread(id, metadata, own) && !own ? ["thread"] : []),
      badges: items(sender?.identity?.badges).map((badge) => ({ key: String(badge?.type), value: "1" })),
    });
    store.add(message);
  }

  /** Whether the reply is in a thread that the user has written in or was answered in. */
  private inOwnThread(id: string, metadata: any, own: boolean): boolean {
    const parent = String(metadata.original_message?.id ?? "");
    if (!parent) return false;
    const thread = this.threadOf.get(parent) ?? parent;
    if (this.threadOf.size >= MAX_THREADS) this.threadOf.delete(this.threadOf.keys().next().value!);
    this.threadOf.set(id, thread);
    if (!this.self.id) return false;
    const answered = String(metadata.original_sender?.username ?? "").toLowerCase() === this.self.login;
    if (own || answered) this.ownThreads.add(thread);
    return this.ownThreads.has(thread);
  }

  private reply(metadata: any, store: MessageStore): Reply | undefined {
    const id = String(metadata?.original_message?.id ?? "");
    const parent = store.find(id);
    if (parent) return { id, name: parent.displayName, color: parent.color, text: parent.text, action: false };
    const name = metadata?.original_sender?.username;
    return name ? { id, name: String(name), text: parseKickText(metadata.original_message?.content).text, action: false } : undefined;
  }

  private kickBadges(identity: any): Badge[] {
    const chosen = items(identity?.badges_v2)
      .filter((badge) => badge?.selected && String(badge.image_url).startsWith("https://"))
      .map((badge) => remoteBadge(
        badge.name === "level" ? `Level ${Number(badge.metadata?.level) || 0}` : String(badge.name), String(badge.image_url)));
    const roles = [...items(identity?.badges)]
      .sort((a, b) => (Number(a?.sort_order) || 0) - (Number(b?.sort_order) || 0))
      .flatMap((badge) => this.roleBadge(String(badge?.type), Number(badge?.count ?? 1)) ?? []);
    return [...chosen, ...roles];
  }

  private roleBadge(type: string, count: number): Badge | undefined {
    if (type === "subscriber") {
      const badge = this.subscriberBadges.findLast(({ months }) => months <= count);
      if (badge) return remoteBadge(count === 1 ? "1-Month Subscriber" : `${count}-Months Subscriber`, badge.url);
    }
    if (type === "sub_gifter") {
      const step = GIFT_STEPS.findLast((value) => value <= count);
      if (step) return kickBadge(`Gifted ${count} sub${count === 1 ? "" : "s"}`, `gift-${step}`);
    }
    return Object.hasOwn(BADGE_TITLES, type) ? kickBadge(BADGE_TITLES[type]!, type) : undefined;
  }

  private banned(data: any, time: number, store: MessageStore, recent: boolean): void {
    const user = String(data.user?.username ?? "");
    const by = String(data.banned_by?.username ?? "");
    let text: string;
    if (data.permanent) {
      text = by ? this.t("bannedBy", by, user) : this.t("banned", user);
    } else {
      const seconds = Number(data.duration) * 60 || Math.max(0, Math.round((Date.parse(data.expires_at) - time) / 1000)) || 0;
      const duration = formatDuration(seconds, this.t);
      text = by ? this.t("timedOutBy", by, user, duration) : this.t("timedOut", user, duration);
    }
    this.addTimeout(user.toLowerCase(), text, time, store, recent);
  }

  private unbanned(data: any, time: number, store: MessageStore): void {
    const user = String(data.user?.username ?? "");
    const by = String(data.unbanned_by?.username ?? "");
    const key = data.permanent ? (by ? "unbannedBy" : "unbanned") : by ? "untimedOutBy" : "untimedOut";
    this.line(time, store, key, by ? [by, user] : [user], [], { moderation: { type: "other", user, count: 1 } });
  }

  private subscribed(data: any, time: number, store: MessageStore): void {
    const name = String(data.username ?? "");
    if (simplify(data.custom_message)) this.paidMessage(time, store, name, data.custom_message, "subscription");
    this.line(time, store, "subscribed", [name], [Number(data.months) || 0], { highlight: this.eventHighlight("subscription", name) });
  }

  private gifted(data: any, time: number, store: MessageStore): void {
    const to = items(data.gifted_usernames).map(String);
    if (to.length === 0) return;
    const gifter = String(data.gifter_username ?? "");
    this.line(time, store, "giftedSubs", [gifter], [to.length, to.join(", "), Number(data.gifter_total) || 0], {
      highlight: this.eventHighlight("subscription", gifter),
    });
  }

  /** Something bought with channel points or Kicks, with or without a message. */
  private paid(
    time: number, store: MessageStore, user: any, input: any, key: TextKey, headerKey: TextKey, what: string,
  ): void {
    const name = String(user ?? "");
    if (simplify(input)) return this.paidMessage(time, store, name, input, "channelPoints", this.t(headerKey, what));
    this.line(time, store, key, [name], [what], { highlight: this.eventHighlight("channelPoints", name) });
  }

  private paidMessage(time: number, store: MessageStore, name: string, content: any, event: EventHighlight, header = ""): void {
    const parsed = parseKickText(content);
    if (this.ignores.isBlocked(parsed.text)) return;
    const { text, specials } = this.ignores.replace(parsed.text, parsed.specials);
    const login = name.toLowerCase();
    const message = newMessage({
      kind: "chat", time, login, text, displayName: name, color: this.colors.get(login),
      header: header ? [{ type: "text", text: header }] : [],
      source: { specials, gigantify: false },
      highlight: this.eventHighlight(event, login, parsed.text),
    });
    message.words = this.words(message);
    store.add(message);
  }

  private eventHighlight(event: EventHighlight, login: string, text = ""): string | undefined {
    return this.highlight({ text, login, badges: [], events: new Set([event]) });
  }

  private updateModes(next: KickModes, time: number, store: MessageStore): void {
    const old = this.modes;
    this.modes = next;
    if (!old) return;
    const changed = (key: keyof KickModes, mode: TextKey) => {
      const value = next[key];
      if (value === old[key]) return;
      const enabled = value !== null && value !== false;
      const duration = typeof value === "number" && value > 0 ? ` (${formatDuration(value, this.t)})` : "";
      this.line(time, store, enabled ? "modeOn" : "modeOff", [], [this.t(mode), duration], {
        moderation: { type: "other", user: "", count: 1 },
      });
    };
    changed("subscribers", "modeSubscribers");
    changed("emotes", "modeEmotes");
    changed("slow", "modeSlow");
    changed("followers", "modeFollowers");
  }
}
