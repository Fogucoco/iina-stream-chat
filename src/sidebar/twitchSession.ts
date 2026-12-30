import { BadgeStore } from "../core/badges";
import {
  EmoteStore, parseBttvChannel, parseBttvGlobal, parseFfzChannel, parseFfzGlobal, parseSeventvSet,
} from "../core/emotes";
import type { Translate } from "../core/i18n";
import { parseIrc, type IrcMessage } from "../core/irc";
import { applyBttvEvent, SeventvEvents, type LiveEvents } from "../core/liveEmotes";
import { MessageStore, type Message } from "../core/messages";
import { PaintStore } from "../core/paints";
import type { Settings } from "../core/settings";
import { messageTime, TwitchChat } from "../core/twitch";
import { fetchJson } from "./http";
import { LiveSocket } from "./socket";

const HISTORY_URL = "https://recent-messages.robotty.de/api/v2/recent-messages";
const ROOM_TIMEOUT_MS = 10_000;
const DELAY_CHECK_MS = 250;
/** Most messages per second that a gap in the connection is assumed to have, as in Chatterino. */
const GAP_RATE = 10;

interface Queued {
  time: number;
  irc: IrcMessage;
  recent: boolean;
}

/** Everything that belongs to one open Twitch chat. */
export class TwitchSession implements LiveEvents {
  readonly emotes = new EmoteStore();
  readonly badges = new BadgeStore();
  readonly paints = new PaintStore();
  readonly store: MessageStore;
  readonly chat: TwitchChat;

  private readonly irc: LiveSocket;
  private seventvSocket?: LiveSocket;
  private bttvSocket?: LiveSocket;
  private queue: Queued[] = [];
  private readonly queueTimer: number;
  private roomTimer = 0;
  private refreshTimer = 0;
  private joinedAt = 0;
  private droppedAt = 0;
  private lastDate = new Date().toDateString();
  private lastEmoteNotice?: { message: Message; change: string; actor: string; provider: string; names: string[] };
  private closed = false;

  constructor(
    readonly channel: string,
    private settings: Settings,
    private readonly t: Translate,
    onChange: () => void,
  ) {
    this.store = new MessageStore(settings.messageLimit, onChange);
    this.chat = new TwitchChat(this.emotes, this.badges, t, settings);
    this.irc = new LiveSocket({
      url: "wss://irc-ws.chat.twitch.tv",
      silenceMs: 20_000,
      ping: "PING :iina",
      onOpen: (send) => this.join(send),
      onMessage: (text) => this.receive(text),
      onDrop: () => {
        this.droppedAt = this.irc.lastDataAt;
        this.store.add(this.chat.system(this.t("disconnected"), Date.now(), { connection: "disconnected" }));
      },
    });
    this.queueTimer = window.setInterval(() => this.flush(), DELAY_CHECK_MS);
    void this.loadHistory();
    void this.loadGlobals();
  }

  close(): void {
    this.closed = true;
    this.irc.close();
    this.seventvSocket?.close();
    this.bttvSocket?.close();
    clearInterval(this.queueTimer);
    clearTimeout(this.roomTimer);
    clearTimeout(this.refreshTimer);
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.chat.applySettings(settings);
    this.store.setLimit(settings.messageLimit);
    this.flush();
  }

  // Connection

  private join(send: (text: string) => void): void {
    send("CAP REQ :twitch.tv/tags twitch.tv/commands");
    send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`);
    send(`JOIN #${this.channel}`);
    clearTimeout(this.roomTimer);
    this.roomTimer = window.setTimeout(() => this.notice(this.t("noAnswer", this.channel)), ROOM_TIMEOUT_MS);
  }

