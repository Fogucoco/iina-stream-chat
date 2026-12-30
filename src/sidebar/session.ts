import { BadgeStore } from "../core/badges";
import type { Platform } from "../core/channel";
import type { Chat } from "../core/chat";
import { EmoteStore, parseBttvGlobal, parseFfzGlobal, parseSeventvSet } from "../core/emotes";
import type { Translate } from "../core/i18n";
import { SeventvEvents, type LiveEvents } from "../core/liveEmotes";
import { MessageStore, type Message } from "../core/messages";
import { PaintStore } from "../core/paints";
import type { Settings } from "../core/settings";
import { fetchJson } from "./http";
import type { Live } from "./infoLine";
import { LiveSocket } from "./socket";

const DELAY_CHECK_MS = 250;

interface Queued<Event> {
  time: number;
  event: Event;
  recent: boolean;
}

/** What an open Twitch chat and an open Kick chat have in common. */
export abstract class Session<Event> implements LiveEvents {
  readonly emotes = new EmoteStore();
  readonly badges: BadgeStore;
  readonly paints = new PaintStore();
  readonly store: MessageStore;
  readonly chat: Chat<Event>;

  protected joinedAt = 0;
  protected droppedAt = 0;
  protected closed = false;
  private seventvSocket?: LiveSocket;
  private queue: Queued<Event>[] = [];
  private readonly queueTimer: number;
  private refreshTimer = 0;
  private lastDate = new Date().toDateString();
  private lastEmoteNotice?: { message: Message; change: string; actor: string; provider: string; names: string[] };

  constructor(
    readonly platform: Platform,
    readonly channel: string,
    protected settings: Settings,
    protected readonly t: Translate,
    onChange: () => void,
    makeChat: (emotes: EmoteStore, badges: BadgeStore) => Chat<Event>,
  ) {
    this.badges = new BadgeStore(platform);
    this.store = new MessageStore(settings.messageLimit, onChange);
    this.chat = makeChat(this.emotes, this.badges);
    this.queueTimer = window.setInterval(() => this.flush(), DELAY_CHECK_MS);
  }

  close(): void {
    this.closed = true;
    this.seventvSocket?.close();
    clearInterval(this.queueTimer);
    clearTimeout(this.refreshTimer);
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.chat.applySettings(settings);
    this.store.setLimit(settings.messageLimit);
    this.flush();
  }

  // Connection

  protected dropped(lastDataAt: number): void {
    this.droppedAt ||= lastDataAt;
    this.store.add(this.chat.system(this.t("disconnected"), Date.now(), { connection: "disconnected" }));
  }

  /** Reports the connection, and asks for the messages missed since it dropped. */
  protected joined(): void {
    const now = Date.now();
    const line = (text: string) => this.chat.system(text, now, { connection: "connected" });
    this.store.addConnected(line(this.t(this.joinedAt ? "connected" : "joined")), line(this.t("reconnected")));
    if (this.droppedAt && this.settings.loadHistory) {
      const after = this.droppedAt;
      this.loadMissed(after, now).then((events) => !this.closed && this.fillGap(events), () => this.historyFailed());
    }
    this.droppedAt = 0;
    this.joinedAt ||= now;
  }

  // With a login

  /** The user logged in or out. */
  abstract accountChanged(): void;
  /** Sends a message, or tells the user in the chat why it could not. Returns whether it went out. */
  abstract send(text: string, replyTo: string): Promise<boolean>;
  /** Loads the platform's own emotes that the user can send, once they start writing. */
  abstract loadOwnEmotes(): Promise<void>;

  /** Null if the stream is off, undefined if there is no way to know. */
  /** The small picture that the site shows for the stream; empty while its address is unknown. */
  abstract get pictureUrl(): string;

  abstract loadLive(): Promise<Live | null | undefined>;

  protected abstract loadMissed(after: number, before: number): Promise<Event[]>;

  // Messages

  /** Takes a live event; with a chat delay it waits its turn. */
  protected receive(event: Event): void {
    // The user's own messages do not wait: they would look lost.
    if (this.settings.delaySeconds > 0 && !this.chat.isOwn(event)) this.queue.push({ time: Date.now(), event, recent: false });
    else this.show(event, false);
  }

  private show(event: Event, recent: boolean): void {
    if (recent && this.store.find(this.chat.idOf(event))) return;
    const today = new Date().toDateString();
    if (today !== this.lastDate) {
      this.lastDate = today;
      this.store.add(this.dateLine(Date.now(), false));
    }
    this.chat.handle(event, this.store, recent);
  }

  /** Shows the messages whose delay has passed. */
  private flush(): void {
    if (this.queue.length === 0) return;
    const due = Date.now() - this.settings.delaySeconds * 1000;
    let count = 0;
    while (count < this.queue.length && this.queue[count]!.time <= due) count++;
    for (const { event, recent } of this.queue.splice(0, count)) this.show(event, recent);
  }

  private dateLine(time: number, recent: boolean): Message {
    const midnight = new Date(time).setHours(0, 0, 0, 0);
    return this.chat.system(new Date(time).toLocaleDateString(undefined, { dateStyle: "full" }), midnight, { recent });
  }

  notice(text: string): void {
    this.store.add(this.chat.system(text));
  }

  /** Says why a message was not sent. */
  protected refuse(text: string): false {
    if (!this.closed) this.notice(text);
    return false;
  }

  // History

  protected historyFailed(): void {
    if (!this.closed) this.notice(this.t("historyFailed"));
  }

