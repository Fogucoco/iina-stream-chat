import { describe, expect, it } from "vitest";
import { BadgeStore } from "../src/core/badges";
import { EmoteStore, parseSeventvEmote } from "../src/core/emotes";
import { translator } from "../src/core/i18n";
import { parseIrc } from "../src/core/irc";
import { MessageStore, type Message } from "../src/core/messages";
import { DEFAULT_SETTINGS, type Settings } from "../src/core/settings";
import { TwitchChat } from "../src/core/twitch";
import emoteSamples from "./fixtures/emotes.json";
import samples from "./fixtures/twitch.json";

type Sample = { line: string; text: string[]; highlight: (string | null)[]; before?: string[] };
const all = samples as unknown as Record<string, Sample>;

function setUp(settings: Partial<Settings> = {}) {
  const store = new MessageStore(1000);
  const emotes = new EmoteStore();
  const badges = new BadgeStore();
  const chat = new TwitchChat(emotes, badges, translator("en"), { ...DEFAULT_SETTINGS, ...settings });
  const say = (line: string) => chat.handle(parseIrc(line)!, store);
  return { store, emotes, badges, chat, say };
}

function run(name: string, settings?: Partial<Settings>): Message[] {
  const { store, say } = setUp(settings);
  const { before = [], line } = all[name]!;
  before.forEach(say);
  const known = store.messages.length;
  say(line);
  return store.messages.slice(known);
}

const wordTypes = (message: Message) => message.words.map((word) => word.type);
const chatLine = (login: string, text: string, tags = "") =>
  `@id=${login}-${text.replace(/\W+/g, "-")};user-id=1${tags} :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #c :${text}`;

/** "#64c466ff" (Qt's #AARRGGBB) to "196,102,255". */
const rgbOfQt = (color: string) => [3, 5, 7].map((i) => parseInt(color.slice(i, i + 2), 16)).join();
const rgbOfCss = (color: string) => color.match(/\d+/g)!.slice(0, 3).join();

describe("Chatterino's own samples", () => {
  for (const [name, sample] of Object.entries(all)) {
    it(`${name}: same text and highlight`, () => {
      const messages = run(name);
      const texts = messages.map((message) => message.text.replace(/\bKOOBY_/, "kooby_"));
      expect(texts).toEqual(sample.text.map((text) => text.trim()));
      expect(messages.map((m) => (m.highlight ? rgbOfCss(m.highlight) : null)))
        .toEqual(sample.highlight.map((color) => (color ? rgbOfQt(color) : null)));
    });
  }
});

