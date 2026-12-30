import type { Translate } from "../core/i18n";
import { make } from "./dom";

const STEPS = [["edgeStep1", "gear"], ["edgeStep2", "layout"], ["edgeStep3", "edge"], ["edgeStep4", "plugins"]] as const;

/** How to stop the chat from covering the video. IINA gives plugins no way to open its settings. */
export function edgeHelp(t: Translate): HTMLElement {
  // Only this picture has words in it.
  const language = document.documentElement.lang;
  return make("details", { className: "edgeHelp" }, make("summary", { textContent: t("edgeHint") }),
    make("ol", {}, ...STEPS.map(([text, image]) =>
      make("li", {}, t(text), make("img", { src: `help/${image}${language === "ru" && image === "edge" ? "-ru" : ""}.webp`, alt: "" })))));
}
