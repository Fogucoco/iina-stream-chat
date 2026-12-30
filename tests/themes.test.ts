import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "../src/core/settings";
import {
  BUILT_IN_THEMES, contrast, copyTheme, exportTheme, findTheme, modeOf, newTheme, parseColor, parseTheme, readTheme, resolveColors,
  themesFor, withColor,
} from "../src/core/themes";

const twitch = findTheme("twitch-dark", [])!;

describe("themes", () => {
  it("knows which built-in themes are dark, and their text is readable", () => {
    for (const theme of BUILT_IN_THEMES) {
      expect(theme.id).toBe(`${theme.id.split("-")[0]}-${modeOf(theme)}`);
      expect(contrast(theme.colors.background, theme.colors.text)).toBeGreaterThan(7);
    }
  });

  it("takes the other colors from the main ones once those change", () => {
    const colors = withColor(copyTheme(twitch, []).colors, "background", "#003366");
    expect(colors).toEqual({ background: "#003366", text: "#efeff1", accent: "#9147ff" });
    const resolved = resolveColors(colors);
    expect(contrast(resolved.link, "#003366")).toBeGreaterThanOrEqual(4.5);
    expect(resolved.control).not.toBe("#2f2f35");
  });

  it("keeps the other colors that the user chose, until set to automatic", () => {
    const own = withColor(twitch.colors, "link", "#ff0000");
    expect(withColor(own, "background", "#003366").link).toBe("#ff0000");
    expect(withColor(own, "link", undefined).link).toBeUndefined();
  });

  it("exports and imports a theme under a free name and a new id", () => {
    const copy = copyTheme(twitch, []);
    expect(copy.name).toBe("Twitch 2");
    const imported = copyTheme(readTheme(exportTheme(copy))!, [copy]);
    expect(imported).toEqual({ ...copy, id: imported.id, name: "Twitch 3" });
    expect(imported.id).not.toBe(copy.id);
  });

  it("rejects what is not a theme and repairs bad values", () => {
    for (const text of ["", "oops", "null", "[]", '{"colors":{"background":"red"}}']) expect(readTheme(text)).toBeNull();
    const colors = { background: "#000", text: "FFFFFF", accent: "#123456", link: "url(https://example.com)" };
    const theme = parseTheme({ name: 5, colors, layout: { font: "constructor", spacing: 999, lineHeight: "2", hover: false } })!;
    expect(theme.colors).toEqual({ background: "#000000", text: "#ffffff", accent: "#123456" });
    expect(theme.layout).toMatchObject({ font: "inter", spacing: 20, lineHeight: 1.54, hover: false });
  });

  it("reads colors", () => {
    expect([" #AbC ", "abcdef", "#12345", "red", 5].map(parseColor)).toEqual(["#aabbcc", "#abcdef", null, null, null]);
  });

  it("survives saving in the settings", () => {
    const copy = copyTheme(twitch, []);
    const saved = { ...DEFAULT_SETTINGS, themes: [copy], darkTheme: copy.id };
    expect(parseSettings(JSON.stringify(saved))).toEqual(saved);
  });

  it("offers a theme only for its modes, but never hides the chosen one", () => {
    const names = (chosen: string, modes: ("dark" | "light")[]) =>
      themesFor("light", [{ ...newTheme("Mine", "dark", []), id: "custom-1", modes }], chosen).map(({ name }) => name);
    expect(names("twitch-light", ["dark"])).toEqual(["Twitch", "Kick", "Chatterino"]);
    expect(names("twitch-light", ["dark", "light"])).toContain("Mine");
    expect(names("custom-1", [])).toContain("Mine");
  });

  it("makes new themes from basic colors, leaving the rest automatic", () => {
    const theme = newTheme("Mine", "light", []);
    expect(Object.keys(theme.colors)).toEqual(["background", "text", "accent"]);
    expect([modeOf(theme), theme.modes, newTheme("Mine", "dark", [theme]).name]).toEqual(["light", ["light"], "Mine 2"]);
  });
});
