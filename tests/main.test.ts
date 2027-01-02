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
  const mpv = { getFlag: vi.fn(() => false), getString: vi.fn(() => "https://www.twitch.tv/Some_Channel") };
  vi.stubGlobal("iina", {
    standaloneWindow,
    core: { window }, menu, sidebar,
    event: { on: (name: string, callback: () => void) => (events[name] = callback) },
    mpv,
    preferences: { get: (key: string) => stored[key] ?? "{}", set: setPreference, sync: vi.fn() },
    utils: {
      open: vi.fn(), preferredLocalizations: () => ["en"],
      keychainRead: (service: string, name: string) => keychain[`${service}/${name}`] ?? false, keychainWrite,
    },
  });
  await import("../src/main/index");
  return { events, keychainWrite, menu, mpv, pageListeners, setPreference, sidebar, standaloneWindow, window };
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

  it("keeps what another window has saved about updates", async () => {
    const { events, pageListeners, setPreference, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    pageListeners.updates!({ hidden: 4 });
    pageListeners.updates!({ checkedAt: 9, latest: 4, version: "2.0.0" });
    expect(setPreference).toHaveBeenLastCalledWith("updates", JSON.stringify({ checkedAt: 9, latest: 4, version: "2.0.0", hidden: 4 }));
  });

  it("keeps the logins in the Keychain only", async () => {
    const { events, keychainWrite, pageListeners, setPreference, sidebar, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    const read = (platform: string) => {
      pageListeners.readAccount!({ platform });
      return sidebar.postMessage.mock.calls.at(-1);
    };
    expect(read("twitch")).toEqual(["account", pack({ platform: "twitch", json: "{}" })]);
    pageListeners.saveAccount!({ platform: "twitch", json: '{"access":"a"}' });
    pageListeners.saveAccount!({ platform: "kick", json: '{"access":"b"}' });
    expect(read("twitch")).toEqual(["account", pack({ platform: "twitch", json: '{"access":"a"}' })]);
    expect(read("kick")).toEqual(["account", pack({ platform: "kick", json: '{"access":"b"}' })]);
    expect(setPreference).not.toHaveBeenCalled();
    keychainWrite.mockReturnValueOnce(false);
    pageListeners.saveAccount!({ platform: "kick", json: "{}" });
    expect(sidebar.postMessage).toHaveBeenLastCalledWith("accountNotSaved", pack({ platform: "kick" }));
  });

  it("answers with the statistics, imports others and resets them", async () => {
    vi.setSystemTime(new Date(2026, 0, 2, 12));
    const { events, pageListeners, setPreference, sidebar, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    setPreference("watchTimes", "damaged");
    setPreference("sentMessages", "damaged");
    const last = () => sidebar.postMessage.mock.calls.filter(([name]) => name === "stats").at(-1)![1];
    const none = { totals: {}, days: {} };
    const watched = { totals: { "kick/b": 5 }, days: { "2026-01-01": { "kick/b": 5 } } };
    const sent = { totals: { "kick/b": 2 }, days: { "2026-01-01": { "kick/b": 2 } } };
    pageListeners.askStats!({});
    expect(last()).toEqual(pack({ watched: none, sent: none }));
    pageListeners.importStats!({ json: JSON.stringify({ watched, sent }) });
    pageListeners.importStats!({ json: JSON.stringify({ watched, sent }) });
    expect(last()).toEqual(pack({ watched, sent }));
    pageListeners.sent!({ channel: "kick/b" });
    pageListeners.sent!({ channel: "twitch/a" });
    const more = { totals: { "kick/b": 3, "twitch/a": 1 }, days: { ...sent.days, "2026-01-02": { "kick/b": 1, "twitch/a": 1 } } };
    expect(last()).toEqual(pack({ watched, sent: more }));
    pageListeners.resetStats!({ metrics: ["sent"], channels: ["kick/b"] });
    expect(last()).toEqual(pack({ watched, sent: { totals: { "twitch/a": 1 }, days: { "2026-01-02": { "twitch/a": 1 } } } }));
    pageListeners.resetStats!({ metrics: ["watched", "sent"], channels: [] });
    expect(last()).toEqual(pack({ watched: none, sent: none }));
  });

  it("opens the chat for a stream and hides it when the same window then plays a video", async () => {
    const { events, mpv, setPreference, sidebar, window } = await load();
    setPreference("settings", JSON.stringify({ ...DEFAULT_SETTINGS, autoOpen: true }));
    window.loaded = true;
    events["iina.window-loaded"]!();
    vi.advanceTimersByTime(1000);
    expect(sidebar.show).toHaveBeenCalled();
    expect(sidebar.hide).not.toHaveBeenCalled();
    events["iina.window-will-close"]!();
    mpv.getString.mockReturnValue("/Movies/video.mp4");
    events["iina.file-loaded"]!();
    expect(sidebar.hide).toHaveBeenCalledOnce();
    // The user may open the chat by hand beside a video; the next video leaves it open.
    events["iina.file-loaded"]!();
    expect(sidebar.hide).toHaveBeenCalledOnce();
    sidebar.show.mockClear();
    mpv.getString.mockReturnValue("https://www.twitch.tv/some_channel");
    events["iina.file-loaded"]!();
    expect(sidebar.show).toHaveBeenCalledOnce();
  });

  it("does not close the chat by itself when opening by itself is off", async () => {
    const { events, mpv, sidebar, window } = await load();
    window.loaded = true;
    events["iina.window-loaded"]!();
    vi.advanceTimersByTime(1000);
    sidebar.hide.mockClear();
    mpv.getString.mockReturnValue("/Movies/video.mp4");
    events["iina.file-loaded"]!();
    expect(sidebar.hide).not.toHaveBeenCalled();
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
});
