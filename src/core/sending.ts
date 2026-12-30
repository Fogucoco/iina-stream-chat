// Ported from Chatterino7 (providers/twitch/TwitchChannel.cpp, TwitchIrcServer.cpp, providers/kick/KickChannel.cpp). See THIRD_PARTY.md.
import type { EmoteMap } from "./emotes";

export const MESSAGE_LIMIT = 500;

/** Makes a message differ from the previous one, which Twitch would otherwise reject. */
const DUPLICATE_SUFFIX = " \u034f";

/** Twitch counts characters, not UTF-16 units. */
export const messageLength = (text: string) => [...text].length;

/** Tidies up a message before sending. `last` is the previous one, or "" if repeating is allowed. */
export function prepareMessage(text: string, last: string): string {
  const message = text.trim().replace(/\s+/g, " ");
  if (!message || message !== last) return message;
  let space = message.indexOf(" ");
  // Twitch drops the first space after a command.
  if (/^[/.]/.test(message)) space = message.indexOf(" ", space + 1);
  return space < 0 ? message + DUPLICATE_SUFFIX : `${message.slice(0, space)}  ${message.slice(space + 1)}`;
}

/** Twitch accepts only /me here; without this check other commands would go to the chat as text. */
export const isUnknownCommand = (text: string) => /^(?:\.(?!\.|$)|\/)(?!me(?:\s|$)|\s)/i.test(text);

/** Kick shows an emote only if the message has its id. `emotes` are Kick's own ones by name. */
export function prepareKickMessage(text: string, emotes: EmoteMap): string {
  return text.trim().split(/\s+/).map((word) => {
    const emote = emotes.get(word);
    return emote ? `[emote:${emote.id}:${emote.name}]` : word;
  }).join(" ");
}

/** Kick would send commands to the chat as text. */
export const isKickCommand = (text: string) => /^\/[^\s/]/.test(text);

export interface RateLimits {
  /** Shortest time between two messages. */
  gapMs: number;
  /** Most messages within the limiter's window. */
  count: number;
}

export const TWITCH_WINDOW_MS = 32_000;
/** The limits are looser for moderators and VIPs. */
export const twitchLimits = (privileged: boolean): RateLimits =>
  privileged ? { gapMs: 100, count: 99 } : { gapMs: 1100, count: 19 };

export const KICK_WINDOW_MS = 5000;
export const kickLimits = (privileged: boolean, slowMode: boolean): RateLimits =>
  privileged ? { gapMs: 50, count: 20 } : { gapMs: slowMode ? 500 : 100, count: 5 };

const REPEAT_ERROR_MS = 30_000;

/** Keeps the user's messages within the platform's limits. */
export class RateLimiter {
  private sent: number[] = [];
  private readonly lastError = { tooFast: -Infinity, tooMany: -Infinity };

  constructor(private readonly windowMs: number) {}

  /** Null allows the message. Otherwise it must not be sent; `report` says whether to tell the user again. */
  check({ gapMs, count }: RateLimits, now = Date.now()): { problem: "tooFast" | "tooMany"; report: boolean } | null {
    this.sent = this.sent.filter((time) => time + this.windowMs >= now);
    const tooFast = this.sent.length > 0 && this.sent.at(-1)! + gapMs > now;
    const problem = tooFast ? "tooFast" : this.sent.length >= count ? "tooMany" : null;
    if (!problem) {
      this.sent.push(now);
      return null;
    }
    const report = this.lastError[problem] + REPEAT_ERROR_MS < now;
    if (report) this.lastError[problem] = now;
    return { problem, report };
  }
}
