/** The part of IINA's plugin API that this plugin uses, checked against the IINA 1.5.2 source. */
interface IinaHttpResponse {
  statusCode: number | null;
  reason: string;
  data: unknown;
  text: string | null;
}

declare const iina: {
  console: { log(message: string): void };
  core: { window: { loaded: boolean } };
  event: { on(name: string, callback: (...args: unknown[]) => void): string };
  file: {
    /** "@data/" is the plugin's own folder and needs no permission. */
    write(path: string, content: string): void;
    showInFinder(path: string): void;
  };
  http: {
    get(url: string, options: { headers?: Record<string, string> }): Promise<IinaHttpResponse>;
    post(
      url: string,
      options: { headers?: Record<string, string>; data?: Record<string, unknown> },
    ): Promise<IinaHttpResponse>;
  };
  menu: {
    item(title: string, action: () => void, options: { keyBinding?: string }): object;
    addItem(item: object): void;
    removeAllItems(): void;
    forceUpdate(): void;
  };
  preferences: {
    get(key: string): unknown;
    set(key: string, value: unknown): void;
    sync(): void;
  };
  utils: {
    /** Gives false if there is no such item. */
    keychainRead(service: string, name: string): string | false;
    /** Cannot store an empty string over an existing item: it keeps the old one. */
    keychainWrite(service: string, name: string, password: string): boolean;
    open(url: string): boolean;
    preferredLocalizations(): string[];
  };
  standaloneWindow: {
    loadFile(path: string): void;
    postMessage(name: string, data: object): void;
    onMessage(name: string, callback: (data: any) => void): void;
  };
  /** Must not be called after the window has closed: while IINA quits, that would crash it. */
  mpv: { getFlag(property: string): boolean; getString(property: string): string | null };
  sidebar: {
    loadFile(path: string): void;
    show(): void;
    hide(): void;
    postMessage(name: string, data: object): void;
    onMessage(name: string, callback: (data: any) => void): void;
  };
};
