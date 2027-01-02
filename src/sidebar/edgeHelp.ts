import type { TextKey, Translate } from "../core/i18n";
import { make } from "./dom";

/** These pictures have words in them, so each also exists in Russian. */
const TRANSLATED = new Set(["edge", "update-menu", "update-page", "update-arrow", "update-ok"]);

/** Steps with a picture each. */
export function stepList(t: Translate, steps: readonly (readonly [TextKey, string])[]): HTMLElement {
  const russian = document.documentElement.lang === "ru";
  return make("ol", { className: "steps" }, ...steps.map(([text, image]) =>
    make("li", {}, t(text), make("img", { src: `help/${image}${russian && TRANSLATED.has(image) ? "-ru" : ""}.webp`, alt: "" }))));
}

/** How to stop the chat from covering the video. IINA gives plugins no way to open its settings. */
export function edgeHelp(t: Translate): HTMLElement {
  return make("details", {}, make("summary", { textContent: t("edgeHint") }),
    stepList(t, [["edgeStep1", "gear"], ["edgeStep2", "layout"], ["edgeStep3", "edge"], ["edgeStep4", "plugins"]]));
}
