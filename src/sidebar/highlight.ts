import { moves } from "./motion";

const COLOR = "inset 0 0 0 100vh color-mix(in srgb, var(--accent) 40%, transparent)";
const CLEAR = "inset 0 0 0 100vh transparent";

/** Shows the user which part of the page is meant: the accent color of the theme fades in and out behind it. */
export function highlight(element: HTMLElement): void {
  // Without motion, the color only comes and goes.
  if (!moves()) return void element.animate([{ boxShadow: COLOR }, { boxShadow: COLOR }], 1200);
  element.animate([
    { boxShadow: CLEAR, easing: "ease-out" },
    { boxShadow: COLOR, offset: 0.2 },
    { boxShadow: COLOR, offset: 0.45, easing: "ease-in-out" },
    { boxShadow: CLEAR },
  ], 2000);
}
