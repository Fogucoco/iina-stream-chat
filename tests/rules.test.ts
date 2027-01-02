import { describe, expect, it } from "vitest";
import { randomColor, readableColor } from "../src/core/color";
import { compileRule, makeHighlighter } from "../src/core/highlights";
import { formatDuration, formatTime, languageOf, translator } from "../src/core/i18n";
import { makeIgnoreRules } from "../src/core/ignores";
import { DEFAULT_SETTINGS, exportSettings, motionOf, parseSettings, readSettings, RESET_GROUPS, resetSettings, type EventHighlight, type Settings } from "../src/core/settings";
import { newTheme } from "../src/core/themes";

const rule = { regex: false, caseSensitive: false };

describe("highlights", () => {
  const check = (settings: Partial<Settings>, input: Partial<Parameters<ReturnType<typeof makeHighlighter>>[0]>) =>
    makeHighlighter({ ...DEFAULT_SETTINGS, ...settings })({ text: "", login: "", badges: [], events: new Set<EventHighlight>(), ...input });
  const phrases = (pattern: string, extra = {}) => ({ highlightPhrases: [{ ...rule, pattern, color: "#112233", ...extra }] });

  it("matches whole words, ignoring case", () => {
    expect(check(phrases("cat"), { text: "a CAT!" })).toBe("#1122337f");
    expect(check(phrases("cat"), { text: "concatenate" })).toBeUndefined();
    expect(check(phrases("cat", { caseSensitive: true }), { text: "a CAT" })).toBeUndefined();
  });

  it("matches whole words in Russian", () => {
    expect(check(phrases("кот"), { text: "вот Кот, смотри" })).toBeDefined();
    expect(check(phrases("кот"), { text: "котик" })).toBeUndefined();
  });

  it("supports regular expressions and survives broken ones", () => {
    expect(check(phrases("c[ao]t", { regex: true }), { text: "concoct cot" })).toBeDefined();
    expect(check(phrases("c[", { regex: true }), { text: "c[" })).toBeUndefined();
    expect(compileRule({ ...rule, regex: true, pattern: "a\\-b" }, false)).not.toBeNull();
  });

  it("matches users and badges", () => {
    expect(check({ highlightUsers: [{ name: "Alice", color: "#112233" }] }, { login: "alice" })).toBeDefined();
    const badge = (badge: string) => ({ highlightBadges: [{ badge, color: "#112233" }] });
    const badges = [{ key: "predictions", value: "blue-2" }];
    expect(check(badge("predictions/blue-1,predictions/blue-2"), { badges })).toBeDefined();
    expect(check(badge("vip"), { badges })).toBeUndefined();
  });

  it("lets events win over words, unless they are off", () => {
    const events = new Set<EventHighlight>(["firstMessage"]);
    expect(check(phrases("hi"), { text: "hi", events })).toContain("72, 127, 63");
    const eventHighlights = { ...DEFAULT_SETTINGS.eventHighlights, firstMessage: false };
    expect(check({ ...phrases("hi"), eventHighlights }, { text: "hi", events })).toBe("#1122337f");
  });
});

describe("ignored words", () => {
  const ignore = (pattern: string, replacement = "***", extra = {}) =>
    makeIgnoreRules([{ ...rule, block: false, pattern, replacement, ...extra }]);

  it("matches parts of words", () => {
    expect(ignore("bad").replace("Badly BAD", []).text).toBe("***ly ***");
    expect(ignore("bad", "", { block: true }).isBlocked("so baddd")).toBe(true);
    expect(ignore("bad").isBlocked("bad")).toBe(false);
  });

  it("fills in groups from a regular expression", () => {
    expect(ignore("(\\w+)@(\\w+)", "\\2 at \\1", { regex: true }).replace("a@b", []).text).toBe("b at a");
  });

  it("stops runaway replacements", () => {
    expect(ignore("a").replace("a".repeat(200), []).text).toContain("Too many replacements");
    expect(ignore("x*", "", { regex: true }).replace("abc", []).text).toBe("abc");
  });

  it("drops an emote whose text was replaced and moves the later ones", () => {
    const specials = [
      { kind: "emote" as const, start: 0, length: 5, id: "1", name: "Kappa" },
      { kind: "emote" as const, start: 6, length: 5, id: "2", name: "Keepo" },
    ];
    expect(ignore("Kappa").replace("Kappa Keepo", specials)).toEqual({ text: "*** Keepo", specials: [{ ...specials[1], start: 4 }] });
  });
});

