import { beforeEach, describe, expect, it, vi } from "vitest";
import { pack } from "../src/core/bridge";
import { DEFAULT_SETTINGS } from "../src/core/settings";

/** Loads the main script against a fake IINA whose window is not open yet, as when IINA starts. */
async function load() {
  const pageListeners: Record<string, (data: unknown) => void> = {};
  const events: Record<string, () => void> = {};
  const window = { loaded: false };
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
  vi.stubGlobal("iina", {
    standaloneWindow,
    core: { window }, menu, sidebar,
    event: { on: (name: string, callback: () => void) => (events[name] = callback) },
    mpv: { getString: () => "" },
    preferences: { get: () => "{}", set: vi.fn(), sync: vi.fn() },
    utils: { open: vi.fn(), preferredLocalizations: () => ["en"] },
  });
  await import("../src/main/index");
  return { events, menu, pageListeners, sidebar, standaloneWindow, window };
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
});
