import type { Translate } from "../core/i18n";
import { KickChat, kickHistory, modesOfChannel, type KickEvent } from "../core/kick";
import { PUSHER_PING, pusherUrl, readPusher } from "../core/kickSocket";
import type { KickRequest } from "../core/protocol";
import type { Settings } from "../core/settings";
import { fetchJson } from "./http";
import type { Live } from "./infoLine";
import { Session } from "./session";
import { LiveSocket } from "./socket";

const JOIN_TIMEOUT_MS = 15_000;
const RETRY_MS = 30_000;
const SILENCE_MS = 20_000;

/** Sends a request through the main script; gives null if it fails. */
export type AskKick = (request: KickRequest) => Promise<any>;

/** A random UUID; `crypto.randomUUID` is missing on pages loaded from files. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** Everything that belongs to one open Kick chat. */
export class KickSession extends Session<KickEvent> {
  private channelId = "";
  private slug = "";
  private socket?: LiveSocket;
  private joinTimer = 0;
  private retryTimer = 0;

  constructor(channel: string, settings: Settings, t: Translate, onChange: () => void, private readonly ask: AskKick) {
    super("kick", channel, settings, t, onChange, (emotes, badges) => new KickChat(emotes, badges, t, settings));
    void this.open(true);
    void this.loadGlobals();
  }

  override close(): void {
    super.close();
    this.socket?.close();
    for (const timer of [this.joinTimer, this.retryTimer]) clearTimeout(timer);
  }

  private async loadChannel(): Promise<any> {
    const url = "https://kick.com/api/v2/channels/";
    const json = await fetchJson(url + encodeURIComponent(this.channel));
    // A name with "_" can have a link with "-".
    return json ?? (this.channel.includes("_") ? fetchJson(url + encodeURIComponent(this.channel.replaceAll("_", "-"))) : null);
  }

  private async open(first: boolean): Promise<void> {
    let info: any;
    try {
      info = await this.loadChannel();
    } catch {
      if (this.closed) return;
      if (first) this.notice(this.t("channelFailed"));
      this.retryTimer = window.setTimeout(() => void this.open(false), RETRY_MS);
      return;
    }
    if (this.closed) return;
    const roomId = info?.chatroom?.id;
    if (!info?.id || !roomId) return this.notice(this.t("noChannel", this.channel));

    this.channelId = String(info.id);
    this.slug = String(info.slug ?? this.channel);
    const chat = this.chat as KickChat;
    chat.modes = modesOfChannel(info.chatroom);
    chat.loadSubscriberBadges(info.subscriber_badges);
    if (info.user_id) void this.loadSeventv(String(info.user_id));
    void this.loadHistory();

    const answer = await this.ask({ request: "connection", clientId: randomId() });
    if (!this.closed) this.connect(pusherUrl(answer), String(roomId));
  }

  private connect(url: string, roomId: string): void {
    this.joinTimer = window.setTimeout(() => this.notice(this.t("noAnswer", this.channel, "Kick")), JOIN_TIMEOUT_MS);
    const socket: LiveSocket = new LiveSocket({
      url,
      silenceMs: SILENCE_MS,
      ping: PUSHER_PING,
      onOpen: () => {},
      onMessage: (text) => readPusher(text, roomId, this.channelId, (reply) => socket.send(reply), {
        event: (event) => this.receive(event),
        joined: () => {
          clearTimeout(this.joinTimer);
          this.joined();
        },
      }),
      onDrop: () => this.dropped(socket.lastDataAt),
    });
    this.socket = socket;
  }

  async loadLive(): Promise<Live | null | undefined> {
    if (!this.slug) return undefined;
    const stream = (await fetchJson(`https://kick.com/api/v2/channels/${encodeURIComponent(this.slug)}/livestream`))?.data;
    return stream ? { viewers: Number(stream.viewers) || 0, startedAt: Date.parse(stream.created_at) || 0 } : null;
  }

  private async loadHistory(): Promise<void> {
    if (!this.settings.loadHistory || this.settings.historyLimit === 0) return;
    const json = await this.ask({ request: "history", channelId: this.channelId });
    if (this.closed) return;
    if (json) this.showHistory(kickHistory(json).slice(-this.settings.historyLimit));
    else this.historyFailed();
  }

  protected async loadMissed(after: number): Promise<KickEvent[]> {
    const json = await this.ask({ request: "history", channelId: this.channelId });
    if (!json) throw new Error("no history");
    return kickHistory(json).filter(({ time }) => time >= after);
  }
}