describe("settings", () => {
  it("gives defaults for missing or broken data", () => {
    expect(parseSettings("{}")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("oops")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("null")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"chatFontSize":"big","theme":"pink","delaySeconds":-5,"messageLimit":99999}'))
      .toMatchObject({ chatFontSize: 13, theme: "iina", delaySeconds: 0, messageLimit: 1000 });
  });

  it("moves the old \"system\" theme to IINA's, which is what it did", () => {
    expect(parseSettings('{"theme":"system"}').theme).toBe("iina");
    expect(parseSettings('{"theme":"macos"}').theme).toBe("macos");
  });

  it("turns the old Chatterino style into its themes and drops unknown ones", () => {
    expect(parseSettings('{"look":"chatterino"}')).toMatchObject({ darkTheme: "chatterino", lightTheme: "chatterino" });
    expect(parseSettings('{"look":"twitch"}')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"darkTheme":"kick-dark","lightTheme":"twitch-light"}')).toMatchObject({ darkTheme: "kick", lightTheme: "twitch" });
    expect(parseSettings('{"darkTheme":"custom-gone","themes":[{"name":"broken"}, null]}')).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps the size that the text had when themes still scaled it", () => {
    expect(parseSettings('{"fontSize":16}').chatFontSize).toBe(13);
    expect(parseSettings('{"fontSize":16,"look":"chatterino"}').chatFontSize).toBe(16);
    expect(parseSettings('{"fontSize":16,"chatFontSize":20}').chatFontSize).toBe(20);
  });

  it("keeps saved values", () => {
    const saved = { ...DEFAULT_SETTINGS, chatFontSize: 20, ignorePhrases: [{ ...rule, pattern: "x", block: true, replacement: "" }] };
    expect(parseSettings(JSON.stringify(saved))).toEqual(saved);
  });
});

describe("motion", () => {
  it("follows the main switch", () => {
    const all: Settings = { ...DEFAULT_SETTINGS, menuEmotes: "all" };
    expect(motionOf(all)).toEqual({ interface: true, emotes: true, menu: "all" });
    expect(motionOf({ ...all, animations: false })).toEqual({ interface: false, emotes: false, menu: "never" });
    expect(motionOf({ ...all, animateInterface: false })).toEqual({ interface: false, emotes: true, menu: "all" });
  });

  it("keeps earlier settings and refuses unknown modes", () => {
    expect(motionOf(parseSettings('{"animateEmotes":false}'))).toEqual({ interface: true, emotes: false, menu: "hover" });
    expect(parseSettings('{"menuEmotes":"often"}').menuEmotes).toBe("hover");
  });
});

