import { readableColor } from "./color";

// The Chatterino colors come from Chatterino7's Dark and Light themes. Catppuccin, Gruvbox, Solarized and GitHub follow
// the palettes of those projects, with some colors changed to be easier to read. See THIRD_PARTY.md.

export const MAIN_COLORS = ["background", "text", "accent"] as const;
/** Follow from the main colors unless the theme sets them. */
export const EXTRA_COLORS = ["muted", "link", "control", "border"] as const;
export type MainColor = (typeof MAIN_COLORS)[number];
export type ExtraColor = (typeof EXTRA_COLORS)[number];
type AllColors = Record<MainColor | ExtraColor, string>;
export interface Gradient {
  /** Two or three colors. */
  stops: string[];
  /** Degrees, as in CSS: 180 goes down, 90 to the right. */
  angle: number;
}
export type ThemeColors = Record<MainColor, string> & Partial<Record<ExtraColor, string>> & {
  /** One color for all user names, instead of their own. */
  names?: string;
  /** The least contrast between names and the background. Without it, names look as in Chatterino. */
  nameContrast?: number;
  /** The plain color with the same key is then the stop that is hardest to read, for places that cannot show a gradient. */
  gradients?: Partial<Record<ColorKey, Gradient>>;
  /** Percent, only in glass themes. Behind the background lies the glass of IINA's sidebar. */
  transparency?: number;
};
/** Everything with a color of its own in the editor. */
export const COLOR_KEYS = [...MAIN_COLORS, ...EXTRA_COLORS, "names"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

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
  /**
   * Shows the glass of IINA's sidebar, whose brightness only IINA decides. So such a theme always has both
   * versions, follows IINA, and cannot be chosen as the dark or the light theme.
   */
  glass?: true;
}

export const MODES = ["dark", "light"] as const;
export type Mode = (typeof MODES)[number];

export const SPACING_LIMITS = [0, 20] as const;
/** 1 changes nothing. */
export const NAME_CONTRAST_LIMITS = [1, 7] as const;
export const TRANSPARENCY_LIMITS = [0, 100] as const;
export const ANGLE_LIMITS = [0, 360] as const;
export const STOP_LIMITS = [2, 3] as const;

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

const builtIn = (id: string, name: string, layout: ThemeLayout, colors: Record<Mode, AllColors>): Theme =>
  ({ id, name, colors, modes: [...MODES], layout });

/** Between dark and light, with light text: the same colors in both modes. Names need more contrast there. */
function middle(id: string, name: string, colors: AllColors): Theme {
  const both: ThemeColors = { ...colors, nameContrast: 3.5 };
  return { id, name, colors: { dark: both, light: both }, modes: [...MODES], layout: LAYOUTS.system };
}

/** Light text on a gradient, the same in both modes. The buttons and lines let the gradient through. */
function gradient(id: string, name: string, angle: number, stops: string[], text: string, accent: string, muted: string): Theme {
  const both = represent({ background: stops[0]!, text, accent, muted, link: accent, nameContrast: 3.5, gradients: { background: { angle, stops } } });
  return { id, name, colors: { dark: both, light: both }, modes: [...MODES], layout: LAYOUTS.system };
}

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
  middle("slate", "Slate", {
    background: "#4d5b6e", text: "#f7faff", accent: "#8fd0ff",
    muted: "#cbd5e2", link: "#a9dbff", control: "#5e6d82", border: "#6e7e94",
  }),
  middle("sage", "Sage", {
    background: "#566854", text: "#fbfff8", accent: "#d6f29a",
    muted: "#d9e3d4", link: "#def5ad", control: "#677a65", border: "#788c76",
  }),
  middle("mocha", "Mocha", {
    background: "#695a50", text: "#fff9f2", accent: "#ffc78f",
    muted: "#e5d9cf", link: "#ffd5ab", control: "#7b6b60", border: "#8d7c70",
  }),
  gradient("deep-sage", "Deep Sage", 180, ["#5c7059", "#27352b"], "#fbfff8", "#def5ad", "#e9f1e5"),
  gradient("charcoal", "Charcoal", 180, ["#3d4048", "#131417"], "#f4f5f7", "#a9c7ff", "#c3c6cd"),
  gradient("ocean", "Ocean", 180, ["#1f6480", "#0a1f35"], "#f3fbff", "#8fe3ff", "#c4dde8"),
  gradient("aurora", "Aurora", 160, ["#0b1f2e", "#17595a", "#403f78"], "#f2fffc", "#8ff5d6", "#c5dfe0"),
  gradient("dusk", "Dusk", 170, ["#1c2748", "#4d3f73", "#87496a"], "#fff8fc", "#ffcadf", "#e2d5e6"),
  gradient("sunset", "Sunset", 170, ["#3f2350", "#7d3654", "#99493c"], "#fff9f4", "#ffd6a8", "#f0dcd8"),
];

