// The Chatterino colors come from Chatterino7's Dark and Light themes. Catppuccin, Gruvbox, Solarized and GitHub follow
// the palettes of those projects, with some colors changed to be easier to read. See THIRD_PARTY.md.

export const MAIN_COLORS = ["background", "text", "accent"] as const;
/** Follow from the main colors unless the theme sets them. */
export const EXTRA_COLORS = ["muted", "link", "control", "border"] as const;
export type MainColor = (typeof MAIN_COLORS)[number];
export type ExtraColor = (typeof EXTRA_COLORS)[number];
export type ThemeColors = Record<MainColor, string> & Partial<Record<ExtraColor, string>>;

/** Fonts of macOS that have no family name of their own. */
export const SYSTEM_FONTS = {
  system: "-apple-system, sans-serif",
  rounded: "ui-rounded, -apple-system, sans-serif",
  serif: "ui-serif, Georgia, serif",
  mono: "ui-monospace, Menlo, monospace",
} as const;
export type SystemFont = keyof typeof SYSTEM_FONTS;

const isSystemFont = (font: string): font is SystemFont => Object.hasOwn(SYSTEM_FONTS, font);

export const fontStack = (font: string) => (isSystemFont(font) ? SYSTEM_FONTS[font] : `"${font}", "Helvetica Neue", sans-serif`);

export interface ThemeLayout {
  /** One of `SYSTEM_FONTS` or the name of an installed family. */
  font: string;
  /** Comes from the built-in theme that this one started from. */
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
  colors: Record<Mode, ThemeColors>;
  /** The versions that the theme has, at least one. The colors of the other one are kept, but not used. */
  modes: Mode[];
  layout: ThemeLayout;
}

export const MODES = ["dark", "light"] as const;
export type Mode = (typeof MODES)[number];

export const SPACING_LIMITS = [0, 20] as const;

const NAME_LENGTH = 40;

const LAYOUTS = {
  twitch: {
    font: "Inter", lineHeight: 1.54, spacing: 5, inset: true, bar: true, hover: true,
    smallTime: false, dimHistory: false, separators: false, alternate: false,
  },
  kick: {
    font: "Inter", lineHeight: 1.55, spacing: 4, inset: true, bar: true, hover: true,
    smallTime: false, dimHistory: false, separators: false, alternate: false,
  },
  chatterino: {
    font: "Helvetica Neue", lineHeight: 1.2, spacing: 4, inset: false, bar: false, hover: false,
    smallTime: true, dimHistory: true, separators: false, alternate: false,
  },
  system: {
    font: "system", lineHeight: 1.54, spacing: 5, inset: true, bar: true, hover: true,
    smallTime: false, dimHistory: false, separators: false, alternate: false,
  },
} satisfies Record<string, ThemeLayout>;

const builtIn = (id: string, name: string, layout: ThemeLayout, colors: Record<Mode, Required<ThemeColors>>): Theme =>
  ({ id, name, colors, modes: [...MODES], layout });

