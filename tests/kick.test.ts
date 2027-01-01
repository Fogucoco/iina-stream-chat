import { describe, expect, it, vi } from "vitest";
import { BadgeStore } from "../src/core/badges";
import { EmoteStore } from "../src/core/emotes";
import { translator } from "../src/core/i18n";
import { KickChat, kickEvent, kickHistory, modesOfChannel, parseKickText } from "../src/core/kick";
import { pusherUrl, readPusher } from "../src/core/kickSocket";
import { SeventvEvents } from "../src/core/liveEmotes";
import { MessageStore } from "../src/core/messages";
import { PaintStore } from "../src/core/paints";
import { DEFAULT_SETTINGS, type Settings } from "../src/core/settings";
import samples from "./fixtures/kick.json";

function setUp(settings: Partial<Settings> = {}) {
  const store = new MessageStore(1000);
  const badges = new BadgeStore("kick");
  const chat = new KickChat(new EmoteStore(), badges, translator("en"), { ...DEFAULT_SETTINGS, ...settings });
  const send = (event: string, data: object, time = 1000) =>
    chat.handle(kickEvent({ event, data: JSON.stringify(data) }, time), store);
  return { store, badges, chat, send };
}
const texts = (store: MessageStore) => store.messages.map((message) => message.text);
const message = (id: string, username: string, content: string, extra = {}) => ({
  id, content, type: "message", created_at: "2026-01-01T12:00:00+00:00",
  sender: { id: 1, username, identity: { color: "#55FFC7", badges: [], badges_v2: [] } }, ...extra,
});
const CHAT = "App\\Events\\ChatMessageEvent";

describe("Kick text", () => {
  it("separates emotes from the text around them", () => {
    expect(parseKickText("hi  [emote:1:one]there[emote:2:two][emote:3:three]")).toEqual({
      text: "hi one there two three",
      specials: [
        { kind: "emote", start: 3, length: 3, id: "1", name: "one" },
        { kind: "emote", start: 13, length: 3, id: "2", name: "two" },
        { kind: "emote", start: 17, length: 5, id: "3", name: "three" },
      ],
    });
    expect(parseKickText("[emote:x:y] [emote:1").specials).toEqual([]);
  });
});

describe("Kick messages", () => {
  it("reads a live reply with badges", () => {
    const { store, chat } = setUp();
    chat.loadSubscriberBadges(samples.subscriberBadges);
    chat.handle(kickEvent(samples.reply), store);
    expect(store.messages[0]).toMatchObject({
      displayName: "Test_User", login: "test_user", userId: "11", color: "#55FFC7", text: "hello there",
      reply: { id: "m0", name: "Asker", text: "question wave" },
    });
    expect(store.messages[0]!.badges.map((badge) => badge.title)).toEqual(["Level 51", "Moderator", "2-Months Subscriber"]);
    expect(store.messages[0]!.badges[2]!.images.srcset[0]!.url).toBe("https://files.kick.com/badge-1.png");
  });

  it("reads the history from oldest to newest, with replies", () => {
    const { store, chat } = setUp();
    const events = kickHistory(samples.history);
    for (const event of events) chat.handle(event, store, true);
    expect(texts(store)).toEqual(["first wave", "an answer"]);
    expect(store.messages[1]!.reply).toMatchObject({ id: store.messages[0]!.id, name: "Asker", text: "first wave" });
    expect(store.messages[0]!.words).toMatchObject([
      { type: "text", text: "first" },
      { type: "emote", emotes: [{ provider: "Kick", srcset: [{ url: "https://files.kick.com/emotes/77/fullsize" }] }] },
    ]);
  });

  it("shows a message only once, although several topics can carry it", () => {
    const { store, send } = setUp();
    send(CHAT, message("a", "Bob", "hi"));
    send(CHAT, message("a", "Bob", "hi"));
    expect(store.messages).toHaveLength(1);
  });

  it("applies ignored words and highlights", () => {
    const rule = { regex: false, caseSensitive: false };
    const { store, send } = setUp({
      ignorePhrases: [{ ...rule, pattern: "spam", block: true, replacement: "" }],
      highlightPhrases: [{ ...rule, pattern: "iina", color: "#112233" }],
    });
    send(CHAT, message("a", "Bob", "spam"));
    send(CHAT, message("b", "Bob", "I use IINA"));
    expect(store.messages.map((m) => m.highlight)).toEqual(["#1122337f"]);
  });

  it("does not show badges of the Twitch user with the same id", () => {
    const { badges } = setUp();
    badges.loadChatterino({ badges: [{ tooltip: "Donor", image1: "https://a/1", users: ["7"] }] });
    expect(badges.thirdParty("7")).toEqual([]);
    const events = new SeventvEvents(
      { roomId: "1", platform: "KICK", userId: "", setId: "", connectionIndex: 0 }, new EmoteStore(), badges, new PaintStore(),
      { emote: vi.fn(), renamed: vi.fn(), setSwitched: vi.fn(), usersChanged: vi.fn() },
    );
    const connections = [{ platform: "TWITCH", id: "7", username: "a" }, { platform: "KICK", id: "8", username: "a" }];
    events.dispatch("entitlement.create", { object: { kind: "BADGE", ref_id: "x", user: { connections } } });
    expect(badges.thirdParty("8").map((badge) => badge.title)).toEqual(["Donor"]);
  });
});

