import type { TextKey, Translate } from "../core/i18n";
import { repairThemes, type Settings } from "../core/settings";
import {
  ALL_BUILT_IN, ANGLE_LIMITS, BUILT_IN_THEMES, contrast, copyTheme, DEFAULT_THEME, EXTRA_COLORS, exportTheme, findTheme, mergeThemes, NAME_CONTRAST_LIMITS, SPACING_LIMITS, MAIN_COLORS,
  MODES, newTheme, parseColor, READABLE_CONTRAST, readTheme, resolveColors, STOP_LIMITS, suggestGradient, surfaceOf, TRANSPARENCY_LIMITS, withColor, withGlass, withGradient,
  type ColorKey, type Gradient, type Mode, type Theme, type ThemeColors, type ThemeLayout,
} from "../core/themes";
import { confirmButton, copyButton, glideAndPointTo, make, pageBar, stopGliding } from "./dom";
import { fold, openDetails } from "./expand";
import { FontPicker } from "./fontPicker";
import { turnPage } from "./page";
import { ThemePicker } from "./themePicker";
import { ThemePreview } from "./themePreview";

interface ThemePanelOptions {
  settings(): Settings;
  /** The mode in use now. */
  mode(): Mode;
  change(settings: Settings): void;
  close(): void;
}

const SAVE_DELAY_MS = 400;
const FLAGS = ["inset", "bar", "hover", "smallTime", "dimHistory", "separators", "alternate"] as const;

/** Which color an element of the preview shows. */
function colorAt(target: Element): ColorKey | null {
  if (target.closest(".name, .mention")) return "names";
  if (target.closest(".link")) return "link";
  if (target.closest(".active, .viewers")) return "accent";
  if (target.closest("button, .demoInput")) return "control";
  if (target.closest(".info, .time, .header, .reply, .row.system")) return "muted";
  if (target.closest(".body")) return "text";
  return target.closest(".badge") ? null : "background";
}

/**
 * The pages where the user makes themes: first a choice of how to start, then the editor with a
 * preview of everything. Which themes are in use is up to the settings page.
 */
export class ThemePanel {
  private theme: Theme = BUILT_IN_THEMES[0]!;
  /** The version being edited. */
  private mode: Mode = "dark";
  /** What the user turned off, in case they turn it on again. */
  private readonly oldGradients = new Map<string, Gradient>();
  private saveTimer = 0;
  private readonly preview: ThemePreview;
  private readonly controls = make("div", { className: "themeControls" });
  /** What the user copies to share the theme. */
  private readonly exported = make("textarea", { readOnly: true, spellcheck: false, className: "exported" });
  private readonly title = make("span", { className: "themeName" });

  constructor(private readonly root: HTMLElement, private readonly t: Translate, private readonly options: ThemePanelOptions) {
    this.preview = new ThemePreview(t);
    this.preview.element.onclick = (event) => {
      const key = colorAt(event.target as Element);
      if (key) this.showColor(key);
    };
  }

  /** The first page: the user's themes, and the ways to make another one. */
  open(): void {
    const { t, options } = this;
    this.save();
    this.preview.clear();
    const { themes } = options.settings();

    const source = new ThemePicker(t, {
      label: t("copyTheme"),
      themes: [...ALL_BUILT_IN, ...themes],
      chosen: DEFAULT_THEME,
      settings: () => options.settings(),
      mode: () => options.mode(),
      choose: () => {},
    });

    this.controls.replaceChildren(
      ...(themes.length ? [make("section", {}, make("h2", { textContent: t("myThemes") }), ...themes.map((theme) =>
        make("div", { className: "field" }, make("span", { className: "themeName", textContent: theme.name }),
          this.button("editTheme", () => this.openEditor(theme)))))] : []),
      make("section", {}, make("h2", { textContent: t("newTheme") }),
        make("div", { className: "field" }, t("newThemeHint"),
          this.button("create", () => this.add(newTheme(t("newThemeName"), themes))))),
      make("section", {}, make("h2", { textContent: t("copyTheme") }),
        make("div", { className: "field" }, source.toggle,
          this.button("copy", () => this.add(copyTheme(findTheme(source.value, themes)!, themes)))),
        source.popup),
      this.import(),
    );
    this.show(t("settings"), () => options.close(), t("themes"), this.controls);
  }

