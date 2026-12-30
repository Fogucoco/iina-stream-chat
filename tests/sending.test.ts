import { describe, expect, it } from "vitest";
import { completeWord, suggest, wordAt } from "../src/core/completion";
import { kickEmote, twitchEmote, type EmoteMap } from "../src/core/emotes";
import { isUnknownCommand, messageLength, prepareMessage, RateLimiter, twitchLimits, TWITCH_WINDOW_MS, isKickCommand, KICK_WINDOW_MS, kickLimits, prepareKickMessage } from "../src/core/sending";

describe("messages to send", () => {
  it("tidies up spaces", () => {
    expect(prepareMessage("  a \n b  ", "")).toBe("a b");
    expect(prepareMessage(" \n ", "")).toBe("");
  });

  it("makes repeated messages differ", () => {
    expect(prepareMessage("a b c", "a b c")).toBe("a  b c");
    expect(prepareMessage("/me a b", "/me a b")).toBe("/me a  b");
    expect(prepareMessage("a", "a")).toBe("a \u034f");
    expect(prepareMessage("a b", "a  b")).toBe("a b");
  });

  it("lets only /me through as a command", () => {
    for (const text of ["/ban x", ".timeout x", "/mex", "/"]) expect(isUnknownCommand(text)).toBe(true);
    for (const text of ["/me hi", ".me hi", "/me", "...", ".", "/ hi", "hi /ban"]) expect(isUnknownCommand(text)).toBe(false);
  });

  it("counts characters like Twitch", () => {
    expect(messageLength("a😂")).toBe(2);
  });

  it("limits the rate and repeats the warning only after 30 s", () => {
    const limiter = new RateLimiter(TWITCH_WINDOW_MS);
    expect(limiter.check(twitchLimits(false), 0)).toBeNull();
    expect(limiter.check(twitchLimits(false), 1000)).toEqual({ problem: "tooFast", report: true });
    expect(limiter.check(twitchLimits(false), 1050)).toEqual({ problem: "tooFast", report: false });
    expect(limiter.check(twitchLimits(true), 1050)).toBeNull();
    for (let i = 2; i < 19; i++) expect(limiter.check(twitchLimits(false), i * 1200)).toBeNull();
    expect(limiter.check(twitchLimits(false), 23_000)).toEqual({ problem: "tooMany", report: true });
    expect(limiter.check(twitchLimits(true), 23_000)).toBeNull();
    expect(limiter.check(twitchLimits(false), 60_000)).toBeNull();
  });
});

describe("messages to Kick", () => {
  it("adds the ids of Kick's emotes", () => {
    const emotes: EmoteMap = new Map([["KEKW", kickEmote("37226", "KEKW")]]);
    expect(prepareKickMessage("  hi KEKW \n KEKWait KEKW", emotes)).toBe("hi [emote:37226:KEKW] KEKWait [emote:37226:KEKW]");
    expect(prepareKickMessage(" \n ", emotes)).toBe("");
  });

  it("does not send commands as text", () => {
    expect(isKickCommand("/ban x")).toBe(true);
    for (const text of [".hello", "/", "/ hi", "// hi", "hi /ban"]) expect(isKickCommand(text)).toBe(false);
  });

  it("limits the rate", () => {
    const limiter = new RateLimiter(KICK_WINDOW_MS);
    for (let i = 0; i < 5; i++) expect(limiter.check(kickLimits(false, false), i * 200)).toBeNull();
    expect(limiter.check(kickLimits(false, false), 1000)?.problem).toBe("tooMany");
    expect(limiter.check(kickLimits(true, false), 1000)).toBeNull();
    expect(limiter.check(kickLimits(false, true), 1400)?.problem).toBe("tooFast");
    expect(limiter.check(kickLimits(false, false), 7000)).toBeNull();
  });
});

describe("completion", () => {
  const emotes: EmoteMap = new Map(["LUL", "LuL", "lulWut", "Kappa", ":tf:", "OMEGALUL"].map((name) => [name, twitchEmote(name, name)]));
  const users = [{ login: "lulu", name: "Lulu" }, { login: "bob", name: "Bob" }];

  it("completes emotes first, then names", () => {
    expect(completeWord("lul", false, emotes, users)).toEqual(["LuL ", "LUL ", "lulWut ", "Lulu "]);
    expect(completeWord("bo", true, emotes, users)).toEqual(["Bob, "]);
    expect(completeWord("@BO", false, emotes, users)).toEqual(["@Bob "]);
    expect(completeWord("k", true, emotes, users)).toEqual([]);
  });

  it("suggests emotes that contain the text, an exact name first", () => {
    expect(suggest(":lul", false, emotes, users).map(({ label }) => label)).toEqual(["LUL", "LuL", "lulWut", "OMEGALUL"]);
    expect(suggest(":omegalul", false, emotes, users)[0]!.insert).toBe("OMEGALUL ");
    expect(suggest(":", false, emotes, users)).toEqual([]);
    expect(suggest("@", true, emotes, users).map(({ insert }) => insert)).toEqual(["@Lulu, ", "@Bob, "]);
  });

  it("finds the word at the cursor", () => {
    expect(wordAt("hi :lu there", 6)).toEqual({ start: 3, query: ":lu", first: false });
    expect(wordAt("@bo", 3)).toEqual({ start: 0, query: "@bo", first: true });
  });
});