  private receive(text: string): void {
    for (const line of text.split("\r\n")) {
      const irc = line ? parseIrc(line) : null;
      if (!irc) continue;
      if (irc.command === "PING") this.irc.send(`PONG :${irc.params[0] ?? ""}`);
      else if (irc.command === "RECONNECT") this.irc.reconnect();
      else if (irc.command === "ROOMSTATE") this.enterRoom(irc.tags.get("room-id") ?? "");
      else if (this.settings.delaySeconds > 0) this.queue.push({ time: Date.now(), irc, recent: false });
      else this.show(irc, false);
    }
  }

  private enterRoom(roomId: string): void {
    // Twitch also sends ROOMSTATE when a chat mode changes.
    if (this.roomTimer) {
      clearTimeout(this.roomTimer);
      this.roomTimer = 0;
      const now = Date.now();
      const line = (text: string) => this.chat.system(text, now, { connection: "connected" });
      this.store.addConnected(line(this.t(this.joinedAt ? "connected" : "joined")), line(this.t("reconnected")));
      if (this.droppedAt) void this.loadGap(this.droppedAt, now);
      this.droppedAt = 0;
      this.joinedAt ||= now;
    }
    if (roomId && !this.chat.roomId) {
      this.chat.roomId = roomId;
      void this.loadChannel(roomId);
    }
  }

  // Messages

  private show(irc: IrcMessage, recent: boolean): void {
    if (recent && this.store.find(irc.tags.get("id") ?? "")) return;
    const today = new Date().toDateString();
    if (today !== this.lastDate) {
      this.lastDate = today;
      this.store.add(this.dateLine(Date.now(), false));
    }
    this.chat.handle(irc, this.store, recent);
  }

  /** Shows the messages whose delay has passed. */
  private flush(): void {
    if (this.queue.length === 0) return;
    const due = Date.now() - this.settings.delaySeconds * 1000;
    let count = 0;
    while (count < this.queue.length && this.queue[count]!.time <= due) count++;
    for (const { irc, recent } of this.queue.splice(0, count)) this.show(irc, recent);
  }

  private dateLine(time: number, recent: boolean): Message {
    const midnight = new Date(time).setHours(0, 0, 0, 0);
    return this.chat.system(new Date(time).toLocaleDateString(undefined, { dateStyle: "full" }), midnight, { recent });
  }

  private notice(text: string): void {
    this.store.add(this.chat.system(text));
  }

  // History

  private async loadLines(query: string): Promise<{ lines: IrcMessage[]; gaps: boolean }> {
    const json = await fetchJson(`${HISTORY_URL}/${encodeURIComponent(this.channel)}?${query}`);
    const lines = (Array.isArray(json?.messages) ? json.messages : []).map((line: unknown) => parseIrc(String(line)));
    return { lines: lines.filter(Boolean), gaps: json?.error_code === "channel_not_joined" };
  }

  private async loadHistory(): Promise<void> {
    if (!this.settings.loadHistory || this.settings.historyLimit === 0) return;
    try {
      const { lines, gaps } = await this.loadLines(`limit=${this.settings.historyLimit}`);
      if (this.closed) return;
      const due = Date.now() - this.settings.delaySeconds * 1000;
      const history = new MessageStore(Infinity);
      let date = new Date().toDateString();
      const later: Queued[] = [];
      for (const irc of lines) {
        const time = messageTime(irc);
        if (time > due && this.settings.delaySeconds > 0) {
          later.push({ time, irc, recent: true });
          continue;
        }
        if (new Date(time).toDateString() !== date) {
          date = new Date(time).toDateString();
          history.add(this.dateLine(time, true));
        }
        this.chat.handle(irc, history, true);
      }
      // Events without an id cannot be matched with their live copies, so drop them by time.
      const joinedAt = this.joinedAt || Infinity;
      this.store.addHistory(history.messages.filter((message) => message.id || message.time < joinedAt));
      this.queue = [...later, ...this.queue].sort((a, b) => a.time - b.time);
      if (gaps) this.notice(this.t("historyGaps"));
    } catch {
      if (!this.closed) this.notice(this.t("historyFailed"));
    }
  }

