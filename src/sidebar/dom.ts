export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

const COOLDOWN_MS = 1500;
const WINDOW_MS = 5000;

/** A button that acts on the second click and ignores clicks for a moment after the first one. */
export function confirmButton(label: string, question: string, act: () => void): HTMLButtonElement {
  const button = make("button", { type: "button", className: "danger", textContent: label });
  const arm = (armed: boolean) => {
    button.classList.toggle("armed", armed);
    button.textContent = armed ? question : label;
  };
  button.onclick = () => {
    if (button.classList.contains("armed")) return act();
    arm(true);
    button.disabled = true;
    setTimeout(() => (button.disabled = false), COOLDOWN_MS);
    setTimeout(() => arm(false), COOLDOWN_MS + WINDOW_MS);
  };
  return button;
}
