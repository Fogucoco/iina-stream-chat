import type { Translate } from "../core/i18n";
import { make } from "./dom";

/** How to stop the chat from covering the video. IINA gives plugins no way to open its settings. */
export const edgeHelp = (t: Translate): HTMLElement =>
  make("details", { className: "edgeHelp" }, make("summary", { textContent: t("edgeHint") }),
    make("ol", {}, ...(["edgeStep1", "edgeStep2", "edgeStep3", "edgeStep4"] as const).map((key) => make("li", { textContent: t(key) }))));
