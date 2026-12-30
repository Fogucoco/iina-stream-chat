import { languageOf, translator } from "../core/i18n";
import { DEFAULT_SETTINGS } from "../core/settings";
import { BUILT_IN_THEMES, MODES } from "../core/themes";
import { make } from "../sidebar/dom";
import { ThemePreview } from "../sidebar/themePreview";

const t = translator(languageOf(navigator.language));

document.querySelector("main")!.append(...BUILT_IN_THEMES.map(({ name, colors, layout }) =>
  make("article", {}, make("h2", { textContent: name }), make("div", { className: "pair" }, ...MODES.map((mode) => {
    const preview = new ThemePreview(t);
    preview.show(colors[mode], layout, DEFAULT_SETTINGS);
    return preview.element;
  })))));
