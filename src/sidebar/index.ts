import { unpack, type Packed } from "../core/bridge";
import { channelFromInput, type ChannelRef, type Platform } from "../core/channel";
import { emoteGroups } from "../core/emoteGroups";
import { languageOf, translator, type Language, type TextKey, type Translate } from "../core/i18n";
import { channelId, channelUrl, type KickRequest, type ToMain, type ToPage } from "../core/protocol";
import { motionOf, parseSettings, type Settings } from "../core/settings";
import { colorsFor, DEFAULT_THEME, findTheme, type Theme, type ThemeColors } from "../core/themes";
import { parseUpdateState } from "../core/updates";
import { METRICS } from "../core/watchStats";
import { TwitchAccount, type AccountOptions } from "./account";
import { KickPanel, TwitchPanel } from "./accountPanel";
import { Composer } from "./composer";
import { glideAndPointTo, linkButton, make, pointTo } from "./dom";
import { edgeHelp } from "./edgeHelp";
import { EmoteMenu } from "./emoteMenu";
import { fade, fold, foldAllDetails, setShown } from "./expand";
import { InfoLine } from "./infoLine";
import { keepKeyboardInFields } from "./keyboard";
import { KickAccount } from "./kickAccount";
import { KickSession, type AskKick } from "./kickSession";
import { setMotion } from "./motion";
import { turnPage } from "./page";
import { buildRow } from "./rows";
import { PROJECT_URL, SettingsPanel } from "./settingsPanel";
import { StatsPanel } from "./statsPanel";
import { ThemePanel } from "./themePanel";
import { applyTheme } from "./themePreview";
import { UpdateNotice } from "./updateNotice";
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
const accountReads: Partial<Record<Platform, (json: string) => void>> = {};

const readAccount = (platform: Platform) =>
  new Promise<string>((resolve, reject) => {
    accountReads[platform] = resolve;
    setTimeout(() => reject(new Error("no answer")), KEYCHAIN_TIMEOUT_MS);
    post("readAccount", { platform });
  });

const MACOS_THEME_INTERVAL_MS = 5000;
const STREAMLINK_TO_IINA_URL = "https://github.com/Fogucoco/streamlink-to-iina-gui";
/** As in Chatterino. */
const LIVE_INTERVAL_MS = 30_000;
const LIVE_RETRY_MS = 2000;

class App {
  private macosDark: boolean | null = null;
  private session: TwitchSession | KickSession | null = null;
  private channel: ChannelRef | null = null;
  private playing = false;
  /** The user asked for the channel field although a channel is known. */
  private choosing = false;
  private readonly view: ChatView;
  private readonly panel: SettingsPanel;
  private readonly themePanel: ThemePanel;
  private readonly statsPanel: StatsPanel;
  private readonly accounts: { twitch: TwitchAccount; kick: KickAccount };
  private readonly accountPanels: { twitch: TwitchPanel; kick: KickPanel };
  private readonly composer: Composer;
  private readonly emoteMenu: EmoteMenu;
  private readonly info: InfoLine;
  private readonly updates: UpdateNotice;
  private liveTimer = 0;

