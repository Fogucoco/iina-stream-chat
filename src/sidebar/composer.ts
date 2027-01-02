// Behavior ported from Chatterino7 (widgets/splits/SplitInput.cpp, widgets/helper/ResizingTextEdit.cpp).
// See THIRD_PARTY.md.
import { completeWord, suggest, wordAt, type Chatter, type Suggestion } from "../core/completion";
import type { EmoteMap } from "../core/emotes";
import type { Translate } from "../core/i18n";
import type { Message } from "../core/messages";
import { MESSAGE_LIMIT, messageLength } from "../core/sending";
import { fade, fold } from "./expand";
import { Marker } from "./marker";

interface ComposerOptions {
  send(text: string, replyTo: string): void;
  emotes(): EmoteMap;
  chatters(): Chatter[];
  /** The user is about to write. */
  onFocus(): void;
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** The field for writing messages, with Tab completion, suggestions, replies and earlier messages. */
export class Composer {
  private readonly form = byId<HTMLFormElement>("compose");
  private readonly input = byId<HTMLTextAreaElement>("message");
  private readonly list = byId("suggestions");
  private readonly marker = new Marker(this.list);
  private replyTo: Message | null = null;
  private suggestions: Suggestion[] = [];
  private selected = 0;
  /** Tab completion in progress: the replaced range and what goes there. */
  private completion: { start: number; end: number; words: string[]; index: number } | null = null;
  private readonly sent: string[] = [];
  /** Position in `sent`; its length means the text being written, kept in `draft`. */
  private position = 0;
  private draft = "";

  constructor(private readonly t: Translate, private readonly options: ComposerOptions) {
    const { form, input, list } = this;
    form.onsubmit = (event) => {
      event.preventDefault();
      this.submit(false);
    };
    input.oninput = () => {
      this.completion = null;
      this.changed();
    };
    input.onfocus = () => options.onFocus();
    input.onblur = () => this.hideSuggestions();
    input.onkeydown = (event) => this.keyDown(event);
    // Hidden, for example behind the settings, the field has no height to measure.
    let width = 0;
    new ResizeObserver(() => {
      if (input.offsetWidth === width) return;
      width = input.offsetWidth;
      this.resize();
    }).observe(input);
    // Clicks and arrow keys can move the cursor into another word.
    input.onclick = () => {
      this.completion = null;
      this.updateSuggestions();
    };
    list.onmousedown = (event) => {
      event.preventDefault();
      const item = (event.target as Element).closest<HTMLElement>("[data-index]");
      if (item) this.choose(Number(item.dataset.index));
    };
    byId("replyCancel").onclick = () => this.reply(null);
  }

  get shown(): boolean {
    return !this.form.hidden;
  }

  show(shown: boolean): void {
    if (shown === this.shown) return;
    this.form.hidden = !shown;
  }

  /** Another channel: what was written for the old one must not go to the new one. */
  clear(): void {
    this.reply(null);
    this.setText("");
  }

  reply(message: Message | null): void {
    this.replyTo = message;
    fold(byId("replying"), message !== null);
    if (!message) return;
    byId("replyingText").textContent = `${this.t("replyingTo")} @${message.localizedName || message.displayName}: ${message.text}`;
    this.input.focus();
  }

  mention(name: string): void {
    const first = this.input.value.slice(0, this.input.selectionStart).trim() === "";
    this.insertWord(`@${name}${first ? "," : ""}`);
  }

  /** Puts a word at the cursor, with the spaces it needs. */
  insertWord(word: string): void {
    const { input } = this;
    const glue = /\S$/.test(input.value.slice(0, input.selectionStart)) ? " " : "";
    this.completion = null;
    this.insert(input.selectionStart, input.selectionEnd, `${glue}${word} `);
    input.focus();
  }

  private submit(keep: boolean): void {
    const text = this.input.value.replaceAll("\n", " ");
    this.options.send(text, this.replyTo?.id ?? "");
    if (text.trim() && this.sent.at(-1) !== text) this.sent.push(text);
    this.position = this.sent.length;
    if (keep) return;
    this.reply(null);
    this.setText("");
  }

  private setText(text: string): void {
    this.input.value = text;
    this.completion = null;
    this.hideSuggestions();
    this.resize();
  }