  private openEditor(theme: Theme): void {
    turnPage(true, () => this.drawEditor(theme));
  }

  private drawEditor(theme: Theme): void {
    this.theme = theme;
    this.oldGradients.clear();
    this.mode = theme.modes.includes(this.options.mode()) ? this.options.mode() : theme.modes[0]!;
    this.show(this.t("themes"), () => turnPage(false, () => this.open()), theme.name, this.preview.element, this.controls);
    this.drawPreview();
    this.drawControls();
    this.preview.scrollTop = 0;
  }

  private show(backTo: string, goBack: () => void, title: string, ...content: HTMLElement[]): void {
    stopGliding();
    this.title.textContent = title;
    this.root.classList.add("page", "themes");
    this.root.replaceChildren(pageBar(backTo, goBack, this.title), ...content);
    this.controls.scrollTop = 0;
  }

  /** Leaves the settings, or goes back to their first page. */
  leave(): void {
    stopGliding();
    this.save();
    this.preview.clear();
    this.root.classList.remove("page", "themes");
  }

  /** `font` replaces the theme's own one for a look at it. */
  private drawPreview(font = this.theme.layout.font): void {
    this.preview.show(this.theme.colors[this.mode], { ...this.theme.layout, font }, this.options.settings());
  }

  private edit(change: Partial<Theme>): void {
    this.replace({ ...this.theme, ...change });
  }

