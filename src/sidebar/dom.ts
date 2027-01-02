import { glide, GLIDE_HEIGHTS } from "./glide";
import { highlight } from "./highlight";

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

/** Looks like a link. The page cannot open addresses itself, so there is no `href` that could replace the chat. */
export function linkButton(text: string, open: () => void): HTMLButtonElement {
  return make("button", { type: "button", className: "link", textContent: text, onclick: open });
}

const COOLDOWN_S = 2;
const WINDOW_MS = 5000;

/** A button that acts on the second click. After the first one it counts down before it can be clicked again. */
export function confirmButton(label: string, question: string, act: () => void): HTMLButtonElement {
  const button = make("button", { type: "button", className: "danger", textContent: label });
  const arm = (armed: boolean) => {
    button.classList.toggle("armed", armed);
    button.textContent = armed ? question : label;
  };
  button.onclick = () => {
    if (button.classList.contains("armed")) return act();
    arm(true);
    const wait = (seconds: number) => {
      button.textContent = seconds > 0 ? `${question} (${seconds})` : question;
      button.disabled = seconds > 0;
      setTimeout(() => (seconds > 0 ? wait(seconds - 1) : arm(false)), seconds > 0 ? 1000 : WINDOW_MS);
    };
    wait(COOLDOWN_S);
  };
  return button;
}

const COPIED_MS = 1500;

/** Copies all text of a field. The page has no access to the newer clipboard API everywhere. */
export function copyButton(field: HTMLTextAreaElement | HTMLInputElement, label: string, done: string): HTMLButtonElement {
  const button = make("button", { type: "button", textContent: label });
  button.onclick = () => {
    field.select();
    if (!document.execCommand("copy")) return;
    button.textContent = done;
    setTimeout(() => (button.textContent = label), COPIED_MS);
  };
  return button;
}

/** Scrolls to a part of the page and highlights it for a moment. */
export function pointTo(element: HTMLElement): void {
  element.scrollIntoView({ block: "center" });
  highlight(element);
}

let gliding = new AbortController();

/** For a change of the page, which can use the same scroller again. */
export const stopGliding = (): void => gliding.abort();

/** The same, but scrolls there smoothly, if it is not in sight yet. The user's own scrolling and the next call stop it. */
export function glideAndPointTo(scroller: HTMLElement, element: HTMLElement): void {
  gliding.abort();
  const [area, place] = [scroller.getBoundingClientRect(), element.getBoundingClientRect()];
  if (place.top >= area.top && place.bottom <= area.bottom) return highlight(element);

  const from = scroller.scrollTop;
  element.scrollIntoView({ block: "center" });
  const way = scroller.scrollTop - from;
  scroller.scrollTop = from;
  gliding = new AbortController();
  const { signal } = gliding;
  for (const type of ["wheel", "pointerdown"]) scroller.addEventListener(type, () => gliding.abort(), { passive: true, signal });
  signal.addEventListener("abort", glide(Math.abs(way) / (scroller.clientHeight * GLIDE_HEIGHTS),
    (part) => (scroller.scrollTop = from + way * part), () => {
      gliding.abort();
      highlight(element);
    }));
}

/** The top of a page inside the settings: a way back and a title. */
export function pageBar(backTo: string, goBack: () => void, title: HTMLElement): HTMLElement {
  const back = make("button", { type: "button", textContent: `‹ ${backTo}` });
  back.onclick = goBack;
  return make("div", { className: "themeBar" }, back, title);
}