describe("Kick moderation", () => {
  it("dims deleted messages and those of banned users", () => {
    const { store, send } = setUp();
    send(CHAT, message("a", "Bob", "one"));
    send(CHAT, message("b", "Alice", "two"));
    send("App\\Events\\MessageDeletedEvent", { message: { id: "a" } });
    send("App\\Events\\UserBannedEvent", { user: { username: "Alice" }, banned_by: { username: "Mod" }, permanent: false, duration: 60 });
    send("App\\Events\\UserBannedEvent", { user: { username: "Carl" }, permanent: true });
    expect(store.messages.slice(0, 2).map((m) => m.disabled)).toEqual([true, true]);
    expect(texts(store).slice(2)).toEqual([
      "A message from Bob was deleted: one", "Mod timed out Alice for 1h.", "Carl has been permanently banned.",
    ]);
  });

  it("clears the chat and lifts bans", () => {
    const { store, send } = setUp();
    send(CHAT, message("a", "Bob", "one"));
    send("App\\Events\\ChatroomClearEvent", {});
    send("App\\Events\\UserUnbannedEvent", { user: { username: "Bob" }, unbanned_by: { username: "Mod" }, permanent: true });
    expect(store.messages[0]!.disabled).toBe(true);
    expect(texts(store).slice(1)).toEqual(["Chat has been cleared by a moderator.", "Mod unbanned Bob."]);
  });

  it("reports only the chat modes that changed", () => {
    const { store, chat, send } = setUp();
    chat.modes = modesOfChannel({ followers_mode: true, following_min_duration: 10 });
    const followers = { enabled: true, min_duration: 10 };
    send("App\\Events\\ChatroomUpdatedEvent", { followers_mode: followers, slow_mode: { enabled: true, message_interval: 5 } });
    send("App\\Events\\ChatroomUpdatedEvent", { followers_mode: followers });
    expect(texts(store)).toEqual(["Slow mode (5s) has been enabled.", "Slow mode has been disabled."]);
  });
});

describe("Kick notices", () => {
  it("reports subscriptions, gifts, rewards and hosts", () => {
    const { store, send } = setUp();
    send(CHAT, message("a", "Bob", "hi"));
    send("App\\Events\\SubscriptionEvent", { username: "Bob", months: 3, custom_message: "still [emote:5:here]" });
    send("App\\Events\\GiftedSubscriptionsEvent", { gifter_username: "Bob", gifted_usernames: ["x", "y"], gifter_total: 9 });
    send("RewardRedeemedEvent", { username: "Bob", reward_title: "Water", user_input: "" });
    send("RewardRedeemedEvent", { username: "Bob", reward_title: "Water", user_input: "drink" });
    send("KicksGifted", { sender: { username: "Bob" }, gift: { name: "Hell Yeah", amount: 1 }, message: "" });
    send("App\\Events\\StreamHostEvent", { host_username: "Bob", number_viewers: 12 });
    send("KicksLeaderboardUpdated", {});
    expect(texts(store).slice(1)).toEqual([
      "still here", "Bob subscribed. Months: 3.", "Bob gifted subscriptions (2) to x, y. Total gifted: 9.",
      "Bob redeemed Water", "drink", "Bob gifted Hell Yeah (1 Kick)", "Bob hosted the stream. Viewers: 12.",
    ]);
    expect(store.messages[2]!.words[0]).toMatchObject({ type: "mention", text: "Bob", color: "#55FFC7" });
    expect(store.messages[5]!.header).toEqual([{ type: "text", text: "Redeemed Water" }]);
  });
});

