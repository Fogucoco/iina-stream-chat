import { nativeSets, ownersOf } from "../core/emoteGroups";
import { parseBttvChannel, parseFfzChannel } from "../core/emotes";
import type { Translate } from "../core/i18n";
import { parseIrc, type IrcMessage } from "../core/irc";
import { applyBttvEvent } from "../core/liveEmotes";
import { isUnknownCommand, prepareMessage, RateLimiter, TWITCH_WINDOW_MS, twitchLimits } from "../core/sending";
import type { Settings } from "../core/settings";
import { TwitchChat } from "../core/twitch";
import type { TwitchAccount } from "./account";
import { fetchJson } from "./http";
import type { Live } from "./infoLine";
import { Session } from "./session";
import { LiveSocket } from "./socket";

const HISTORY_URL = "https://recent-messages.robotty.de/api/v2/recent-messages";
const ROOM_TIMEOUT_MS = 10_000;
/** Most messages per second that a gap in the connection is assumed to have, as in Chatterino. */
const GAP_RATE = 10;
const USERS_PER_REQUEST = 100;
const BLOCKS_RETRY_MS = 30_000;
/** Shared by all channels, as Twitch counts all messages of a user. */
const rateLimiter = new RateLimiter(TWITCH_WINDOW_MS);

/** Everything that belongs to one open Twitch chat. */
export class TwitchSession extends Session<IrcMessage> {
  private readonly irc: LiveSocket;
  private bttvSocket?: LiveSocket;
  private roomTimer = 0;
  private blocksTimer = 0;
  private lastSent = "";
  private emotesLoaded = false;

  constructor(channel: string, settings: Settings, t: Translate, onChange: () => void, private readonly account: TwitchAccount) {
    super("twitch", channel, settings, t, onChange, (emotes, badges) => new TwitchChat(emotes, badges, t, settings));
    this.irc = new LiveSocket({
      url: "wss://irc-ws.chat.twitch.tv",
      silenceMs: 20_000,
      ping: "PING :iina",
      onOpen: (send) => this.join(send),
      onMessage: (text) => this.read(text),
      onDrop: () => this.dropped(this.irc.lastDataAt),
    });
    // Before the history, so that it gets the right highlights.
    this.accountChanged();
    void this.loadHistory();
    void this.loadGlobals();
    void this.load("https://api.betterttv.net/3/cached/badges", (json) => this.badges.loadBttv(json));
    void this.load("https://api.frankerfacez.com/v1/badges/ids", (json) => this.badges.loadFfz(json));
  }

  override close(): void {
    super.close();
    this.irc.close();
    this.bttvSocket?.close();
    clearTimeout(this.roomTimer);
    clearTimeout(this.blocksTimer);
  }

  private join(send: (text: string) => void): void {
    send("CAP REQ :twitch.tv/tags twitch.tv/commands");
    send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`);
    send(`JOIN #${this.channel}`);
    clearTimeout(this.roomTimer);
    this.roomTimer = window.setTimeout(() => this.notice(this.t("noAnswer", this.channel, "Twitch")), ROOM_TIMEOUT_MS);
  }

  private read(text: string): void {
    for (const line of text.split("\r\n")) {
      const irc = line ? parseIrc(line) : null;
      if (!irc) continue;
      if (irc.command === "PING") this.irc.send(`PONG :${irc.params[0] ?? ""}`);
      else if (irc.command === "RECONNECT") this.irc.reconnect();
      else if (irc.command === "ROOMSTATE") this.enterRoom(irc.tags.get("room-id") ?? "");
      else this.receive(irc);
    }
  }

