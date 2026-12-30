import type { ChannelRef } from "./channel";

/** Messages from IINA's main script to the page. They travel through `pack`. */
export interface ToPage {
  init: { language: string; settings: string };
  playback: { playing: boolean; channel: ChannelRef | null };
}

/** Messages from the page to the main script. */
export interface ToMain {
  ready: Record<string, never>;
  visible: { visible: boolean };
  openUrl: { url: string };
  settings: { json: string };
}

export function channelUrl({ platform, name }: ChannelRef): string {
  return platform === "twitch" ? `https://www.twitch.tv/${name}` : `https://kick.com/${name}`;
}