describe("reset", () => {
  const theme = { ...newTheme("Mine", []), id: "custom-1" };
  const mine: Settings = { ...DEFAULT_SETTINGS, chatFontSize: 20, autoOpen: true, themes: [theme], darkTheme: theme.id };

  it("covers every setting once", () => {
    expect([...Object.values(RESET_GROUPS).flat(), "edgeHintSeen"].sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });

  it("changes only the chosen parts", () => {
    expect(resetSettings(mine, [])).toEqual(mine);
    expect(resetSettings(mine, ["appearance"])).toEqual({ ...DEFAULT_SETTINGS, autoOpen: true, themes: [theme] });
    expect(resetSettings(mine, ["myThemes"])).toEqual({ ...mine, themes: [], darkTheme: DEFAULT_SETTINGS.darkTheme });
  });
});

describe("settings as text", () => {
  const theme = { ...newTheme("Mine", []), id: "custom-1" };
  const mine: Settings = { ...DEFAULT_SETTINGS, chatFontSize: 20, themes: [theme], darkTheme: theme.id, edgeHintSeen: true };

  it("brings settings and themes to another Mac, without duplicates the second time", () => {
    const text = exportSettings(mine, true, null);
    expect(text).not.toContain("edgeHintSeen");
    const once = readSettings(text)!.apply(DEFAULT_SETTINGS, true);
    expect(once).toEqual({ ...mine, edgeHintSeen: false });
    expect(readSettings(text)!.apply(once, true)).toEqual(once);
  });

  it("keeps the advice about Streamlink on for earlier settings, and carries the choice along", () => {
    expect(parseSettings("{}").recommendStreamlink).toBe(true);
    const off = { ...mine, recommendStreamlink: false };
    expect(readSettings(exportSettings(off, true, null))!.apply(DEFAULT_SETTINGS, true).recommendStreamlink).toBe(false);
    expect(resetSettings(off, ["behavior"]).recommendStreamlink).toBe(true);
  });

  it("can leave themes out on either side, keeping the themes in use", () => {
    const current = { ...DEFAULT_SETTINGS, darkTheme: "kick" };
    expect(readSettings(exportSettings(mine, false, null))!.themes).toEqual([]);
    for (const [text, withThemes] of [[exportSettings(mine, false, null), true], [exportSettings(mine, true, null), false]] as const) {
      expect(readSettings(text)!.apply(current, withThemes)).toEqual({ ...current, chatFontSize: 20 });
    }
  });

  it("brings statistics only if they were exported", () => {
    const amounts = (count: number) => ({ totals: { "twitch/a": count }, days: { "2026-01-01": { "twitch/a": count } } });
    const stats = { watched: amounts(9), sent: amounts(2) };
    const text = exportSettings(mine, true, stats);
    expect(readSettings(text)!.stats).toEqual(stats);
    const applied = readSettings(text)!.apply(DEFAULT_SETTINGS, true);
    for (const key of ["watchTime", "sentMessages"]) expect(applied).not.toHaveProperty(key);
    expect(readSettings(exportSettings(mine, true, null))!.stats).toBeNull();
    // Exported before messages were counted.
    const { sentMessages: _, ...old } = JSON.parse(text);
    expect(readSettings(JSON.stringify(old))!.stats).toEqual({ watched: amounts(9), sent: { totals: {}, days: {} } });
  });

  it("rejects other text", () => {
    for (const text of ["", "oops", "null", "[]", "5", JSON.stringify(theme)]) expect(readSettings(text)).toBeNull();
  });
});

describe("colors", () => {
  it("gives each user without a color the same one every time", () => {
    expect(randomColor("0")).toBe("#ff0000");
    expect(randomColor("16")).toBe("#0000ff");
  });

  it("makes dark names readable on dark and light names on light", () => {
    expect(readableColor("#000000", "dark")).toBe("#808080");
    expect(readableColor("#ffffff", "light")).toBe("#808080");
    expect(readableColor("#ff7f50", "dark")).toBe("#ff7f50");
    expect(readableColor("#0000ff", "dark")).not.toBe("#0000ff");
  });
});

describe("texts", () => {
  it("formats durations and times", () => {
    expect(formatDuration(90061, translator("en"))).toBe("1d 1h 1m 1s");
    expect(formatDuration(600, translator("ru"))).toBe("10м");
    const time = new Date(2026, 0, 1, 14, 5, 9).getTime();
    expect(formatTime(time, "h:mm")).toBe("14:05");
    expect(formatTime(time, "hh:mm:ss a")).toBe("02:05:09 pm");
  });

  it("follows the language", () => {
    expect(languageOf("ru-RU")).toBe("ru");
    expect(languageOf("de")).toBe("en");
    expect(translator("ru")("banned", "X$&")).toBe("X$& получает бан навсегда.");
  });
});