  private enterRoom(roomId: string): void {
    // Twitch also sends ROOMSTATE when a chat mode changes.
    if (this.roomTimer) {
      clearTimeout(this.roomTimer);
      this.roomTimer = 0;
      this.joined();
    }
    const chat = this.chat as TwitchChat;
    if (roomId && !chat.roomId) {
      chat.roomId = roomId;
      this.loadChannel(roomId);
      this.loadWithAccount(roomId);
    }
  }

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
      this.showHistory(lines);
      if (gaps) this.notice(this.t("historyGaps"));
    } catch {
      this.historyFailed();
    }
  }

  protected async loadMissed(after: number, before: number): Promise<IrcMessage[]> {
    const limit = Math.min(Math.ceil((before - after) / 1000 + 1) * GAP_RATE, this.settings.historyLimit);
    return (await this.loadLines(`limit=${limit}&after=${after}&before=${before}`)).lines;
  }

  private loadChannel(roomId: string): void {
    const { channel } = this.emotes;
    void this.load(`https://api.betterttv.net/3/cached/users/twitch/${roomId}`, (json) =>
      (channel.bttv = parseBttvChannel(json, this.channel)));
    void this.load(`https://api.frankerfacez.com/v1/room/id/${roomId}`, (json) => {
      channel.ffz = parseFfzChannel(json);
      this.badges.loadFfzRoom(json?.room);
    });
    void this.loadSeventv(roomId);
    this.bttvSocket = new LiveSocket({
      url: "wss://sockets.betterttv.net/ws",
      onOpen: (send) => send(JSON.stringify({ name: "join_channel", data: { name: `twitch:${roomId}` } })),
      onMessage: (text) => applyBttvEvent(JSON.parse(text), roomId, this.emotes.channel.bttv, this),
    });
  }

  // With a Twitch login

  accountChanged(): void {
    const chat = this.chat as TwitchChat;
    const { user } = this.account;
    clearTimeout(this.blocksTimer);
    this.emotesLoaded = false;
    this.emotes.nativeSets = [];
    chat.privileged = false;
    chat.blocked = new Set();
    chat.setSelf({ id: user?.id ?? "", login: user?.login ?? "" });
    if (user) {
      void this.loadBlocks(user.id);
      if (chat.roomId) this.loadWithAccount(chat.roomId);
    } else {
      this.badges.loadTwitch("channel", null);
      this.badges.loadTwitch("global", null);
      this.emotes.cheers.load(null);
    }
    this.refreshSoon();
  }

  /** Whether an answer for this user is still wanted. */
  private isFor(userId: string): boolean {
    return !this.closed && this.account.user?.id === userId;
  }

  private async loadBlocks(userId: string): Promise<void> {
    try {
      const blocks = await this.account.helixList("users/blocks", { broadcaster_id: userId, first: "100" });
      if (!this.isFor(userId)) return;
      this.chat.blocked = new Set(blocks.map((block) => String(block?.user_id)));
      this.refreshSoon();
    } catch {
      if (!this.isFor(userId)) return;
      this.notice(this.t("blocksFailed"));
      this.blocksTimer = window.setTimeout(() => void this.loadBlocks(userId), BLOCKS_RETRY_MS);
    }
  }

  private loadWithAccount(roomId: string): void {
    const { user } = this.account;
    if (!user) return;
    const load = (path: string, query: Record<string, string>, apply: (json: any) => void) =>
      this.account.helix(path, query).then(({ status, json }) => {
        if (status !== 200 || !this.isFor(user.id)) return;
        apply(json);
        this.refreshSoon();
      }, (error) => console.warn(`${path}: ${error}`));
    void load("chat/badges", { broadcaster_id: roomId }, (json) => this.badges.loadTwitch("channel", json));
    void load("chat/badges/global", {}, (json) => this.badges.loadTwitch("global", json));
    void load("bits/cheermotes", { broadcaster_id: roomId }, (json) => this.emotes.cheers.load(json));
  }

  get pictureUrl(): string {
    return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${encodeURIComponent(this.channel.toLowerCase())}-80x45.jpg`;
  }

  /** Twitch tells it only to logged-in users. */
  async loadLive(): Promise<Live | null | undefined> {
    const { roomId } = this.chat as TwitchChat;
    if (!this.account.user || !roomId) return undefined;
    const { status, json } = await this.account.helix("streams", { user_id: roomId });
    if (status !== 200) return undefined;
    const stream = json?.data?.[0];
    return stream ? { viewers: Number(stream.viewer_count) || 0, startedAt: Date.parse(stream.started_at) || 0 } : null;
  }

  async loadOwnEmotes(): Promise<void> {
    const { user } = this.account;
    const { roomId } = this.chat as TwitchChat;
    if (this.emotesLoaded || !user || !roomId) return;
    this.emotesLoaded = true;
    try {
      const emotes = await this.account.helixList("chat/emotes/user", { user_id: user.id, broadcaster_id: roomId });
      const owners = new Map<string, string>();
      const ids = ownersOf(emotes);
      for (let i = 0; i < ids.length; i += USERS_PER_REQUEST) {
        const { json } = await this.account.helix("users", { id: ids.slice(i, i + USERS_PER_REQUEST) });
        for (const owner of json?.data ?? []) owners.set(String(owner.id), String(owner.display_name || owner.login));
      }
      if (this.isFor(user.id)) this.emotes.nativeSets = nativeSets(emotes, owners, roomId);
    } catch {
      this.emotesLoaded = false;
    }
  }

  async send(text: string, replyTo: string): Promise<boolean> {
    const { user } = this.account;
    const { roomId } = this.chat as TwitchChat;
    const privileged = (this.chat as TwitchChat).privileged || user?.login === this.channel;
    const message = prepareMessage(text, privileged ? "" : this.lastSent);
    if (!message || !user) return false;
    if (!roomId) return this.refuse(this.t("notReady"));
    if (isUnknownCommand(message)) return this.refuse(this.t("unknownCommand", message.split(" ")[0]!));
    const limit = rateLimiter.check(twitchLimits(privileged));
    if (limit) {
      if (limit.report) this.notice(this.t(limit.problem));
      return false;
    }
    this.lastSent = message;
    let problem: string;
    try {
      const { status, json } = await this.account.helix("chat/messages", {}, {
        broadcaster_id: roomId, sender_id: user.id, message, ...(replyTo && { reply_parent_message_id: replyTo }),
      });
      problem = this.sendProblem(status, json);
    } catch (error) {
      problem = this.t("sendFailed", String(error));
    }
    return problem ? this.refuse(problem) : true;
  }

  private sendProblem(status: number, json: any): string {
    if (status === 200) {
      const result = json?.data?.[0];
      return result?.is_sent ? "" : String(result?.drop_reason?.message || this.t("notSent"));
    }
    if (status === 401) return this.t("sendScope", "Twitch");
    if (status === 403) return this.t("sendForbidden");
    if (status === 422) return this.t("sendTooLong");
    return this.t("sendFailed", String(json?.message || `HTTP ${status}`));
  }
}
