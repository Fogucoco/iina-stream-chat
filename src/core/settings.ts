import { DEFAULT_THEME, findTheme, LIQUID_GLASS, mergeThemes, parseTheme, type Theme } from "./themes";
import { isEmpty, METRICS, parseStats, type AllStats } from "./watchStats";

/** Defaults follow Chatterino7 unless a comment says otherwise. */
export interface PhraseRule {
  pattern: string;
  regex: boolean;
  caseSensitive: boolean;
}

export interface HighlightPhrase extends PhraseRule {
  color: string;
}

export interface HighlightUser {
  name: string;
  color: string;
}

export interface HighlightBadge {
  /** A Twitch badge key such as "moderator", or several "key/version" pairs separated by commas. */
  badge: string;
  color: string;
}

export interface IgnorePhrase extends PhraseRule {
  /** Hide the whole message; otherwise only replace the matching text. */
  block: boolean;
  replacement: string;
}

/** Highlights that depend on the kind of message, in the order Chatterino checks them. */
export const EVENT_HIGHLIGHTS = [
  "firstMessage", "watchStreak", "subscription", "username", "thread", "announcement", "channelPoints", "notification",
] as const;
export type EventHighlight = (typeof EVENT_HIGHLIGHTS)[number];

export const TIMESTAMP_FORMATS = ["", "h:mm", "hh:mm", "h:mm a", "hh:mm a", "h:mm:ss", "hh:mm:ss", "h:mm:ss a", "hh:mm:ss a"];

/** Which emotes move in the emote menu: those in sight, the one under the pointer, or none. */
export const MENU_EMOTES = ["all", "hover", "never"] as const;

export const HIGHLIGHT_COLOR = "#7f3f49";

export interface Settings {
  /** Whether to use the dark or the light theme: "iina" follows IINA, "macos" the whole system. */
  theme: "iina" | "macos" | "dark" | "light";
  /** Ids of built-in themes or of those in `themes`. */
  darkTheme: string;
  lightTheme: string;
  /** Shows a glass theme that follows IINA, instead of the dark and the light theme. */
  glass: boolean;
  glassTheme: string;
  /** Made or imported by the user. */
  themes: Theme[];
  /** Pixels, the same in every theme. */
  chatFontSize: number;
  timestampFormat: string;
  emotes: boolean;
  /** The main switch for the three below. */
  animations: boolean;
  animateInterface: boolean;
  animateEmotes: boolean;
  menuEmotes: (typeof MENU_EMOTES)[number];
  hideDeleted: boolean;
  hideModerationNotices: boolean;
  loadHistory: boolean;
  historyLimit: number;
  messageLimit: number;
  eventHighlights: Record<EventHighlight, boolean>;
  highlightPhrases: HighlightPhrase[];
  highlightUsers: HighlightUser[];
  highlightBadges: HighlightBadge[];
  ignorePhrases: IgnorePhrase[];
  /** Not in Chatterino. */
  delaySeconds: number;
  autoOpen: boolean;
  /** Shows advice about Streamlink to IINA at the top of the settings and while no chat is open. */
  recommendStreamlink: boolean;
  /** Looks for new versions of the plugin once a day. */
  tellUpdates: boolean;
  hotkey: string;
  edgeHintSeen: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "iina",
  darkTheme: DEFAULT_THEME,
  lightTheme: DEFAULT_THEME,
  glass: false,
  glassTheme: LIQUID_GLASS.id,
  themes: [],
  chatFontSize: 13,
  timestampFormat: "h:mm",
  emotes: true,
  animations: true,
  animateInterface: true,
  animateEmotes: true,
  menuEmotes: "hover",
  hideDeleted: false,
  hideModerationNotices: false,
  loadHistory: true,
  historyLimit: 800,
  messageLimit: 1000,
  eventHighlights: {
    firstMessage: true, watchStreak: true, subscription: true, username: true, thread: true,
    announcement: true, channelPoints: true, notification: true,
  },
  highlightPhrases: [],
  highlightUsers: [],
  highlightBadges: [],
  ignorePhrases: [],
  delaySeconds: 0,
  autoOpen: false,
  recommendStreamlink: true,
  tellUpdates: true,
  hotkey: "",
  edgeHintSeen: false,
};

export const LIMITS = {
  chatFontSize: [8, 40],
  historyLimit: [0, 800],
  messageLimit: [100, 1000],
  delaySeconds: [0, 600],
} as const;

export function clampSetting(key: keyof typeof LIMITS, value: number): number {
  const [min, max] = LIMITS[key];
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : DEFAULT_SETTINGS[key];
}

function readList<T extends object>(value: unknown, template: T): T[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item === "object").map((item) => readObject(item, template));
}

function readObject<T extends object>(value: any, template: T): T {
  const result: any = { ...template };
  for (const [key, fallback] of Object.entries(template)) {
    if (typeof value?.[key] === typeof fallback) result[key] = value[key];
  }
  return result;
}

const parseThemes = (value: unknown): Theme[] =>
  Array.isArray(value) ? value.map(parseTheme).filter((theme) => theme !== null) : [];

/** Replaces chosen themes that are gone, or that have become glass themes or stopped being ones. */
export function repairThemes(settings: Settings): Settings {
  const { themes, darkTheme, lightTheme, glassTheme } = settings;
  const usable = (id: string, glass: boolean) => {
    const theme = findTheme(id, themes);
    return theme && Boolean(theme.glass) === glass;
  };
  return {
    ...settings,
    darkTheme: usable(darkTheme, false) ? darkTheme : DEFAULT_THEME,
    lightTheme: usable(lightTheme, false) ? lightTheme : DEFAULT_THEME,
    glassTheme: usable(glassTheme, true) ? glassTheme : LIQUID_GLASS.id,
  };
}

