import { moves } from "./motion";

const FOLD_MS = 220;
const FADE_MS = 130;

/** Elements on their way, with what stops them. */
const running = new WeakMap<Element, { showing: boolean; stop: () => void }>();

/** Whether an element is open or about to be. One that is closing is still in the page, but counts as closed. */
export const isOpen = (element: HTMLElement): boolean => running.get(element)?.showing ?? !element.hidden;

function animate(element: HTMLElement, showing: boolean, keyframes: Keyframe[], duration: number, done: () => void, onFrame?: () => void): void {
  const animation = element.animate(keyframes, { duration, easing: "ease-out" });
  let frame = 0;
  const step = () => {
    onFrame?.();
    frame = requestAnimationFrame(step);
  };
  if (onFrame) step();
  const stop = () => {
    animation.onfinish = null;
    animation.cancel();
    cancelAnimationFrame(frame);
    element.style.overflow = "";
    element.inert = false;
    running.delete(element);
  };
  running.set(element, { showing, stop });
  // What is closing takes no more clicks.
  element.inert = !showing;
  animation.onfinish = () => {
    stop();
    done();
    onFrame?.();
  };
}

/** Shows or hides an element at once, also if it is on its way. */
export function setShown(element: HTMLElement, show: boolean): void {
  if (show === isOpen(element)) return;
  running.get(element)?.stop();
  element.hidden = !show;
}

const BOX = ["height", "paddingTop", "paddingBottom", "marginTop", "marginBottom", "borderTopWidth", "borderBottomWidth"] as const;
const CLOSED = Object.fromEntries([...BOX.map((key) => [key, "0px"]), ["minHeight", "0px"], ["opacity", 0]]);

/** The space that an element takes up now, also halfway. */
function boxOf(element: HTMLElement): Keyframe {
  const style = getComputedStyle(element);
  return { ...Object.fromEntries(BOX.map((key) => [key, style[key]])), minHeight: "0px", opacity: style.opacity };
}

/**
 * Opens or closes an element that pushes the rest of the page down. `done` comes after closing, unless it was opened
 * again on the way. `keepInSight` scrolls along, so that all of it can be seen.
 */
export function fold(element: HTMLElement, show: boolean, { done = () => {}, keepInSight = false } = {}): void {
  const follow = () => element.scrollIntoView({ block: "nearest" });
  const finish = () => {
    element.hidden = !show;
    if (!show) done();
  };
  if (show === isOpen(element)) return;
  const visible = element.getClientRects().length > 0;
  const from = visible ? boxOf(element) : CLOSED;
  running.get(element)?.stop();
  element.hidden = false;
  if (!moves() || element.getClientRects().length === 0) {
    finish();
    if (show && keepInSight) follow();
    return;
  }
  const to = show ? boxOf(element) : CLOSED;
  element.style.overflow = "clip";
  animate(element, show, [from, to], FOLD_MS, finish, show && keepInSight ? follow : undefined);
}

/** Changes what is inside an element, and lets its height follow. */
export function morph(element: HTMLElement, change: () => void): void {
  const from = element.offsetHeight;
  running.get(element)?.stop();
  change();
  const to = element.offsetHeight;
  if (!moves() || !from || !to || from === to) return;
  element.style.overflow = "clip";
  animate(element, true, [{ height: `${from}px` }, { height: `${to}px` }], FOLD_MS, () => {});
}

/** Shows or hides an element that lies over the page. */
export function fade(element: HTMLElement, show: boolean, done: () => void = () => {}): void {
  if (show === isOpen(element)) return;
  const from = element.hidden ? 0 : getComputedStyle(element).opacity;
  running.get(element)?.stop();
  element.hidden = false;
  const finish = () => {
    element.hidden = !show;
    if (!show) done();
  };
  if (!moves() || element.getClientRects().length === 0) return finish();
  animate(element, show, [{ opacity: from }, { opacity: show ? 1 : 0 }], FADE_MS, finish);
}

function foldDetails(details: HTMLDetailsElement, summary: HTMLElement, done: () => void = () => {}): void {
  const now = running.get(details);
  const show = !(now?.showing ?? details.open);
  const from = details.offsetHeight;
  now?.stop();
  details.open = true;
  const full = details.offsetHeight;
  details.classList.toggle("closing", !show);
  const finish = () => {
    details.open = show;
    details.classList.remove("closing");
    done();
  };
  if (!moves()) return finish();
  details.style.overflow = "clip";
  const heights = [from, show ? full : summary.offsetHeight].map((height) => ({ height: `${height}px` }));
  animate(details, show, heights, FOLD_MS, finish);
}

/** Opens a part of the page, and then calls `done`; at once if it is open. If it is already opening, the first `done` counts. */
export function openDetails(details: HTMLDetailsElement, done: () => void): void {
  const showing = running.get(details)?.showing;
  if (showing) return;
  if (details.open && showing === undefined) return done();
  foldDetails(details, details.querySelector("summary")!, done);
}

/** Lets every <details> in the page open and close smoothly. */
export function foldAllDetails(): void {
  document.addEventListener("click", (event) => {
    const summary = (event.target as Element).closest("summary");
    const details = summary?.parentElement;
    if (!summary || !(details instanceof HTMLDetailsElement) || event.defaultPrevented) return;
    event.preventDefault();
    foldDetails(details, summary);
  });
}
