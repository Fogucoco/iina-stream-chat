// The Chatterino colors come from Chatterino7's Dark and Light themes. See THIRD_PARTY.md.

export const MAIN_COLORS = ["background", "text", "accent"] as const;
/** Follow from the main colors unless the theme sets them. */
export const EXTRA_COLORS = ["muted", "link", "control", "border"] as const;
export type MainColor = (typeof MAIN_COLORS)[number];
export type ExtraColor = (typeof EXTRA_COLORS)[number];
export type ThemeColors = Record<MainColor, string> & Partial<Record<ExtraColor, string>>;

export const FONTS = {
  inter: 'Inter, Roobert, "Helvetica Neue", Helvetica, Arial, sans-serif',
  helvetica: '"Helvetica Neue", Helvetica, sans-serif',
  system: "-apple-system, sans-serif",
  rounded: "ui-rounded, -apple-system, sans-serif",
  serif: "ui-serif, Georgia, serif",
  mono: "ui-monospace, Menlo, monospace",
} as const;
export type Font = keyof typeof FONTS;

export interface ThemeLayout {
  font: Font;
  lineHeight: number;
  /** Pixels above and below each message. */
  spacing: number;
  /** Rounded rows that do not touch the edges. */
  inset: boolean;
  /** Highlights are a pale color with a bar on the left instead of a full one. */
  bar: boolean;
  hover: boolean;
  smallTime: boolean;
  dimHistory: boolean;
  separators: boolean;
  alternate: boolean;
}

export interface Theme {
  id: string;
  name: string;
  colors: ThemeColors;
  layout: ThemeLayout;
  /** The modes whose theme list in the settings offers it. */
  modes: Mode[];
}

export const MODES = ["dark", "light"] as const;
export type Mode = (typeof MODES)[number];

export const LAYOUT_LIMITS = { lineHeight: [1, 2.5], spacing: [0, 20] } as const;

const NAME_LENGTH = 40;

const LAYOUTS = {
  twitch: {
    font: "inter", lineHeight: 1.54, spacing: 5, inset: true, bar: true, hover: true,
    smallTime: false, dimHistory: false, separators: false, alternate: false,
  },
  kick: {
    font: "inter", lineHeight: 1.55, spacing: 4, inset: true, bar: true, hover: true,
    smallTime: false, dimHistory: false, separators: false, alternate: false,
  },
  chatterino: {
    font: "helvetica", lineHeight: 1.2, spacing: 4, inset: false, bar: false, hover: false,
    smallTime: true, dimHistory: true, separators: false, alternate: false,
  },
} satisfies Record<string, ThemeLayout>;

const builtIn = (style: keyof typeof LAYOUTS, name: string, mode: Mode, colors: Required<ThemeColors>): Theme =>
  ({ id: `${style}-${mode}`, name, colors, layout: LAYOUTS[style], modes: [mode] });

export const BUILT_IN_THEMES: Theme[] = [
  builtIn("twitch", "Twitch", "dark", {
    background: "#18181b", text: "#efeff1", accent: "#9147ff",
    muted: "#adadb8", link: "#bf94ff", control: "#2f2f35", border: "#35353b",
  }),
  builtIn("kick", "Kick", "dark", {
    background: "#090b0f", text: "#ffffff", accent: "#53fc18",
    muted: "#a9adb5", link: "#53fc18", control: "#23272b", border: "#222427",
  }),
  builtIn("chatterino", "Chatterino", "dark", {
    background: "#191919", text: "#ffffff", accent: "#00aeef",
    muted: "#8c7f7f", link: "#4286f4", control: "#2b2b2b", border: "#3c3c3c",
  }),
  builtIn("twitch", "Twitch", "light", {
    background: "#ffffff", text: "#0e0e10", accent: "#9147ff",
    muted: "#53535f", link: "#5c16c5", control: "#efeff1", border: "#dedee3",
  }),
  // kick.com has only a dark theme; this is its counterpart.
  builtIn("kick", "Kick", "light", {
    background: "#ffffff", text: "#090b0f", accent: "#2a9d00",
    muted: "#5b6169", link: "#1f7a00", control: "#eef0f3", border: "#dcdfe4",
  }),
  builtIn("chatterino", "Chatterino", "light", {
    background: "#e6e6e6", text: "#000000", accent: "#00aeef",
    muted: "#8c7f7f", link: "#4286f4", control: "#f4f4f4", border: "#bdbdbd",
  }),
];

