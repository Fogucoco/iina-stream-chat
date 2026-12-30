/** Runs in a plugin window that is never opened and reports the macOS theme. See `askMacosTheme`. */
declare const iina: {
  postMessage(name: string, data: object): void;
  onMessage(name: string, callback: () => void): void;
};

const macosDark = matchMedia("(prefers-color-scheme: dark)");
const report = () => iina.postMessage("dark", { dark: macosDark.matches });

macosDark.addEventListener("change", report);
iina.onMessage("ask", report);
report();

export {};
