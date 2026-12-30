import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "../src/core/settings";
import {
  brightnessOf, BUILT_IN_THEMES, chatColor, COLOR_KEYS, colorsFor, contrast, copyTheme, exportTheme, findTheme, glassThemes, LIQUID_GLASS, mergeThemes, MODES, nameColor, newTheme, suggestGradient, surfaceOf, withGlass, withGradient, parseColor, parseTheme,
  readTheme, resolveColors, themesFor, themeStyle, withColor,
} from "../src/core/themes";

const twitch = findTheme("twitch", [])!;

const GRADIENTS = ["deep-sage", "charcoal", "ocean", "aurora", "dusk", "sunset"];
const MIDDLE = ["slate", "sage", "mocha", ...GRADIENTS];

describe("themes", () => {
  it("has readable built-in themes for both modes", () => {
    for (const { id, colors } of BUILT_IN_THEMES) {
      for (const mode of MODES) {
        expect(brightnessOf(colors[mode])).toBe(MIDDLE.includes(id) ? "dark" : mode);
        expect(contrast(colors[mode].background, colors[mode].text)).toBeGreaterThan(MIDDLE.includes(id) ? 5 : 7);
        // Chatterino keeps its own colors.
        if (id === "chatterino") continue;
        for (const key of ["muted", "link"] as const) expect(contrast(colors[mode].background, colors[mode][key]!)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("gives every built-in theme its own id and name", () => {
    for (const key of ["id", "name"] as const) expect(new Set(BUILT_IN_THEMES.map((theme) => theme[key])).size).toBe(BUILT_IN_THEMES.length);
  });

  it("takes the other colors from the main ones once those change", () => {
    const colors = withColor(copyTheme(twitch, []).colors.dark, "background", "#003366");
    expect(colors).toEqual({ background: "#003366", text: "#efeff1", accent: "#9147ff" });
    const resolved = resolveColors(colors);
    expect(contrast(resolved.link, "#003366")).toBeGreaterThanOrEqual(4.5);
    expect(resolved.control).not.toBe("#2f2f35");
  });

  it("keeps the other colors that the user chose, until set to automatic", () => {
    const own = withColor(twitch.colors.dark, "link", "#ff0000");
    expect(withColor(own, "background", "#003366").link).toBe("#ff0000");
    expect(withColor(own, "link", undefined).link).toBeUndefined();
  });

  it("copies a theme under a free name and a new id", () => {
    const copy = copyTheme(twitch, []);
    expect(copy.name).toBe("Twitch 2");
    const imported = copyTheme(copy, [copy]);
    expect(imported).toEqual({ ...copy, id: imported.id, name: "Twitch 3" });
    expect(imported.id).not.toBe(copy.id);
  });

  it("recognizes an imported theme by its id", () => {
    const mine = copyTheme(twitch, []);
    const changed = readTheme(exportTheme({ ...mine, name: "Changed" }))!;
    expect(mergeThemes([mine], [changed])).toEqual([changed]);
    const other = { ...mine, id: "custom-other" };
    expect(mergeThemes([mine], [other]).map(({ name }) => name)).toEqual(["Twitch 2", "Twitch 3"]);
    expect(readTheme(JSON.stringify({ ...mine, id: "twitch" }))!.id).toMatch(/^custom-/);
  });

  it("rejects what is not a theme and repairs bad values", () => {
    for (const text of ["", "oops", "null", "[]", '{"colors":{"background":"red"}}']) expect(readTheme(text)).toBeNull();
    const dark = { background: "#000", text: "FFFFFF", accent: "#123456", link: "url(https://example.com)" };
    const layout = { font: 'x"; color: red', spacing: 999, lineHeight: "2", hover: false };
    const theme = parseTheme({ name: 5, colors: { dark }, modes: ["light"], layout })!;
    expect(theme.colors.dark).toEqual({ background: "#000000", text: "#ffffff", accent: "#123456" });
    expect(theme.modes).toEqual(["dark"]);
    expect(theme.layout).toMatchObject({ font: "Inter", spacing: 20, lineHeight: 1.54, hover: false });
  });

  it("reads themes from before they had two versions", () => {
    const theme = parseTheme({ id: "custom-1", name: "Old", colors: { background: "#fff", text: "#000", accent: "#00f" }, modes: ["dark"], layout: { font: "helvetica" } })!;
    expect([theme.id, theme.modes, theme.colors.light.background, theme.layout.font]).toEqual(["custom-1", ["light"], "#ffffff", "Helvetica Neue"]);
  });

  it("uses the only version of a theme in both modes", () => {
    const theme = { ...newTheme("Mine", []), modes: ["dark" as const] };
    expect(colorsFor(theme, "light")).toBe(theme.colors.dark);
    expect(colorsFor(twitch, "light")).toBe(twitch.colors.light);
  });

  it("allows only the line heights of the built-in themes", () => {
    const height = (lineHeight: number) => parseTheme({ ...newTheme("Mine", []), layout: { lineHeight } })!.layout.lineHeight;
    expect([height(1.2), height(1.8)]).toEqual([1.2, 1.54]);
  });

  it("puts any font into the style, with a fallback", () => {
    const font = (name: string) => themeStyle(twitch.colors.dark, { ...twitch.layout, font: name }, 13)["--chat-font"];
    expect(font("Comic Sans MS")).toBe('"Comic Sans MS", "Helvetica Neue", sans-serif');
    expect(font("mono")).toContain("ui-monospace");
  });

  it("changes name colors only as far as the theme asks", () => {
    const { nameContrast: _, ...plain } = findTheme("slate", [])!.colors.dark;
    expect(nameColor("#FF4500", plain)).toBe("#ff4500");
    for (const id of MIDDLE) {
      const colors = findTheme(id, [])!.colors.dark;
      for (const name of ["#FF4500", "#0000FF", "#8A2BE2", "#000000"]) {
        expect(contrast(nameColor(name, colors), colors.background)).toBeGreaterThanOrEqual(3.5);
      }
    }
    const light = { ...twitch.colors.light, nameContrast: 7 };
    expect(contrast(nameColor("#FFFF00", light), light.background)).toBeGreaterThanOrEqual(7);
    expect(nameColor("#FF4500", { ...plain, names: "#123456" })).toBe("#123456");
    expect(chatColor("#FF4500", { ...plain, names: "#123456" })).toBe("#ff4500");
  });

  it("keeps the name settings in exports and repairs bad ones", () => {
    const theme = newTheme("Mine", []);
    const read = (names: unknown, nameContrast: unknown) => {
      const { colors } = readTheme(JSON.stringify({ ...theme, colors: { dark: { ...theme.colors.dark, names, nameContrast } } }))!;
      return [colors.dark.names, colors.dark.nameContrast];
    };
    expect(read("#abc", 3.5)).toEqual(["#aabbcc", 3.5]);
    expect(read("red", 99)).toEqual([undefined, 7]);
    expect(read(null, "4")).toEqual([undefined, undefined]);
    expect(read(null, 1)).toEqual([undefined, undefined]);
  });

  it("represents a gradient by its stop that is hardest to read", () => {
    const sunset = findTheme("sunset", [])!.colors.dark;
    expect(sunset.background).toBe("#99493c");
    const colors = withGradient(twitch.colors.dark, "background", { stops: ["#000000", "#444444"], angle: 90 });
    expect([colors.background, colors.muted]).toEqual(["#444444", undefined]);
    expect(themeStyle(colors, twitch.layout, 13)["--background-image"]).toBe("linear-gradient(90deg, #000000, #444444)");
    const solid = withColor(colors, "background", colors.background);
    expect([solid.background, "gradients" in solid]).toEqual(["#444444", false]);
  });

  it("suggests and keeps a gradient for every color", () => {
    for (const mode of MODES) {
      let { colors } = newTheme("Mine", []);
      for (const key of COLOR_KEYS) {
        const gradient = suggestGradient(colors[mode], key);
        expect(new Set(gradient.stops).size).toBe(2);
        colors = { ...colors, [mode]: withGradient(colors[mode], key, gradient) };
      }
      expect(Object.keys(colors[mode].gradients!)).toHaveLength(COLOR_KEYS.length);
      expect(readTheme(JSON.stringify({ ...twitch, colors }))!.colors[mode]).toEqual(colors[mode]);
    }
  });

  it("ignores broken gradients", () => {
    const read = (background: unknown) => readTheme(JSON.stringify({ ...twitch, colors: { dark: { ...twitch.colors.dark, gradients: { background, other: 1 } } } }))!.colors.dark.gradients;
    for (const bad of [null, 5, { stops: ["#000000"] }, { stops: ["#000000", "url(x)"] }]) expect(read(bad)).toBeUndefined();
    expect(read({ stops: ["#000", "#111", "#222", "#333"], angle: 999 })).toEqual({ background: { stops: ["#000000", "#111111", "#222222"], angle: 360 } });
    expect(read({ stops: ["#000", "#111"], angle: "x);" })!.background!.angle).toBe(180);
  });

  it("keeps text readable on what shows through a transparent background", () => {
    {
      for (const mode of MODES) {
        const colors = LIQUID_GLASS.colors[mode];
        for (const key of ["text", "muted", "link"] as const) expect(contrast(colors[key]!, surfaceOf(colors))).toBeGreaterThanOrEqual(4.5);
        expect(contrast(nameColor("#0000FF", colors), surfaceOf(colors))).toBeGreaterThanOrEqual(3.5);
        expect(readTheme(JSON.stringify({ ...twitch, colors: { [mode]: colors } }))!.colors[mode]).toEqual(colors);
      }
    }
    expect(surfaceOf(twitch.colors.dark)).toBe(twitch.colors.dark.background);
    const bad = parseTheme({ ...twitch, colors: { dark: { ...twitch.colors.dark, transparency: "50" } } })!.colors.dark;
    expect(bad.transparency).toBeUndefined();
  });

  it("keeps glass themes apart from the dark and light ones", () => {
    const glass = withGlass({ ...copyTheme(findTheme("slate", [])!, []), modes: ["dark"] }, true);
    expect([glass.modes, glass.colors.dark.transparency, glass.colors.light]).toEqual([["dark", "light"], 100, LIQUID_GLASS.colors.light]);
    expect(glassThemes([glass]).map(({ id }) => id)).toEqual(["liquid-glass", glass.id]);
    for (const mode of MODES) {
      expect(brightnessOf(glass.colors[mode])).toBe(mode);
      expect(themesFor(mode, [glass], glass.id).some((theme) => theme.glass)).toBe(false);
    }
    expect(readTheme(exportTheme(glass))).toEqual(glass);
    const plain = withGlass(glass, false);
    expect([plain.glass, plain.colors.dark.transparency]).toEqual([undefined, undefined]);
  });

  it("replaces chosen themes that no longer fit, and reads glass from when it was a theme", () => {
    const glass = withGlass(copyTheme(twitch, []), true);
    const saved = { ...DEFAULT_SETTINGS, themes: [glass], darkTheme: glass.id, glassTheme: "twitch" };
    expect(parseSettings(JSON.stringify(saved))).toMatchObject({ darkTheme: "twitch", glassTheme: "liquid-glass", glass: false });
    expect(parseSettings('{"darkTheme":"liquid-glass","lightTheme":"kick"}')).toMatchObject({ darkTheme: "twitch", lightTheme: "kick", glass: true });
    const { glass: _, ...old } = glass;
    expect(parseTheme(old)!.glass).toBe(true);
  });

  it("reads colors", () => {
    expect([" #AbC ", "abcdef", "#12345", "red", 5].map(parseColor)).toEqual(["#aabbcc", "#abcdef", null, null, null]);
  });

  it("survives saving in the settings", () => {
    const copy = copyTheme(twitch, []);
    const saved = { ...DEFAULT_SETTINGS, themes: [copy], darkTheme: copy.id };
    expect(parseSettings(JSON.stringify(saved))).toEqual(saved);
  });

  it("offers a theme only for its versions, but never hides the chosen one", () => {
    const names = (chosen: string, modes: ("dark" | "light")[]) =>
      themesFor("light", [{ ...newTheme("Mine", []), id: "custom-1", modes }], chosen).map(({ name }) => name);
    expect(names("twitch", ["dark"])).toEqual(BUILT_IN_THEMES.map(({ name }) => name));
    expect(names("twitch", ["dark", "light"])).toContain("Mine");
    expect(names("custom-1", ["dark"])).toContain("Mine");
  });

  it("makes new themes from basic colors, leaving the rest automatic", () => {
    const theme = newTheme("Mine", []);
    for (const mode of MODES) {
      expect(Object.keys(theme.colors[mode])).toEqual(["background", "text", "accent"]);
      expect(brightnessOf(theme.colors[mode])).toBe(mode);
    }
    expect(newTheme("Mine", [theme]).name).toBe("Mine 2");
  });
});