/** Reads saved settings; anything missing or malformed gets its default. */
export function parseSettings(json: unknown): Settings {
  let saved: any;
  try {
    saved = JSON.parse(String(json));
  } catch {
    saved = {};
  }
  const rule = { pattern: "", regex: false, caseSensitive: false };
  const settings = readObject<Settings>(saved, DEFAULT_SETTINGS);
  settings.eventHighlights = readObject(saved?.eventHighlights, DEFAULT_SETTINGS.eventHighlights);
  settings.highlightPhrases = readList(saved?.highlightPhrases, { ...rule, color: HIGHLIGHT_COLOR });
  settings.highlightUsers = readList(saved?.highlightUsers, { name: "", color: HIGHLIGHT_COLOR });
  settings.highlightBadges = readList(saved?.highlightBadges, { badge: "", color: HIGHLIGHT_COLOR });
  settings.ignorePhrases = readList(saved?.ignorePhrases, { ...rule, block: false, replacement: "***" });
  // Earlier versions saved a size that each theme scaled.
  if (typeof saved?.fontSize === "number" && saved.chatFontSize === undefined) {
    const chatterino = saved.look === "chatterino" || /^chatterino/.test(saved.darkTheme ?? "");
    settings.chatFontSize = chatterino ? saved.fontSize : saved.fontSize * 0.8125;
  }
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) settings[key] = clampSetting(key, settings[key]);
  settings.themes = parseThemes(saved?.themes);
  for (const key of ["darkTheme", "lightTheme"] as const) {
    // Earlier versions saved a "look" for both modes, then built-in themes like "kick-dark".
    if (saved?.look === "chatterino" && !saved[key]) settings[key] = "chatterino";
    settings[key] = settings[key].replace(/^(twitch|kick|chatterino)-(dark|light)$/, "$1");
    // At first, glass was a theme like the others.
    if (settings[key] === LIQUID_GLASS.id) settings.glass = true;
  }
  if (!["iina", "macos", "dark", "light"].includes(settings.theme)) settings.theme = DEFAULT_SETTINGS.theme;
  if (!MENU_EMOTES.includes(settings.menuEmotes)) settings.menuEmotes = DEFAULT_SETTINGS.menuEmotes;
  if (!TIMESTAMP_FORMATS.includes(settings.timestampFormat)) settings.timestampFormat = DEFAULT_SETTINGS.timestampFormat;
  return repairThemes(settings);
}

/** What can be reset separately, named like the parts of the settings page. */
export const RESET_GROUPS = {
  appearance: ["theme", "darkTheme", "lightTheme", "glass", "glassTheme", "chatFontSize", "timestampFormat", "emotes"],
  animations: ["animations", "animateInterface", "animateEmotes", "menuEmotes"],
  messages: ["hideDeleted", "hideModerationNotices", "messageLimit", "loadHistory", "historyLimit", "delaySeconds"],
  highlights: ["eventHighlights", "highlightPhrases", "highlightUsers", "highlightBadges"],
  ignores: ["ignorePhrases"],
  behavior: ["autoOpen", "recommendStreamlink", "tellUpdates", "hotkey"],
  myThemes: ["themes"],
} as const satisfies Record<string, readonly (keyof Settings)[]>;
export type ResetGroup = keyof typeof RESET_GROUPS;

export function resetSettings(settings: Settings, groups: readonly ResetGroup[]): Settings {
  const keys = groups.flatMap((group): readonly (keyof Settings)[] => RESET_GROUPS[group]);
  // Parsing replaces a deleted theme that was in use.
  return parseSettings(JSON.stringify({ ...settings, ...Object.fromEntries(keys.map((key) => [key, DEFAULT_SETTINGS[key]])) }));
}

/** Settings as text to share or keep. The logins are not among them. */
export function exportSettings(settings: Settings, withThemes: boolean, stats: AllStats | null): string {
  const { themes, edgeHintSeen: _, ...rest } = settings;
  return JSON.stringify({ ...rest, ...(withThemes ? { themes } : {}), ...(stats ? { watchTime: stats.watched, sentMessages: stats.sent } : {}) }, null, 2);
}

export interface SettingsImport {
  themes: Theme[];
  /** Null if the text brings none. */
  stats: AllStats | null;
  apply(current: Settings, withThemes: boolean): Settings;
}

/** Reads exported settings. Null if the text holds none. */
export function readSettings(text: string): SettingsImport | null {
  let saved: any;
  try {
    saved = JSON.parse(text);
  } catch {
    return null;
  }
  if (!saved || typeof saved !== "object" || !Object.keys(DEFAULT_SETTINGS).some((key) => Object.hasOwn(saved, key))) return null;
  const imported = parseThemes(saved.themes);
  const stats: AllStats = { watched: parseStats(saved.watchTime), sent: parseStats(saved.sentMessages) };
  return {
    themes: imported,
    stats: METRICS.every((metric) => isEmpty(stats[metric])) ? null : stats,
    apply(current, withThemes) {
      const themes = withThemes ? mergeThemes(current.themes, imported) : current.themes;
      const next = { ...current, ...saved, themes, edgeHintSeen: current.edgeHintSeen };
      for (const key of ["darkTheme", "lightTheme", "glassTheme"] as const) {
        // The text can name a theme that it does not bring.
        if (String(next[key]).startsWith("custom-") && !findTheme(next[key], themes)) next[key] = current[key];
      }
      return parseSettings(JSON.stringify(next));
    },
  };
}

/** What may move, after the main switch. */
export function motionOf({ animations, animateInterface, animateEmotes, menuEmotes }: Settings) {
  return { interface: animations && animateInterface, emotes: animations && animateEmotes, menu: animations ? menuEmotes : "never" } as const;
}