  private enqueue(events: Event[]): void {
    const missed = events.map((event) => ({ time: this.chat.timeOf(event), event, recent: true }));
    this.queue = [...missed, ...this.queue].sort((a, b) => a.time - b.time);
  }

  protected showHistory(events: Event[]): void {
    const { delaySeconds } = this.settings;
    const due = Date.now() - delaySeconds * 1000;
    const history = new MessageStore(Infinity);
    let date = new Date().toDateString();
    const later: Event[] = [];
    for (const event of events) {
      const time = this.chat.timeOf(event);
      if (time > due && delaySeconds > 0) {
        later.push(event);
        continue;
      }
      if (new Date(time).toDateString() !== date) {
        date = new Date(time).toDateString();
        history.add(this.dateLine(time, true));
      }
      this.chat.handle(event, history, true);
    }
    // Events without an id cannot be matched with their live copies, so drop them by time.
    const joinedAt = this.joinedAt || Infinity;
    this.store.addHistory(history.messages.filter((message) => message.id || message.time < joinedAt));
    this.enqueue(later);
  }

  private fillGap(events: Event[]): void {
    if (this.settings.delaySeconds > 0) return this.enqueue(events);
    const missed = new MessageStore(Infinity);
    for (const event of events) this.chat.handle(event, missed, true);
    this.store.fillGap(missed.messages);
  }

  // Emotes and badges

  /** Runs independent loads; one service being down must not affect the others. */
  protected load(url: string, apply: (json: any) => void): Promise<void> {
    return fetchJson(url).then(
      (json) => {
        if (this.closed) return;
        apply(json);
        this.refreshSoon();
      },
      (error) => console.warn(`${url}: ${error}`),
    );
  }

  protected async loadGlobals(): Promise<void> {
    const { global } = this.emotes;
    await Promise.all([
      this.load("https://api.betterttv.net/3/cached/emotes/global", (json) => (global.bttv = parseBttvGlobal(json))),
      this.load("https://api.frankerfacez.com/v1/set/global", (json) => (global.ffz = parseFfzGlobal(json))),
      this.load("https://7tv.io/v3/emote-sets/global", (json) => (global.seventv = parseSeventvSet(json, "Global"))),
      this.load("https://api.chatterino.com/badges", (json) => this.badges.loadChatterino(json)),
    ]);
  }

  /** Loads the channel's 7TV emotes and then follows their changes. */
  protected async loadSeventv(roomId: string): Promise<void> {
    let user: any = null;
    await this.load(`https://7tv.io/v3/users/${this.platform}/${roomId}`, (json) => {
      user = json;
      this.emotes.channel.seventv = parseSeventvSet(json?.emote_set, "Channel");
    });
    if (this.closed) return;
    const platform = this.platform === "kick" ? "KICK" : "TWITCH";
    const connections: any[] = user?.user?.connections ?? [];
    const events = new SeventvEvents(
      {
        roomId, platform,
        userId: String(user?.user?.id ?? ""),
        setId: String(user?.emote_set?.id ?? ""),
        connectionIndex: connections.findIndex((c) => c?.platform === platform && String(c.id) === roomId),
      },
      this.emotes, this.badges, this.paints, this,
    );
    this.seventvSocket = new LiveSocket({
      url: "wss://events.7tv.io/v3",
      onOpen: (send) => events.subscriptions().forEach(send),
      onMessage: (text) => {
        const { op, d } = JSON.parse(text);
        if (op === 0) events.dispatch(d?.type, d?.body);
        if (op === 1 && d?.heartbeat_interval) this.seventvSocket!.silenceMs = d.heartbeat_interval * 3;
        if (op === 4) this.seventvSocket!.reconnect();
      },
    });
  }

  /** Redraws messages with newly loaded emotes and badges, once for loads that finish together. */
  protected refreshSoon(): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.store.update((m) => m.kind === "chat", (m) => this.chat.rebuildWords(m));
    }, 100);
  }

  emote(change: "added" | "removed", provider: string, actor: string, name: string): void {
    const last = this.lastEmoteNotice;
    const text = (names: string[]) =>
      this.t(change === "added" ? "emoteAdded" : "emoteRemoved", actor || this.t("someone"), provider, names.join(", "));
    // Several changes in a row by the same person become one line, as in Chatterino.
    if (last && last.message === this.store.messages.at(-1) &&
      last.change === change && last.actor === actor && last.provider === provider) {
      last.names.push(name);
      this.store.update((m) => m === last.message, (m) => {
        m.text = text(last.names);
        m.words = [{ type: "text", text: m.text }];
      });
      return;
    }
    const message = this.chat.system(text([name]));
    this.lastEmoteNotice = { message, change, actor, provider, names: [name] };
    this.store.add(message);
  }

  renamed(provider: string, actor: string, oldName: string, newName: string): void {
    this.notice(this.t("emoteRenamed", actor || this.t("someone"), provider, oldName, newName));
  }

  setSwitched(setId: string, actor: string): void {
    void this.load(`https://7tv.io/v3/emote-sets/${encodeURIComponent(setId)}`, (json) => {
      this.emotes.channel.seventv = parseSeventvSet(json, "Channel");
      this.notice(this.t("emoteSetChanged", actor || this.t("someone"), "7TV", String(json?.name ?? "")));
      this.seventvSocket?.reconnect();
    });
  }

  usersChanged(userIds: string[]): void {
    const users = new Set(userIds);
    this.store.update((m) => users.has(m.userId) && m.kind === "chat", (m) => this.chat.rebuildWords(m));
  }
}
