import { version } from "../../Info.json";
import { compileRule } from "../core/highlights";
import type { TextKey, Translate } from "../core/i18n";
import {
  clampSetting, EVENT_HIGHLIGHTS, exportSettings, HIGHLIGHT_COLOR, LIMITS, MENU_EMOTES, readSettings, RESET_GROUPS, resetSettings,
  TIMESTAMP_FORMATS, type PhraseRule, type ResetGroup, type Settings,
} from "../core/settings";
import { glassThemes, themesFor, type Mode, type Theme } from "../core/themes";
import type { AllStats } from "../core/watchStats";
import { confirmButton, copyButton, make } from "./dom";
import { edgeHelp } from "./edgeHelp";
import { fold, isOpen, morph } from "./expand";
import { icon } from "./icons";
import { ThemePicker } from "./themePicker";

export const PROJECT_URL = "https://github.com/Fogucoco/iina-stream-chat";

type Change = (settings: Settings) => void;

/** Chatterino's list of badges that can be highlighted. */
const BADGES: [string, string][] = [
  ["Broadcaster", "broadcaster"], ["Admin", "admin"], ["Staff", "staff"], ["Moderator", "moderator"],
  ["Lead Moderator", "lead_moderator"], ["Verified", "partner"], ["VIP", "vip"], ["Founder", "founder"],
  ["Subscriber", "subscriber"], ["Predicted Blue", "predictions/blue-1,predictions/blue-2"],
  ["Predicted Pink", "predictions/pink-2,predictions/pink-1"],
];

const MODIFIER_KEYS = new Set(["Meta", "Control", "Alt", "Shift", "CapsLock", "Fn", "Dead"]);

