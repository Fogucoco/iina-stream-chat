import type { TextKey, Translate } from "../core/i18n";
import type { Settings } from "../core/settings";
import {
  brightnessOf, BUILT_IN_THEMES, contrast, copyTheme, DEFAULT_THEME, EXTRA_COLORS, exportTheme, findTheme, LAYOUT_LIMITS, MAIN_COLORS,
  MODES, newTheme, parseColor, READABLE_CONTRAST, readTheme, resolveColors, SYSTEM_FONTS, themeStyle, withColor,
  type ExtraColor, type MainColor, type Mode, type SystemFont, type Theme, type ThemeColors, type ThemeLayout,
} from "../core/themes";
import { demoFrame, demoRows } from "./demo";
import { confirmButton, make } from "./dom";

interface ThemePanelOptions {
  settings(): Settings;
  /** The mode in use now. */
  mode(): Mode;
  change(settings: Settings): void;
  close(): void;
  saveFile(name: string, json: string): void;
  /** The answer goes to `importText`. */
  chooseFile(): void;
  /** The answer goes to `setFonts`. */
  askFonts(): void;
}

const SAVE_DELAY_MS = 400;
const COPIED_MS = 1500;
const FLASH_MS = 800;
const SLOTS = { dark: "darkTheme", light: "lightTheme" } as const;
const FLAGS = ["inset", "bar", "hover", "smallTime", "dimHistory", "separators", "alternate"] as const;

export function applyTheme(element: HTMLElement, colors: ThemeColors, layout: ThemeLayout, fontSize: number): void {
  for (const [name, value] of Object.entries(themeStyle(colors, layout, fontSize))) element.style.setProperty(name, value);
}

/** Which color an element of the preview shows. */
function colorAt(target: Element): MainColor | ExtraColor | null {
  if (target.closest(".link")) return "link";
  if (target.closest(".active, .viewers")) return "accent";
  if (target.closest("button, .demoInput")) return "control";
  if (target.closest(".info, .time, .header, .reply, .row.system")) return "muted";
  if (target.closest(".body")) return "text";
  return target.closest(".name, .badge") ? null : "background";
}

/**
 * The pages where the user makes themes: first a choice of how to start, then the editor with a
 * preview of everything. Which themes are in use is up to the settings page.
 */
export class ThemePanel {
  private theme: Theme = BUILT_IN_THEMES[0]!;
  /** The version being edited. */
  private mode: Mode = "dark";
  private previewBrightness: Mode | null = null;
  /** Null until IINA answers. */
  private fonts: string[] | null = null;
  private readonly importField = make("textarea", { rows: 4, spellcheck: false });
  private readonly saveError = make("p", { className: "error" });
  private saveTimer = 0;
  private readonly preview = make("div", { className: "preview" });
  private readonly controls = make("div", { className: "themeControls" });
  private readonly title = make("span", { className: "themeName" });
  private readonly versionSwitch = make("span", { className: "versions" });

  constructor(private readonly root: HTMLElement, private readonly t: Translate, private readonly options: ThemePanelOptions) {
    this.preview.onclick = (event) => {
      const key = colorAt(event.target as Element);
      if (key) this.showColor(key);
    };
  }

  /** The first page: the user's themes, and the ways to make another one. */
  open(): void {
    const { t, options } = this;
    this.save();
    this.preview.replaceChildren();
    const { themes } = options.settings();

    const source = make("select", {}, ...[...BUILT_IN_THEMES, ...themes].map(({ id, name }) =>
      make("option", { value: id, textContent: name })));
    source.setAttribute("aria-label", t("copyTheme"));

    this.controls.replaceChildren(
      ...(themes.length ? [make("section", {}, make("h2", { textContent: t("myThemes") }), ...themes.map((theme) =>
        make("div", { className: "field" }, make("span", { className: "themeName", textContent: theme.name }),
          this.button("editTheme", () => this.openEditor(theme)))))] : []),
      make("section", {}, make("h2", { textContent: t("newTheme") }),
        make("div", { className: "field" }, t("newThemeHint"),
          this.button("create", () => this.add(newTheme(t("newThemeName"), themes))))),
      make("section", {}, make("h2", { textContent: t("copyTheme") }),
        make("div", { className: "field" }, source,
          this.button("copy", () => this.add(copyTheme(findTheme(source.value, themes)!, themes))))),
      this.import(),
    );
    this.show(t("settings"), () => options.close(), t("themes"), this.controls);
  }

