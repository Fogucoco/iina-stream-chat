import { languageOf, translator } from "../core/i18n";
import { DEFAULT_SETTINGS } from "../core/settings";
import { BUILT_IN_THEMES, findTheme, modeOf } from "../core/themes";
import { demoFrame, demoRows } from "../sidebar/demo";
import { applyTheme } from "../sidebar/themePanel";

const theme = findTheme(new URLSearchParams(location.search).get("theme") ?? "", []) ?? BUILT_IN_THEMES[0]!;
const t = translator(languageOf(navigator.language));
const preview = document.querySelector<HTMLElement>(".preview")!;
applyTheme(preview, theme, DEFAULT_SETTINGS.chatFontSize);
preview.append(...demoFrame(demoRows(DEFAULT_SETTINGS, modeOf(theme), t), t));
