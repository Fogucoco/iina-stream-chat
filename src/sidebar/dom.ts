export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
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