describe("chat messages", () => {
  it("shows native emotes by position, also after an emoji", () => {
    const [message] = run("emote-emoji");
    expect(wordTypes(message!)).toEqual(["emote", "emoji", "emote"]);
  });

  it("reads /me messages", () => {
    const [message] = run("action");
    expect(message!.action).toBe(true);
    expect(wordTypes(message!)).toEqual(["emote"]);
  });

  it("shows GIFs", () => {
    expect(run("gifs1")[0]!.words).toMatchObject([{ type: "gif", id: "joSNxeswxuc74Juo8X" }]);
  });

  it("puts the answered message above a reply and removes the leading mention", () => {
    const [message] = run("reply-single");
    expect(message!.reply).toMatchObject({ id: "d95d04a6-5c6a-476a-8dbd-7c6d3b3c277f", name: "nerixyz", text: "a Kappa BTTVEmote 😂 b" });
    expect(wordTypes(message!)).toEqual(["text", "emote", "text", "emoji", "text"]);
  });

  it("falls back to the reply tags when the answered message is unknown", () => {
    const { store, say } = setUp();
    say(all["reply-single"]!.line);
    expect(store.messages[0]!.reply).toMatchObject({ id: "d95d04a6-5c6a-476a-8dbd-7c6d3b3c277f", name: "nerixyz", text: "a Kappa BTTVEmote 😂 b" });
  });

  it("enlarges only the last emote of a gigantified message", () => {
    const emotes = run("gigantified-emote")[0]!.words.filter((word) => word.type === "emote");
    expect(emotes.map((word) => Boolean(word.big))).toEqual([false, true]);
  });

  it("shows a localized name next to the login", () => {
    const { store, say } = setUp();
    say("@display-name=테스트;user-id=5 :tester!tester@tester PRIVMSG #c :hi");
    expect(store.messages[0]).toMatchObject({ displayName: "tester", localizedName: "테스트" });
  });

  it("marks messages that the history service reports as deleted", () => {
    expect(run("rm-deleted")[0]!.disabled).toBe(true);
  });

  it("shows moderator badges from the other channel of a shared chat", () => {
    const [message] = run("shared-chat-moderator-external-channel");
    expect(message!.badges.map((badge) => badge.title)).toContain("Moderator");
    expect(message!.badges[0]!.title).toBe("Shared message");
  });

  it("colors mentions of people who have written", () => {
    const { store, say } = setUp();
    say(chatLine("alice", "hi", ";color=#112233"));
    say(chatLine("bob", "@Alice, hello"));
    expect(store.messages[1]!.words[0]).toMatchObject({ type: "mention", text: "@Alice", color: "#112233" });
    expect(store.messages[1]!.words[1]).toMatchObject({ type: "text", text: ", hello", glued: true });
  });

  it("puts the subscription notice above the subscriber's message", () => {
    const [message] = run("sub-message");
    expect(message!.header.length).toBeGreaterThan(0);
    expect(message!.kind).toBe("chat");
  });

  it("adds emotes to older messages once they load", () => {
    const { store, emotes, chat, say } = setUp();
    const name = emoteSamples.seventvPlain.name;
    say(chatLine("alice", `look ${name}`));
    expect(wordTypes(store.messages[0]!)).toEqual(["text"]);
    emotes.channel.seventv.set(name, parseSeventvEmote(emoteSamples.seventvPlain, "Channel")!);
    chat.rebuildWords(store.messages[0]!);
    expect(wordTypes(store.messages[0]!)).toEqual(["text", "emote"]);
  });
});

describe("deleted messages", () => {
  const timeout = "@ban-duration=600;tmi-sent-ts=1000 :tmi.twitch.tv CLEARCHAT #c alice";
  const at = (line: string, time: number) => line.replace("@id=", `@tmi-sent-ts=${time};id=`);

  it("dims the messages of a timed out user and merges repeated timeouts", () => {
    const { store, say } = setUp();
    say(at(chatLine("alice", "bad"), 500));
    say(at(chatLine("bob", "good"), 600));
    say(timeout);
    say(timeout);
    expect(store.messages.map((m) => m.disabled)).toEqual([true, false, false]);
    expect(store.messages[2]!.text).toBe("alice has been timed out for 10m. (2 times)");
  });

  it("starts a new line if the user wrote between two timeouts", () => {
    const { store, say } = setUp();
    say(timeout);
    say(at(chatLine("alice", "again"), 1500));
    say(timeout.replace("1000", "2000"));
    expect(store.messages.filter((m) => m.moderation)).toHaveLength(2);
  });

  it("reports a ban", () => {
    const { store, say } = setUp();
    say(":tmi.twitch.tv CLEARCHAT #c alice");
    expect(store.messages[0]!.text).toBe("alice has been permanently banned.");
  });

  it("dims everything when the chat is cleared", () => {
    const { store, say } = setUp();
    say(chatLine("alice", "one"));
    say(":tmi.twitch.tv CLEARCHAT #c");
    expect(store.messages[0]!.disabled).toBe(true);
  });

  it("can hide deleted messages and moderation notices", () => {
    const { store, say, chat } = setUp({ hideDeleted: true, hideModerationNotices: true });
    say(at(chatLine("alice", "bad"), 500));
    say(timeout);
    expect(store.messages.map((m) => chat.isHidden(m))).toEqual([true, true]);
  });
});

