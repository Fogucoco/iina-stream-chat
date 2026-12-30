// Ported from Chatterino7 (providers/twitch/TwitchChannel.cpp, TwitchIrcServer.cpp). See THIRD_PARTY.md.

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

const WINDOW_MS = 32_000;
const REPEAT_ERROR_MS = 30_000;

/** Keeps within Twitch's limits, which are looser for moderators and VIPs. */
export class RateLimiter {
  private sent: number[] = [];
  private readonly lastError = { tooFast: -Infinity, tooMany: -Infinity };

  /** Null allows the message. Otherwise it must not be sent; `report` says whether to tell the user again. */
  check(privileged: boolean, now = Date.now()): { problem: "tooFast" | "tooMany"; report: boolean } | null {
    this.sent = this.sent.filter((time) => time + WINDOW_MS >= now);
    const tooFast = this.sent.length > 0 && this.sent.at(-1)! + (privileged ? 100 : 1100) > now;
    const problem = tooFast ? "tooFast" : this.sent.length >= (privileged ? 99 : 19) ? "tooMany" : null;
    if (!problem) {
      this.sent.push(now);
      return null;
    }
    const report = this.lastError[problem] + REPEAT_ERROR_MS < now;
    if (report) this.lastError[problem] = now;
    return { problem, report };
  }
}
