import { pack } from "../core/bridge";
import { channelFromPlayback } from "../core/channel";
import { languageOf, translator } from "../core/i18n";
import type { KickRequest, ToMain, ToPage } from "../core/protocol";
import { parseSettings } from "../core/settings";

const { core, event, http, menu, mpv, preferences, sidebar, standaloneWindow, utils } = iina;

/** Longer than IINA's 0.24 s sidebar animation, so that hiding starts after showing has ended. */
const PRESELECT_MS = 350;

const language = languageOf(utils.preferredLocalizations()[0]);
const t = translator(language);

let pageReady = false;
let visible = false;
let themeProbeLoaded = false;
let hotkey: string | null = null;
/** The channel for which the chat was already opened by itself, so that closing it sticks. */
let autoOpened = "";

const post = <K extends keyof ToPage>(name: K, data: ToPage[K]) => sidebar.postMessage(name, pack(data));
const listen = <K extends keyof ToMain>(name: K, callback: (data: ToMain[K]) => void) =>
  sidebar.onMessage(name, callback);

const savedSettings = () => String(preferences.get("settings") ?? "{}");

/** The Twitch login is kept only in the macOS Keychain, never in the plugin's preferences. */
const savedAccount = () => utils.keychainRead("twitch", "account") || "{}";

function playback(): ToPage["playback"] {
  const path = mpv.getString("path");
  return { playing: Boolean(path), channel: channelFromPlayback(path, mpv.getString("script-opts")) };
}

function sendPlayback(): void {
  if (pageReady) post("playback", playback());
}

function autoOpen(): void {
  const { channel } = playback();
  const id = channel ? `${channel.platform}/${channel.name}` : "";
  if (id === autoOpened) return;
  autoOpened = id;
  if (id && core.window.loaded && parseSettings(savedSettings()).autoOpen) sidebar.show();
}

function updateMenu(): void {
  const next = parseSettings(savedSettings()).hotkey;
  if (next === hotkey) return;
  hotkey = next;
  menu.removeAllItems();
  menu.addItem(menu.item(t("toggleChat"), () => {
    if (!core.window.loaded) return;
    if (visible) sidebar.hide();
    else sidebar.show();
  }, next ? { keyBinding: next } : {}));
}

/**
 * IINA gives its own theme to the player window only and has no API for the macOS theme. A plugin
 * window keeps the macOS theme, so a page in one that is never opened can report it. macOS suspends
 * such a page after a while, and a message wakes it up.
 */
function askMacosTheme(): void {
  if (themeProbeLoaded) {
    standaloneWindow.postMessage("ask", {});
    return;
  }
  themeProbeLoaded = true;
  standaloneWindow.loadFile("theme.html");
  standaloneWindow.onMessage("dark", ({ dark }) => post("macosTheme", { dark: Boolean(dark) }));
}

function askKick(request: KickRequest): Promise<IinaHttpResponse> {
  const base = "https://web.kick.com/api/v1";
  switch (request.request) {
    case "connection":
      return http.post(`${base}/realtime/channels/1/chat/connection`, {
        headers: { "Content-Type": "application/json" },
        data: {
          client: { id: request.clientId, type: "web" },
          capabilities: { accepted_providers: [{ provider: "pusher" }] },
        },
      });
    case "history":
      return http.get(`${base}/chat/${encodeURIComponent(request.channelId)}/history`, {});
  }
}

function setUpSidebar(): void {
  pageReady = false;
  // loadFile clears the message listeners, so they must be added after it.
  sidebar.loadFile("sidebar.html");
  listen("ready", () => {
    pageReady = true;
    post("init", { language, settings: savedSettings(), account: savedAccount() });
    sendPlayback();
  });
  listen("visible", (data) => (visible = data.visible));
  listen("openUrl", ({ url }) => {
    if (/^https?:\/\//i.test(url)) utils.open(url);
  });
  listen("askMacosTheme", askMacosTheme);
  listen("saveAccount", ({ json }) => {
    if (!utils.keychainWrite("twitch", "account", json)) post("accountNotSaved", {});
  });
  listen("readAccount", () => post("account", { json: savedAccount() }));
  listen("kick", (request) => {
    askKick(request).then(
      (response) => post("kickAnswer", { id: request.id, json: response.data }),
      () => post("kickAnswer", { id: request.id, json: null }),
    );
  });
  listen("settings", ({ json }) => {
    preferences.set("settings", json);
    preferences.sync();
    updateMenu();
    menu.forceUpdate();
  });

  // Without this, the first click on IINA's plugins button shows a placeholder instead of the chat.
  sidebar.show();
  setTimeout(() => {
    autoOpened = "";
    if (!(parseSettings(savedSettings()).autoOpen && playback().channel)) sidebar.hide();
    autoOpen();
  }, PRESELECT_MS);
}

event.on("iina.window-loaded", setUpSidebar);
event.on("iina.file-started", sendPlayback);
event.on("iina.file-loaded", () => {
  sendPlayback();
  autoOpen();
});
// No menu.forceUpdate() here: IINA is still creating its first player while this script loads, and the
// call would crash it. IINA builds the menu by itself afterwards.
updateMenu();
if (core.window.loaded) setUpSidebar();