describe("ignored words in chat", () => {
  const rule = { regex: false, caseSensitive: false, block: false, replacement: "***" };

  it("hides messages or replaces text, and keeps emotes in place", () => {
    const { store, say } = setUp({
      ignorePhrases: [{ ...rule, pattern: "spam", block: true }, { ...rule, pattern: "bad", replacement: "nicer" }],
    });
    say(chatLine("alice", "SPAM here"));
    say(chatLine("bob", "bad Kappa", ";emotes=25:4-8"));
    expect(store.messages).toHaveLength(1);
    expect(store.messages[0]!.text).toBe("nicer Kappa");
    expect(store.messages[0]!.words).toMatchObject([{ type: "text", text: "nicer" }, { type: "emote" }]);
  });
});

describe("with a login", () => {
  const cheers = {
    data: [{
      prefix: "Cheer",
      tiers: [[1, "#979797"], [100, "#9c3ee8"]].map(([bits, color]) => ({
        id: String(bits), min_bits: bits, color,
        images: { dark: { animated: { 1: `https://x/${bits}.gif` }, static: { 1: `https://x/${bits}.png` } } },
      })),
    }],
  };

  it("turns paid Bits into Cheer emotes", () => {
    const { store, emotes, say } = setUp();
    emotes.cheers.load(cheers);
    say(chatLine("a", "cheer150 nice Cheer5 Cheer1", ";bits=155"));
    expect(wordTypes(store.messages[0]!)).toEqual(["emote", "bits", "text", "emote", "bits", "text"]);
    expect(store.messages[0]!.words[1]).toMatchObject({ text: "150", color: "#9c3ee8" });
    say(chatLine("a", "Cheer100"));
    expect(wordTypes(store.messages[1]!)).toEqual(["text"]);
  });

  it("shows channel badges, also on messages from before they loaded", () => {
    const { store, badges, chat, say } = setUp();
    say(chatLine("a", "hi", ";badges=subscriber/12;badge-info=subscriber/14"));
    const url = "https://static-cdn.jtvnw.net/badges/v1/x/1";
    badges.loadTwitch("channel", { data: [{ set_id: "subscriber", versions: [{ id: "12", title: "1-Year Subscriber", image_url_1x: url }] }] });
    chat.rebuildWords(store.messages[0]!);
    expect(store.messages[0]!.badges).toMatchObject([{ title: "1-Year Subscriber (14 months)", images: { srcset: [{ url }] } }]);
  });

  it("hides blocked users, also in older messages", () => {
    const { store, chat, say } = setUp();
    say(chatLine("a", "hi"));
    expect(chat.isHidden(store.messages[0]!)).toBe(false);
    chat.blocked = new Set(["1"]);
    expect(chat.isHidden(store.messages[0]!)).toBe(true);
  });

  it("highlights the user's name and threads, but not their own messages", () => {
    const { store, chat, say } = setUp({ highlightPhrases: [{ pattern: "hello", regex: false, caseSensitive: false, color: "#112233" }] });
    chat.setSelf({ id: "9", login: "me" });
    const own = (text: string, tags = "") => chatLine("me", text, tags).replace("user-id=1", "user-id=9");
    const thread = ";reply-parent-msg-id=x;reply-thread-parent-msg-id=x;reply-parent-user-id=";
    say(chatLine("a", "@Me look"));
    say(chatLine("a", "message"));
    say(own("hello me"));
    say(chatLine("a", "one", `${thread}5`));
    say(own("two", `${thread}5`));
    say(chatLine("a", "three", `${thread}5`));
    expect(store.messages.map((m) => m.highlight)).toEqual([
      "rgba(127, 63, 73, 0.498)", undefined, undefined, undefined, undefined, "rgba(143, 48, 24, 0.235)",
    ]);
    expect(chat.recentChatters().map(({ login }) => login)).toEqual(["a", "me"]);
  });

  it("knows from the user's own messages whether they moderate", () => {
    const { chat, say } = setUp();
    chat.setSelf({ id: "9", login: "me" });
    say(chatLine("a", "hi", ";badges=moderator/1"));
    expect(chat.privileged).toBe(false);
    say(chatLine("me", "hi", ";badges=moderator/1").replace("user-id=1", "user-id=9"));
    expect(chat.privileged).toBe(true);
  });
});
