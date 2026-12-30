import { describe, expect, it } from "vitest";
import { BadgeStore, parseBadgeTag } from "../src/core/badges";
import {
  EmoteStore, parseBttvChannel, parseBttvEmote, parseFfzGlobal, parseSeventvEmote, parseSeventvSet, twitchEmote, type Emote,
} from "../src/core/emotes";
import { applyBttvEvent, SeventvEvents, type LiveEvents } from "../src/core/liveEmotes";
import { PaintStore, parsePaint } from "../src/core/paints";
import { buildWords, parseSpecials } from "../src/core/words";
import samples from "./fixtures/emotes.json";

const { seventvPlain, seventvAliased, seventvZeroWidth } = samples;
const fake = (name: string, zeroWidth = false) => ({ name, id: name, zeroWidth }) as Emote;
const words = (text: string, emotes: Emote[] = []) =>
  buildWords(text, [], {
    findEmote: (name) => emotes.find((emote) => emote.name === name),
    nativeEmote: twitchEmote,
    userColor: () => undefined,
    gigantify: false,
  });

describe("7TV emotes", () => {
  it("reads images, preferring the 4x size over 3x", () => {
    const emote = parseSeventvEmote(seventvPlain, "Global")!;
    expect(emote.srcset.map((image) => image.density)).toEqual([1, 2, 4]);
    expect(emote.srcset[2]!.url).toMatch(/^https:\/\/cdn\.7tv\.app\/emote\/\w+\/4x\.webp$/);
    expect(parseSeventvEmote(seventvZeroWidth, "Global")!.still![0]!.url).toContain("1x_static.webp");
    expect(emote.zeroWidth).toBe(false);
  });

  it("uses the channel's name for a renamed emote", () => {
    expect(parseSeventvEmote(seventvAliased, "Channel")).toMatchObject({ name: "Copege", baseName: "COPEGE" });
  });

  it("knows zero-width emotes", () => {
    expect(parseSeventvEmote(seventvZeroWidth, "Global")!.zeroWidth).toBe(true);
  });

  it("skips unlisted emotes and those not allowed on Twitch", () => {
    const change = (data: object) => ({ ...seventvPlain, data: { ...seventvPlain.data, ...data } });
    expect(parseSeventvEmote(change({ listed: false }), "Channel")).toBeNull();
    expect(parseSeventvEmote(change({ flags: 1 << 24 }), "Channel")).toBeNull();
    expect(parseSeventvEmote(change({ state: ["LISTED"] }), "Personal")).toBeNull();
  });
});

describe("BetterTTV and FrankerFaceZ emotes", () => {
  it("reads both", () => {
    expect(parseBttvEmote(samples.bttv[0], "Global")).toMatchObject({ name: ":tf:", animated: false });
    const map = parseFfzGlobal({ default_sets: [3], sets: { 3: { emoticons: [samples.ffz] }, 4: { emoticons: [{ ...samples.ffz, name: "Other" }] } } });
    expect([...map.keys()]).toEqual(["ZrehplaR"]);
    expect(map.get("ZrehplaR")).toMatchObject({ width: 33, height: 30 });
  });

  it("survives missing data", () => {
    expect(parseBttvChannel(null, "c").size).toBe(0);
    expect(parseSeventvSet(null, "Channel").size).toBe(0);
  });
});

describe("EmoteStore", () => {
  it("looks up in Chatterino's order", () => {
    const store = new EmoteStore();
    const put = (map: Map<string, Emote>, id: string) => map.set("x", { ...fake("x"), id });
    const found = () => store.find("x", "1")?.id;
    put(store.global.seventv, "7tv global");
    expect(found()).toBe("7tv global");
    put(store.channel.seventv, "7tv channel");
    put(store.global.ffz, "ffz global");
    expect(found()).toBe("7tv channel");
    put(store.channel.ffz, "ffz channel");
    expect(found()).toBe("ffz channel");
    store.personalSets.set("s", new Map([["x", { ...fake("x"), id: "personal" }]]));
    store.personalUsers.set("1", ["s"]);
    expect(found()).toBe("personal");
    expect(store.find("x", "2")?.id).toBe("ffz channel");
  });
});

