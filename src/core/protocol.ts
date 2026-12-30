import type { ChannelRef, Platform } from "./channel";
import type { WatchStats } from "./watchStats";

/** Messages from IINA's main script to the page. They travel through `pack`. */
export interface ToPage {
  /** `accounts` is what the Keychain holds for each platform, or "{}". */
  init: { language: string; settings: string; accounts: Record<Platform, string> };
  /** The answer to `readAccount`. */
  account: { platform: Platform; json: string };
  accountNotSaved: { platform: Platform };
  /** Seconds that the user has watched a channel, such as "twitch/name". */
  watched: { channel: string; session: number; total: number };
  /** The answer to `askStats`, `importStats` and `resetStats`. */
  stats: WatchStats;
  playback: { playing: boolean; channel: ChannelRef | null };
  macosTheme: { dark: boolean };
  /** The answer to `kick`, or null if the request failed. */
  kickAnswer: { id: number; json: unknown };
}

/** Messages from the page to the main script. */
export interface ToMain {
  ready: Record<string, never>;
  visible: { visible: boolean };
  openUrl: { url: string };
  /** The channel whose chat is open, or an empty string. */
  channel: { id: string };
  settings: { json: string };
  askStats: Record<string, never>;
  /** Adds times from another Mac. */
  importStats: { json: string };
  /** An empty string means all channels. */
  resetStats: { channel: string };
  saveAccount: { platform: Platform; json: string };
  readAccount: { platform: Platform };
  /** Asks for `macosTheme`. */
  askMacosTheme: Record<string, never>;
  /** Kick does not let the page make these requests, so the main script does. */
  kick: { id: number } & KickRequest;
}

export type KickRequest =
  | { request: "connection"; clientId: string }
  | { request: "history"; channelId: string };

export const channelId = (channel: ChannelRef | null) =>
  channel ? `${channel.platform}/${channel.name.toLowerCase()}` : "";

export function channelUrl({ platform, name }: ChannelRef): string {
  return platform === "twitch" ? `https://www.twitch.tv/${name}` : `https://kick.com/${name}`;
}
