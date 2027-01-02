import { glide, GLIDE_HEIGHTS } from "./glide";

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

/** Scrolls to a part of the page and marks it for a moment. */
export function pointTo(element: HTMLElement, milliseconds: number): void {
  element.scrollIntoView({ block: "center" });
  mark(element, milliseconds);
}

function mark(element: HTMLElement, milliseconds: number): void {
  element.classList.add("flash");
  setTimeout(() => element.classList.remove("flash"), milliseconds);
}

/** The same, but scrolls there smoothly. The user's own scrolling stops it. */
export function glideAndPointTo(scroller: HTMLElement, element: HTMLElement, milliseconds: number): void {
  const from = scroller.scrollTop;
  element.scrollIntoView({ block: "center" });
  const way = scroller.scrollTop - from;
  scroller.scrollTop = from;
  const users = new AbortController();
  const stop = glide(Math.abs(way) / (scroller.clientHeight * GLIDE_HEIGHTS), (part) => (scroller.scrollTop = from + way * part), () => {
    users.abort();
    mark(element, milliseconds);
  });
  for (const type of ["wheel", "pointerdown"]) {
    scroller.addEventListener(type, () => {
      users.abort();
      stop();
    }, { passive: true, signal: users.signal });
  }
}

/** The top of a page inside the settings: a way back and a title. */
export function pageBar(backTo: string, goBack: () => void, title: HTMLElement): HTMLElement {
  const back = make("button", { type: "button", textContent: `‹ ${backTo}` });
  back.onclick = goBack;
  return make("div", { className: "themeBar" }, back, title);
}
