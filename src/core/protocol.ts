import type { ChannelRef } from "./channel";

/** Messages from IINA's main script to the page. They travel through `pack`. */
export interface ToPage {
  /** `account` is what the Keychain holds, or "{}". */
  init: { language: string; settings: string; account: string };
  /** The answer to `readAccount`. */
  account: { json: string };
  accountNotSaved: Record<string, never>;
  /** Seconds that the user has watched a channel, such as "twitch/name". */
  watched: { channel: string; session: number; total: number };
  playback: { playing: boolean; channel: ChannelRef | null };
  macosTheme: { dark: boolean };
  /** Names of the installed font families; empty if they are not known. */
  fonts: { names: string[] };
  themeFile: { text: string };
  themeNotSaved: Record<string, never>;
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
  /** Lets the user choose where to save a theme. */
  saveTheme: { name: string; json: string };
  /** Lets the user choose a theme file; `themeFile` brings its text. */
  chooseTheme: Record<string, never>;
  /** Asks for `fonts`. */
  askFonts: Record<string, never>;
  saveAccount: { json: string };
  readAccount: Record<string, never>;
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
