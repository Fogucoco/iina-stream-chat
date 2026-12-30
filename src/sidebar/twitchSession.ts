import { parseBttvChannel, parseFfzChannel } from "../core/emotes";
import type { Translate } from "../core/i18n";
import { parseIrc, type IrcMessage } from "../core/irc";
import { applyBttvEvent } from "../core/liveEmotes";
import type { Settings } from "../core/settings";
import { TwitchChat } from "../core/twitch";
import { fetchJson } from "./http";
import { Session } from "./session";
import { LiveSocket } from "./socket";

const HISTORY_URL = "https://recent-messages.robotty.de/api/v2/recent-messages";
const ROOM_TIMEOUT_MS = 10_000;
/** Most messages per second that a gap in the connection is assumed to have, as in Chatterino. */
const GAP_RATE = 10;

/** Everything that belongs to one open Twitch chat. */
export class TwitchSession extends Session<IrcMessage> {
  private readonly irc: LiveSocket;
  private bttvSocket?: LiveSocket;
  private roomTimer = 0;

  constructor(channel: string, settings: Settings, t: Translate, onChange: () => void) {
    super("twitch", channel, settings, t, onChange, (emotes, badges) => new TwitchChat(emotes, badges, t, settings));
    this.irc = new LiveSocket({
      url: "wss://irc-ws.chat.twitch.tv",
      silenceMs: 20_000,
      ping: "PING :iina",
      onOpen: (send) => this.join(send),
      onMessage: (text) => this.read(text),
      onDrop: () => this.dropped(this.irc.lastDataAt),
    });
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
}
