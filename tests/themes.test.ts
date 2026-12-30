import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "../src/core/settings";
import {
  brightnessOf, BUILT_IN_THEMES, colorsFor, contrast, copyTheme, exportTheme, findTheme, mergeThemes, MODES, newTheme, parseColor, parseTheme,
  readTheme, resolveColors, themesFor, themeStyle, withColor,
} from "../src/core/themes";

const twitch = findTheme("twitch", [])!;

describe("themes", () => {
  it("has readable built-in themes for both modes", () => {
    for (const { id, colors } of BUILT_IN_THEMES) {
      for (const mode of MODES) {
        expect(brightnessOf(colors[mode])).toBe(mode);
        expect(contrast(colors[mode].background, colors[mode].text)).toBeGreaterThan(7);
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
