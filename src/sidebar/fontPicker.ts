import type { Translate } from "../core/i18n";
import { installedFonts, isInstalled } from "./fonts";
import { fontStack, parseFont, SYSTEM_FONTS, type SystemFont } from "../core/themes";
import { make } from "./dom";
import { fold, isOpen } from "./expand";
import { Marker } from "./marker";

interface FontPickerOptions {
  current(): string;
  /** Shows a font for a moment, or the chosen one again for null. */
  preview(font: string | null): void;
  choose(font: string): void;
}

const SAMPLE = "Abcd Абвг 12";

/** A list where every font shows how it looks, which the menus of macOS cannot do. */
export class FontPicker {
  readonly element = make("div");
  private readonly toggle = make("button", { type: "button", className: "fontButton" });
  private readonly search = make("input", { type: "text", spellcheck: false, autocomplete: "off" });
  private readonly list = make("div", { className: "fontList" });
  private readonly hint = make("p", { className: "hint" });
  private readonly popup = make("div", { className: "fontPopup", hidden: true }, this.search, this.list, this.hint);
  private readonly marker = new Marker(this.list);
  private marked: HTMLElement | null = null;

  constructor(private readonly t: Translate, private readonly options: FontPickerOptions) {
    const { toggle, search, list, popup } = this;
    this.element.append(make("div", { className: "field" }, t("font"), toggle), popup);
    search.placeholder = t("searchFonts");
    this.hint.textContent = t("fontHint");
    toggle.onclick = () => (isOpen(popup) ? this.close() : this.open());
    search.oninput = () => {
      options.preview(null);
      this.draw();
    };
    search.onkeydown = (event) => {
      if (event.isComposing) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) this.move(step);
      else if (event.key === "Enter" && this.marked) this.choose(this.marked);
      else if (event.key === "Escape") this.close();
      else return;
      event.preventDefault();
    };
    list.onmouseover = (event) => {
      const item = this.itemAt(event);
      if (item && item !== this.marked) this.mark(item);
    };
    list.onmouseleave = () => this.mark(null);
    list.onclick = (event) => {
      const item = this.itemAt(event);
      if (item) this.choose(item);
    };
    this.label();
  }

  private name(font: string): string {
    return Object.hasOwn(SYSTEM_FONTS, font) ? this.t(`font_${font as SystemFont}`) : font;
  }

  private label(): void {
    const font = this.options.current();
    // The theme can come from another Mac, and built-in ones name fonts of the websites.
    const missing = !Object.hasOwn(SYSTEM_FONTS, font) && !isInstalled(font);
    this.toggle.textContent = missing ? this.t("fontMissing", font) : this.name(font);
    this.toggle.style.fontFamily = fontStack(font);
  }

  private open(): void {
    this.toggle.classList.add("active");
    this.search.value = "";
    // First, because looking for the installed fonts takes longer than the opening.
    this.draw();
    fold(this.popup, true, { keepInSight: true });
    this.search.focus({ preventScroll: true });
    // Only inside the list: the page itself should stay where it is.
    const chosen = this.list.querySelector<HTMLElement>(".chosen");
    if (chosen) this.list.scrollTop = chosen.offsetTop - this.list.clientHeight / 2;
  }

  private close(): void {
    fold(this.popup, false, { done: () => this.list.replaceChildren() });
    this.toggle.classList.remove("active");
    this.mark(null);
  }

  private draw(): void {
    this.marked = null;
    const search = this.search.value.trim().toLowerCase();
    const all = [...Object.keys(SYSTEM_FONTS), ...installedFonts()];
    const found = all.filter((font) => this.name(font).toLowerCase().includes(search));
    // A page cannot ask for the list of all fonts, but it can tell whether a certain one is installed.
    const typed = parseFont(this.search.value);
    if (typed && !all.some((font) => font.toLowerCase() === search) && isInstalled(typed)) found.unshift(typed);
    this.list.replaceChildren(...found.map((font) => {
      const sample = make("span", { className: "sample", textContent: SAMPLE });
      sample.style.fontFamily = fontStack(font);
      const item = make("div", { className: font === this.options.current() ? "chosen" : "" },
        make("span", { className: "themeName", textContent: this.name(font) }), sample);
      item.dataset.font = font;
      return item;
    }));
    if (!this.list.firstChild) this.list.textContent = this.t("noFonts");
  }

  private itemAt(event: Event): HTMLElement | null {
    return (event.target as Element).closest<HTMLElement>("[data-font]");
  }

  private mark(item: HTMLElement | null, glide = false): void {
    this.marked = item;
    this.marker.move(item, glide);
    this.options.preview(item?.dataset.font ?? null);
  }

  private move(step: number): void {
    const items = [...this.list.querySelectorAll<HTMLElement>("[data-font]")];
    if (items.length === 0) return;
    const from = this.marked ? items.indexOf(this.marked) : step > 0 ? -1 : 0;
    const item = items[(from + step + items.length) % items.length]!;
    this.mark(item, true);
  }

  private choose(item: HTMLElement): void {
    this.options.choose(item.dataset.font!);
    this.close();
    this.label();
  }
}
