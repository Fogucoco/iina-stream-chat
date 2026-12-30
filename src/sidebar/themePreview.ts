import type { Translate } from "../core/i18n";
import type { Settings } from "../core/settings";
import { brightnessOf, themeStyle, type Mode, type ThemeColors, type ThemeLayout } from "../core/themes";
import { demoFrame, demoRows } from "./demo";
import { make } from "./dom";

export function applyTheme(element: HTMLElement, colors: ThemeColors, layout: ThemeLayout, fontSize: number): void {
  for (const [name, value] of Object.entries(themeStyle(colors, layout, fontSize))) element.style.setProperty(name, value);
}

/** Short messages that show every color: emotes, a link, highlights and an announcement. */
const FEW = new Set(["mira", "helper", "firsttimer", "viewer42"]);

/** Sample messages in the look of a theme: of every kind, or only a few for a small space. */
export class ThemePreview {
  readonly element = make("div", { className: "preview" });
  private brightness: Mode | null = null;

  constructor(private readonly t: Translate, private readonly few = false) {}

  show(colors: ThemeColors, layout: ThemeLayout, settings: Settings): void {
    applyTheme(this.element, colors, layout, settings.chatFontSize);
    // Only names depend on the brightness; everything else follows the CSS properties.
    const brightness = brightnessOf(colors);
    if (brightness === this.brightness) return;
    this.brightness = brightness;
    this.element.replaceChildren(...demoFrame(demoRows(settings, brightness, this.t, this.few ? FEW : null), this.t));
  }

  /** Emotes would keep moving. The next `show` draws the messages again. */
  clear(): void {
    this.brightness = null;
    this.element.replaceChildren();
  }
}