export const BUILT_IN_THEMES: Theme[] = [
  builtIn("twitch", "Twitch", LAYOUTS.twitch, {
    dark: {
      background: "#18181b", text: "#efeff1", accent: "#9147ff",
      muted: "#adadb8", link: "#bf94ff", control: "#2f2f35", border: "#35353b",
    },
    light: {
      background: "#ffffff", text: "#0e0e10", accent: "#9147ff",
      muted: "#53535f", link: "#5c16c5", control: "#efeff1", border: "#dedee3",
    },
  }),
  builtIn("kick", "Kick", LAYOUTS.kick, {
    dark: {
      background: "#090b0f", text: "#ffffff", accent: "#53fc18",
      muted: "#a9adb5", link: "#53fc18", control: "#23272b", border: "#222427",
    },
    // kick.com has only a dark theme; this is its counterpart.
    light: {
      background: "#ffffff", text: "#090b0f", accent: "#2a9d00",
      muted: "#5b6169", link: "#1f7a00", control: "#eef0f3", border: "#dcdfe4",
    },
  }),
  builtIn("chatterino", "Chatterino", LAYOUTS.chatterino, {
    dark: {
      background: "#191919", text: "#ffffff", accent: "#00aeef",
      muted: "#8c7f7f", link: "#4286f4", control: "#2b2b2b", border: "#3c3c3c",
    },
    light: {
      background: "#e6e6e6", text: "#000000", accent: "#00aeef",
      muted: "#8c7f7f", link: "#4286f4", control: "#f4f4f4", border: "#bdbdbd",
    },
  }),
  builtIn("catppuccin", "Catppuccin", LAYOUTS.system, {
    dark: {
      background: "#1e1e2e", text: "#cdd6f4", accent: "#cba6f7",
      muted: "#a6adc8", link: "#89b4fa", control: "#313244", border: "#45475a",
    },
    light: {
      background: "#eff1f5", text: "#4c4f69", accent: "#8839ef",
      muted: "#676a80", link: "#1a5ee6", control: "#dce0e8", border: "#ccd0da",
    },
  }),
  builtIn("gruvbox", "Gruvbox", LAYOUTS.system, {
    dark: {
      background: "#282828", text: "#ebdbb2", accent: "#fe8019",
      muted: "#a89984", link: "#83a598", control: "#3c3836", border: "#504945",
    },
    light: {
      background: "#fbf1c7", text: "#3c3836", accent: "#d65d0e",
      muted: "#766a5f", link: "#076678", control: "#ebdbb2", border: "#d5c4a1",
    },
  }),
  builtIn("solarized", "Solarized", LAYOUTS.system, {
    dark: {
      background: "#002b36", text: "#b5c1c1", accent: "#2aa198",
      muted: "#839496", link: "#4aa8e8", control: "#073642", border: "#17505e",
    },
    light: {
      background: "#fdf6e3", text: "#43555b", accent: "#2aa198",
      muted: "#5d727a", link: "#1a6fb0", control: "#eee8d5", border: "#ddd6c1",
    },
  }),
  builtIn("github", "GitHub", LAYOUTS.system, {
    dark: {
      background: "#0d1117", text: "#f0f6fc", accent: "#1f6feb",
      muted: "#9198a1", link: "#4493f8", control: "#212830", border: "#3d444d",
    },
    light: {
      background: "#ffffff", text: "#1f2328", accent: "#1f883d",
      muted: "#59636e", link: "#0969da", control: "#f6f8fa", border: "#d1d9e0",
    },
  }),
  builtIn("discord", "Discord", LAYOUTS.system, {
    dark: {
      background: "#313338", text: "#dbdee1", accent: "#5865f2",
      muted: "#a3a8b1", link: "#00a8fc", control: "#404249", border: "#4c4f57",
    },
    light: {
      background: "#ffffff", text: "#313338", accent: "#5865f2",
      muted: "#5c5e66", link: "#006ce7", control: "#ebedef", border: "#d9dbdf",
    },
  }),
  builtIn("youtube", "YouTube", LAYOUTS.system, {
    dark: {
      background: "#0f0f0f", text: "#f1f1f1", accent: "#ff0033",
      muted: "#aaaaaa", link: "#3ea6ff", control: "#272727", border: "#3a3a3a",
    },
    light: {
      background: "#ffffff", text: "#0f0f0f", accent: "#ff0033",
      muted: "#606060", link: "#065fd4", control: "#f2f2f2", border: "#dddddd",
    },
  }),
  builtIn("contrast", "Contrast", LAYOUTS.system, {
    dark: {
      background: "#000000", text: "#ffffff", accent: "#ffd60a",
      muted: "#c4c4c4", link: "#66b8ff", control: "#1f1f1f", border: "#5a5a5a",
    },
    light: {
      background: "#ffffff", text: "#000000", accent: "#0040dd",
      muted: "#404040", link: "#0040dd", control: "#ececec", border: "#8a8a8a",
    },
  }),
  builtIn("espresso", "Espresso", { ...LAYOUTS.system, font: "serif" }, {
    dark: {
      background: "#211a16", text: "#eadfd3", accent: "#d19a66",
      muted: "#ab9a8b", link: "#e0b083", control: "#322821", border: "#463930",
    },
    light: {
      background: "#f7f0e6", text: "#3b2c22", accent: "#9c5a2b",
      muted: "#78665a", link: "#8a4b1f", control: "#ebe0d1", border: "#d9cab7",
    },
  }),
  builtIn("terminal", "Terminal", { ...LAYOUTS.chatterino, font: "mono", bar: true }, {
    dark: {
      background: "#050a06", text: "#b8f5c0", accent: "#33ff66",
      muted: "#6faa7a", link: "#7dffa0", control: "#10210f", border: "#1f3d24",
    },
    light: {
      background: "#f1f5ec", text: "#17331d", accent: "#1b7f3a",
      muted: "#56705b", link: "#14692e", control: "#e0e8d9", border: "#c5d2bd",
    },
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
export const brightnessOf = ({ background }: ThemeColors): Mode =>
  contrast(background, "#ffffff") >= contrast(background, "#000000") ? "dark" : "light";

/** The colors for a mode; a theme with a single version uses that one everywhere. */
export const colorsFor = (theme: Theme, mode: Mode): ThemeColors =>
  theme.colors[theme.modes.includes(mode) ? mode : (theme.modes[0] ?? mode)];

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
    if (BUILT_IN_THEMES.some(({ colors: { dark, light } }) => next[extra] === dark[extra] || next[extra] === light[extra])) delete next[extra];
  }
  return next;
}

/** CSS properties for the element that shows the theme; everything inside follows them. */
export function themeStyle(chosen: ThemeColors, layout: ThemeLayout, fontSize: number): Record<string, string> {
  const colors = resolveColors(chosen);
  return {
    "color-scheme": brightnessOf(chosen),
    ...Object.fromEntries(Object.entries(colors).map(([key, value]) => [`--${key}`, value])),
    "--overlay": `${colors.background}99`,
    "--chat-font": fontStack(layout.font),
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

/** Reads the name of a font; null if it could break out of the style. */
export function parseFont(value: string): string | null {
  const name = value.trim();
  return /^[^"\\\p{Cc}]{1,100}$/u.test(name) ? name : null;
}

function parseColors(value: any): ThemeColors | null {
  const colors: Partial<ThemeColors> = {};
  for (const key of [...MAIN_COLORS, ...EXTRA_COLORS]) {
    const color = parseColor(value?.[key]);
    if (color) colors[key] = color;
  }
  return MAIN_COLORS.every((key) => colors[key]) ? (colors as ThemeColors) : null;
}

/** Names that earlier versions saved. */
const OLD_FONTS: Record<string, string> = { inter: "Inter", helvetica: "Helvetica Neue" };

/** Reads a saved or imported theme. Null without main colors for any mode; other bad values get defaults. */
export function parseTheme(value: any): Theme | null {
  // Earlier versions had a single set of colors.
  const single = parseColors(value?.colors);
  const found: Partial<Record<Mode, ThemeColors | null>> = single
    ? { [brightnessOf(single)]: single }
    : { dark: parseColors(value?.colors?.dark), light: parseColors(value?.colors?.light) };
  const usable = MODES.filter((mode) => found[mode]);
  if (usable.length === 0) return null;
  const wanted = single || !Array.isArray(value.modes) ? usable : usable.filter((mode) => value.modes.includes(mode));

  const layout: any = { ...LAYOUTS.twitch };
  for (const [key, fallback] of Object.entries(LAYOUTS.twitch)) {
    const saved = value.layout?.[key];
    if (typeof saved === typeof fallback) layout[key] = saved;
  }
  if (Object.hasOwn(OLD_FONTS, layout.font)) layout.font = OLD_FONTS[layout.font];
  layout.font = parseFont(layout.font) ?? LAYOUTS.twitch.font;
  layout.spacing = Math.min(SPACING_LIMITS[1], Math.max(SPACING_LIMITS[0], layout.spacing));
  // It could be edited once, and other values would now be impossible to change back.
  if (!Object.values(LAYOUTS).some(({ lineHeight }) => lineHeight === layout.lineHeight)) layout.lineHeight = LAYOUTS.twitch.lineHeight;

  const name = typeof value.name === "string" ? value.name.trim().slice(0, NAME_LENGTH) : "";
  const id = typeof value.id === "string" && /^custom-[a-z0-9]{1,40}$/.test(value.id) ? value.id : newId();
  return {
    id, name: name || "Theme",
    colors: { dark: found.dark ?? BASIC_COLORS.dark, light: found.light ?? BASIC_COLORS.light },
    modes: wanted.length ? wanted : usable,
    layout,
  };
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
export const newTheme = (name: string, themes: Theme[]): Theme =>
  copyTheme({ id: "", name, colors: BASIC_COLORS, modes: [...MODES], layout: LAYOUTS.system }, themes);

/** Includes the id, so that importing the theme again updates it instead of adding a second one. */
export const exportTheme = (theme: Theme): string => JSON.stringify(theme, null, 2);

/** Adds imported themes. One with a known id replaces that theme; a new one gets a free name. */
export function mergeThemes(themes: Theme[], imported: Theme[]): Theme[] {
  const merged = [...themes];
  for (const theme of imported) {
    const index = merged.findIndex(({ id }) => id === theme.id);
    if (index >= 0) merged[index] = theme;
    else merged.push({ ...theme, name: freeName(theme.name, merged) });
  }
  return merged;
}

/** Reads an exported theme. Null if the text is not one. */
export function readTheme(text: string): Theme | null {
  try {
    return parseTheme(JSON.parse(text));
  } catch {
    return null;
  }
}

export const DEFAULT_THEME = "twitch";

export const findTheme = (id: string, themes: Theme[]): Theme | undefined =>
  BUILT_IN_THEMES.find((theme) => theme.id === id) ?? themes.find((theme) => theme.id === id);

/** The themes to choose from for a mode. The chosen one is always among them. */
export const themesFor = (mode: Mode, themes: Theme[], chosen: string): Theme[] =>
  [...BUILT_IN_THEMES, ...themes].filter((theme) => theme.modes.includes(mode) || theme.id === chosen);
