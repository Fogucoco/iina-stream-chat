import type { TextKey, Translate } from "../core/i18n";
import type { Settings } from "../core/settings";
import {
  BUILT_IN_THEMES, contrast, copyTheme, DEFAULT_THEMES, EXTRA_COLORS, exportTheme, findTheme, FONTS, importTheme, isBuiltIn,
  LAYOUT_LIMITS, MAIN_COLORS, modeOf, parseColor, READABLE_CONTRAST, resolveColors, themeStyle, withColor,
  type ExtraColor, type Font, type MainColor, type Mode, type Theme, type ThemeLayout,
} from "../core/themes";
import { demoFrame, demoRows } from "./demo";
import { confirmButton, groupedSelect, make } from "./dom";

interface ThemePanelOptions {
  settings(): Settings;
  change(settings: Settings): void;
  close(): void;
  saveFile(name: string, json: string): void;
}

const SAVE_DELAY_MS = 400;
const COPIED_MS = 1500;
const FLASH_MS = 800;
const SLOTS = { dark: "darkTheme", light: "lightTheme" } as const;
const FLAGS = ["inset", "bar", "hover", "smallTime", "dimHistory", "separators", "alternate"] as const;

export function applyTheme(element: HTMLElement, theme: Theme, fontSize: number): void {
  for (const [name, value] of Object.entries(themeStyle(theme, fontSize))) element.style.setProperty(name, value);
}

