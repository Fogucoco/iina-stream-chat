// Ported from Chatterino7 (messages/MessageBuilder.cpp, common/Channel.cpp). See THIRD_PARTY.md.
import type { BadgeStore } from "./badges";
import type { Chatter } from "./completion";
import { twitchEmote, type Emote, type EmoteStore } from "./emotes";
import { makeHighlighter, type Highlighter } from "./highlights";
import type { TextKey, Translate } from "./i18n";
import { makeIgnoreRules, type IgnoreRules } from "./ignores";
import { newMessage, type Message, type MessageStore } from "./messages";
import type { Settings } from "./settings";
import { buildWords, type Word } from "./words";

const SHORT_TEXT_LIMIT = 50;
const MAX_KNOWN_COLORS = 5000;
const MAX_CHATTERS = 5000;

export const shorten = (text: string) =>
  text.length > SHORT_TEXT_LIMIT ? `${text.slice(0, SHORT_TEXT_LIMIT)}…` : text;

/** What Twitch and Kick chats have in common. */
export abstract class Chat<Event> {
  protected readonly colors = new Map<string, string>();
  protected highlight!: Highlighter;
  protected ignores!: IgnoreRules;
  protected settings!: Settings;
  /** The logged-in user, or empty strings. */
  protected self = { id: "", login: "" };
  /** Ids of the users that the logged-in user has blocked. */
  blocked: ReadonlySet<string> = new Set();
  /** People who wrote here, by login; the latest is last. */
  private readonly chatters = new Map<string, string>();
  protected readonly nativeEmote: (id: string, name: string) => Emote = twitchEmote;

  constructor(
    protected readonly emotes: EmoteStore,
    protected readonly badges: BadgeStore,
    protected readonly t: Translate,
    settings: Settings,
  ) {
    this.applySettings(settings);
  }

  /** Adds an event to the store. `recent` events come from the history. */
  abstract handle(event: Event, store: MessageStore, recent?: boolean): void;
  abstract idOf(event: Event): string;
  abstract timeOf(event: Event): number;

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.highlight = makeHighlighter(settings, this.self.login);
    this.ignores = makeIgnoreRules(settings.ignorePhrases);
  }

  setSelf(self: { id: string; login: string }): void {
    this.self = self;
    this.applySettings(this.settings);
  }

  /** Whether the logged-in user caused this event. */
  isOwn(_event: Event): boolean {
    return false;
  }

  protected rememberChatter(login: string, name: string): void {
    this.chatters.delete(login);
    if (this.chatters.size >= MAX_CHATTERS) this.chatters.delete(this.chatters.keys().next().value!);
    this.chatters.set(login, name);
  }

  /** People who wrote here, the latest first. */
  recentChatters(): Chatter[] {
    return [...this.chatters].map(([login, name]) => ({ login, name })).reverse();
  }

  system(text: string, time = Date.now(), fields: Partial<Message> = {}): Message {
    return newMessage({ kind: "system", time, text, words: [{ type: "text", text }], ...fields });
  }

  /** Builds words and badges again, after more emotes or badges have loaded. */
  rebuildWords(message: Message): void {
    if (!message.source) return;
    message.words = this.words(message);
    if (message.source.badges) message.badges = message.source.badges();
  }

  protected words(message: Message): Word[] {
    return buildWords(message.text, message.source!.specials, {
      findEmote: (name) => this.emotes.find(name, message.userId),
      nativeEmote: this.nativeEmote,
      userColor: (login) => this.colors.get(login),
      gigantify: message.source!.gigantify,
      bits: message.source!.bits,
      findCheer: (word) => this.emotes.cheers.find(word),
    });
  }

  protected rememberColor(login: string, color: string): void {
    if (this.colors.size >= MAX_KNOWN_COLORS) this.colors.delete(this.colors.keys().next().value!);
    this.colors.set(login, color);
  }

  private countText(text: string, count: number): string {
    return count > 1 ? `${text} ${this.t("times", count)}` : text;
  }

  protected addTimeout(login: string, text: string, time: number, store: MessageStore, recent: boolean): void {
    store.addTimeout(login, time, (count) =>
      this.system(this.countText(text, count), time, { recent, moderation: { type: "timeout", user: login, count } }));
  }

  protected addClear(time: number, store: MessageStore, recent: boolean): void {
    store.addClear(time, (count) =>
      this.system(this.countText(this.t("cleared"), count), time, { recent, moderation: { type: "clear", user: "", count } }));
  }

  protected deleteMessage(id: string, time: number, store: MessageStore, recent: boolean): void {
    const target = store.find(id);
    if (!target) return;
    store.update((message) => message === target, (message) => (message.disabled = true));
    store.add(this.system(this.t("deleted", target.displayName, shorten(target.text)), time, {
      recent, moderation: { type: "deletion", user: target.login, count: 1 },
    }));
  }

  /** Fills a text's placeholders; `people` become colored names. */
  protected sentence(key: TextKey, people: string[], ...values: (string | number)[]): Word[] {
    const names = people.map((_, i) => `\uE000${i}\uE001`);
    const words: Word[] = [];
    let glued = false;
    for (const part of this.t(key, ...names, ...values).split(/(\uE000\d+\uE001)/)) {
      if (!part) continue;
      const person = /^\uE000(\d+)\uE001$/.exec(part);
      if (person) {
        const name = people[Number(person[1])]!;
        words.push({ type: "mention", text: name, login: name.toLowerCase(), color: this.colors.get(name.toLowerCase()), glued });
        glued = true;
        continue;
      }
      const text = part.trim();
      if (text) words.push({ type: "text", text, glued: glued && !part.startsWith(" ") });
      glued = !part.endsWith(" ");
    }
    return words;
  }

  /** Whether the settings hide this message. */
  isHidden(message: Message): boolean {
    return this.blocked.has(message.userId) ||
      (message.disabled && this.settings.hideDeleted) ||
      (message.moderation !== undefined && this.settings.hideModerationNotices);
  }
}

export const plainText = (words: Word[]): string =>
  words.map((word, i) => (i > 0 && !word.glued ? " " : "") + ("text" in word ? word.text : "")).join("");