  constructor(private readonly t: Translate, private settings: Settings, accounts: Record<Platform, string>, updates: string, language: Language) {
    const openUrl = (url: string) => post("openUrl", { url });
    const accountOptions = (platform: Platform, name: string): AccountOptions => ({
      save: (json) => post("saveAccount", { platform, json }),
      read: () => readAccount(platform),
      openUrl,
      onChange: ({ user }) => this.accountChanged(platform, user),
      onExpired: () => this.session?.notice(t("loginExpired", name)),
    });
    this.accounts = {
      twitch: new TwitchAccount(accounts.twitch, accountOptions("twitch", "Twitch")),
      kick: new KickAccount(accounts.kick, accountOptions("kick", "Kick")),
    };
    this.accountPanels = {
      twitch: new TwitchPanel(t, this.accounts.twitch, openUrl),
      kick: new KickPanel(t, this.accounts.kick, openUrl),
    };
    for (const panel of Object.values(this.accountPanels)) panel.update();
    this.composer = new Composer(t, {
      send: (text, replyTo) => void this.send(text, replyTo),
      emotes: () => this.session?.emotes.usable(this.user?.id ?? "") ?? new Map(),
      chatters: () => this.chatters(),
      onFocus: () => this.loadOwnEmotes(),
    });
    this.emoteMenu = new EmoteMenu(t, {
      groups: (tab, search) => (this.session ? emoteGroups(this.session.emotes, tab, search, this.user?.id ?? "") : []),
      motion: () => motionOf(this.settings).menu,
      choose: (name) => this.composer.insertWord(name),
      onOpen: () => this.loadOwnEmotes(),
    });
    this.info = new InfoLine(byId("info"), t, language);
    keepKeyboardInFields();
    this.view = new ChatView(
      byId("chat"),
      () => this.session?.store.messages.filter((message) => !this.session!.chat.isHidden(message)) ?? [],
      (message) => buildRow(message, { settings: this.settings, colors: this.colors, t, ...this.rowContext() }),
      (following) => fade(byId("jump"), !following),
    );
    for (const element of document.querySelectorAll<HTMLElement>("[data-text]")) {
      element.textContent = t(element.dataset.text as TextKey);
    }
    for (const element of document.querySelectorAll<HTMLElement>("[data-title]")) {
      element.title = t(element.dataset.title as TextKey);
      element.setAttribute("aria-label", element.title);
    }
    // Takes the title of the button, so it must have one already.
    this.updates = new UpdateNotice(t, byId("gear"), parseUpdateState(updates), {
      enabled: () => this.settings.tellUpdates,
      save: (state) => post("updates", state),
      openReleases: () => openUrl(`${PROJECT_URL}/releases`),
      showOption: () => glideAndPointTo(byId("settings"), document.querySelector<HTMLElement>(".updateOption")!),
      show: (notice, show) => this.showAdvice(notice, show),
    });
    this.panel = new SettingsPanel(byId("settings"), t, openUrl, settings, (next) => this.changeSettings(next), Object.values(this.accountPanels).map(({ element }) => element),
      () => turnPage(true, () => this.themePanel.open()), {
        open: () => {
          turnPage(true, () => this.statsPanel.open());
          post("askStats", {});
        },
        import: (stats) => post("importStats", { json: JSON.stringify(stats) }),
        reset: () => post("resetStats", { metrics: METRICS, channels: [] }),
      }, this.updates.element);
    this.statsPanel = new StatsPanel(byId("settings"), t, language, {
      close: () => turnPage(false, () => this.showSettings(true)),
      reset: (metric, channels) => post("resetStats", { metrics: [metric], channels }),
    });
    this.themePanel = new ThemePanel(byId("settings"), t, {
      settings: () => this.settings,
      mode: () => this.mode,
      change: (next) => this.changeSettings(next),
      close: () => turnPage(false, () => this.showSettings(true)),
    });

    byId("hintText").append(edgeHelp(t));
    byId("streamlinkHint").append(...this.streamlinkAdvice("streamlinkHint", "streamlinkHintOff"));
    this.panel.notice.append(...this.streamlinkAdvice("streamlinkSettings", "streamlinkSettingsOff"));
    byId<HTMLInputElement>("input").placeholder = t("channelField");
    byId<HTMLTextAreaElement>("message").placeholder = t("messageField");
    foldAllDetails();
    this.connectControls();
    this.applyLook();
    this.update();
  }

  /** The advice, and a link to the option that turns it off. */
  private streamlinkAdvice(text: TextKey, off: TextKey): HTMLElement[] {
    const [before = "", after = ""] = this.t(text, "\n").split("\n");
    const link = linkButton("Streamlink to IINA", () => post("openUrl", { url: STREAMLINK_TO_IINA_URL }));
    const option = linkButton(this.t(off), () => {
      const settings = byId("settings");
      const cameFromChat = settings.hidden === true;
      const target = () => settings.querySelector<HTMLElement>(".streamlinkOption")!;
      if (!cameFromChat) return glideAndPointTo(settings, target());
      turnPage(true, () => {
        this.showSettings(true);
        pointTo(target());
      });
    });
    return [make("p", {}, before, link, after), make("small", {}, option)];
  }

  private showStreamlinkAdvice(show: boolean): void {
    byId("streamlinkHint").hidden = !show;
    this.showAdvice(this.panel.notice, show);
  }

  /** Shows or hides something at the top of the settings. */
  private showAdvice(advice: HTMLElement, show: boolean): void {
    const settings = byId("settings");
    const { scrollTop, scrollHeight } = settings;
    if (scrollTop === 0) return fold(advice, show);
    // What the user has scrolled to, such as the option for the advice, must stay under the pointer.
    setShown(advice, show);
    settings.scrollTop = scrollTop + settings.scrollHeight - scrollHeight;
  }

