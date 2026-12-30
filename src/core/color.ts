// Ported from Chatterino7 (util/Helpers.cpp, singletons/Theme.cpp). See THIRD_PARTY.md.

/** Colors Twitch gives to users who never picked one. */
const DEFAULT_COLORS = [
  "#ff0000", "#0000ff", "#00ff00", "#b22222", "#ff7f50", "#9acd32", "#ff4500", "#2e8b57",
  "#daa520", "#d2691e", "#5f9ea0", "#1e90ff", "#ff69b4", "#8a2be2", "#00ff7f",
];

export function randomColor(userId: string): string {
  let seed = Number(userId);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    seed = 0;
    for (const char of userId) seed += char.codePointAt(0)!;
  }
  return DEFAULT_COLORS[seed % DEFAULT_COLORS.length]!;
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) return [-1, 0, l];
  const s = delta / (1 - Math.abs(2 * l - 1));
  const sector = max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return [sector / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + Math.max(h, 0) * 12) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Makes a user's color readable on the theme's background, like Theme::normalizeColor. */
export function readableColor(hex: string, theme: "dark" | "light"): string {
  if (!isHexColor(hex)) return hex;
  const [h, s, original] = toHsl(hex);
  let l = original;
  if (theme === "light") {
    l = Math.min(l, 0.5);
    if (l > 0.4 && h > 0.1 && h < 0.33333) {
      l -= Math.sin(((h - 0.1) / (0.3333 - 0.1)) * Math.PI) * s * 0.4;
    }
  } else {
    l = Math.max(l, 0.5);
    if (l < 0.6 && h > 0.54444 && h < 0.83333) {
      l += Math.sin(((h - 0.54444) / (0.8333 - 0.54444)) * Math.PI) * s * 0.4;
    }
  }
  return l === original ? hex.toLowerCase() : fromHsl(h, s, l);
}