/** All themes for a list, the dark and the light ones apart. */
export function themeGroups(themes: Theme[], t: Translate): [string, [string, string][]][] {
  const all = [...BUILT_IN_THEMES, ...themes];
  const of = (mode: Mode) => all.filter((theme) => modeOf(theme) === mode).map(({ id, name }): [string, string] => [id, name]);
  return [[t("darkThemes"), of("dark")], [t("lightThemes"), of("light")]];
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

/** The page where the user looks through themes and makes their own, with a preview of everything. */
export class ThemePanel {
  private theme: Theme = BUILT_IN_THEMES[0]!;
  private previewMode: Mode | null = null;
  private saveTimer = 0;
  private readonly preview = make("div", { className: "preview" });
  private readonly controls = make("div", { className: "themeControls" });

  constructor(private readonly root: HTMLElement, private readonly t: Translate, private readonly options: ThemePanelOptions) {
    this.preview.onclick = (event) => {
      const key = colorAt(event.target as Element);
      if (key) this.showColor(key);
    };
  }

  open(id: string): void {
    const { t, options } = this;
    const settings = options.settings();
    this.theme = findTheme(id, settings.themes) ?? BUILT_IN_THEMES[0]!;
    this.previewMode = null;

    const back = make("button", { type: "button", textContent: `‹ ${t("settings")}` });
    back.onclick = () => {
      this.save();
      options.close();
    };
    const select = groupedSelect(themeGroups(settings.themes, t), this.theme.id);
    select.setAttribute("aria-label", t("theme"));
    select.onchange = () => {
      this.save();
      this.open(select.value);
    };
    this.root.classList.add("themes");
    this.root.replaceChildren(
      make("div", { className: "themeBar" }, back, select),
      this.preview,
      this.controls,
    );
    this.drawPreview();
    this.drawControls();
    this.preview.scrollTop = 0;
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
    const mode = modeOf(this.theme);
    applyTheme(this.preview, this.theme, settings.fontSize);
    // Only names depend on the mode; everything else follows the CSS properties.
    if (mode === this.previewMode) return;
    this.previewMode = mode;
    this.preview.replaceChildren(...demoFrame(demoRows(settings, mode, this.t), this.t));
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

  private add(theme: Theme, replaced?: string): void {
    this.save();
    const settings = this.options.settings();
    const next = { ...settings, themes: [...settings.themes, theme] };
    // A copy takes the place of its original, so that changes show in the chat at once.
    for (const slot of Object.values(SLOTS)) if (next[slot] === replaced) next[slot] = theme.id;
    this.options.change(next);
    this.open(theme.id);
  }

  private remove(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    const settings = this.options.settings();
    const next = { ...settings, themes: settings.themes.filter(({ id }) => id !== this.theme.id) };
    for (const mode of ["dark", "light"] as const) {
      if (next[SLOTS[mode]] === this.theme.id) next[SLOTS[mode]] = DEFAULT_THEMES[mode];
    }
    this.options.change(next);
    this.open(next[SLOTS[modeOf(this.theme)]]);
  }

  private button(label: TextKey, act: () => void): HTMLButtonElement {
    const button = make("button", { type: "button", textContent: this.t(label) });
    button.onclick = act;
    return button;
  }

  private drawControls(): void {
    const { t, theme } = this;
    const own = !isBuiltIn(theme.id);
    const copy = this.button("copyTheme", () => this.add(copyTheme(this.theme, this.options.settings().themes), this.theme.id));
    this.controls.replaceChildren(
      this.slots(),
      ...(own ? [
        this.name(),
        this.colors(),
        this.layout(),
        make("div", { className: "buttons" }, copy, this.copyText(),
          this.button("saveThemeFile", () => this.options.saveFile(this.theme.name, exportTheme(this.theme)))),
      ] : [
        make("p", { className: "hint", textContent: t("builtInTheme") }),
        make("div", { className: "buttons" }, copy),
      ]),
      this.import(),
      ...(own ? [confirmButton(t("deleteTheme"), t("deleteThemeConfirm"), () => this.remove())] : []),
    );
  }

  private slots(): HTMLElement {
    const buttons = (["dark", "light"] as const).map((mode) => {
      const button = this.button(mode === "dark" ? "forDark" : "forLight", () => {
        this.save();
        this.options.change({ ...this.options.settings(), [SLOTS[mode]]: this.theme.id });
        update();
      });
      return { mode, button };
    });
    const update = () => {
      for (const { mode, button } of buttons) {
        const on = this.options.settings()[SLOTS[mode]] === this.theme.id;
        button.classList.toggle("active", on);
        button.setAttribute("aria-pressed", String(on));
      }
    };
    update();
    return make("div", { className: "field" }, this.t("useTheme"), make("span", { className: "buttons" }, ...buttons.map(({ button }) => button)));
  }

  private name(): HTMLElement {
    const input = make("input", { type: "text", value: this.theme.name, maxLength: 40, spellcheck: false, autocomplete: "off" });
    input.oninput = () => {
      const name = input.value.trim();
      if (!name) return;
      this.edit({ name });
      const option = this.root.querySelector<HTMLOptionElement>(`.themeBar option[value="${this.theme.id}"]`);
      if (option) option.textContent = name;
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
      const { background, text } = this.theme.colors;
      warning.textContent = contrast(background, text) < READABLE_CONTRAST ? t("lowContrast") : "";
    };

    const row = (key: MainColor | ExtraColor): HTMLElement => {
      const hex = make("input", { type: "text", className: "hex", maxLength: 7, spellcheck: false, autocomplete: "off" });
      const picker = make("input", { type: "color" });
      const auto = make("button", { type: "button", textContent: t("autoColor"), title: t("autoColorHint") });
      const extra = (EXTRA_COLORS as readonly string[]).includes(key);
      const set = (color: string | undefined) => {
        this.edit({ colors: withColor(this.theme.colors, key, color) });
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
        hex.value = resolveColors(this.theme.colors)[key];
      };
      auto.onclick = () => set(undefined);
      updates.push(() => {
        const color = resolveColors(this.theme.colors)[key];
        picker.value = color;
        if (document.activeElement !== hex) hex.value = color;
        auto.classList.toggle("active", extra && !this.theme.colors[key]);
      });
      for (const input of [hex, picker]) input.setAttribute("aria-label", t(`color_${key}`));
      // Not a label: a click on its text would press the first control, "Auto".
      const element = make("div", { className: "field" }, t(`color_${key}`),
        make("span", { className: "color" }, ...(extra ? [auto] : []), hex, picker));
      element.dataset.color = key;
      return element;
    };

    const section = make("section", {},
      make("p", { className: "hint", textContent: t("previewHint") }),
      ...MAIN_COLORS.map(row),
      warning,
      make("details", {}, make("summary", { textContent: t("moreColors") }), ...EXTRA_COLORS.map(row)),
    );
    update();
    return section;
  }

  private layout(): HTMLElement {
    const { t } = this;
    const set = (change: Partial<ThemeLayout>) => this.edit({ layout: { ...this.theme.layout, ...change } });
    const font = make("select", {}, ...Object.keys(FONTS).map((id) => make("option", { value: id, textContent: t(`font_${id as Font}`) })));
    font.value = this.theme.layout.font;
    font.onchange = () => set({ font: font.value as Font });

    const range = (key: keyof typeof LAYOUT_LIMITS, step: number) => {
      const [min, max] = LAYOUT_LIMITS[key];
      const input = make("input", { type: "range", min: String(min), max: String(max), step: String(step) });
      input.value = String(this.theme.layout[key]);
      input.oninput = () => set({ [key]: Number(input.value) });
      return make("label", { className: "field" }, t(key), input);
    };
    const flag = (key: (typeof FLAGS)[number]) => {
      const input = make("input", { type: "checkbox", checked: this.theme.layout[key] });
      input.onchange = () => set({ [key]: input.checked });
      return make("label", { className: "check" }, input, t(`layout_${key}`));
    };
    return make("details", {},
      make("summary", { textContent: t("themeLayout") }),
      make("label", { className: "field" }, t("font"), font),
      range("textSize", 1.25), range("lineHeight", 0.01), range("spacing", 1),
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
    const field = make("textarea", { rows: 3, placeholder: t("importHint"), spellcheck: false });
    const error = make("p", { className: "error" });
    const read = (text: string) => {
      const theme = importTheme(text, this.options.settings().themes);
      if (theme) return this.add(theme);
      error.textContent = text.trim() ? t("importFailed") : "";
    };
    field.oninput = () => read(field.value);
    const section = make("details", {}, make("summary", { textContent: t("importTheme") }), field, error);
    section.ondragover = (event) => event.preventDefault();
    section.ondrop = (event) => {
      const file = event.dataTransfer?.files[0];
      if (!file) return;
      event.preventDefault();
      void file.text().then(read);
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
