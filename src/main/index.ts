import { pack } from "../core/bridge";
import { channelFromPlayback } from "../core/channel";

const { console, core, event, http, mpv, sidebar } = iina;

/** Longer than IINA's 0.24 s sidebar animation, so that hiding starts after showing has ended. */
const PRESELECT_MS = 350;

let pageReady = false;

function sendPlayback(): void {
  if (!pageReady) return;
  const path = mpv.getString("path");
  const channel = channelFromPlayback(path, mpv.getString("script-opts"));
  sidebar.postMessage("playback", pack({ playing: Boolean(path), channel }));
}

/** Prototype check: can the main script reach Kick's endpoint that blocks the page through CORS? */
function checkKick(): void {
  http
    .post("https://web.kick.com/api/v1/realtime/channels/1/chat/connection", {
      headers: { "Content-Type": "application/json" },
      data: {
        client: { id: "00000000-0000-4000-8000-000000000001", type: "web" },
        capabilities: { accepted_providers: [{ provider: "pusher" }, { provider: "centrifugo" }] },
      },
    })
    .then(
      (response) => {
        const data = response.data as any;
        return `HTTP ${response.statusCode}, ${data?.data?.connections?.[0]?.provider ?? "no provider"}`;
      },
      (error) => `failed: HTTP ${error?.statusCode ?? "?"} ${error?.reason ?? ""}`,
    )
    .then((result) => sidebar.postMessage("kick", pack({ result })));
}

function setUpSidebar(): void {
  pageReady = false;
  // loadFile clears the message listeners, so they must be added after it.
  sidebar.loadFile("sidebar.html");
  sidebar.onMessage("ready", () => {
    pageReady = true;
    sendPlayback();
    checkKick();
  });
  sidebar.onMessage("log", (data) => console.log(String(data?.text)));

  // Without this, the first click on IINA's plugins button shows a placeholder instead of the chat.
  sidebar.show();
  setTimeout(() => sidebar.hide(), PRESELECT_MS);
}

event.on("iina.window-loaded", setUpSidebar);
event.on("iina.file-started", sendPlayback);
event.on("iina.file-loaded", sendPlayback);
if (core.window.loaded) setUpSidebar();