  private async loadGap(after: number, before: number): Promise<void> {
    if (!this.settings.loadHistory) return;
    const limit = Math.min(Math.ceil((before - after) / 1000 + 1) * GAP_RATE, this.settings.historyLimit);
    try {
      const { lines } = await this.loadLines(`limit=${limit}&after=${after}&before=${before}`);
      if (this.closed) return;
      if (this.settings.delaySeconds > 0) {
        const missed = lines.map((irc) => ({ time: messageTime(irc), irc, recent: true }));
        this.queue = [...missed, ...this.queue].sort((a, b) => a.time - b.time);
        return;
      }
      const missed = new MessageStore(Infinity);
      for (const irc of lines) this.chat.handle(irc, missed, true);
      this.store.fillGap(missed.messages);
    } catch {
      if (!this.closed) this.notice(this.t("historyFailed"));
    }
  }

  // Emotes and badges

  /** Runs independent loads; one service being down must not affect the others. */
  private load(url: string, apply: (json: any) => void): Promise<void> {
    return fetchJson(url).then(
      (json) => {
        if (this.closed) return;
        apply(json);
        this.refreshSoon();
      },
      (error) => console.warn(`${url}: ${error}`),
    );
  }

  private async loadGlobals(): Promise<void> {
    const { global } = this.emotes;
    await Promise.all([
      this.load("https://api.betterttv.net/3/cached/emotes/global", (json) => (global.bttv = parseBttvGlobal(json))),
      this.load("https://api.frankerfacez.com/v1/set/global", (json) => (global.ffz = parseFfzGlobal(json))),
      this.load("https://7tv.io/v3/emote-sets/global", (json) => (global.seventv = parseSeventvSet(json, "Global"))),
      this.load("https://api.chatterino.com/badges", (json) => this.badges.loadChatterino(json)),
      this.load("https://api.betterttv.net/3/cached/badges", (json) => this.badges.loadBttv(json)),
      this.load("https://api.frankerfacez.com/v1/badges/ids", (json) => this.badges.loadFfz(json)),
    ]);
  }

  private async loadChannel(roomId: string): Promise<void> {
    const { channel } = this.emotes;
    this.openBttvSocket(roomId);
    let seventvUser: any = null;
    await Promise.all([
      this.load(`https://api.betterttv.net/3/cached/users/twitch/${roomId}`, (json) =>
        (channel.bttv = parseBttvChannel(json, this.channel))),
      this.load(`https://api.frankerfacez.com/v1/room/id/${roomId}`, (json) => {
        channel.ffz = parseFfzChannel(json);
        this.badges.loadFfzRoom(json?.room);
      }),
      this.load(`https://7tv.io/v3/users/twitch/${roomId}`, (json) => {
        seventvUser = json;
        channel.seventv = parseSeventvSet(json?.emote_set, "Channel");
      }),
    ]);
    if (!this.closed) this.openSeventvSocket(roomId, seventvUser);
  }

  private openSeventvSocket(roomId: string, user: any): void {
    const connections: any[] = user?.user?.connections ?? [];
    const events = new SeventvEvents(
      {
        roomId, platform: "TWITCH",
        userId: String(user?.user?.id ?? ""),
        setId: String(user?.emote_set?.id ?? ""),
        connectionIndex: connections.findIndex((c) => c?.platform === "TWITCH" && String(c.id) === roomId),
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

  private openBttvSocket(roomId: string): void {
    this.bttvSocket = new LiveSocket({
      url: "wss://sockets.betterttv.net/ws",
      onOpen: (send) => send(JSON.stringify({ name: "join_channel", data: { name: `twitch:${roomId}` } })),
      onMessage: (text) => applyBttvEvent(JSON.parse(text), roomId, this.emotes.channel.bttv, this),
    });
  }

  /** Redraws messages with newly loaded emotes and badges, once for loads that finish together. */
  private refreshSoon(): void {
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