/** Turns a key press into the format of IINA's menu shortcuts, such as "Meta+Shift+c". */
export function hotkeyFromEvent(event: KeyboardEvent): string | null {
  const key = /^Key([A-Z])$/.exec(event.code)?.[1]?.toLowerCase() ??
    /^Digit(\d)$/.exec(event.code)?.[1] ??
    (/^[^\s+]$/.test(event.key) ? event.key : null);
  if (!key || MODIFIER_KEYS.has(event.key)) return null;
  const modifiers = [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Meta"];
  return [...modifiers.filter(Boolean), key].join("+");
}

export function hotkeyLabel(hotkey: string): string {
  const symbols: Record<string, string> = { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Meta: "⌘" };
  const parts = hotkey.split("+");
  return parts.map((part, i) => (i === parts.length - 1 ? part.toUpperCase() : (symbols[part] ?? part))).join("");
}

interface StatsOptions {
  open(): void;
  import(stats: AllStats): void;
  reset(): void;
}

export class SettingsPanel {
  private stats: AllStats | null = null;
  /** Stays at the top; the page fills it. */
  readonly notice = make("div", { className: "advice" });

  constructor(
    private readonly root: HTMLElement,
    private readonly t: Translate,
    private readonly openUrl: (url: string) => void,
    private settings: Settings,
    private readonly onChange: Change,
    /** Shown first; they draw themselves. */
    private readonly accounts: HTMLElement[],
    private readonly editTheme: () => void,
    private readonly statsPage: StatsOptions,
    private readonly updateNotice: HTMLElement,
  ) {}

  /** Statistics for the export. */
  setStats(stats: AllStats): void {
    this.stats = stats;
    this.updateExport();
  }

  /** Draws the panel; called each time it opens. */
  render(settings: Settings): void {
    this.settings = settings;
    const { t } = this;
    const section = (title: TextKey, ...rows: Node[]) => make("section", {}, make("h2", { textContent: t(title) }), ...rows);

    this.root.replaceChildren(
      this.updateNotice,
      this.notice,
      ...this.accounts,
      section("appearance",
        ...this.themes(),
        this.number("fontSize", "chatFontSize"),
        this.select("timestamps", "timestampFormat", TIMESTAMP_FORMATS.map((format) => [format, format || t("off")])),
        this.checkbox("emotes", "emotes"),
      ),
      section("animations", ...this.animations()),
      section("messages",
        this.checkbox("hideDeleted", "hideDeleted"),
        this.checkbox("hideModerationNotices", "hideModerationNotices"),
        this.number("messageLimit", "messageLimit"),
        this.checkbox("loadHistory", "loadHistory"),
        this.number("historyLimit", "historyLimit"),
        this.number("delay", "delaySeconds"),
      ),
      section("highlights",
        ...EVENT_HIGHLIGHTS.map((event) =>
          this.toggle(t(event === "announcement" ? "announcementHighlight" : event), this.settings.eventHighlights[event], (on) =>
            this.set("eventHighlights", { ...this.settings.eventHighlights, [event]: on }))),
        make("h3", { textContent: t("ownHighlights") }),
        make("div", { className: "ownHighlights" },
          this.list("words", "highlightPhrases", { pattern: "", regex: false, caseSensitive: false, color: HIGHLIGHT_COLOR },
            (item, save) => [this.pattern(item, save), this.color(item, save), this.flags(item, save)]),
          this.list("users", "highlightUsers", { name: "", color: HIGHLIGHT_COLOR },
            (item, save) => [this.text(item.name, t("userName"), (name) => save({ name: name.trim().replace(/^@/, "") })), this.color(item, save)]),
          this.list("badges", "highlightBadges", { badge: "moderator", color: HIGHLIGHT_COLOR },
            (item, save) => [this.dropdown(BADGES.map(([label, id]) => [id, label]), item.badge, (badge) => save({ badge })), this.color(item, save)]),
        ),
      ),
      section("ignores",
        make("p", { className: "hint", textContent: t("ignoreHint") }),
        this.list(null, "ignorePhrases", { pattern: "", regex: false, caseSensitive: false, block: false, replacement: "***" },
          (item, save, redraw) => [
            this.pattern(item, save),
            this.flags(item, save),
            this.toggle(t("block"), item.block, (block) => { save({ block }); redraw(); }),
            ...(item.block ? [] : [make("label", { className: "field" }, t("replacement"),
              this.text(item.replacement, "", (replacement) => save({ replacement })))]),
          ]),
      ),
      section("behavior",
        this.checkbox("autoOpen", "autoOpen"),
        make("div", { className: "streamlinkOption" },
          this.explained(t("recommendStreamlinkHint"), this.checkbox("recommendStreamlink", "recommendStreamlink"))),
        make("div", { className: "updateOption" }, this.explained(t("tellUpdatesHint"), this.checkbox("tellUpdates", "tellUpdates"))),
        this.hotkey(),
        edgeHelp(t),
      ),
      section("stats", this.wide("openStats", () => this.statsPage.open())),
      section("transfer", this.export(), this.import()),
      section("reset", this.reset()),
      this.projectLinks(),
    );
  }

  private set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings = { ...this.settings, [key]: value };
    this.onChange(this.settings);
    this.updateExport();
  }

  private toggle(label: string, checked: boolean, change: (on: boolean) => void): HTMLElement {
    const input = make("input", { type: "checkbox", checked });
    input.onchange = () => change(input.checked);
    return make("label", { className: "check" }, input, label);
  }

  private checkbox(label: TextKey, key: { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]): HTMLElement {
    return this.toggle(this.t(label), this.settings[key], (on) => this.set(key, on));
  }

  private themes(): HTMLElement[] {
    const { t } = this;
    const { themes } = this.settings;
    const theme = (key: "darkTheme" | "lightTheme" | "glassTheme", choice: Theme[], mode: () => Mode) => {
      const picker = new ThemePicker(t, {
        label: t(key),
        themes: choice,
        chosen: this.settings[key],
        settings: () => this.settings,
        mode,
        choose: (id) => this.set(key, id),
      });
      return make("div", {}, make("div", { className: "field" }, t(key), picker.toggle), picker.popup);
    };
    const dark = theme("darkTheme", themesFor("dark", themes, this.settings.darkTheme), () => "dark");
    const light = theme("lightTheme", themesFor("light", themes, this.settings.lightTheme), () => "light");
    const mode = this.select("mode", "theme", [
      ["iina", t("themeIina")], ["macos", t("themeMacos")], ["dark", t("themeDark")], ["light", t("themeLight")],
    ]);
    const plain = make("fieldset", {}, mode, dark, light);
    // Without own glass themes there is nothing to choose.
    const glasses = glassThemes(themes);
    const glassTheme = make("div", {}, ...(glasses.length > 1
      ? [theme("glassTheme", glasses, () => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"))] : []));
    const update = () => {
      plain.disabled = this.settings.glass;
      fold(glassTheme, this.settings.glass);
    };
    const glass = this.explained(t("glassHint"), this.toggle(t("glass"), this.settings.glass, (on) => {
      this.set("glass", on);
      update();
    }));
    update();
    return [glass, glassTheme, plain, this.wide("editThemes", () => this.editTheme())];
  }

  private animations(): HTMLElement[] {
    const { t } = this;
    const parts = make("fieldset", { disabled: !this.settings.animations },
      this.explained(t("animateInterfaceHint"), this.checkbox("animateInterface", "animateInterface")),
      this.checkbox("animateEmotes", "animateEmotes"),
      this.select("menuEmotes", "menuEmotes", MENU_EMOTES.map((mode) => [mode, t(`menuEmotes_${mode}`)])));
    return [this.toggle(t("animationsOn"), this.settings.animations, (on) => {
      this.set("animations", on);
      parts.disabled = !on;
    }), parts];
  }

  private wide(label: TextKey, act: () => void): HTMLElement {
    const button = make("button", { type: "button", className: "wide", textContent: this.t(label) });
    button.onclick = act;
    return button;
  }

  private number(label: TextKey, key: keyof typeof LIMITS): HTMLElement {
    const [min, max] = LIMITS[key];
    const input = make("input", { type: "number", min: String(min), max: String(max), value: String(this.settings[key]) });
    input.onchange = () => {
      const value = clampSetting(key, input.value === "" ? NaN : Number(input.value));
      input.value = String(value);
      this.set(key, value);
    };
    return make("label", { className: "field" }, this.t(label), input);
  }

  private dropdown(options: [string, string][], value: string, change: (value: string) => void): HTMLSelectElement {
    const select = make("select", {}, ...options.map(([id, text]) => make("option", { value: id, textContent: text })));
    select.value = value;
    select.onchange = () => change(select.value);
    return select;
  }

  private select(label: TextKey, key: "theme" | "timestampFormat" | "menuEmotes", options: [string, string][]): HTMLElement {
    return make("label", { className: "field" }, this.t(label),
      this.dropdown(options, this.settings[key], (value) => this.set(key, value as never)));
  }

  private text(value: string, placeholder: string, change: (value: string) => void): HTMLInputElement {
    const input = make("input", { type: "text", value, placeholder, spellcheck: false, autocomplete: "off" });
    input.onchange = () => change(input.value);
    return input;
  }

  private pattern(item: PhraseRule, save: (change: Partial<PhraseRule>) => void): HTMLElement {
    return this.text(item.pattern, this.t("pattern"), (pattern) => save({ pattern }));
  }

  private color(item: { color: string }, save: (change: { color: string }) => void): HTMLElement {
    const input = make("input", { type: "color", value: item.color });
    input.onchange = () => save({ color: input.value });
    return input;
  }

  private flags(item: PhraseRule, save: (change: Partial<PhraseRule>) => void): HTMLElement {
    return make("div", { className: "flags" },
      this.toggle(this.t("regex"), item.regex, (regex) => save({ regex })),
      this.toggle(this.t("caseSensitive"), item.caseSensitive, (caseSensitive) => save({ caseSensitive })));
  }

  private list<K extends "highlightPhrases" | "highlightUsers" | "highlightBadges" | "ignorePhrases">(
    title: TextKey | null, key: K, template: Settings[K][number],
    fields: (item: Settings[K][number], save: (change: Partial<Settings[K][number]>) => void, redraw: () => void) => Node[],
  ): HTMLElement {
    const root = make("div", { className: "list" });
    const items = () => this.settings[key] as Settings[K][number][];
    const store = (next: Settings[K][number][]) => this.set(key, next as Settings[K]);

    const draw = (): void => {
      const rows = items().map((item, index) => {
        const error = make("p", { className: "error" });
        const check = (current: object) => {
          const rule = current as PhraseRule;
          error.textContent = rule.regex && rule.pattern && !compileRule(rule, false) ? this.t("badPattern") : "";
        };
        const save = (change: object) => {
          const next = { ...items()[index]!, ...change };
          store(items().with(index, next));
          check(next);
        };
        check(item);
        const remove = make("button", { type: "button", className: "remove", textContent: "×", title: this.t("remove") });
        remove.onclick = () => {
          store(items().toSpliced(index, 1));
          morph(root, draw);
        };
        return make("div", { className: "item" }, ...fields(item, save, draw), remove, error);
      });
      const add = make("button", { type: "button", className: "add", textContent: this.t("add") });
      add.onclick = () => {
        store([...items(), { ...template }]);
        morph(root, draw);
        root.querySelector<HTMLElement>(".item:last-of-type input[type=text]")?.focus();
      };
      root.replaceChildren(...(title ? [make("div", { className: "field" }, make("h4", { textContent: this.t(title) }), add), ...rows] : [...rows, add]));
    };
    draw();
    return root;
  }

  private hotkey(): HTMLElement {
    const label = () => (this.settings.hotkey ? hotkeyLabel(this.settings.hotkey) : this.t("hotkeyNone"));
    const record = make("button", { type: "button", textContent: label() });
    const clear = make("button", { type: "button", textContent: this.t("clear"), hidden: !this.settings.hotkey });
    const save = (hotkey: string) => {
      this.set("hotkey", hotkey);
      clear.hidden = !hotkey;
      record.blur();
    };
    record.onclick = () => {
      record.focus();
      record.textContent = this.t("hotkeyPress");
    };
    record.onblur = () => (record.textContent = label());
    record.onkeydown = (event) => {
      if (record.textContent !== this.t("hotkeyPress") || event.key === "Tab") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") return record.blur();
      const hotkey = hotkeyFromEvent(event);
      if (hotkey) save(hotkey);
    };
    clear.onclick = () => {
      save("");
      record.textContent = label();
    };
    return make("div", { className: "field" }, this.t("hotkey"), make("span", {}, record, " ", clear));
  }

  private updateExport: () => void = () => {};

  private export(): HTMLElement {
    const { t } = this;
    const field = make("textarea", { readOnly: true, spellcheck: false, className: "exported" });
    let withThemes = true;
    let withStats = true;
    this.updateExport = () => (field.value = exportSettings(this.settings, withThemes, withStats ? this.stats : null));
    this.updateExport();
    return make("details", {}, make("summary", { textContent: t("exportSettings") }),
      make("p", { className: "hint", textContent: t("exportSettingsHint") }),
      this.toggle(t("exportThemes"), withThemes, (on) => {
        withThemes = on;
        this.updateExport();
      }),
      this.toggle(t("exportStats"), withStats, (on) => {
        withStats = on;
        this.updateExport();
      }),
      field, make("div", { className: "buttons" }, copyButton(field, t("copyText"), t("copied"))));
  }

  private import(): HTMLElement {
    const { t } = this;
    const field = make("textarea", { rows: 4, placeholder: t("importSettingsHint"), spellcheck: false });
    const status = make("p");
    let withThemes = true;
    let withStats = true;
    const themes = this.toggle(t("importThemes"), withThemes, (on) => (withThemes = on));
    const stats = this.toggle(t("importStats"), withStats, (on) => (withStats = on));
    const button = make("button", { type: "button", textContent: t("import"), disabled: true });
    field.oninput = () => {
      const found = readSettings(field.value);
      button.disabled = !found;
      fold(themes, found?.themes.length !== 0);
      fold(stats, found?.stats !== null);
      status.className = "error";
      status.textContent = found || !field.value.trim() ? "" : t("importSettingsFailed");
    };
    button.onclick = () => {
      const found = readSettings(field.value);
      if (!found) return;
      const settings = found.apply(this.settings, withThemes);
      if (withStats && found.stats) this.statsPage.import(found.stats);
      this.onChange(settings);
      this.render(settings);
      // The page has been drawn again: say there that it worked.
      const done = this.root.querySelector<HTMLDetailsElement>("details.import")!;
      done.open = true;
      done.append(make("p", { className: "hint", textContent: t("settingsImported") }));
      done.scrollIntoView({ block: "nearest" });
    };
    return make("details", { className: "import" }, make("summary", { textContent: t("importSettings") }), field, status, themes, stats, button);
  }

  /** Adds an icon that shows an explanation: on a click below the row, and as a tooltip. */
  private explained(text: string, row: HTMLElement): HTMLElement {
    const hint = make("p", { className: "hint", textContent: text, hidden: true });
    const icon = make("button", { type: "button", className: "about", textContent: "i", title: text });
    icon.setAttribute("aria-label", this.t("about"));
    icon.setAttribute("aria-expanded", "false");
    icon.onclick = () => {
      fold(hint, !isOpen(hint), { keepInSight: true });
      icon.setAttribute("aria-expanded", String(isOpen(hint)));
    };
    return make("div", {}, make("div", { className: "field" }, row, icon), hint);
  }

  private projectLinks(): HTMLElement {
    const { t } = this;
    const link = (hint: string, path: string, ...content: (Node | string)[]) =>
      make("button", { type: "button", title: hint, onclick: () => this.openUrl(PROJECT_URL + path) }, ...content);
    return make("div", { className: "project" },
      link(t("starHint"), "", icon("github"), t("star"), icon("star")),
      link(t("bugHint"), "/issues/new/choose", icon("bug"), t("bug")),
      link(t("releasesHint"), "/releases", icon("tag"), `v${version}`));
  }

  private reset(): HTMLElement {
    const { t } = this;
    const chosen = new Set<ResetGroup | "stats">();
    const button = () => {
      const reset = confirmButton(t("resetChosen"), t("resetConfirm"), () => {
        const settings = resetSettings(this.settings, [...chosen].filter((group) => group !== "stats"));
        if (chosen.has("stats")) this.statsPage.reset();
        this.onChange(settings);
        this.render(settings);
        const done = make("p", { className: "hint", textContent: t("resetDone") });
        this.root.querySelector(".reset")!.after(done);
        done.scrollIntoView({ block: "nearest" });
      });
      reset.disabled = chosen.size === 0;
      return reset;
    };
    const root = make("div", { className: "reset" });
    const groups = [...(Object.keys(RESET_GROUPS) as ResetGroup[]), "stats" as const];
    root.append(...groups.map((group) => this.explained(t(`${group}ResetHint`), this.toggle(t(group), false, (on) => {
      if (on) chosen.add(group);
      else chosen.delete(group);
      // A new button: a click that confirmed another choice must not count for this one.
      root.lastElementChild!.replaceWith(button());
    }))), button());
    return root;
  }
}
