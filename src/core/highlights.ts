// Ported from Chatterino7 (controllers/highlights). See THIRD_PARTY.md.
import type { TwitchBadgeRef } from "./badges";
import { EVENT_HIGHLIGHTS, type EventHighlight, type PhraseRule, type Settings } from "./settings";

const EVENT_COLORS: Record<EventHighlight, string> = {
  firstMessage: "rgba(72, 127, 63, 0.235)",
  watchStreak: "rgba(0, 130, 255, 0.275)",
  subscription: "rgba(196, 102, 255, 0.392)",
  username: "rgba(127, 63, 73, 0.498)",
  thread: "rgba(143, 48, 24, 0.235)",
  announcement: "rgba(255, 102, 237, 0.392)",
  channelPoints: "rgba(28, 126, 141, 0.235)",
  notification: "rgba(196, 102, 255, 0.392)",
};

const ANNOUNCEMENT_COLORS: Record<string, string> = {
  BLUE: "rgba(102, 148, 255, 0.392)",
  GREEN: "rgba(96, 255, 96, 0.392)",
  ORANGE: "rgba(233, 210, 0, 0.392)",
  PURPLE: "rgba(255, 102, 237, 0.392)",
};

export interface HighlightInput {
  text: string;
  login: string;
  badges: TwitchBadgeRef[];
  events: ReadonlySet<EventHighlight>;
  announcementColor?: string;
  /** The logged-in user wrote it; words do not highlight one's own messages. */
  self?: boolean;
}

export type Highlighter = (input: HighlightInput) => string | undefined;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\\/-]/g, "\\$&");

/** Compiles a rule, or returns null if it is empty or not a valid expression. */
export function compileRule(rule: PhraseRule, wholeWords: boolean, extraFlags = ""): RegExp | null {
  if (!rule.pattern) return null;
  const flags = `u${rule.caseSensitive ? "" : "i"}${extraFlags}`;
  // JavaScript's \b knows only ASCII words, unlike Qt's Unicode mode, so spell the boundary out.
  const word = "[\\p{L}\\p{N}\\p{M}_]";
  const boundary = `(?:(?<=${word})(?!${word})|(?<!${word})(?=${word}))`;
  const source = rule.regex
    ? rule.pattern
    : wholeWords
      ? `(?:${boundary}|\\s|^)${escapeRegex(rule.pattern)}(?:${boundary}|\\s|$)`
      : escapeRegex(rule.pattern);
  try {
    return new RegExp(source, flags);
  } catch {
    try {
      // Unicode mode rejects some escapes that Chatterino's expressions accept.
      return rule.regex ? new RegExp(source, flags.replace("u", "")) : null;
    } catch {
      return null;
    }
  }
}

function badgeMatches(rule: string, badge: TwitchBadgeRef): boolean {
  return rule.toLowerCase().split(",").some((id) => {
    const name = rule.includes("/") ? `${badge.key}/${badge.value}` : badge.key;
    return id === name.toLowerCase();
  });
}

const withAlpha = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}7f` : "#7f3f497f");

/** Returns a function that gives a message's highlight color; the first matching rule wins. */
export function makeHighlighter(settings: Settings, ownLogin = ""): Highlighter {
  const ownName = compileRule({ pattern: ownLogin, regex: false, caseSensitive: false }, true);
  const phrases = settings.highlightPhrases.flatMap((rule) => {
    const regex = compileRule(rule, true);
    return regex ? [{ regex, color: withAlpha(rule.color) }] : [];
  });

  return ({ text, login, badges, events, announcementColor, self }) => {
    const named = !self && text !== "" && ownName?.test(text);
    for (const event of EVENT_HIGHLIGHTS) {
      if (!settings.eventHighlights[event] || !(event === "username" ? named : events.has(event))) continue;
      const special = event === "announcement" ? ANNOUNCEMENT_COLORS[announcementColor?.toUpperCase() ?? ""] : undefined;
      return special ?? EVENT_COLORS[event];
    }
    const phrase = text && !self && phrases.find(({ regex }) => regex.test(text));
    if (phrase) return phrase.color;
    const user = settings.highlightUsers.find(({ name }) => name && name.toLowerCase() === login.toLowerCase());
    if (user) return withAlpha(user.color);
    const badge = settings.highlightBadges.find((rule) => rule.badge && badges.some((b) => badgeMatches(rule.badge, b)));
    return badge && withAlpha(badge.color);
  };
}