const BASIC_COLORS: Record<Mode, ThemeColors> = {
  dark: { background: "#1c1c1e", text: "#f2f2f2", accent: "#3b82f6" },
  light: { background: "#ffffff", text: "#1c1c1e", accent: "#2563eb" },
};

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `share` of 0 gives `from`, 1 gives `to`. */
function mix(from: string, to: string, share: number): string {
  const target = channels(to);
  return `#${channels(from)
    .map((value, i) => Math.round(value + (target[i]! - value) * share).toString(16).padStart(2, "0"))
    .join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

export const READABLE_CONTRAST = 4.5;

/** Whether names need colors for a dark or a light background. */
export const modeOf = ({ colors }: Theme): Mode =>
  contrast(colors.background, "#ffffff") >= contrast(colors.background, "#000000") ? "dark" : "light";

export function resolveColors(colors: ThemeColors): Required<ThemeColors> {
  const { background, text, accent } = colors;
  let link = accent;
  for (let share = 0.1; contrast(link, background) < READABLE_CONTRAST && share < 1; share += 0.1) link = mix(accent, text, share);
  return {
    muted: mix(text, background, 0.35), link, control: mix(background, text, 0.1), border: mix(background, text, 0.16),
    ...colors,
  };
}

/**
 * Changes a color. Extra colors that a copy still has from a built-in theme then follow the main
 * ones, so that three colors are enough for a whole theme.
 */
export function withColor(colors: ThemeColors, key: MainColor | ExtraColor, value: string | undefined): ThemeColors {
  const next: ThemeColors = { ...colors };
  if (value) next[key] = value;
  else delete next[key as ExtraColor];
  const dependent: ExtraColor[] =
    key === "background" ? ["muted", "link", "control", "border"] :
    key === "text" ? ["muted", "control", "border"] :
    key === "accent" ? ["link"] : [];
  for (const extra of dependent) {
    if (BUILT_IN_THEMES.some((theme) => theme.colors[extra] === next[extra])) delete next[extra];
  }
  return next;
}

/** CSS properties for the element that shows the theme; everything inside follows them. */
export function themeStyle(theme: Theme, fontSize: number): Record<string, string> {
  const colors = resolveColors(theme.colors);
  const { layout } = theme;
  return {
    "color-scheme": modeOf(theme),
    ...Object.fromEntries(Object.entries(colors).map(([key, value]) => [`--${key}`, value])),
    "--overlay": `${colors.background}99`,
    "--chat-font": FONTS[layout.font],
    "--chat-size": `${fontSize}px`,
    "--chat-line": String(layout.lineHeight),
    "--row-spacing": `${layout.spacing}px`,
    "--row-padding": layout.inset ? "10px" : "8px",
    "--row-margin": layout.inset ? "10px" : "0px",
    "--row-radius": layout.inset ? "4px" : "0px",
    "--highlight-strength": layout.bar ? "40%" : "100%",
    "--highlight-bar": layout.bar ? "4px" : "0px",
    "--hover-strength": layout.hover ? "18%" : "0%",
    "--time-size": layout.smallTime ? "0.8em" : "0.92em",
    "--history": layout.dimHistory ? "var(--overlay)" : "transparent",
    "--separator": layout.separators ? "1px" : "0px",
    "--alternate-strength": layout.alternate ? "5%" : "0%",
  };
}

/** Reads "#abc", "abcdef" and "#ABCDEF"; null for anything else. */
export function parseColor(value: unknown): string | null {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typeof value === "string" ? value.trim() : "")?.[1]?.toLowerCase();
  if (!digits) return null;
  return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join("") : digits}`;
}

const newId = () => `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Reads a saved or imported theme. Null without its main colors; other bad values get defaults. */
export function parseTheme(value: any): Theme | null {
  const colors: Partial<ThemeColors> = {};
  for (const key of [...MAIN_COLORS, ...EXTRA_COLORS]) {
    const color = parseColor(value?.colors?.[key]);
    if (color) colors[key] = color;
  }
  if (MAIN_COLORS.some((key) => !colors[key])) return null;

  const layout: any = { ...LAYOUTS.twitch };
  for (const [key, fallback] of Object.entries(LAYOUTS.twitch)) {
    const saved = value.layout?.[key];
    if (typeof saved === typeof fallback) layout[key] = saved;
  }
  if (!Object.hasOwn(FONTS, layout.font)) layout.font = LAYOUTS.twitch.font;
  for (const [key, [min, max]] of Object.entries(LAYOUT_LIMITS)) layout[key] = Math.min(max, Math.max(min, layout[key]));

  const name = typeof value.name === "string" ? value.name.trim().slice(0, NAME_LENGTH) : "";
  const id = typeof value.id === "string" && value.id.startsWith("custom-") ? value.id : newId();
  const theme: Theme = { id, name: name || "Theme", colors: colors as ThemeColors, layout, modes: [] };
  theme.modes = Array.isArray(value.modes) ? MODES.filter((mode) => value.modes.includes(mode)) : [modeOf(theme)];
  return theme;
}

/** "Twitch" becomes "Twitch 2", or the next free number. */
function freeName(name: string, themes: Theme[]): string {
  const taken = new Set([...BUILT_IN_THEMES, ...themes].map((theme) => theme.name));
  if (!taken.has(name)) return name;
  const base = name.replace(/ \d+$/, "");
  let number = 2;
  while (taken.has(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}

export const copyTheme = (theme: Theme, themes: Theme[]): Theme =>
  ({ ...structuredClone(theme), id: newId(), name: freeName(theme.name, themes) });

/** A plain theme to start from. */
export const newTheme = (name: string, mode: Mode, themes: Theme[]): Theme =>
  copyTheme({ id: "", name, colors: BASIC_COLORS[mode], layout: LAYOUTS.twitch, modes: [mode] }, themes);

export const exportTheme = ({ id: _, ...theme }: Theme): string => JSON.stringify(theme, null, 2);

/** Reads an exported theme. Null if the text is not one. */
export function readTheme(text: string): Theme | null {
  try {
    return parseTheme(JSON.parse(text));
  } catch {
    return null;
  }
}

export const DEFAULT_THEMES: Record<Mode, string> = { dark: "twitch-dark", light: "twitch-light" };

export const findTheme = (id: string, themes: Theme[]): Theme | undefined =>
  BUILT_IN_THEMES.find((theme) => theme.id === id) ?? themes.find((theme) => theme.id === id);

/** The themes to choose from for a mode. The chosen one is always among them. */
export const themesFor = (mode: Mode, themes: Theme[], chosen: string): Theme[] =>
  [...BUILT_IN_THEMES, ...themes].filter((theme) => theme.modes.includes(mode) || theme.id === chosen);