  private openEditor(theme: Theme): void {
    this.theme = theme;
    this.mode = theme.modes.includes(this.options.mode()) ? this.options.mode() : theme.modes[0]!;
    this.previewBrightness = null;
    this.saveError.textContent = "";
    if (!this.fonts) this.options.askFonts();
    this.show(this.t("themes"), () => this.open(), theme.name, this.preview, this.controls);
    this.root.querySelector(".themeBar")!.append(this.versionSwitch);
    this.drawPreview();
    this.drawControls();
    this.preview.scrollTop = 0;
  }

  private show(backTo: string, goBack: () => void, title: string, ...content: HTMLElement[]): void {
    const back = make("button", { type: "button", textContent: `‹ ${backTo}` });
    back.onclick = goBack;
    this.title.textContent = title;
    this.root.classList.add("themes");
    this.root.replaceChildren(make("div", { className: "themeBar" }, back, this.title), ...content);
    this.controls.scrollTop = 0;
  }

  /** Leaves the settings, or goes back to their first page. */
  leave(): void {
    this.save();
    this.preview.replaceChildren();
    this.root.classList.remove("themes");
  }

  private drawPreview(): void {
    const settings = this.options.settings();
    const colors = this.theme.colors[this.mode];
    applyTheme(this.preview, colors, this.theme.layout, settings.chatFontSize);
    this.preview.classList.toggle("off", !this.theme.modes.includes(this.mode));
    // Only names depend on the brightness; everything else follows the CSS properties.
    const brightness = brightnessOf(colors);
    if (brightness === this.previewBrightness) return;
    this.previewBrightness = brightness;
    this.preview.replaceChildren(...demoFrame(demoRows(settings, brightness, this.t), this.t));
  }