  private replace(theme: Theme): void {
    this.theme = theme;
    this.exported.value = exportTheme(this.theme);
    this.drawPreview();
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), SAVE_DELAY_MS);
  }

  private save(): void {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    const settings = this.options.settings();
    this.options.change(repairThemes({ ...settings, themes: settings.themes.map((theme) => (theme.id === this.theme.id ? this.theme : theme)) }));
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
    this.options.change(repairThemes(next));
    turnPage(false, () => this.open());
  }

  private button(label: TextKey, act: () => void): HTMLButtonElement {
    const button = make("button", { type: "button", textContent: this.t(label) });
    button.onclick = act;
    return button;
  }

  private drawControls(): void {
    const { t } = this;
    this.exported.value = exportTheme(this.theme);
    this.controls.replaceChildren(
      this.name(),
      this.versions(),
      this.colors(),
      this.layout(),
      make("details", {}, make("summary", { textContent: t("exportTheme") }),
        this.exported, make("div", { className: "buttons" }, copyButton(this.exported, t("copyText"), t("copied")))),
      confirmButton(t("deleteTheme"), t("deleteThemeConfirm"), () => this.remove()),
    );
  }

  /** What belongs to the whole theme: which versions it has, and which one is being edited. */
  private versions(): HTMLElement {
    const { t } = this;
    const show = (mode: Mode) => {
      this.mode = mode;
      this.drawPreview();
      this.updateColors();
      update();
    };
    const buttons = MODES.map((mode) => ({ mode, button: this.button(mode === "dark" ? "versionDark" : "versionLight", () => show(mode)) }));
    const boxes = MODES.map((mode) => {
      const input = make("input", { type: "checkbox" });
      input.onchange = () => {
        const { modes } = this.theme;
        const next = MODES.filter((other) => (other === mode ? input.checked : modes.includes(other)));
        this.edit({ modes: next });
        show(next.includes(this.mode) ? this.mode : next[0]!);
      };
      return { mode, input, label: make("label", { className: "check" }, input, t(mode === "dark" ? "hasDark" : "hasLight")) };
    });
    const update = () => {
      const { modes } = this.theme;
      for (const { mode, button } of buttons) {
        button.disabled = !modes.includes(mode);
        button.classList.toggle("active", mode === this.mode);
        button.setAttribute("aria-pressed", String(mode === this.mode));
      }
      for (const { mode, input, label } of boxes) {
        input.checked = modes.includes(mode);
        // Without any version there would be nothing to show, and glass can turn dark or light at any time.
        input.disabled = Boolean(this.theme.glass) || (input.checked && modes.length === 1);
        label.title = this.theme.glass ? t("glassHint") : input.disabled ? t("needVersion") : "";
      }
    };
    update();
    const glass = make("input", { type: "checkbox", checked: Boolean(this.theme.glass) });
    glass.onchange = () => {
      this.replace(withGlass(this.theme, glass.checked));
      this.drawControls();
    };
    return make("div", {},
      make("label", { className: "check", title: t("glassHint") }, glass, t("glass")),
      make("div", { className: "field" }, t("editVersion"), make("span", { className: "versions" }, ...buttons.map(({ button }) => button))),
      ...boxes.map(({ label }) => label));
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

  /** Shows the colors of the version being edited. */
  private updateColors: () => void = () => {};

  private colors(): HTMLElement {
    const { t } = this;
    const warning = make("p", { className: "error" });
    const updates: (() => void)[] = [];
    const update = () => {
      for (const one of updates) one();
      const colors = this.theme.colors[this.mode];
      warning.textContent = contrast(surfaceOf(colors), colors.text) < READABLE_CONTRAST ? t("lowContrast") : "";
    };

    const row = (key: ColorKey): HTMLElement => {
      const colors = () => this.theme.colors[this.mode];
      const change = (next: ThemeColors) => {
        this.edit({ colors: { ...this.theme.colors, [this.mode]: next } });
        update();
      };
      const gradient = () => colors().gradients?.[key];
      const plain = this.colorInputs(t(`color_${key}`), () => (key === "names" ? colors().names : resolveColors(colors())[key]),
        (color) => change(withColor(colors(), key, color)));

      const names = key === "names";
      const auto = make("button", { type: "button", textContent: t(names ? "ownColors" : "autoColor"), title: t(names ? "ownColorsHint" : "autoColorHint") });
      const extra = names || (EXTRA_COLORS as readonly string[]).includes(key);
      auto.onclick = () => change(withColor(colors(), key, undefined));

      const memory = () => `${this.mode} ${key}`;
      const kind = (label: "solid" | "gradient", act: () => void) => {
        const button = make("button", { type: "button", className: label, title: t(label) });
        button.setAttribute("aria-label", `${t(`color_${key}`)}: ${t(label)}`);
        button.onclick = act;
        return button;
      };
      const solid = kind("solid", () => {
        const old = gradient();
        if (!old) return;
        this.oldGradients.set(memory(), old);
        change(withColor(colors(), key, colors()[key]));
      });
      const mixed = kind("gradient", () => {
        if (!gradient()) change(withGradient(colors(), key, this.oldGradients.get(memory()) ?? suggestGradient(colors(), key)));
      });

      const stops = make("div", { className: "stops" });
      let shown = 0;
      let stopUpdates: (() => void)[] = [];
      const set = (part: Partial<Gradient>) => change(withGradient(colors(), key, { ...gradient()!, ...part }));
      /** Only a different number of colors needs new controls; the others stay, so that an open color picker does too. */
      const drawStops = () => {
        const count = gradient()?.stops.length ?? 0;
        if (count !== shown) {
          shown = count;
          stopUpdates = [];
          if (count) stops.replaceChildren(...this.gradientControls(count, () => gradient()!, set, stopUpdates));
        }
        for (const one of stopUpdates) one();
        fold(stops, count > 0, { done: () => stops.replaceChildren() });
      };

      updates.push(() => {
        const isGradient = Boolean(gradient());
        plain.update();
        plain.hex.hidden = plain.picker.hidden = isGradient;
        for (const [button, on] of [[solid, !isGradient], [mixed, isGradient]] as const) {
          button.classList.toggle("active", on);
          button.setAttribute("aria-pressed", String(on));
        }
        auto.classList.toggle("active", extra && !colors()[key]);
        drawStops();
      });
      // The full names of two colors do not fit beside their controls.
      const short = key === "muted" || key === "control";
      const label = make("span", { textContent: t(short ? `colorShort_${key}` : `color_${key}`), title: short ? t(`color_${key}`) : "" });
      // Not a label: a click on its text would press the first control, "Auto".
      const element = make("div", { className: "colorRow" },
        make("div", { className: "field" }, label,
          make("span", { className: "color" }, ...(extra ? [auto] : []), plain.hex, plain.picker, make("span", { className: "kinds" }, solid, mixed))),
        stops);
      element.dataset.color = key;
      return element;
    };

    const [least] = NAME_CONTRAST_LIMITS;
    const nameContrast = this.slider("nameContrast", NAME_CONTRAST_LIMITS, 0.5, () => this.theme.colors[this.mode].nameContrast ?? least, (value) => {
      const { nameContrast: _, ...colors } = this.theme.colors[this.mode];
      this.edit({ colors: { ...this.theme.colors, [this.mode]: value > least ? { ...colors, nameContrast: value } : colors } });
    });
    updates.push(nameContrast.update);

    const transparency = this.slider("transparency", TRANSPARENCY_LIMITS, 5, () => this.theme.colors[this.mode].transparency ?? 0,
      (value) => {
        const { transparency: _, ...colors } = this.theme.colors[this.mode];
        this.edit({ colors: { ...this.theme.colors, [this.mode]: value ? { ...colors, transparency: value } : colors } });
        update();
      });
    updates.push(transparency.update);
    const [backgroundKey, ...otherKeys] = MAIN_COLORS;

    this.updateColors = update;
    const section = make("details", {},
      make("summary", { textContent: t("colors") }),
      make("p", { className: "hint", textContent: t("previewHint") }),
      row(backgroundKey),
      ...(this.theme.glass ? [transparency.element, make("p", { className: "hint", textContent: t("transparencyHint") })] : []),
      ...otherKeys.map(row),
      warning,
      ...EXTRA_COLORS.map(row),
      row("names"),
      nameContrast.element,
      make("p", { className: "hint", textContent: t("nameContrastHint") }),
    );
    update();
    return section;
  }

  /** A field for the code of a color and a picker. `update` shows the current color again. */
  private colorInputs(label: string, get: () => string | undefined, set: (color: string) => void) {
    const hex = make("input", { type: "text", className: "hex", maxLength: 7, spellcheck: false, autocomplete: "off" });
    const picker = make("input", { type: "color" });
    for (const input of [hex, picker]) input.setAttribute("aria-label", label);
    const update = () => {
      const color = get();
      picker.value = color ?? this.theme.colors[this.mode].text;
      if (document.activeElement !== hex) hex.value = color ?? "";
    };
    picker.oninput = () => set(picker.value);
    hex.oninput = () => {
      const color = parseColor(hex.value);
      if (color && hex.value.replace("#", "").length === 6) set(color);
    };
    hex.onchange = () => {
      const color = parseColor(hex.value);
      if (color) set(color);
      hex.value = get() ?? "";
    };
    return { hex, picker, update };
  }

  private gradientControls(count: number, get: () => Gradient, set: (part: Partial<Gradient>) => void, updates: (() => void)[]): HTMLElement[] {
    const { t } = this;
    const [least, most] = STOP_LIMITS;
    const rows = Array.from({ length: count }, (_, i) => {
      const label = t("gradientColor", String(i + 1));
      const inputs = this.colorInputs(label, () => get().stops[i], (color) => set({ stops: get().stops.map((stop, j) => (j === i ? color : stop)) }));
      updates.push(inputs.update);
      const remove = make("button", { type: "button", textContent: "×", title: t("removeColor") });
      remove.onclick = () => set({ stops: get().stops.filter((_, j) => j !== i) });
      return make("div", { className: "field" }, label,
        make("span", { className: "color" }, ...(count > least ? [remove] : []), inputs.hex, inputs.picker));
    });
    const angle = this.slider("angle", ANGLE_LIMITS, 5, () => get().angle, (angle) => set({ angle }));
    updates.push(angle.update);
    const add = this.button("addColor", () => set({ stops: [...get().stops, get().stops.at(-1)!] }));
    return [...rows, ...(count < most ? [add] : []), angle.element];
  }

  /** A slider with an editable number beside it. `update` shows the current value again. */
  private slider(label: TextKey, [min, max]: readonly [number, number], step: number, get: () => number, set: (value: number) => void) {
    const limits = { min: String(min), max: String(max), step: String(step) };
    const slider = make("input", { type: "range", ...limits });
    const number = make("input", { type: "number", ...limits });
    for (const input of [slider, number]) input.setAttribute("aria-label", this.t(label));
    const update = () => {
      slider.value = String(get());
      // Leave the field alone while the user types in it.
      if (document.activeElement !== number) number.value = slider.value;
    };
    slider.oninput = () => {
      number.value = slider.value;
      set(Number(slider.value));
    };
    number.oninput = () => {
      const value = Number(number.value);
      if (number.value === "" || value < min || value > max) return;
      slider.value = number.value;
      set(value);
    };
    number.onchange = () => {
      set(number.value === "" ? get() : Math.min(max, Math.max(min, Number(number.value))));
      slider.value = number.value = String(get());
    };
    update();
    const element = make("div", { className: "field" }, this.t(label), make("span", { className: "range" }, slider, number));
    return { element, update };
  }

  private layout(): HTMLElement {
    const { t } = this;
    const set = (change: Partial<ThemeLayout>) => this.edit({ layout: { ...this.theme.layout, ...change } });
    const font = new FontPicker(t, {
      current: () => this.theme.layout.font,
      preview: (font) => this.drawPreview(font ?? undefined),
      choose: (font) => set({ font }),
    });

    const spacing = this.slider("spacing", SPACING_LIMITS, 1, () => this.theme.layout.spacing, (spacing) => set({ spacing }));
    const flag = (key: (typeof FLAGS)[number]) => {
      const input = make("input", { type: "checkbox", checked: this.theme.layout[key] });
      input.onchange = () => set({ [key]: input.checked });
      return make("label", { className: "check" }, input, t(`layout_${key}`));
    };
    return make("details", {},
      make("summary", { textContent: t("themeLayout") }),
      font.element,
      spacing.element,
      ...FLAGS.map(flag),
    );
  }

  private import(): HTMLElement {
    const { t } = this;
    const field = make("textarea", { rows: 4, placeholder: t("importHint"), spellcheck: false });
    const name = make("input", { type: "text", maxLength: 40, spellcheck: false, autocomplete: "off" });
    const error = make("p", { className: "error" });
    const button = this.button("import", () => {
      const theme = readTheme(field.value);
      if (!theme) return;
      const settings = this.options.settings();
      const themes = mergeThemes(settings.themes, [{ ...theme, name: name.value.trim() || theme.name }]);
      this.options.change({ ...settings, themes });
      this.openEditor(themes.find(({ id }) => id === theme.id) ?? themes.at(-1)!);
    });
    button.disabled = true;
    let suggested = "";
    field.oninput = () => {
      const theme = readTheme(field.value);
      button.disabled = !theme;
      const known = theme && this.options.settings().themes.find(({ id }) => id === theme.id);
      button.textContent = known ? t("replaceTheme", known.name) : t("import");
      error.textContent = theme || !field.value.trim() ? "" : t("importFailed");
      // Offer the theme's own name, but keep one that the user has typed.
      if (theme && name.value === suggested) name.value = suggested = theme.name;
    };
    return make("section", {}, make("h2", { textContent: t("importTheme") }), field, error,
      make("label", { className: "field" }, t("themeName"), name), button);
  }

  private pointed: ColorKey = "background";

  /** Shows the color that the user clicked in the preview. */
  private showColor(key: ColorKey): void {
    this.pointed = key;
    const row = () => this.controls.querySelector<HTMLElement>(`[data-color="${this.pointed}"]`);
    const details = row()?.closest("details");
    // While it opens, the user can click another part.
    if (!details) return;
    openDetails(details, () => {
      const target = row();
      // The user can have left the editor by now.
      if (target && details.isConnected) glideAndPointTo(this.controls, target);
    });
  }
}
