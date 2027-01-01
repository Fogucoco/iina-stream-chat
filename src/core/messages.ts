// Ported from Chatterino7 (common/Channel.cpp, util/ChannelHelpers.hpp). See THIRD_PARTY.md.
import type { Badge } from "./badges";
import type { Special, Word } from "./words";

export interface Reply {
  /** The id of the answered message, which may not be in the chat. */
  id: string;
  userId?: string;
  name: string;
  color?: string;
  text: string;
  /** The answered message was a /me action. */
  action: boolean;
}

export interface Message {
  /** Unique in this session; `id` is the platform's and can be empty. */
  key: number;
  /** Grows when something visible changes, so that the view redraws the row. */
  revision: number;
  id: string;
  time: number;
  kind: "chat" | "system";
  userId: string;
  login: string;
  displayName: string;
  localizedName: string;
  color?: string;
  action: boolean;
  /** Twitch or Kick badges; the view looks up third-party ones, which can load later. */
  badges: Badge[];
  /** Subscription or announcement line above the message. */
  header: Word[];
  reply?: Reply;
  text: string;
  words: Word[];
  /** Input for building `words` and `badges` again when more emotes and badges have loaded. */
  source?: { specials: Special[]; gigantify: boolean; bits?: number; badges?: () => Badge[] };
  highlight?: string;
  /** Deleted, or its author was timed out or banned. */
  disabled: boolean;
  /** Came from the history service rather than live. */
  recent: boolean;
  /** Timeouts, bans, clears, deletions and changes of the chat mode. */
  moderation?: { type: "timeout" | "clear" | "deletion" | "other"; user: string; count: number };
  connection?: "connected" | "disconnected";
}

let nextKey = 1;

export function newMessage(fields: Partial<Message> & { kind: Message["kind"]; time: number }): Message {
  return {
    key: nextKey++, revision: 0, id: "", userId: "", login: "", displayName: "", localizedName: "",
    action: false, badges: [], header: [], text: "", words: [], disabled: false, recent: false,
    ...fields,
  };
}

const STACK_MESSAGES = 20;
const STACK_MS = 5000;

export class MessageStore {
  messages: Message[] = [];

  constructor(
    public limit: number,
    private readonly onChange: () => void = () => {},
  ) {}

  private changed(): void {
    if (this.messages.length > this.limit) this.messages.splice(0, this.messages.length - this.limit);
    this.onChange();
  }

  setLimit(limit: number): void {
    this.limit = limit;
    this.changed();
  }

  clear(): void {
    this.messages = [];
    this.onChange();
  }

  find(id: string): Message | undefined {
    return id ? this.messages.findLast((message) => message.id === id) : undefined;
  }

  add(message: Message): void {
    this.messages.push(message);
    this.changed();
  }

  /** Marks messages for redrawing after `update` changed them. */
  update(filter: (message: Message) => boolean, update: (message: Message) => void): void {
    let any = false;
    for (const message of this.messages) {
      if (!filter(message)) continue;
      update(message);
      message.revision++;
      any = true;
    }
    if (any) this.onChange();
  }

  private replace(old: Message, message: Message): void {
    this.messages[this.messages.indexOf(old)] = message;
    this.changed();
  }

  disableAll(): void {
    this.update((m) => m.kind === "chat" && !m.disabled, (m) => (m.disabled = true));
  }

  /**
   * Adds a timeout, or merges it into the previous one for the same user if it came within the last
   * 5 seconds and the user has not written since. `build` makes the message for a given count.
   */
  addTimeout(login: string, time: number, build: (count: number) => Message): void {
    let replaced = false;
    for (const old of this.messages.slice(-STACK_MESSAGES).reverse()) {
      if (old.time < time - STACK_MS) break;
      if (old.login === login && !old.disabled && !old.moderation) break;
      if (old.moderation?.type === "timeout" && old.moderation.user === login) {
        this.replace(old, build(old.moderation.count + 1));
        replaced = true;
        break;
      }
    }
    this.update((m) => m.login === login && !m.moderation && !m.disabled, (m) => (m.disabled = true));
    if (!replaced) this.add(build(1));
  }

  addClear(time: number, build: (count: number) => Message): void {
    const last = this.messages.at(-1);
    if (last?.moderation?.type === "clear" && last.time >= time - STACK_MS) {
      this.replace(last, build(last.moderation.count + 1));
    } else {
      this.add(build(1));
    }
  }

  /** "disconnected" turns into "reconnected" instead of leaving both lines. */
  addConnected(connected: Message, reconnected: Message): void {
    const last = this.messages.at(-1);
    if (last?.connection === "disconnected") this.replace(last, reconnected);
    else this.add(connected);
  }

  /** Puts loaded history before the messages that arrived while it was loading. */
  addHistory(history: Message[]): void {
    const known = new Set(this.messages.map((m) => m.id).filter(Boolean));
    this.messages = [...history.filter((m) => !known.has(m.id)), ...this.messages];
    this.changed();
  }

  /** Inserts messages that were missed while disconnected at their place in time. */
  fillGap(missed: Message[]): void {
    const known = new Set(this.messages.map((m) => m.id).filter(Boolean));
    const fresh = missed.filter((m) => m.kind === "chat" && m.id && !known.has(m.id));
    if (fresh.length === 0) return;
    const result: Message[] = [];
    let next = 0;
    for (const message of this.messages) {
      if (message.kind === "chat") {
        while (next < fresh.length && fresh[next]!.time < message.time) result.push(fresh[next++]!);
      }
      result.push(message);
    }
    this.messages = [...result, ...fresh.slice(next)];
    this.changed();
  }
}