  private edit(change: Partial<Theme>): void {
    this.theme = { ...this.theme, ...change };
    this.drawPreview();
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), SAVE_DELAY_MS);
  }

  private save(): void {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    const settings = this.options.settings();
    this.options.change({ ...settings, themes: settings.themes.map((theme) => (theme.id === this.theme.id ? this.theme : theme)) });
  }

  private add(theme: Theme): void {
    const settings = this.options.settings();
    this.options.change({ ...settings, themes: [...settings.themes, theme] });
    this.openEditor(theme);
  }

  private remove(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    const settings = this.options.settings();
    const next = { ...settings, themes: settings.themes.filter(({ id }) => id !== this.theme.id) };
    for (const mode of MODES) {
      if (next[SLOTS[mode]] === this.theme.id) next[SLOTS[mode]] = DEFAULT_THEME;
    }
    this.options.change(next);
    this.open();
  }

  private button(label: TextKey, act: () => void): HTMLButtonElement {
    const button = make("button", { type: "button", textContent: this.t(label) });
    button.onclick = act;
    return button;
  }

  private drawControls(): void {
    const { t } = this;
    this.controls.replaceChildren(
      this.name(),
      this.versions(),
      this.layout(),
      make("details", {}, make("summary", { textContent: t("exportTheme") }),
        make("div", { className: "buttons" }, this.copyText(),
          this.button("saveThemeFile", () => this.options.saveFile(this.theme.name, exportTheme(this.theme)))), this.saveError),
      confirmButton(t("deleteTheme"), t("deleteThemeConfirm"), () => this.remove()),
    );
  }

  /** Switches between the dark and the light version, and turns each of them on or off. */
  private versions(): HTMLElement {
    const { t } = this;
    const root = make("section");
    const draw = () => {
      const { modes } = this.theme;
      this.versionSwitch.replaceChildren(...MODES.map((mode) => {
        const button = this.button(mode === "dark" ? "versionDark" : "versionLight", () => {
          this.mode = mode;
          this.drawPreview();
          draw();
        });
        button.classList.toggle("active", mode === this.mode);
        button.classList.toggle("off", !modes.includes(mode));
        button.setAttribute("aria-pressed", String(mode === this.mode));
        return button;
      }));

      const on = modes.includes(this.mode);
      const input = make("input", { type: "checkbox", checked: on });
      // Without any version there would be nothing to show.
      input.disabled = on && modes.length === 1;
      input.onchange = () => {
        this.edit({ modes: MODES.filter((mode) => (mode === this.mode ? input.checked : modes.includes(mode))) });
        draw();
      };
      const label = make("label", { className: "check" }, input, t(this.mode === "dark" ? "hasDark" : "hasLight"));
      if (input.disabled) label.title = t("needVersion");
      root.replaceChildren(label, ...(on ? [this.colors()] : []));
    };
    draw();
    return root;
  }

  private name(): HTMLElement {
    const input = make("input", { type: "text", value: this.theme.name, maxLength: 40, spellcheck: false, autocomplete: "off" });
    input.oninput = () => {
      const name = input.value.trim();
      if (!name) return;
      this.edit({ name });
      this.title.textContent = name;
    };
    input.onblur = () => (input.value = this.theme.name);
    return make("label", { className: "field" }, this.t("themeName"), input);
  }

  private colors(): HTMLElement {
    const { t } = this;
    const warning = make("p", { className: "error" });
    const updates: (() => void)[] = [];
    const update = () => {
      for (const one of updates) one();
      const { background, text } = this.theme.colors[this.mode];
      warning.textContent = contrast(background, text) < READABLE_CONTRAST ? t("lowContrast") : "";
    };

    const row = (key: MainColor | ExtraColor): HTMLElement => {
      const hex = make("input", { type: "text", className: "hex", maxLength: 7, spellcheck: false, autocomplete: "off" });
      const picker = make("input", { type: "color" });
      const auto = make("button", { type: "button", textContent: t("autoColor"), title: t("autoColorHint") });
      const extra = (EXTRA_COLORS as readonly string[]).includes(key);
      const set = (color: string | undefined) => {
        this.edit({ colors: { ...this.theme.colors, [this.mode]: withColor(this.theme.colors[this.mode], key, color) } });
        update();
      };
      picker.oninput = () => set(picker.value);
      hex.oninput = () => {
        const color = parseColor(hex.value);
        if (color && hex.value.replace("#", "").length === 6) set(color);
      };
      hex.onchange = () => {
        const color = parseColor(hex.value);
        if (color) set(color);
        hex.value = resolveColors(this.theme.colors[this.mode])[key];
      };
      auto.onclick = () => set(undefined);
      updates.push(() => {
        const color = resolveColors(this.theme.colors[this.mode])[key];
        picker.value = color;
        if (document.activeElement !== hex) hex.value = color;
        auto.classList.toggle("active", extra && !this.theme.colors[this.mode][key]);
      });
      for (const input of [hex, picker]) input.setAttribute("aria-label", t(`color_${key}`));
      // Not a label: a click on its text would press the first control, "Auto".
      const element = make("div", { className: "field" }, t(`color_${key}`),
        make("span", { className: "color" }, ...(extra ? [auto] : []), hex, picker));
      element.dataset.color = key;
      return element;
    };

    const section = make("div", {},
      make("p", { className: "hint", textContent: t("previewHint") }),
      ...MAIN_COLORS.map(row),
      warning,
      make("details", {}, make("summary", { textContent: t("moreColors") }), ...EXTRA_COLORS.map(row)),
    );
    update();
    return section;
  }

  setFonts(names: string[]): void {
    this.fonts = names;
    const select = this.controls.querySelector<HTMLSelectElement>("select.font");
    if (select) this.fillFonts(select);
  }

  private fillFonts(select: HTMLSelectElement): void {
    const { t, fonts } = this;
    const { font } = this.theme.layout;
    const system = Object.keys(SYSTEM_FONTS) as SystemFont[];
    const names = [...(fonts ?? [])].sort((a, b) => a.localeCompare(b));
    const known = names.includes(font) || (system as string[]).includes(font);
    const option = (value: string, text = value) => make("option", { value, textContent: text });
    select.replaceChildren(
      // The theme can come from another Mac, and built-in ones name fonts of the websites.
      ...(known ? [] : [option(font, fonts?.length ? t("fontMissing", font) : font)]),
      make("optgroup", { label: "macOS" }, ...system.map((id) => option(id, t(`font_${id}`)))),
      ...(names.length ? [make("optgroup", { label: t("installedFonts") }, ...names.map((name) => option(name)))] : []),
    );
    select.value = font;
  }

  notSaved(): void {
    this.saveError.textContent = this.t("themeNotSaved");
  }

  /** Puts the text of a theme file into the import field. */
  importText(text: string): void {
    this.importField.value = text || "?";
    this.importField.dispatchEvent(new Event("input"));
  }

  private layout(): HTMLElement {
    const { t } = this;
    const set = (change: Partial<ThemeLayout>) => this.edit({ layout: { ...this.theme.layout, ...change } });
    const font = make("select", { className: "font" });
    font.onchange = () => set({ font: font.value });
    this.fillFonts(font);

    const range = (key: keyof typeof LAYOUT_LIMITS, step: number) => {
      const [min, max] = LAYOUT_LIMITS[key];
      const limits = { min: String(min), max: String(max), step: String(step) };
      const slider = make("input", { type: "range", ...limits });
      const number = make("input", { type: "number", ...limits });
      slider.value = number.value = String(this.theme.layout[key]);
      for (const input of [slider, number]) input.setAttribute("aria-label", t(key));
      slider.oninput = () => {
        number.value = slider.value;
        set({ [key]: Number(slider.value) });
      };
      number.oninput = () => {
        const value = Number(number.value);
        if (number.value === "" || value < min || value > max) return;
        slider.value = number.value;
        set({ [key]: value });
      };
      number.onchange = () => {
        const value = number.value === "" ? this.theme.layout[key] : Math.min(max, Math.max(min, Number(number.value)));
        slider.value = number.value = String(value);
        set({ [key]: value });
      };
      return make("div", { className: "field" }, t(key), make("span", { className: "range" }, slider, number));
    };
    const flag = (key: (typeof FLAGS)[number]) => {
      const input = make("input", { type: "checkbox", checked: this.theme.layout[key] });
      input.onchange = () => set({ [key]: input.checked });
      return make("label", { className: "check" }, input, t(`layout_${key}`));
    };
    return make("details", {},
      make("summary", { textContent: t("themeLayout") }),
      make("label", { className: "field" }, t("font"), font),
      range("lineHeight", 0.01), range("spacing", 1),
      ...FLAGS.map(flag),
    );
  }

  private copyText(): HTMLElement {
    const button = this.button("copyThemeText", () => {
      const text = make("textarea", { value: exportTheme(this.theme), className: "offscreen" });
      document.body.append(text);
      text.select();
      const copied = document.execCommand("copy");
      text.remove();
      if (!copied) return;
      button.textContent = this.t("copied");
      setTimeout(() => (button.textContent = this.t("copyThemeText")), COPIED_MS);
    });
    return button;
  }

  private import(): HTMLElement {
    const { t } = this;
    const field = this.importField;
    field.value = "";
    field.placeholder = t("importHint");
    const name = make("input", { type: "text", maxLength: 40, spellcheck: false, autocomplete: "off" });
    const error = make("p", { className: "error" });
    const button = this.button("import", () => {
      const theme = readTheme(field.value);
      if (!theme) return;
      this.add(copyTheme({ ...theme, name: name.value.trim() || theme.name }, this.options.settings().themes));
    });
    button.disabled = true;
    let suggested = "";
    field.oninput = () => {
      const theme = readTheme(field.value);
      button.disabled = !theme;
      error.textContent = theme || !field.value.trim() ? "" : t("importFailed");
      // Offer the theme's own name, but keep one that the user has typed.
      if (theme && name.value === suggested) name.value = suggested = theme.name;
    };
    const section = make("section", {}, make("h2", { textContent: t("importTheme") }), field, error,
      this.button("chooseFile", () => this.options.chooseFile()),
      make("label", { className: "field" }, t("themeName"), name), button);
    section.ondragover = (event) => event.preventDefault();
    section.ondrop = (event) => {
      const file = event.dataTransfer?.files[0];
      if (!file) return;
      event.preventDefault();
      void file.text().then((text) => this.importText(text));
    };
    return section;
  }

  /** Shows the color that the user clicked in the preview. */
  private showColor(key: MainColor | ExtraColor): void {
    const row = this.controls.querySelector<HTMLElement>(`[data-color="${key}"]`);
    if (!row) return;
    const details = row.closest("details");
    if (details) details.open = true;
    row.scrollIntoView({ block: "center" });
    row.classList.add("flash");
    setTimeout(() => row.classList.remove("flash"), FLASH_MS);
  }
}