  private insert(start: number, end: number, text: string): void {
    this.input.setRangeText(text, start, end, "end");
    this.hideSuggestions();
    this.resize();
  }

  private changed(): void {
    this.resize();
    this.updateSuggestions();
  }

  private resize(): void {
    const { input } = this;
    if (input.offsetWidth === 0) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
    const length = messageLength(input.value);
    byId("length").textContent = length > MESSAGE_LIMIT ? this.t("tooLong", length, MESSAGE_LIMIT) : "";
  }

  // Keys

  private keyDown(event: KeyboardEvent): void {
    // Return and arrows belong to the input method while it composes a character.
    // WebKit reports the key that ends composing only with the code 229.
    if (event.isComposing || event.keyCode === 229) return;
    const handled = this.suggestions.length > 0 ? this.suggestionKey(event) : false;
    if (handled || this.key(event)) event.preventDefault();
  }

  private suggestionKey(event: KeyboardEvent): boolean {
    const count = this.suggestions.length;
    switch (event.key) {
      case "ArrowUp": this.select((this.selected + count - 1) % count, true); return true;
      case "ArrowDown": this.select((this.selected + 1) % count, true); return true;
      case "Enter":
      case "Tab": this.choose(this.selected); return true;
      case "Escape": this.hideSuggestions(); return true;
    }
    return false;
  }

  private key(event: KeyboardEvent): boolean {
    switch (event.key) {
      case "Enter":
        if (event.shiftKey) return false;
        this.submit(event.ctrlKey);
        return true;
      case "Tab": return event.ctrlKey || this.complete(event.shiftKey ? -1 : 1);
      case "ArrowUp": return this.browse(-1);
      case "ArrowDown": return this.browse(1);
      case "ArrowLeft":
      case "ArrowRight": this.completion = null; return false;
      case "Escape":
        if (this.replyTo) this.reply(null);
        else this.input.blur();
        return true;
    }
    return false;
  }

  private browse(step: -1 | 1): boolean {
    const next = this.position + step;
    if (next < 0 || next > this.sent.length) return true;
    if (this.position === this.sent.length) this.draft = this.input.value;
    this.position = next;
    this.setText(this.sent[next] ?? this.draft);
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    return true;
  }

  private complete(step: -1 | 1): boolean {
    if (this.completion) {
      const { words, index } = this.completion;
      this.completion.index = (index + step + words.length) % words.length;
    } else {
      const end = this.input.selectionStart;
      const { start, query, first } = wordAt(this.input.value, end);
      const words = completeWord(query, first, this.options.emotes(), this.options.chatters());
      // Without this, Tab would leave the field.
      if (words.length === 0) return true;
      this.completion = { start, end, words, index: 0 };
    }
    const { completion } = this;
    const word = completion.words[completion.index]!;
    this.insert(completion.start, completion.end, word);
    completion.end = completion.start + word.length;
    return true;
  }

  // Suggestions

  private updateSuggestions(): void {
    const { start, query, first } = wordAt(this.input.value, this.input.selectionStart);
    if (!/^[:@]/.test(query)) return this.hideSuggestions();
    this.suggestions = suggest(query, first, this.options.emotes(), this.options.chatters());
    if (this.suggestions.length === 0) return this.hideSuggestions();
    this.list.dataset.start = String(start);
    fade(this.list, true);
    this.list.replaceChildren(...this.suggestions.map(({ label, emote }, index) => {
      const item = document.createElement("div");
      item.dataset.index = String(index);
      if (emote) {
        const img = document.createElement("img");
        img.loading = "lazy";
        img.alt = "";
        img.src = (emote.still ?? emote.srcset)[0]?.url ?? "";
        item.append(img);
      }
      item.append(label);
      return item;
    }));
    this.list.scrollTop = 0;
    this.select(0);
  }

  private hideSuggestions(): void {
    this.suggestions = [];
    fade(this.list, false, () => this.list.replaceChildren());
  }

  private select(index: number, glide = false): void {
    this.selected = index;
    this.marker.move(this.list.children[index] as HTMLElement, glide);
  }

  private choose(index: number): void {
    const suggestion = this.suggestions[index];
    if (suggestion) this.insert(Number(this.list.dataset.start), this.input.selectionStart, suggestion.insert);
  }
}