  private rowContext() {
    const { badges, paints, chat } = this.session!;
    return { badges, paints, isBlocked: (id: string) => chat.blocked.has(id), canReply: this.canWrite };
  }

  private get twitch(): TwitchSession | null {
    return this.session instanceof TwitchSession ? this.session : null;
  }

  /** The user of the platform whose chat is open. */
  private get user() {
    return this.session ? this.accounts[this.session.platform].user : null;
  }

  private get canWrite(): boolean {
    return this.user !== null;
  }

  /** People to mention; the channel's owner is always among them, as in Chatterino. */
  private chatters() {
    const people = this.session?.chat.recentChatters() ?? [];
    const owner = this.channel?.name.toLowerCase();
    return !owner || people.some(({ login }) => login === owner) ? people : [...people, { login: owner, name: this.channel!.name }];
  }

  private async send(text: string, replyTo: string): Promise<void> {
    const channel = channelId(this.channel);
    if (await this.session?.send(text, replyTo)) post("sent", { channel });
  }

  private loadOwnEmotes(): void {
    void this.session?.loadOwnEmotes().then(() => this.emoteMenu.refresh());
  }

  /** Asks for viewers and duration, now and then regularly while the page is visible. */
  async updateLive(): Promise<void> {
    clearTimeout(this.liveTimer);
    const { session } = this;
    if (!session || document.hidden) return;
    let delay = LIVE_INTERVAL_MS;
    try {
      const live = await session.loadLive();
      if (session !== this.session) return;
      // Right after opening, the channel's id is not known yet.
      if (live === undefined && (session !== this.twitch || this.user)) delay = LIVE_RETRY_MS;
      this.info.live = live ?? null;
    } catch {
      // Keep the last numbers until the next try.
    }
    if (session !== this.session) return;
    this.info.draw();
    clearTimeout(this.liveTimer);
    this.liveTimer = window.setTimeout(() => void this.updateLive(), delay);
  }

  watched({ channel, session, total }: ToPage["watched"]): void {
    this.info.watched = channel && channel === channelId(this.channel) ? { session, total } : null;
    this.info.draw();
  }

  stats(stats: ToPage["stats"]): void {
    this.panel.setStats(stats);
    this.statsPanel.setStats(stats);
  }

  private accountChanged(platform: Platform, user: boolean): void {
    this.accountPanels[platform].update();
    if (!user || this.session?.platform !== platform) return;
    this.session.accountChanged();
    this.composer.clear();
    this.view.reset();
    this.update();
    void this.updateLive();
  }

  accountNotSaved(platform: Platform): void {
    this.accounts[platform].onlyInMemory = true;
    this.session?.notice(this.t("accountNotSaved"));
  }

  private get mode(): "dark" | "light" {
    const { theme, glass } = this.settings;
    // Only IINA decides how bright its glass is.
    if (glass) return iinaDark.matches ? "dark" : "light";
    if (theme === "dark" || theme === "light") return theme;
    const dark = theme === "macos" ? (this.macosDark ?? iinaDark.matches) : iinaDark.matches;
    return dark ? "dark" : "light";
  }

  private get theme(): Theme {
    const { darkTheme, lightTheme, glass, glassTheme, themes } = this.settings;
    return findTheme(glass ? glassTheme : this.mode === "dark" ? darkTheme : lightTheme, themes) ?? findTheme(DEFAULT_THEME, [])!;
  }

  private get colors(): ThemeColors {
    return colorsFor(this.theme, this.mode);
  }

