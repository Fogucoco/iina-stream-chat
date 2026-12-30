// Ported from Chatterino7 (controllers/completion, widgets/splits/SplitInput.cpp). See THIRD_PARTY.md.
import type { Emote, EmoteMap } from "./emotes";

export interface Chatter {
  login: string;
  name: string;
}

const MAX_SUGGESTIONS = 50;

const mention = (name: string, first: boolean) => `${name}${first ? "," : ""}`;

function findUsers(query: string, users: Chatter[]): Chatter[] {
  const start = query.replace(/^@/, "").toLowerCase();
  return users.filter(({ login }) => login.startsWith(start));
}

export function compareNames(a: string, b: string): number {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  if (x !== y) return x < y ? -1 : 1;
  return a > b ? -1 : 1;
}

/** What Tab turns the word before the cursor into, one after another. */
export function completeWord(query: string, first: boolean, emotes: EmoteMap, users: Chatter[]): string[] {
  if (query.length < 2) return [];
  const lower = query.toLowerCase();
  const people = findUsers(query, users);
  if (query.startsWith("@")) return people.map(({ name }) => `@${mention(name, first)} `);
  const names = [...emotes.keys()].filter((name) => name.toLowerCase().startsWith(lower)).sort(compareNames);
  return [...new Set([
    ...names.map((name) => `${name} `),
    ...(query.startsWith(":") ? [] : people.map(({ name }) => `${mention(name, first)} `)),
  ])];
}

export interface Suggestion {
  label: string;
  insert: string;
  emote?: Emote;
}

/** What the list above the input offers after ":" or "@". */
export function suggest(query: string, first: boolean, emotes: EmoteMap, users: Chatter[]): Suggestion[] {
  if (query.startsWith("@")) {
    return findUsers(query, users).slice(0, MAX_SUGGESTIONS)
      .map(({ name }) => ({ label: name, insert: `@${mention(name, first)} ` }));
  }
  const part = query.slice(1).toLowerCase();
  if (!query.startsWith(":") || !part) return [];
  const found = [...emotes.values()].filter(({ name }) => name.toLowerCase().includes(part));
  const exact = found.findIndex(({ name }) => [part, `:${part}`].includes(name.toLowerCase()));
  if (exact > 0) found.unshift(...found.splice(exact, 1));
  return found.slice(0, MAX_SUGGESTIONS).map((emote) => ({ label: emote.name, insert: `${emote.name} `, emote }));
}

/** The word that ends at the cursor, and whether it is the first one. */
export function wordAt(text: string, cursor: number): { start: number; query: string; first: boolean } {
  const start = text.slice(0, cursor).search(/\S*$/);
  return { start, query: text.slice(start, cursor), first: text.slice(0, start).trim() === "" };
}
