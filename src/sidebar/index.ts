import { unpack, type Packed } from "../core/bridge";
import { channelFromInput, type ChannelRef } from "../core/channel";
import { languageOf, translator, type TextKey, type Translate } from "../core/i18n";
import { channelUrl, type KickRequest, type ToMain, type ToPage } from "../core/protocol";
import { parseSettings, type Settings } from "../core/settings";
import { TwitchAccount } from "./account";
import { AccountPanel } from "./accountPanel";
import { Composer } from "./composer";
import { KickSession, type AskKick } from "./kickSession";
import { buildRow } from "./rows";
import { SettingsPanel } from "./settingsPanel";
import { TwitchSession } from "./twitchSession";
import { ChatView } from "./view";

declare const iina: {
  postMessage(name: string, data: object): void;
  onMessage(name: string, callback: (data: Packed) => void): void;
};

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const post = <K extends keyof ToMain>(name: K, data: ToMain[K]) => iina.postMessage(name, data);
const listen = <K extends keyof ToPage>(name: K, callback: (data: ToPage[K]) => void) =>
  iina.onMessage(name, (data) => callback(unpack(data)));

/** The page gets the appearance of IINA's window, which can differ from the one of macOS. */
const iinaDark = matchMedia("(prefers-color-scheme: dark)");

const KICK_TIMEOUT_MS = 20_000;
const kickRequests = new Map<number, (json: unknown) => void>();
let nextKickRequest = 1;

const askKick: AskKick = (request: KickRequest) =>
  new Promise((resolve) => {
    const id = nextKickRequest++;
    const finish = (json: unknown) => {
      kickRequests.delete(id);
      clearTimeout(timer);
      resolve(json);
    };
    const timer = setTimeout(() => finish(null), KICK_TIMEOUT_MS);
    kickRequests.set(id, finish);
    post("kick", { id, ...request });
  });

const KEYCHAIN_TIMEOUT_MS = 5000;
let accountRead: ((json: string) => void) | null = null;

const readAccount = () =>
  new Promise<string>((resolve, reject) => {
    accountRead = resolve;
    setTimeout(() => reject(new Error("no answer")), KEYCHAIN_TIMEOUT_MS);
    post("readAccount", {});
  });

const MACOS_THEME_INTERVAL_MS = 5000;

class App {
  private macosDark: boolean | null = null;
  private session: TwitchSession | KickSession | null = null;
  private channel: ChannelRef | null = null;
  private playing = false;
  /** The user asked for the channel field although a channel is known. */
  private choosing = false;
  private readonly view: ChatView;
  private readonly panel: SettingsPanel;
  private readonly account: TwitchAccount;
  private readonly accountPanel: AccountPanel;
  private readonly composer: Composer;

  constructor(private readonly t: Translate, private settings: Settings, account: string) {
    const openUrl = (url: string) => post("openUrl", { url });
    this.account = new TwitchAccount(account, {
      save: (json) => post("saveAccount", { json }),
      read: readAccount,
      openUrl,
      onChange: ({ user }) => this.accountChanged(user),
      onExpired: () => this.session?.notice(t("loginExpired")),
    });
    this.accountPanel = new AccountPanel(t, this.account, openUrl);
    this.composer = new Composer(t, {
      send: (text, replyTo) => void this.twitch?.send(text, replyTo),
      emotes: () => this.session?.emotes.usable(this.account.user?.id ?? "") ?? new Map(),
      chatters: () => this.chatters(),
      onFocus: () => void this.twitch?.loadOwnEmotes(),
    });
    this.view = new ChatView(
      byId("chat"),
      () => this.session?.store.messages.filter((message) => !this.session!.chat.isHidden(message)) ?? [],
      (message) => buildRow(message, { settings: this.settings, theme: this.theme, t, ...this.rowContext() }),
      (following) => (byId("jump").hidden = following),
    );
    this.panel = new SettingsPanel(byId("settings"), t, settings, (next) => this.changeSettings(next), this.accountPanel.element);

    for (const element of document.querySelectorAll<HTMLElement>("[data-text]")) {
      element.textContent = t(element.dataset.text as TextKey);
    }
    for (const element of document.querySelectorAll<HTMLElement>("[data-title]")) {
      element.title = t(element.dataset.title as TextKey);
      element.setAttribute("aria-label", element.title);
    }
    byId<HTMLInputElement>("input").placeholder = t("channelField");
    byId<HTMLTextAreaElement>("message").placeholder = t("messageField");
    this.connectControls();
    this.applyLook();
    this.update();
  }

  private rowContext() {
    const { badges, paints, chat } = this.session!;
    return { badges, paints, isBlocked: (id: string) => chat.blocked.has(id), canReply: this.canWrite };
  }

  private get twitch(): TwitchSession | null {
    return this.session instanceof TwitchSession ? this.session : null;
  }

  private get canWrite(): boolean {
    return this.twitch !== null && this.account.user !== null;
  }

  /** People to mention; the channel's owner is always among them, as in Chatterino. */
  private chatters() {
    const people = this.session?.chat.recentChatters() ?? [];
    const owner = this.channel?.name.toLowerCase();
    return !owner || people.some(({ login }) => login === owner) ? people : [...people, { login: owner, name: this.channel!.name }];
  }

  private accountChanged(user: boolean): void {
    this.accountPanel.update();
    if (!user) return;
    this.twitch?.accountChanged();
    this.composer.clear();
    this.view.reset();
    this.update();
  }

