import { pack } from "../core/bridge";
import { channelFromPlayback, type Platform } from "../core/channel";
import { languageOf, translator } from "../core/i18n";
import { channelId, type KickRequest, type ToMain, type ToPage } from "../core/protocol";
import { parseSettings } from "../core/settings";
import { parseUpdateState } from "../core/updates";
import { addAmount, dayKey, mergeStats, parseStats, removeChannels, type WatchStats } from "../core/watchStats";
import { WatchTime } from "./watchTime";

const { core, event, http, menu, mpv, preferences, sidebar, standaloneWindow, utils } = iina;

/** Longer than IINA's 0.24 s sidebar animation, so that hiding starts after showing has ended. */
const PRESELECT_MS = 350;

const language = languageOf(utils.preferredLocalizations()[0]);
const t = translator(language);

let pageReady = false;
let visible = false;
let themeProbeLoaded = false;
let hotkey: string | null = null;
/** The channel that `autoOpen` handled last, so that closing the chat by hand sticks. */
let autoOpened = "";
/** The channel that the page shows; the user can choose it when the player does not tell it. */
let shownChannel = "";
let windowOpen = false;

const post = <K extends keyof ToPage>(name: K, data: ToPage[K]) => sidebar.postMessage(name, pack(data));
const listen = <K extends keyof ToMain>(name: K, callback: (data: ToMain[K]) => void) =>
  sidebar.onMessage(name, callback);

const savedSettings = () => String(preferences.get("settings") ?? "{}");

/** The logins are kept only in the macOS Keychain, never in the plugin's preferences. */
const savedAccount = (platform: Platform) => utils.keychainRead(platform, "account") || "{}";

function playback(): ToPage["playback"] {
  const path = mpv.getString("path");
  return { playing: Boolean(path), channel: channelFromPlayback(path, mpv.getString("script-opts")) };
}

function readJson(value: unknown): unknown {
  try {
    return JSON.parse(String(value));
  } catch {
    return null;
  }
}

const readStats = (): WatchStats =>
  parseStats({ totals: readJson(preferences.get("watchTimes")), days: readJson(preferences.get("watchDays")) });

function writeStats({ totals, days }: WatchStats, toDisk: boolean): void {
  preferences.set("watchDays", JSON.stringify(days));
  preferences.set("watchTimes", JSON.stringify(totals));
  if (toDisk) preferences.sync();
}

/** Messages that the user has sent, counted like the watch time. */
const readSent = (): WatchStats => parseStats(readJson(preferences.get("sentMessages")));

function writeSent(stats: WatchStats): void {
  preferences.set("sentMessages", JSON.stringify(stats));
  preferences.sync();
}

const watchTime = new WatchTime({
  read: readStats,
  write: writeStats,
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
  if (!core.window.loaded || !parseSettings(savedSettings()).autoOpen) return;
  // IINA reuses a closed window with its sidebar still open, so a stream's chat would stay beside the
  // next video. A chat opened by hand beside a video is not touched: there the channel does not change.
  if (id) sidebar.show();
  else sidebar.hide();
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
    post("init", { language, settings: savedSettings(), updates: String(preferences.get("updates") ?? "{}"), accounts: { twitch: savedAccount("twitch"), kick: savedAccount("kick") } });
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
  listen("saveAccount", ({ platform, json }) => {
    if (!utils.keychainWrite(platform, "account", json)) post("accountNotSaved", { platform });
  });
  listen("readAccount", ({ platform }) => post("account", { platform, json: savedAccount(platform) }));
  listen("kick", (request) => {
    askKick(request).then(
      (response) => post("kickAnswer", { id: request.id, json: response.data }),
      () => post("kickAnswer", { id: request.id, json: null }),
    );
  });
  const sendStats = () => post("stats", { watched: readStats(), sent: readSent() });
  listen("askStats", sendStats);
  listen("importStats", ({ json }) => {
    const imported = readJson(json) as { watched?: unknown; sent?: unknown } | null;
    writeStats(mergeStats(readStats(), parseStats(imported?.watched)), true);
    writeSent(mergeStats(readSent(), parseStats(imported?.sent)));
    sendStats();
    sendWatched();
  });
  listen("sent", ({ channel }) => {
    writeSent(addAmount(readSent(), channel, 1, dayKey(new Date())));
    sendStats();
  });
  listen("resetStats", ({ metrics, channels }) => {
    if (metrics.includes("watched")) watchTime.reset(channels);
    if (metrics.includes("sent")) writeSent(removeChannels(readSent(), channels));
    sendStats();
  });
  listen("updates", (change) => {
    preferences.set("updates", JSON.stringify({ ...parseUpdateState(preferences.get("updates")), ...change }));
    preferences.sync();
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
