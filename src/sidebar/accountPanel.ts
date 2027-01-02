import type { TextKey, Translate } from "../core/i18n";
import type { Account, LoginState, TwitchAccount } from "./account";
import { copyButton, make } from "./dom";
import { morph } from "./expand";
import { KICK_APPS_URL, REDIRECT_URL, type KickAccount } from "./kickAccount";

/** The part of the settings where the user logs in to Twitch or Kick. */
abstract class AccountPanel<A extends Account<any>> {
  readonly element = make("section");
  protected abstract readonly platform: string;

  constructor(
    protected readonly t: Translate,
    protected readonly account: A,
    protected readonly openUrl: (url: string) => void,
  ) {}

  protected abstract showOut(): void;
  protected abstract showWaiting(state: LoginState & { step: "waiting" }): void;

  update(): void {
    morph(this.element, () => this.draw());
  }

  private draw(): void {
    const { t, account, platform } = this;
    const { state } = account;
    this.element.replaceChildren(make("h2", { textContent: t("account", platform) }));

    switch (state.step) {
      case "out":
        this.problem(state.problem);
        this.showOut();
        break;
      case "starting":
        this.text(t("loginStarting", platform));
        this.buttons([t("cancel"), () => account.cancel()]);
        break;
      case "waiting":
        this.problem(state.problem);
        this.showWaiting(state);
        break;
      case "in":
        this.text(t("loggedIn", state.name));
        this.buttons([t("logout"), () => account.logout()]);
    }
  }

  private problem(problem?: TextKey): void {
    if (problem) this.text(this.t(problem, this.platform), "error");
  }

  protected text(textContent: string, className = ""): void {
    this.element.append(make("p", { className, textContent }));
  }

  protected buttons(...buttons: [string, () => void][]): void {
    this.element.append(make("div", { className: "buttons" }, ...buttons.map(([textContent, onclick]) =>
      make("button", { type: "button", textContent, onclick }))));
  }
}

export class TwitchPanel extends AccountPanel<TwitchAccount> {
  protected readonly platform = "Twitch";

  protected showOut(): void {
    const { t, account } = this;
    this.text(t("loginHint"), "hint");
    this.buttons([t("login", this.platform), () => void account.login()]);
  }

  protected showWaiting({ code, url }: LoginState & { step: "waiting" }): void {
    const { t, account } = this;
    this.text(t("loginWaiting"));
    this.text(code ?? "", "code");
    this.buttons([t("loginOpenAgain"), () => this.openUrl(url)], [t("cancel"), () => account.cancel()]);
  }
}

export class KickPanel extends AccountPanel<KickAccount> {
  protected readonly platform = "Kick";
  /** The user is entering the keys of their Kick app. */
  private settingUp = false;

  protected showOut(): void {
    const { t, account } = this;
    if (this.settingUp || account.state.step === "out" && account.state.problem === "kickRefused") return this.showSetup();
    const setUp = () => {
      this.settingUp = true;
      this.update();
    };
    this.text(t("kickLoginHint"), "hint");
    const login = t("login", this.platform);
    if (account.hasApp) this.buttons([login, () => account.login()], [t("kickChangeApp"), setUp]);
    else this.buttons([login, setUp]);
  }

  private showSetup(): void {
    const { t, account } = this;
    const redirect = make("input", { type: "text", readOnly: true, value: REDIRECT_URL });
    const field = (type: string, value: string) =>
      make("input", { type, value, spellcheck: false, autocomplete: "off" as const, onchange: () => save(), oninput: () => check() });
    const id = field("text", account.app.clientId);
    const secret = field("password", account.app.clientSecret);
    const save = () => account.setApp({ clientId: id.value, clientSecret: secret.value });
    const login = make("button", { type: "submit", textContent: t("login", this.platform) });
    const check = () => (login.disabled = !id.value.trim() || !secret.value.trim());
    check();
    const form = make("form", { className: "loginForm" },
      make("p", { textContent: t("kickStepApp") }),
      make("div", { className: "buttons" },
        make("button", { type: "button", textContent: t("kickOpenApps"), onclick: () => this.openUrl(KICK_APPS_URL) })),
      make("p", { textContent: t("kickStepRedirect") }),
      make("div", { className: "inputPair" }, redirect, copyButton(redirect, t("copy"), t("copied"))),
      make("p", { textContent: t("kickStepKeys") }),
      make("label", { className: "field" }, "Client ID", id),
      make("label", { className: "field" }, "Client Secret", secret),
      make("div", { className: "buttons" }, login, make("button", {
        type: "button", textContent: t("cancel"), onclick: () => {
          this.settingUp = false;
          account.cancel();
        },
      })),
    );
    form.onsubmit = (event) => {
      event.preventDefault();
      save();
      this.settingUp = false;
      account.login();
    };
    this.element.append(form);
  }

  protected showWaiting({ url }: LoginState & { step: "waiting" }): void {
    const { t, account } = this;
    this.text(t("kickWaiting"));
    const address = make("input", { type: "text", placeholder: `${REDIRECT_URL}/?code=…`, spellcheck: false, autocomplete: "off" as const });
    const form = make("form", { className: "inputPair" }, address, make("button", { type: "submit", textContent: t("kickFinish") }));
    form.onsubmit = (event) => {
      event.preventDefault();
      void account.finish(address.value);
    };
    this.element.append(form);
    this.buttons([t("loginOpenAgain"), () => this.openUrl(url)], [t("cancel"), () => account.cancel()]);
  }
}
