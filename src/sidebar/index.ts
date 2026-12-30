/** Prototype page: shows whether each technical assumption holds inside IINA. */
import { unpack, type Packed } from "../core/bridge";
import { channelFromInput, type ChannelRef } from "../core/channel";
import { parseIrc } from "../core/irc";

declare global {
  interface Window {
    iina: {
      onMessage(name: string, callback: (data: any) => void): void;
      postMessage(name: string, data: object): void;
    };
  }
}

const MAX_LINES = 200;
const FLUSH_MS = 100;

const byId = (id: string) => document.getElementById(id)!;
const setText = (id: string, text: string) => {
  byId(id).textContent = text;
};

let socket: WebSocket | null = null;
let current = "";
let received = 0;
let receivedWhileHidden = 0;
let ticksWhileHidden = 0;
let hiddenSince = Date.now();
let pending: string[] = [];

function log(text: string): void {
  window.iina.postMessage("log", { text });
}

function flush(): void {
  if (document.hidden || pending.length === 0) return;
  const chat = byId("chat");
  const atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
  for (const text of pending) {
    const line = document.createElement("div");
    line.textContent = text;
    chat.append(line);
  }
  pending = [];
  while (chat.childElementCount > MAX_LINES) chat.firstElementChild!.remove();
  if (atBottom) chat.scrollTop = chat.scrollHeight;
  setText("count", String(received));
}

function connect(channel: ChannelRef): void {
  const key = `${channel.platform}/${channel.name}`;
  if (key === current) return;
  current = key;
  socket?.close();
  socket = null;
  setText("channel", key);
  if (channel.platform !== "twitch") {
    setText("socket", "Kick chat is not in the prototype");
    return;
  }

  setText("socket", "connecting…");
  const ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
  socket = ws;
  ws.onopen = () => {
    ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
    ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
    ws.send(`JOIN #${channel.name}`);
  };
  ws.onclose = (event) => {
    if (socket === ws) setText("socket", `closed (${event.code})`);
  };
  ws.onmessage = (event) => {
    for (const line of String(event.data).split("\r\n")) {
      const message = line ? parseIrc(line) : null;
      if (!message) continue;
      if (message.command === "PING") {
        ws.send(`PONG :${message.params[0] ?? ""}`);
      } else if (message.command === "ROOMSTATE") {
        setText("socket", "connected ✓");
        log("Twitch WebSocket connected");
      } else if (message.command === "PRIVMSG") {
        received++;
        if (document.hidden) receivedWhileHidden++;
        const name = message.tags.get("display-name") || message.prefix.split("!")[0];
        pending.push(`${name}: ${message.params[1] ?? ""}`);
        if (pending.length > MAX_LINES) pending.shift();
      }
    }
  };
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenSince = Date.now();
    receivedWhileHidden = 0;
    ticksWhileHidden = 0;
    log("page hidden");
    return;
  }
  const seconds = Math.round((Date.now() - hiddenSince) / 1000);
  const summary = `closed for ${seconds} s: ${receivedWhileHidden} messages, ${ticksWhileHidden} timer ticks`;
  setText("hidden", summary);
  log(`page visible; ${summary}`);
  flush();
});

byId("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const channel = channelFromInput((byId("input") as HTMLInputElement).value);
  if (channel) connect(channel);
  else setText("channel", "not a channel");
});

window.iina.onMessage("playback", (message: Packed) => {
  const { playing, channel } = unpack<{ playing: boolean; channel: ChannelRef | null }>(message);
  if (channel) connect(channel);
  else if (!current) setText("channel", playing ? "unknown, type it below" : "nothing is playing");
});
window.iina.onMessage("kick", (message: Packed) => {
  setText("kick", unpack<{ result: string }>(message).result);
});

setInterval(flush, FLUSH_MS);
setInterval(() => {
  if (document.hidden) ticksWhileHidden++;
}, 1000);

setText("hidden", document.hidden ? "loaded while closed" : "loaded while open");
window.iina.postMessage("ready", {});
