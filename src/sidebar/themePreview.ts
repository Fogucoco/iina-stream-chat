import type { Translate } from "../core/i18n";
import type { Settings } from "../core/settings";
import { brightnessOf, COLOR_KEYS, surfaceOf, themeStyle, type ThemeColors, type ThemeLayout } from "../core/themes";
import { demoFrame, demoRows } from "./demo";
import { make } from "./dom";

export function applyTheme(element: HTMLElement, colors: ThemeColors, layout: ThemeLayout, fontSize: number): void {
  for (const [name, value] of Object.entries(themeStyle(colors, layout, fontSize))) element.style.setProperty(name, value);
  // The style sheet treats these colors differently.
  element.dataset.gradients = COLOR_KEYS.filter((key) => colors.gradients?.[key]).join(" ");
  element.toggleAttribute("data-translucent", Boolean(colors.transparency));
  element.toggleAttribute("data-clear", colors.transparency === 100);
  element.dataset.brightness = brightnessOf(colors);
}

/** Short messages that show every color: emotes, a link, highlights and an announcement. */
const FEW = new Set(["mira", "helper", "firsttimer", "viewer42"]);

/** Sample messages in the look of a theme: of every kind, or only a few for a small space. */
export class ThemePreview {
  readonly element = make("div", { className: "preview" });
  /** What the names were drawn for. */
  private drawn = "";

  constructor(private readonly t: Translate, private readonly few = false) {}

  show(colors: ThemeColors, layout: ThemeLayout, settings: Settings): void {
    applyTheme(this.element, colors, layout, settings.chatFontSize);
    // Only names need new rows; everything else follows the CSS properties.
    const { names, nameContrast } = colors;
    const state = JSON.stringify([brightnessOf(colors), names, nameContrast, nameContrast && surfaceOf(colors), colors.gradients?.names]);
    if (state === this.drawn) return;
    this.drawn = state;
    const { scrollTop } = this;
    this.element.replaceChildren(...demoFrame(demoRows(settings, colors, this.t, this.few ? FEW : null), this.t));
    this.scrollTop = scrollTop;
  }

  get scrollTop(): number {
    return this.element.querySelector(".messages")?.scrollTop ?? 0;
  }

  set scrollTop(value: number) {
    const messages = this.element.querySelector(".messages");
    if (messages) messages.scrollTop = value;
  }

  /** Emotes would keep moving. The next `show` draws the messages again. */
  clear(): void {
    this.drawn = "";
    this.element.replaceChildren();
  }
}
