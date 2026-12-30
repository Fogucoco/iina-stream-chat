// Ported from Chatterino7 (messages/MessageBuilder.cpp, providers/twitch/TwitchIrc.cpp). See THIRD_PARTY.md.
import type { Cheer } from "./cheers";
import type { Emote } from "./emotes";
import { parseLink } from "./links";

/** A native Twitch or Kick emote, or a GIF, at a position in the message, in UTF-16 units. */
export interface Special {
  kind: "emote" | "gif";
  start: number;
  length: number;
  id: string;
  name: string;
}

export type Word = { /** No space before this word. */ glued?: boolean } & (
  | { type: "text"; text: string }
  | { type: "mention"; text: string; login: string; color?: string }
  | { type: "link"; text: string; url: string }
  /** The first emote is the base, the others are zero-width emotes on top of it. */
  | { type: "emote"; emotes: Emote[]; big?: boolean }
  | { type: "emoji"; text: string }
  /** The number of Bits after a Cheer emote. */
  | { type: "bits"; text: string; color: string }
  | { type: "gif"; id: string; text: string }
);

export interface WordContext {
  findEmote(name: string): Emote | undefined;
  nativeEmote(id: string, name: string): Emote;
  userColor(login: string): string | undefined;
  /** Twitch's "gigantify" power-up enlarges the last native emote. */
  gigantify: boolean;
  /** Bits that the message really paid; only they turn into Cheer emotes. */
  bits?: number;
  findCheer?(word: string): Cheer | undefined;
}

const MENTION = /^@([\p{L}\p{N}_]+)([.,!?;:]*)$/u;

function makeEmojiRegex(): RegExp {
  try {
    return new RegExp("\\p{RGI_Emoji}", "gv");
  } catch {
    return /\p{Emoji_Presentation}(?:\p{Emoji_Modifier}|\uFE0F)?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu;
  }
}
const EMOJI = makeEmojiRegex();

/** Reads the `emotes` and `gifs` tags. Twitch counts positions in code points. */
export function parseSpecials(tags: Map<string, string>, text: string, offset: number): Special[] {
  const emotes = tags.get("emotes");
  const gifs = tags.get("gifs");
  if (!emotes && !gifs) return [];

  const index: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0xdc00 || code > 0xdfff) index.push(i);
  }
  index.push(text.length);

  const specials: Special[] = [];
  const add = (range: string, kind: Special["kind"], id: string) => {
    const match = /^(\d+)-(\d+)$/.exec(range);
    if (!match) return;
    const from = Number(match[1]) - offset;
    const to = Number(match[2]) - offset;
    if (from < 0 || from > to || to >= index.length - 1) return;
    const start = index[from]!;
    const end = index[to + 1]!;
    specials.push({ kind, start, length: end - start, id, name: text.slice(start, end) });
  };

  for (const entry of emotes ? emotes.split("/") : []) {
    const colon = entry.indexOf(":");
    if (colon > 0) for (const range of entry.slice(colon + 1).split(",")) add(range, "emote", entry.slice(0, colon));
  }
  for (const entry of gifs ? gifs.split(",") : []) {
    const [range, id, url] = entry.split("|");
    if (range && id && url && /^\w+$/.test(id)) add(range, "gif", id);
  }
  return specials;
}

/** Splits a message into text, emotes, links and mentions. */
export function buildWords(text: string, specials: Special[], context: WordContext): Word[] {
  const words: Word[] = [];
  const sorted = [...specials].sort((a, b) => a.start - b.start)
    .filter((special, i, all) => i === 0 || special.start !== all[i - 1]!.start);
  const lastEmote = sorted.findLast((special) => special.kind === "emote");

  const push = (word: Word, position: number) => {
    if (position > 0 && text[position - 1] !== " ") word.glued = true;
    const previous = words.at(-1);
    if (word.type === "text" && previous?.type === "text") {
      previous.text += (word.glued ? "" : " ") + word.text;
    } else {
      words.push(word);
    }
  };

  const pushEmote = (emote: Emote, position: number, big = false) => {
    const previous = words.at(-1);
    if (emote.zeroWidth && previous?.type === "emote") previous.emotes.push(emote);
    else push({ type: "emote", emotes: [emote], ...(big && { big }) }, position);
  };

  let bitsLeft = context.bits ?? 0;
  const pushCheer = (word: string, position: number): boolean => {
    const typed = bitsLeft > 0 ? context.findCheer?.(word) : undefined;
    const cheer = typed && typed.bits > bitsLeft ? context.findCheer?.(typed.prefix + bitsLeft) : typed;
    if (!cheer) return false;
    bitsLeft -= cheer.bits;
    push({ type: "emote", emotes: [cheer.emote] }, position);
    words.push({ type: "bits", text: String(cheer.bits), color: cheer.color, glued: true });
    return true;
  };

  const pushWord = (word: string, position: number) => {
    if (pushCheer(word, position)) return;
    const emote = context.findEmote(word);
    if (emote) return pushEmote(emote, position);

    const link = parseLink(word);
    if (link) {
      let at = position;
      if (link.before) push({ type: "text", text: link.before }, at);
      at += link.before.length;
      push({ type: "link", text: link.text, url: link.url }, at);
      at += link.text.length;
      if (link.after) push({ type: "text", text: link.after }, at);
      return;
    }

    const mention = MENTION.exec(word);
    if (mention) {
      const login = mention[1]!;
      push({ type: "mention", text: `@${login}`, login, color: context.userColor(login.toLowerCase()) }, position);
      if (mention[2]) push({ type: "text", text: mention[2] }, position + login.length + 1);
      return;
    }
    push({ type: "text", text: word }, position);
  };

  const pushPlain = (from: number, to: number) => {
    for (const match of text.slice(from, to).matchAll(/[^ ]+/g)) {
      const position = from + match.index;
      let done = 0;
      for (const emoji of match[0].matchAll(EMOJI)) {
        if (emoji.index > done) pushWord(match[0].slice(done, emoji.index), position + done);
        push({ type: "emoji", text: emoji[0] }, position + emoji.index);
        done = emoji.index + emoji[0].length;
      }
      if (done < match[0].length) pushWord(match[0].slice(done), position + done);
    }
  };

  let position = 0;
  for (const special of sorted) {
    if (special.start < position) continue;
    pushPlain(position, special.start);
    if (special.kind === "gif") push({ type: "gif", id: special.id, text: special.name }, special.start);
    else pushEmote(context.nativeEmote(special.id, special.name), special.start, context.gigantify && special === lastEmote);
    position = special.start + special.length;
  }
  pushPlain(position, text.length);
  return words;
}