describe("words", () => {
  it("stacks zero-width emotes on the emote before them", () => {
    expect(words("Cat Hat Hat", [fake("Cat"), fake("Hat", true)])).toMatchObject([
      { type: "emote", emotes: [{ name: "Cat" }, { name: "Hat" }, { name: "Hat" }] },
    ]);
    expect(words("hi Hat", [fake("Hat", true)])).toHaveLength(2);
  });

  it("finds links and gives back brackets and punctuation", () => {
    expect(words("see (example.com/a_(b)), ok")).toMatchObject([
      { type: "text", text: "see (" },
      { type: "link", text: "example.com/a_(b)", url: "https://example.com/a_(b)", glued: true },
      { type: "text", text: "), ok", glued: true },
    ]);
  });

  it("does not take ordinary text for links", () => {
    for (const text of ["hello.there", "1.5", "...", "a..com", "javascript:alert(1)", "me@example.com"]) {
      expect(words(text).map((word) => word.type), text).toEqual(["text"]);
    }
  });

  it("only opens web links", () => {
    expect(words("http://1.2.3.4:80/x")).toMatchObject([{ type: "link", url: "http://1.2.3.4:80/x" }]);
    for (const word of words("file://a.com javascript://a.com data:text.com")) {
      if (word.type === "link") expect(word.url).toMatch(/^https?:\/\//);
    }
  });

  it("counts emote positions in code points and ignores bad ones", () => {
    const tags = new Map([["emotes", "25:2-6,90-95,5-1/broken/7:x-y"]]);
    expect(parseSpecials(tags, "😂 Kappa", 0)).toEqual([{ kind: "emote", start: 3, length: 5, id: "25", name: "Kappa" }]);
  });

  it("separates emoji from the text around them", () => {
    expect(words("hi😂👨‍👩‍👧there 5")).toMatchObject([
      { type: "text", text: "hi" },
      { type: "emoji", text: "😂", glued: true },
      { type: "emoji", text: "👨‍👩‍👧", glued: true },
      { type: "text", text: "there 5", glued: true },
    ]);
  });
});

describe("live emote updates", () => {
  function setUp() {
    const emotes = new EmoteStore();
    const badges = new BadgeStore();
    const paints = new PaintStore();
    const log: unknown[][] = [];
    const events: LiveEvents = {
      emote: (...args) => log.push(args),
      renamed: (...args) => log.push(["renamed", ...args]),
      setSwitched: (...args) => log.push(["set", ...args]),
      usersChanged: (ids) => log.push(["users", ...ids]),
    };
    const live = new SeventvEvents(
      { roomId: "1", platform: "TWITCH", userId: "u", setId: "set", connectionIndex: 1 },
      emotes, badges, paints, events,
    );
    return { emotes, badges, paints, log, events, live };
  }
  const user = { connections: [{ platform: "TWITCH", id: "7", username: "Alice" }, { platform: "KICK", id: "8", username: "alice" }] };

  it("adds, renames and removes channel emotes", () => {
    const { emotes, live, log } = setUp();
    const actor = { display_name: "Mod" };
    const { name, id } = seventvPlain;
    live.dispatch("emote_set.update", { id: "set", actor, pushed: [{ key: "emotes", value: seventvPlain }] });
    live.dispatch("emote_set.update", {
      id: "set", actor, updated: [{ key: "emotes", old_value: { id, name }, value: { id, name: "New" } }],
    });
    expect(emotes.channel.seventv.get("New")).toMatchObject({ baseName: name });
    live.dispatch("emote_set.update", { id: "set", actor, pulled: [{ key: "emotes", old_value: { id, name: "New" } }] });
    live.dispatch("emote_set.update", { id: "unrelated", actor, pushed: [{ key: "emotes", value: seventvPlain }] });
    expect(emotes.channel.seventv.size).toBe(0);
    expect(log).toEqual([
      ["added", "7TV", "Mod", name], ["renamed", "7TV", "Mod", name, "New"], ["removed", "7TV", "Mod", "New"],
    ]);
  });

  it("gives personal emotes to their owner, whatever comes first", () => {
    const { emotes, live, log } = setUp();
    live.dispatch("entitlement.create", { object: { kind: "EMOTE_SET", ref_id: "p", user } });
    live.dispatch("emote_set.create", { object: { id: "p", flags: 4 } });
    live.dispatch("emote_set.update", {
      id: "p", pushed: [{ key: "emotes", value: { ...seventvPlain, data: { ...seventvPlain.data, state: ["PERSONAL", "LISTED"] } } }],
    });
    expect(emotes.find(seventvPlain.name, "7")).toBeDefined();
    expect(emotes.find(seventvPlain.name, "9")).toBeUndefined();
    expect(log).toEqual([["users", "7"], ["users", "7"]]);
  });

  it("assigns and removes badges and paints", () => {
    const { badges, paints, live } = setUp();
    live.dispatch("cosmetic.create", { object: { kind: "BADGE", data: { id: "b", tooltip: "Sub", host: seventvPlain.data.host } } });
    live.dispatch("cosmetic.create", {
      object: { kind: "PAINT", data: { id: "p", function: "LINEAR_GRADIENT", angle: 90, stops: [{ at: 0, color: -1 }, { at: 1, color: 255 }] } },
    });
    live.dispatch("entitlement.create", { object: { kind: "BADGE", ref_id: "b", user } });
    live.dispatch("entitlement.create", { object: { kind: "PAINT", ref_id: "p", user } });
    expect(badges.thirdParty("7").map((badge) => badge.title)).toEqual(["Sub"]);
    expect(paints.find("alice")!.image).toBe("linear-gradient(90deg, rgba(255, 255, 255, 1) 0%, rgba(0, 0, 0, 1) 100%)");
    live.dispatch("entitlement.delete", { object: { kind: "PAINT", ref_id: "p", user } });
    expect(paints.find("alice")).toBeUndefined();
  });

  it("notices a switch to another emote set on this channel's account only", () => {
    const { live, log } = setUp();
    const change = (index: number) => ({
      actor: { display_name: "Owner" },
      updated: [{ key: "connections", index, value: [{ key: "emote_set", value: { id: "next" } }] }],
    });
    live.dispatch("user.update", change(0));
    live.dispatch("user.update", change(1));
    expect(log).toEqual([["set", "next", "Owner"]]);
  });

  it("applies BetterTTV changes", () => {
    const { events, log } = setUp();
    const map = new Map();
    const channel = "twitch:1";
    applyBttvEvent({ name: "emote_create", data: { channel, emote: { id: "e", code: "A" } } }, "1", map, events);
    applyBttvEvent({ name: "emote_update", data: { channel, emote: { id: "e", code: "B" } } }, "1", map, events);
    applyBttvEvent({ name: "emote_delete", data: { channel: "twitch:2", emoteId: "e" } }, "1", map, events);
    expect([...map.keys()]).toEqual(["B"]);
    applyBttvEvent({ name: "emote_delete", data: { channel, emoteId: "e" } }, "1", map, events);
    expect(map.size).toBe(0);
    expect(log).toHaveLength(3);
  });

  it("does not let a paint inject CSS", () => {
    expect(parsePaint({ function: "URL", image_url: 'https://a/x"), url("https://evil' })).toBeNull();
    expect(parsePaint({ function: "URL", image_url: "https://cdn.7tv.app/p.webp" })!.image).toBe('url("https://cdn.7tv.app/p.webp")');
  });
});

describe("badges", () => {
  it("shows the generic star for subscribers, with their months", () => {
    const badges = new BadgeStore().twitch(parseBadgeTag("subscriber/3012,moderator/1,unknown/1"), parseBadgeTag("subscriber/14"));
    expect(badges.map((badge) => badge.title)).toEqual([expect.stringContaining("(Tier 3, 14 months)"), "Moderator"]);
  });

  it("uses FrankerFaceZ's custom moderator badge and user badges", () => {
    const store = new BadgeStore();
    const urls = { 1: "https://cdn.frankerfacez.com/1" };
    store.loadFfzRoom({ mod_urls: urls, user_badge_ids: { 3: [9] } });
    store.loadFfz({ badges: [{ id: 3, title: "Supporter", urls, color: "#755000" }], users: { 3: [7] } });
    expect(store.twitch(parseBadgeTag("moderator/1"), [])[0]!.color).toBe("#34ae0a");
    expect(store.thirdParty("7")).toHaveLength(1);
    expect(store.thirdParty("9")).toHaveLength(1);
    expect(store.thirdParty("8")).toHaveLength(0);
  });
});
