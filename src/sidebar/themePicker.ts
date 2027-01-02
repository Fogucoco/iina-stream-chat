import type { Translate } from "../core/i18n";
import type { Settings } from "../core/settings";
import { colorImage, colorsFor, MAIN_COLORS, type Mode, type Theme } from "../core/themes";
import { make } from "./dom";
import { fold, isOpen } from "./expand";
import { Marker } from "./marker";
import { ThemePreview } from "./themePreview";

interface ThemePickerOptions {
  label: string;
  themes: Theme[];
  chosen: string;
  settings(): Settings;
  /** The version to show. */
  mode(): Mode;
  choose(id: string): void;
}

/** A list of themes with a preview of the one under the pointer, which the menus of macOS cannot show. */
export class ThemePicker {
  private static opened: ThemePicker | null = null;

  readonly toggle = make("button", { type: "button", className: "pickerButton" });
  private readonly list = make("div", { className: "themeList" });
  private readonly marker = new Marker(this.list);
  private readonly preview: ThemePreview;
  /** Points from the preview to its theme in the list. */
  private readonly arrow = make("div", { className: "arrow" });
  /** Goes below the row with the button. */
  readonly popup: HTMLElement;
  private chosen: Theme;
  private marked: Theme;

  constructor(t: Translate, private readonly options: ThemePickerOptions) {
    const { toggle, list } = this;
    this.chosen = this.marked = options.themes.find(({ id }) => id === options.chosen) ?? options.themes[0]!;
    this.preview = new ThemePreview(t, true);
    this.popup = make("div", { className: "themePopup", hidden: true }, list,
      make("div", { className: "bubble" }, this.arrow, this.preview.element));
    list.onscroll = () => this.point();
    list.setAttribute("role", "listbox");
    list.append(...options.themes.map((theme) => {
      const colors = colorsFor(theme, options.mode());
      const palette = make("span", { className: "palette" }, ...MAIN_COLORS.map((key) => {
        const color = make("span");
        color.style.background = colorImage(colors, key);
        return color;
      }));
      const item = make("div", {}, make("span", { className: "themeName", textContent: theme.name }), palette);
      item.setAttribute("role", "option");
      item.onmouseenter = () => this.mark(theme);
      item.onclick = () => this.choose(theme);
      return item;
    }));
    // The button keeps the focus, so that the keys go on working.
    this.popup.onmousedown = (event) => event.preventDefault();
    toggle.onclick = () => (isOpen(this.popup) ? this.close() : this.open());
    toggle.onkeydown = (event) => {
      if (!isOpen(this.popup)) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) this.move(step);
      else if (event.key === "Enter") this.choose(this.marked);
      else if (event.key === "Escape") this.close();
      else return;
      event.preventDefault();
    };
    this.update();
  }

  get value(): string {
    return this.chosen.id;
  }

  private update(): void {
    const { toggle, popup, list, options, chosen } = this;
    toggle.textContent = chosen.name;
    toggle.setAttribute("aria-label", `${options.label}: ${chosen.name}`);
    toggle.setAttribute("aria-expanded", String(isOpen(popup)));
    toggle.classList.toggle("active", isOpen(popup));
    options.themes.forEach((theme, i) => {
      list.children[i]!.classList.toggle("chosen", theme === chosen);
      list.children[i]!.setAttribute("aria-selected", String(theme === chosen));
    });
  }

  private open(): void {
    ThemePicker.opened?.close();
    ThemePicker.opened = this;
    fold(this.popup, true, { keepInSight: true });
    this.update();
    this.mark(this.chosen);
    this.preview.scrollTop = 0;
    this.toggle.focus({ preventScroll: true });
    // Only inside the list: the page itself should stay where it is.
    const item = this.item(this.chosen);
    this.list.scrollTop = item.offsetTop - (this.list.clientHeight - item.offsetHeight) / 2;
  }

  private close(): void {
    ThemePicker.opened = null;
    fold(this.popup, false, { done: () => this.preview.clear() });
    this.update();
  }

  private item(theme: Theme): HTMLElement {
    return this.list.children[this.options.themes.indexOf(theme)] as HTMLElement;
  }

  /** The preview stays when the pointer leaves the list, so that it can be scrolled. */
  private mark(theme: Theme, glide = false): void {
    this.marked = theme;
    this.marker.move(this.item(theme), glide);
    this.point();
    this.preview.show(colorsFor(theme, this.options.mode()), theme.layout, this.options.settings());
  }

  private point(): void {
    const { list, arrow } = this;
    const item = this.item(this.marked);
    const top = item.offsetTop + item.offsetHeight / 2 - list.scrollTop;
    // The theme can be scrolled out of sight.
    arrow.hidden = top < 0 || top > list.clientHeight;
    arrow.style.top = `${top}px`;
  }

  private move(step: number): void {
    const { themes } = this.options;
    const next = themes[(themes.indexOf(this.marked) + step + themes.length) % themes.length]!;
    this.mark(next, true);
  }

  private choose(theme: Theme): void {
    this.chosen = theme;
    this.close();
    this.options.choose(theme.id);
  }
}