  checkForUpdate(): void {
    if (!document.hidden) void this.updates.check();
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
    byId("gear").onclick = () => {
      const show = byId("settings").hidden === true;
      turnPage(show, () => this.showSettings(show));
    };
    byId("jump").onclick = () => this.view.glideToBottom();
    byId("change").onclick = () => {
      this.choosing = !this.choosing;
      if (this.choosing) this.fillForm();
      if (!byId("main").hidden) fold(byId("empty"), this.choosing);
      this.update();
      if (this.choosing) byId("input").focus();
    };
    byId("hintClose").onclick = () =>
      fold(byId("hint"), false, { done: () => this.changeSettings({ ...this.settings, edgeHintSeen: true }) });
    byId("form").onsubmit = (event) => {
      event.preventDefault();
      const input = byId<HTMLInputElement>("input");
      const channel = channelFromInput(input.value);
      byId("inputError").textContent = channel ? "" : this.t("badChannel");
      if (!channel) return;
      input.value = "";
      input.blur();
      fold(byId("empty"), false);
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
      // The end of a selection is a click too.
      if (getSelection()?.isCollapsed === false) return;
      const url = (event.target as Element).closest<HTMLElement>("[data-url]")?.dataset.url;
      if (url) return post("openUrl", { url });
      const reply = (event.target as Element).closest(".reply");
      if (reply) this.view.jumpTo(this.answeredId(reply));
    });
    // Only now is it known whether the answered message is still, or already, in the chat.
    byId("chat").addEventListener("pointerover", (event) => {
      const reply = (event.target as Element).closest(".reply");
      reply?.classList.toggle("jump", this.view.has(this.answeredId(reply)));
    });
    iinaDark.addEventListener("change", () => this.applyLook());
    setInterval(() => this.askMacosTheme(), MACOS_THEME_INTERVAL_MS);
  }

  private answeredId(reply: Element): string {
    return this.view.messageAt(reply)?.reply?.id ?? "";
  }

  private showSettings(show: boolean): void {
    this.themePanel.leave();
    this.statsPanel.leave();
    byId("settings").hidden = !show;
    byId("gear").classList.toggle("active", show);
    if (show) {
      this.panel.render(this.settings);
      post("askStats", {});
    }
    this.update();
  }

  private changeSettings(settings: Settings): void {
    const menuChanged = motionOf(settings).menu !== motionOf(this.settings).menu;
    this.settings = settings;
    this.checkForUpdate();
    post("settings", { json: JSON.stringify(settings) });
    this.session?.applySettings(settings);
    if (menuChanged) this.emoteMenu.refresh();
    this.applyLook();
    this.update();
  }

  private applyLook(): void {
    setMotion(motionOf(this.settings).interface);
    applyTheme(document.documentElement, this.colors, this.theme.layout, this.settings.chatFontSize);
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
        ? new TwitchSession(channel.name, this.settings, this.t, onChange, this.accounts.twitch)
        : new KickSession(channel.name, this.settings, this.t, onChange, askKick, this.accounts.kick);
      this.composer.clear();
      this.emoteMenu.close();
      this.info.live = this.info.watched = null;
      this.info.draw();
      post("channel", { id: channelId(channel) });
      void this.updateLive();
      this.view.toBottom();
      this.view.reset();
    }
    this.update();
  }

  /** The text around the field for a channel. */
  private fillForm(): void {
    byId("notice").textContent = this.choosing ? "" : this.t(this.playing ? "notDetected" : "waiting");
    byId("howToPlay").hidden = this.choosing;
  }

  /** Shows the parts of the page that fit the current state. */
  private update(): void {
    const { channel } = this;
    const inSettings = !byId("settings").hidden;
    const showForm = !this.session || this.choosing;
    byId("title").textContent = channel?.name ?? "";
    byId("open").hidden = !channel;
    byId("change").hidden = !this.session;
    byId("main").hidden = inSettings;
    // It can be on its way, and keeps its text until it has closed.
    setShown(byId("empty"), showForm);
    if (showForm) this.fillForm();
    this.showStreamlinkAdvice(this.settings.recommendStreamlink);
    this.updates.update();
    if (this.settings.edgeHintSeen) setShown(byId("hint"), false);
    this.composer.show(this.canWrite);
    if (!this.canWrite) this.emoteMenu.close();
    this.view.invalidate();
  }
}

let app: App | null = null;
listen("init", ({ language, settings, updates, accounts }) => {
  if (app) return;
  document.documentElement.lang = languageOf(language);
  app = new App(translator(languageOf(language)), parseSettings(settings), accounts, updates, languageOf(language));
  app.checkForUpdate();
});
listen("playback", (state) => app?.playback(state));
listen("kickAnswer", ({ id, json }) => kickRequests.get(id)?.(json));
listen("account", ({ platform, json }) => accountReads[platform]?.(json));
listen("accountNotSaved", ({ platform }) => app?.accountNotSaved(platform));
listen("watched", (state) => app?.watched(state));
listen("stats", (stats) => app?.stats(stats));
listen("macosTheme", ({ dark }) => app?.macosTheme(dark));

const reportVisible = () => {
  post("visible", { visible: !document.hidden });
  app?.askMacosTheme();
  void app?.updateLive();
  app?.checkForUpdate();
};
document.addEventListener("visibilitychange", reportVisible);
reportVisible();
post("ready", {});
