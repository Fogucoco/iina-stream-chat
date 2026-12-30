// Ported from Chatterino7 (providers/kick/ws, KickLiveUpdates.cpp). See THIRD_PARTY.md.
//
// Kick prefers another server, Centrifugo, but that one refuses pages that were opened from a file, as this
// plugin's is. So the plugin asks for Pusher only, like Chatterino with its "Pusher" connection setting.
import { kickEvent, type KickEvent } from "./kick";

const DEFAULT_SERVER = { app_key: "34bf7a0ff419a2a775b9", cluster: "us2" };

export const PUSHER_PING = '{"event":"pusher:ping","data":{}}';

/** The socket address from Kick's answer about how to connect, or the usual one. */
export function pusherUrl(answer: any): string {
  const connection = answer?.data?.connections?.[0];
  const simple = (value: unknown) => typeof value === "string" && /^[\w+-]+$/.test(value);
  const offered = connection?.provider === "pusher" ? connection.credentials : null;
  const { app_key, cluster } = simple(offered?.app_key) && simple(offered?.cluster) ? offered : DEFAULT_SERVER;
  return `wss://ws-${cluster}.pusher.com/app/${app_key}?protocol=7&client=js&version=8.4.0&flash=false`;
}

export interface KickSocketEvents {
  event(event: KickEvent): void;
  /** The chat subscription is confirmed. */
  joined(): void;
}

/** Handles one message from the socket. */
export function readPusher(
  text: string, roomId: string, channelId: string, send: (text: string) => void, events: KickSocketEvents,
): void {
  const chat = `chatrooms.${roomId}.v2`;
  const message = JSON.parse(text);
  switch (message.event) {
    case "pusher:connection_established":
      for (const channel of [`chatroom_${roomId}`, `chatrooms.${roomId}`, chat, `channel.${channelId}`, `channel_${channelId}`]) {
        send(JSON.stringify({ event: "pusher:subscribe", data: { auth: "", channel } }));
      }
      return;
    case "pusher_internal:subscription_succeeded":
      if (message.channel === chat) events.joined();
      return;
    case "pusher:ping":
      return send('{"event":"pusher:pong","data":{}}');
  }
  if (!String(message.event).startsWith("pusher")) events.event(kickEvent(message));
}
