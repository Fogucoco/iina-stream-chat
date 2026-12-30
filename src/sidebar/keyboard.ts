/** When to look, after a click, whether IINA has taken the keyboard. */
const CHECKS_MS = [50, 300];

/**
 * IINA takes the keyboard for its shortcuts whenever its window becomes active, also when that happens
 * through a click into a text field. Focusing the field again gives the keyboard back.
 */
export function keepKeyboardInFields(): void {
  document.addEventListener("mousedown", ({ target }) => {
    if (!(target instanceof HTMLTextAreaElement) && !(target instanceof HTMLInputElement)) return;
    const check = () => {
      if (document.hasFocus() || document.activeElement !== target) return;
      target.blur();
      target.focus();
    };
    for (const ms of CHECKS_MS) setTimeout(check, ms);
  });
}
