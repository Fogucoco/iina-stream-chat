export type Platform = "twitch" | "kick";

export interface ChannelRef {
  platform: Platform;
  name: string;
}

const TWITCH_NAME = /^[a-z0-9_]{1,25}$/;
const KICK_SLUG = /^[a-z0-9_-]{1,64}$/;

/** First path segments that are site pages, not channels. */
const TWITCH_PAGES = new Set([
  "directory", "downloads", "drops", "friends", "inventory", "jobs", "login", "logout", "p",
  "prime", "privacy", "products", "search", "settings", "signup", "store", "subscriptions",
  "subs", "turbo", "videos", "wallet",
]);
const KICK_PAGES = new Set([
  "api", "browse", "categories", "category", "clips", "dashboard", "following", "search",
  "settings", "subscriptions", "video", "videos",
]);

function makeChannel(platform: Platform, rawName: string): ChannelRef | null {
  const name = rawName.toLowerCase();
  const [pattern, pages] =
    platform === "twitch" ? [TWITCH_NAME, TWITCH_PAGES] : [KICK_SLUG, KICK_PAGES];
  return pattern.test(name) && !pages.has(name) ? { platform, name } : null;
}

/**
 * Finds the live channel a URL points to. Recordings, clips and other pages give null.
 * Uses no `URL` object: IINA's main script runs in a bare JavaScriptCore context.
 */
export function channelFromUrl(url: string): ChannelRef | null {
  const match = /^(?:https?:\/\/)?([^/?#]+)([^?#]*)(?:\?([^#]*))?/i.exec(url.trim());
  if (!match) return null;
  const host = match[1]!.toLowerCase().replace(/^(?:www|m)\./, "");
  const segments = match[2]!.split("/").filter(Boolean);
  const query = match[3] ?? "";

  if (host === "player.twitch.tv") {
    const channel = /(?:^|&)channel=([^&]*)/.exec(query)?.[1];
    return channel ? makeChannel("twitch", channel) : null;
  }
  if (host === "twitch.tv") {
    const isPopout = segments[0] === "popout" && segments.length === 3 && segments[2] === "chat";
    const name = isPopout ? segments[1] : segments.length === 1 ? segments[0] : undefined;
    return name ? makeChannel("twitch", name) : null;
  }
  if (host === "kick.com" || host === "player.kick.com") {
    return segments.length === 1 ? makeChannel("kick", segments[0]!) : null;
  }
  return null;
}

/** Reads the manual field: a channel URL, or a bare Twitch name. */
export function channelFromInput(input: string): ChannelRef | null {
  const text = input.trim();
  return /[./]/.test(text) ? channelFromUrl(text) : makeChannel("twitch", text);
}

/**
 * Finds the channel of the file mpv is playing. A launcher that pipes a stream into IINA
 * (`iina-cli --stdin`) hides the channel URL, so it can pass the URL as a script option:
 * `--mpv-script-opts=iina-stream-chat-url=https://www.twitch.tv/name`.
 * The option outlives the piped stream, so it counts only while mpv reads from stdin.
 */
export function channelFromPlayback(path: string | null, scriptOpts: string | null): ChannelRef | null {
  if (path !== "-") return path ? channelFromUrl(path) : null;
  const url = /(?:^|,)iina-stream-chat-url=([^,]*)/.exec(scriptOpts ?? "")?.[1];
  return url ? channelFromUrl(url) : null;
}