  accountNotSaved(): void {
    this.account.onlyInMemory = true;
    this.session?.notice(this.t("accountNotSaved"));
  }

  private get theme(): "dark" | "light" {
    const { theme } = this.settings;
    if (theme === "dark" || theme === "light") return theme;
    const dark = theme === "macos" ? (this.macosDark ?? iinaDark.matches) : iinaDark.matches;
    return dark ? "dark" : "light";
  }

  macosTheme(dark: boolean): void {
    if (dark === this.macosDark) return;
    this.macosDark = dark;
    if (this.settings.theme === "macos") this.applyLook();
  }

  askMacosTheme(): void {
    if (this.settings.theme === "macos" && !document.hidden) post("askMacosTheme", {});
  }

  private connectControls(): void {
    byId("open").onclick = () => this.channel && post("openUrl", { url: channelUrl(this.channel) });
    byId("gear").onclick = () => this.showSettings(Boolean(byId("settings").hidden));
    byId("jump").onclick = () => this.view.toBottom();
    byId("change").onclick = () => {
      this.choosing = !this.choosing;
      this.update();
      if (this.choosing) byId("input").focus();
    };
    byId("hintClose").onclick = () => this.changeSettings({ ...this.settings, edgeHintSeen: true });
    byId("form").onsubmit = (event) => {
      event.preventDefault();
      const input = byId<HTMLInputElement>("input");
      const channel = channelFromInput(input.value);
      byId("inputError").textContent = channel ? "" : this.t("badChannel");
      if (!channel) return;
      input.value = "";
      input.blur();
      this.openChannel(channel);
    };
    byId("chat").addEventListener("contextmenu", (event) => {
      const user = (event.target as Element).closest<HTMLElement>("[data-user]");
      if (!user || !this.canWrite) return;
      event.preventDefault();
      const message = this.view.messageAt(user);
      if (event.shiftKey && message?.id) this.composer.reply(message);
      else this.composer.mention(user.dataset.user!);
    });
    byId("chat").addEventListener("click", (event) => {
      const button = (event.target as Element).closest(".replyButton");
      if (button) return this.composer.reply(this.view.messageAt(button) ?? null);
      const url = (event.target as Element).closest<HTMLElement>("[data-url]")?.dataset.url;
      if (url && getSelection()?.isCollapsed !== false) post("openUrl", { url });
    });
    iinaDark.addEventListener("change", () => this.applyLook());
    setInterval(() => this.askMacosTheme(), MACOS_THEME_INTERVAL_MS);
  }

  private showSettings(show: boolean): void {
    byId("settings").hidden = !show;
    byId("gear").classList.toggle("active", show);
    if (show) this.panel.render(this.settings);
    this.update();
  }

  private changeSettings(settings: Settings): void {
    this.settings = settings;
    post("settings", { json: JSON.stringify(settings) });
    this.session?.applySettings(settings);
    this.applyLook();
    this.update();
  }

  private applyLook(): void {
    const root = document.documentElement;
    root.dataset.theme = this.theme;
    root.dataset.look = this.settings.look;
    root.style.setProperty("--font-size", `${this.settings.fontSize}px`);
    this.view.reset();
    this.askMacosTheme();
  }

  playback({ playing, channel }: ToPage["playback"]): void {
    this.playing = playing;
    if (channel) this.openChannel(channel);
    else if (playing) this.openChannel(null);
    this.update();
  }

  private openChannel(channel: ChannelRef | null): void {
    this.choosing = false;
    if (channel?.name !== this.channel?.name || channel?.platform !== this.channel?.platform) {
      this.channel = channel;
      this.session?.close();
      const onChange = () => this.view.invalidate();
      this.session = !channel ? null : channel.platform === "twitch"
        ? new TwitchSession(channel.name, this.settings, this.t, onChange, this.account)
        : new KickSession(channel.name, this.settings, this.t, onChange, askKick);
      this.composer.clear();
      this.view.toBottom();
      this.view.reset();
    }
    this.update();
  }

  /** Shows the parts of the page that fit the current state. */
  private update(): void {
    const { channel, t } = this;
    const inSettings = !byId("settings").hidden;
    const showForm = !this.session || this.choosing;
    byId("title").textContent = channel?.name ?? "";
    byId("open").hidden = !channel;
    byId("change").hidden = !this.session;
    byId("main").hidden = inSettings;
    byId("empty").hidden = !showForm;
    byId("notice").textContent = this.choosing ? "" : t(this.playing ? "notDetected" : "waiting");
    byId("hint").hidden = this.settings.edgeHintSeen;
    this.composer.show(this.canWrite);
    this.view.invalidate();
  }
}

let app: App | null = null;
listen("init", ({ language, settings, account }) => {
  if (app) return;
  document.documentElement.lang = languageOf(language);
  app = new App(translator(languageOf(language)), parseSettings(settings), account);
});
listen("playback", (state) => app?.playback(state));
listen("kickAnswer", ({ id, json }) => kickRequests.get(id)?.(json));
listen("account", ({ json }) => accountRead?.(json));
listen("accountNotSaved", () => app?.accountNotSaved());
listen("macosTheme", ({ dark }) => app?.macosTheme(dark));

const reportVisible = () => {
  post("visible", { visible: !document.hidden });
  app?.askMacosTheme();
};
document.addEventListener("visibilitychange", reportVisible);
reportVisible();
post("ready", {});
