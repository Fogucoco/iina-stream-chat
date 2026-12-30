import type { Translate } from "../core/i18n";
import { make } from "./dom";

const STEPS = [["edgeStep1", "gear"], ["edgeStep2", "layout"], ["edgeStep3", "edge"], ["edgeStep4"]] as const;

/** How to stop the chat from covering the video. IINA gives plugins no way to open its settings. */
export const edgeHelp = (t: Translate): HTMLElement =>
  make("details", { className: "edgeHelp" }, make("summary", { textContent: t("edgeHint") }),
    make("ol", {}, ...STEPS.map(([text, image]) =>
      make("li", {}, t(text), ...(image ? [make("img", { src: `help/${image}.webp`, alt: "" })] : [])))));
