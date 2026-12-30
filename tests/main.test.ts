import { beforeEach, describe, expect, it, vi } from "vitest";
import { pack } from "../src/core/bridge";
import { DEFAULT_SETTINGS } from "../src/core/settings";

/** Loads the main script against a fake IINA whose window is not open yet, as when IINA starts. */
async function load() {
  const pageListeners: Record<string, (data: unknown) => void> = {};
  const events: Record<string, () => void> = {};
  const window = { loaded: false };
  const keychain: Record<string, string> = {};
  const keychainWrite = vi.fn((service: string, name: string, text: string) => {
    keychain[`${service}/${name}`] = text;
    return true;
  });
  const stored: Record<string, string> = {};
  const setPreference = vi.fn((key: string, value: string) => void (stored[key] = value));
  const menu = {
    item: vi.fn((title: string, action: () => void, options: object) => ({ title, action, options })),
    addItem: vi.fn(), removeAllItems: vi.fn(), forceUpdate: vi.fn(),
  };
  const sidebar = {
    loadFile: vi.fn(), show: vi.fn(), hide: vi.fn(), postMessage: vi.fn(),
    onMessage: (name: string, callback: (data: unknown) => void) => (pageListeners[name] = callback),
  };
  const standaloneWindow = {
    loadFile: vi.fn(), postMessage: vi.fn(),
    onMessage: (name: string, callback: (data: unknown) => void) => (pageListeners[`theme:${name}`] = callback),
  };
  const mpv = { getFlag: vi.fn(() => false), getString: () => "https://www.twitch.tv/Some_Channel" };
  const file = { read: vi.fn(() => "text") };
  const exec = vi.fn(async (_file: string, _args: string[]) => ({ status: 0, stdout: "", stderr: "" }));
  vi.stubGlobal("iina", {
    file,
    standaloneWindow,
    core: { window }, menu, sidebar,
    event: { on: (name: string, callback: () => void) => (events[name] = callback) },
    mpv,
    preferences: { get: (key: string) => stored[key] ?? "{}", set: setPreference, sync: vi.fn() },
    utils: {
      exec, chooseFile: async () => "/x.json", open: vi.fn(), preferredLocalizations: () => ["en"],
      keychainRead: (service: string, name: string) => keychain[`${service}/${name}`] ?? false, keychainWrite,
    },
  });
  await import("../src/main/index");
  return { events, exec, keychainWrite, menu, mpv, pageListeners, setPreference, sidebar, standaloneWindow, window };
}

describe("main script", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  it("does not refresh the menu or touch the sidebar while IINA is starting, which would crash it", async () => {
    const { menu, sidebar } = await load();
    expect(menu.addItem).toHaveBeenCalledOnce();
    expect(menu.forceUpdate).not.toHaveBeenCalled();
    expect(sidebar.loadFile).not.toHaveBeenCalled();
    expect(sidebar.show).not.toHaveBeenCalled();
  });

  it("refreshes the menu when the hotkey changes later", async () => {
    const { events, menu, pageListeners, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    pageListeners.settings!({ json: JSON.stringify({ ...DEFAULT_SETTINGS, hotkey: "Alt+c" }) });
    expect(menu.forceUpdate).toHaveBeenCalledOnce();
  });

  it("loads the macOS theme page only when asked, once", async () => {
    const { events, pageListeners, sidebar, standaloneWindow, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    expect(standaloneWindow.loadFile).not.toHaveBeenCalled();
    pageListeners.askMacosTheme!({});
    pageListeners.askMacosTheme!({});
    expect(standaloneWindow.loadFile).toHaveBeenCalledOnce();
    expect(standaloneWindow.postMessage).toHaveBeenCalledOnce();
    pageListeners["theme:dark"]!({ dark: true });
    expect(sidebar.postMessage).toHaveBeenLastCalledWith("macosTheme", pack({ dark: true }));
  });

  it("keeps the Twitch login in the Keychain only", async () => {
    const { events, keychainWrite, pageListeners, setPreference, sidebar, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    pageListeners.readAccount!({});
    expect(sidebar.postMessage).toHaveBeenLastCalledWith("account", pack({ json: "{}" }));
    pageListeners.saveAccount!({ json: '{"access":"a"}' });
    pageListeners.readAccount!({});
    expect(sidebar.postMessage).toHaveBeenLastCalledWith("account", pack({ json: '{"access":"a"}' }));
    expect(setPreference).not.toHaveBeenCalled();
    keychainWrite.mockReturnValueOnce(false);
    pageListeners.saveAccount!({ json: "{}" });
    expect(sidebar.postMessage).toHaveBeenLastCalledWith("accountNotSaved", pack({}));
  });

  it("counts watch time and does not touch mpv once the window has closed", async () => {
    const { events, mpv, setPreference } = await load();
    events["iina.file-loaded"]!();
    vi.advanceTimersByTime(30_000);
    expect(setPreference).toHaveBeenLastCalledWith("watchTimes", '{"twitch/some_channel":30}');
    events["iina.window-will-close"]!();
    mpv.getFlag.mockClear();
    setPreference.mockClear();
    events["mpv.pause.changed"]!();
    vi.advanceTimersByTime(60_000);
    expect(mpv.getFlag).not.toHaveBeenCalled();
    expect(setPreference).not.toHaveBeenCalled();
  });

  it("saves themes through the macOS save window, passing the content apart from the script", async () => {
    const { events, exec, pageListeners, sidebar, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    pageListeners.saveTheme!({ name: 'A/B "$(x)"', json: "{}" });
    const [file, args] = exec.mock.lastCall!;
    expect(file).toBe("/usr/bin/osascript");
    expect(args.slice(-2)).toEqual(['A:B "$(x)".json', "{}"]);
    expect(args.at(-3)).not.toContain("A:B");
    await vi.waitFor(() => expect(exec.mock.settledResults).toHaveLength(1));
    expect(sidebar.postMessage).not.toHaveBeenCalledWith("themeNotSaved", expect.anything());

    exec.mockResolvedValueOnce({ status: 0, stdout: "failed", stderr: "" });
    pageListeners.saveTheme!({ name: "A", json: "{}" });
    await vi.waitFor(() => expect(sidebar.postMessage).toHaveBeenLastCalledWith("themeNotSaved", pack({})));
  });

  it("brings the chosen theme file and the installed fonts to the page", async () => {
    const { events, exec, pageListeners, sidebar, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    pageListeners.chooseTheme!({});
    await vi.waitFor(() => expect(sidebar.postMessage).toHaveBeenLastCalledWith("themeFile", pack({ text: "text" })));
    exec.mockResolvedValueOnce({ status: 0, stdout: encodeURIComponent('["Arial"]'), stderr: "" });
    pageListeners.askFonts!({});
    await vi.waitFor(() => expect(sidebar.postMessage).toHaveBeenLastCalledWith("fonts", pack({ names: ["Arial"] })));
    exec.mockResolvedValueOnce({ status: 1, stdout: "", stderr: "no" });
    pageListeners.askFonts!({});
    await vi.waitFor(() => expect(sidebar.postMessage).toHaveBeenLastCalledWith("fonts", pack({ names: [] })));
  });
});
