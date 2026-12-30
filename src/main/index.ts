import { pack } from "../core/bridge";
import { channelFromPlayback } from "../core/channel";
import { languageOf, translator } from "../core/i18n";
import { channelId, type KickRequest, type ToMain, type ToPage } from "../core/protocol";
import { parseSettings } from "../core/settings";
import { LIST_FONTS, SAVE_FILE } from "./scripts";
import { WatchTime } from "./watchTime";

const { core, event, file, http, menu, mpv, preferences, sidebar, standaloneWindow, utils } = iina;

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
/** The channel that the page shows; the user can choose it when the player does not tell it. */
let shownChannel = "";
let windowOpen = false;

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

const watchTime = new WatchTime({
  read: () => String(preferences.get("watchTimes") ?? "{}"),
  write: (json, toDisk) => {
    preferences.set("watchTimes", json);
    if (toDisk) preferences.sync();
  },
  onChange: sendWatched,
});

function sendWatched(): void {
  const { channel, session, total } = watchTime;
  if (pageReady && visible) post("watched", { channel, session, total });
}

function updateWatching(): void {
  if (!windowOpen) return;
  const { playing, channel } = playback();
  watchTime.setChannel(channelId(channel) || shownChannel);
  watchTime.setRunning(playing && !mpv.getFlag("pause"));
}

function sendPlayback(): void {
  if (pageReady) post("playback", playback());
}

function autoOpen(): void {
  const { channel } = playback();
  const id = channelId(channel);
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

async function runScript(script: string, ...args: string[]): Promise<string> {
  const { status, stdout, stderr } = await utils.exec("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, ...args]);
  if (status !== 0) throw new Error(stderr);
  return decodeURIComponent(stdout.trim());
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
  listen("visible", (data) => {
    visible = data.visible;
    sendWatched();
  });
  listen("channel", ({ id }) => {
    shownChannel = id;
    updateWatching();
    sendWatched();
  });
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
  listen("saveTheme", ({ name, json }) => {
    // Finder shows ":" as "/", which cannot be in a file name.
    runScript(SAVE_FILE, `${name.replaceAll("/", ":")}.json`, json).then(
      (output) => output === "failed" && post("themeNotSaved", {}),
      () => post("themeNotSaved", {}),
    );
  });
  listen("chooseTheme", () => {
    utils.chooseFile(t("chooseFile"), { allowedFileTypes: ["json"] }).then((path) =>
      post("themeFile", { text: file.read(path, {}) ?? "" })).catch(() => post("themeFile", { text: "" }));
  });
  listen("askFonts", () => {
    runScript(LIST_FONTS).then(
      (output) => post("fonts", { names: JSON.parse(output) }),
    ).catch(() => post("fonts", { names: [] }));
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
  windowOpen = true;
  sendPlayback();
  updateWatching();
  autoOpen();
});
event.on("mpv.pause.changed", updateWatching);
event.on("mpv.end-file", () => watchTime.setRunning(false));
event.on("iina.window-will-close", () => {
  windowOpen = false;
  watchTime.setRunning(false);
  // Opening the same stream again starts a new count.
  watchTime.setChannel("");
});
// No menu.forceUpdate() here: IINA is still creating its first player while this script loads, and the
// call would crash it. IINA builds the menu by itself afterwards.
updateMenu();
if (core.window.loaded) setUpSidebar();