describe("Kick socket", () => {
  const read = (text: string) => {
    const events = { event: vi.fn(), joined: vi.fn() };
    const sent: any[] = [];
    readPusher(text, "5", "6", (reply) => sent.push(JSON.parse(reply)), events);
    return { events, sent };
  };

  it("subscribes, confirms and reads events", () => {
    const { sent } = read('{"event":"pusher:connection_established","data":"{}"}');
    expect(sent.map((command) => command.data.channel)).toEqual(["chatroom_5", "chatrooms.5", "chatrooms.5.v2", "channel.6", "channel_6"]);
    const confirm = (channel: string) => read(JSON.stringify({ event: "pusher_internal:subscription_succeeded", channel }));
    expect(confirm("chatrooms.5.v2").events.joined).toHaveBeenCalledOnce();
    expect(confirm("channel.6").events.joined).not.toHaveBeenCalled();
    expect(read('{"event":"pusher:pong","data":"{}"}').events.event).not.toHaveBeenCalled();
    expect(read(JSON.stringify(samples.reply)).events.event.mock.calls[0]![0]).toMatchObject({
      name: "ChatMessageEvent", data: { content: "hello there" },
    });
  });

  it("uses the offered server and never connects elsewhere", () => {
    const answer = (provider: string, credentials: object) => ({ data: { connections: [{ provider, credentials }] } });
    expect(pusherUrl(answer("pusher", { app_key: "key", cluster: "eu" }))).toMatch(/^wss:\/\/ws-eu\.pusher\.com\/app\/key\?protocol=7/);
    for (const bad of [null, answer("pusher", { app_key: "a/b", cluster: "x" }), answer("centrifugo", { url: "wss://evil.com" })]) {
      expect(pusherUrl(bad)).toContain("wss://ws-us2.pusher.com/app/");
    }
  });
});

describe("with a Kick login", () => {
  const badges = (type: string) => ({ sender: { id: 9, username: "Me", identity: { color: "", badges: [{ type }], badges_v2: [] } } });

  it("knows the user's own messages and their role", () => {
    const { chat, send } = setUp();
    const own = message("1", "Me", "hi", badges("vip"));
    const event = kickEvent({ event: CHAT, data: JSON.stringify(own) });
    expect(chat.isOwn(event)).toBe(false);
    chat.setSelf({ id: "9", login: "me" });
    expect(chat.isOwn(event)).toBe(true);
    send(CHAT, own);
    expect(chat.privileged).toBe(true);
    send(CHAT, message("2", "Me", "hi", badges("subscriber")));
    expect(chat.privileged).toBe(false);
    expect(chat.recentChatters()).toEqual([{ login: "me", name: "Me" }]);
  });

  it("highlights answers in the user's threads", () => {
    const { chat, store, send } = setUp();
    chat.setSelf({ id: "9", login: "me" });
    const reply = (id: string, from: string, parent: string, to: string) => send(CHAT, message(id, from, "text", {
      type: "reply", metadata: { original_message: { id: parent, content: "x" }, original_sender: { username: to } },
    }));
    reply("2", "Bob", "1", "Ann");
    reply("3", "Bob", "1", "Me");
    reply("4", "Ann", "3", "Bob");
    expect(store.messages.map(({ highlight }) => Boolean(highlight))).toEqual([false, true, true]);
  });
});
