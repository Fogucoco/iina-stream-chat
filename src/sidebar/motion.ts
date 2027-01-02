const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let wanted = true;

/** Whether the user wants the interface to move, from the settings of the plugin. */
export function setMotion(on: boolean): void {
  wanted = on;
}

/** Whether the interface may move now. "Reduce motion" in macOS goes first. */
export const moves = (): boolean => wanted && !reduced.matches && !document.hidden;
