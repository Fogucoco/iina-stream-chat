import { languageOf, translator } from "../core/i18n";
import { DEFAULT_SETTINGS } from "../core/settings";
import { BUILT_IN_THEMES, brightnessOf, findTheme, type Mode } from "../core/themes";
import { demoFrame, demoRows } from "../sidebar/demo";
import { applyTheme } from "../sidebar/themePanel";

const query = new URLSearchParams(location.search);
const theme = findTheme(query.get("theme") ?? "", []) ?? BUILT_IN_THEMES[0]!;
const mode: Mode = query.get("mode") === "light" ? "light" : "dark";
const t = translator(languageOf(navigator.language));
const preview = document.querySelector<HTMLElement>(".preview")!;
applyTheme(preview, theme.colors[mode], theme.layout, DEFAULT_SETTINGS.chatFontSize);
preview.append(...demoFrame(demoRows(DEFAULT_SETTINGS, brightnessOf(theme.colors[mode]), t), t));