export const LIQUID_GLASS: Theme = {
  id: "liquid-glass", name: "Liquid Glass", modes: [...MODES], layout: LAYOUTS.system, glass: true,
  colors: {
    dark: { background: "#1c1c1e", text: "#ffffff", accent: "#409cff", muted: "#dcdce1", link: "#b9dcff", nameContrast: 3.5, transparency: 100 },
    light: { background: "#ffffff", text: "#1d1d1f", accent: "#007aff", muted: "#45454a", link: "#00469c", nameContrast: 3.5, transparency: 100 },
  },
};

/** Everything that can be copied. */
export const ALL_BUILT_IN: Theme[] = [...BUILT_IN_THEMES, LIQUID_GLASS];

const BASIC_COLORS: Record<Mode, ThemeColors> = {
  dark: { background: "#1c1c1e", text: "#f2f2f2", accent: "#3b82f6" },
  light: { background: "#ffffff", text: "#1c1c1e", accent: "#2563eb" },
};

function channels(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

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

/** Gives every gradient its plain color. The background comes first, because the others are compared with it. */
function represent(colors: ThemeColors): ThemeColors {
  const next = { ...colors };
  for (const key of COLOR_KEYS) {
    const stops = colors.gradients?.[key]?.stops;
    if (!stops) continue;
    const against = key === "background" ? next.text : next.background;
    next[key] = stops.reduce((a, b) => (contrast(b, against) < contrast(a, against) ? b : a));
  }
  return next;
}

/** Whether names need colors for a dark or a light background. */
export const brightnessOf = ({ background }: ThemeColors): Mode =>
  contrast(background, "#ffffff") >= contrast(background, "#000000") ? "dark" : "light";

/** What text has to be readable on. Behind a transparent background it is a guess for the glass. */
export function surfaceOf(colors: ThemeColors): string {
  const { background, transparency = 0 } = colors;
  return mix(background, brightnessOf(colors) === "dark" ? "#5a5a5e" : "#c8c8cc", transparency / 100);
}

/** A color from the chat, such as that of a user, changed until it can be read on the theme's background. */
export function chatColor(hex: string, colors: ThemeColors): string {
  const { nameContrast = 1 } = colors;
  const surface = surfaceOf(colors);
  const brightness = brightnessOf(colors);
  const color = readableColor(hex, brightness);
  if (!parseColor(color)) return color;
  const target = brightness === "dark" ? "#ffffff" : "#000000";
  for (let step = 0; step < 20; step++) {
    const next = mix(color, target, step / 20);
    if (contrast(next, surface) >= nameContrast) return next;
  }
  return target;
}

/** The color of a user's name. */
export const nameColor = (hex: string, colors: ThemeColors): string => colors.names ?? chatColor(hex, colors);

/** The colors for a mode; a theme with a single version uses that one everywhere. */
export const colorsFor = (theme: Theme, mode: Mode): ThemeColors =>
  theme.colors[theme.modes.includes(mode) ? mode : (theme.modes[0] ?? mode)];

export function resolveColors({ names: _, nameContrast: __, gradients: ___, transparency: ____, ...colors }: ThemeColors): AllColors {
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
export function withColor(colors: ThemeColors, key: ColorKey, value: string | undefined): ThemeColors {
  const { [key]: _, ...gradients } = colors.gradients ?? {};
  const next: ThemeColors = { ...colors, gradients };
  if (Object.keys(gradients).length === 0) delete next.gradients;
  if (value) next[key] = value;
  else delete next[key as Exclude<ColorKey, MainColor>];
  const dependent: ExtraColor[] =
    key === "background" ? ["muted", "link", "control", "border"] :
    key === "text" ? ["muted", "control", "border"] :
    key === "accent" ? ["link"] : [];
  for (const extra of dependent) {
    if (next.gradients?.[extra]) continue;
    if (ALL_BUILT_IN.some(({ colors: { dark, light } }) => next[extra] === dark[extra] || next[extra] === light[extra])) delete next[extra];
  }
  return represent(next);
}

/** Changes a color to a gradient. Everything that follows from the color does so as with a plain one. */
export function withGradient(colors: ThemeColors, key: ColorKey, gradient: Gradient): ThemeColors {
  const next = withColor(colors, key, gradient.stops[0]);
  return represent({ ...next, gradients: { ...next.gradients, [key]: gradient } });
}

/** A gradient to start from: a background gets deeper, away from the text; other colors go towards the accent. */
export function suggestGradient(colors: ThemeColors, key: ColorKey): Gradient {
  const { background, text, accent } = colors;
  const from = key === "names" ? (colors.names ?? text) : resolveColors(colors)[key];
  const to = key === "background" ? mix(background, brightnessOf(colors) === "dark" ? "#000000" : "#ffffff", 0.45) : mix(from, key === "accent" || key === "link" ? text : accent, 0.7);
  // White cannot get lighter.
  const end = to === from ? mix(from, accent, 0.25) : to;
  return { stops: [from, end], angle: key === "background" ? 180 : 90 };
}

const gradientImage = ({ stops, angle }: Gradient) => `linear-gradient(${angle}deg, ${stops.join(", ")})`;

/** The CSS image of a color, also of a plain one. */
export function colorImage(colors: ThemeColors, key: ColorKey, plain = colors[key]!): string {
  return gradientImage(colors.gradients?.[key] ?? { stops: [plain, plain], angle: 180 });
}

/** CSS properties for the element that shows the theme; everything inside follows them. */
export function themeStyle(chosen: ThemeColors, layout: ThemeLayout, fontSize: number): Record<string, string> {
  const colors = resolveColors(chosen);
  const { gradients = {}, transparency = 0 } = chosen;
  // A gradient shows through what has no color of its own, but not where a border's gradient lies below.
  if ((gradients.background || transparency) && !gradients.border && !gradients.accent) {
    if (!chosen.control) colors.control = `${colors.text}1f`;
    if (!chosen.border) colors.border = `${colors.text}33`;
  }
  return {
    "color-scheme": brightnessOf(chosen),
    ...Object.fromEntries([...MAIN_COLORS, ...EXTRA_COLORS].map((key) => [`--${key}-image`, colorImage(chosen, key, colors[key])])),
    ...Object.fromEntries(Object.entries(colors).map(([key, value]) => [`--${key}`, value])),
    "--background-opacity": String(1 - transparency / 100),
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

function parseGradient(value: any): Gradient | null {
  const [least, most] = STOP_LIMITS;
  const stops: (string | null)[] = Array.isArray(value?.stops) ? value.stops.slice(0, most).map(parseColor) : [];
  if (stops.length < least || !stops.every((stop) => stop !== null)) return null;
  const [min, max] = ANGLE_LIMITS;
  return { stops, angle: Number.isFinite(value.angle) ? Math.min(max, Math.max(min, value.angle)) : 180 };
}

/** Reads the name of a font; null if it could break out of the style. */
export function parseFont(value: string): string | null {
  const name = value.trim();
  return /^[^"\\\p{Cc}]{1,100}$/u.test(name) ? name : null;
}

function parseColors(value: any): ThemeColors | null {
  const colors: Partial<ThemeColors> = {};
  const gradients: ThemeColors["gradients"] = {};
  for (const key of COLOR_KEYS) {
    const color = parseColor(value?.[key]);
    if (color) colors[key] = color;
    const gradient = parseGradient(value?.gradients?.[key]);
    if (gradient) gradients[key] = gradient;
  }
  const [min, max] = NAME_CONTRAST_LIMITS;
  if (value?.nameContrast > min && Number.isFinite(value.nameContrast)) colors.nameContrast = Math.min(max, value.nameContrast);
  if (Object.keys(gradients).length) colors.gradients = gradients;
  if (value?.transparency > 0 && Number.isFinite(value.transparency)) colors.transparency = Math.min(TRANSPARENCY_LIMITS[1], value.transparency);
  return MAIN_COLORS.every((key) => colors[key]) ? represent(colors as ThemeColors) : null;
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
  // At first, a theme was a glass one as soon as it was transparent.
  const glass = value.glass === true || (value.glass === undefined && usable.some((mode) => found[mode]!.transparency));
  const basic = glass ? LIQUID_GLASS.colors : BASIC_COLORS;
  const theme: Theme = {
    id, name: name || "Theme",
    colors: { dark: found.dark ?? basic.dark, light: found.light ?? basic.light },
    modes: glass ? [...MODES] : wanted.length ? wanted : usable,
    layout,
  };
  return glass ? { ...theme, glass } : withGlass(theme, false);
}

/** "Twitch" becomes "Twitch 2", or the next free number. */
function freeName(name: string, themes: Theme[]): string {
  const taken = new Set([...ALL_BUILT_IN, ...themes].map((theme) => theme.name));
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
  ALL_BUILT_IN.find((theme) => theme.id === id) ?? themes.find((theme) => theme.id === id);

/** The themes to choose from for a mode. The chosen one is always among them. */
export const themesFor = (mode: Mode, themes: Theme[], chosen: string): Theme[] =>
  [...BUILT_IN_THEMES, ...themes].filter((theme) => !theme.glass && (theme.modes.includes(mode) || theme.id === chosen));

export const glassThemes = (themes: Theme[]): Theme[] => [LIQUID_GLASS, ...themes.filter(({ glass }) => glass)];

/** Turns a theme into a glass one or back. */
export function withGlass({ glass: _, ...theme }: Theme, glass: boolean): Theme {
  const version = (mode: Mode): ThemeColors => {
    const { transparency = LIQUID_GLASS.colors[mode].transparency, ...colors } = theme.colors[mode];
    if (!glass) return colors;
    // Light text could not be read on light glass, nor dark text on dark glass.
    return brightnessOf(colors) === mode ? { ...colors, transparency } : LIQUID_GLASS.colors[mode];
  };
  const colors = { dark: version("dark"), light: version("light") };
  return glass ? { ...theme, colors, modes: [...MODES], glass } : { ...theme, colors };
}
