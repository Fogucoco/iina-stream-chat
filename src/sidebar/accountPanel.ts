import type { Translate } from "../core/i18n";
import type { TwitchAccount } from "./account";

/** The part of the settings where the user logs in to Twitch. */
export class AccountPanel {
  readonly element = document.createElement("section");

  constructor(
    private readonly t: Translate,
    private readonly account: TwitchAccount,
    private readonly openUrl: (url: string) => void,
  ) {
    this.update();
  }

  update(): void {
    const { t, account } = this;
    const { state } = account;
    const title = document.createElement("h2");
    title.textContent = t("twitchAccount");
    this.element.replaceChildren(title);

    switch (state.step) {
      case "out":
        if (state.problem) this.text(t(state.problem), "error");
        this.text(t("loginHint"), "hint");
        this.buttons([t("login"), () => void account.login()]);
        break;
      case "starting":
        this.text(t("loginStarting"));
        this.buttons([t("cancel"), () => account.cancel()]);
        break;
      case "waiting":
        this.text(t("loginWaiting"));
        this.text(state.code, "code");
        this.buttons([t("loginOpenAgain"), () => this.openUrl(state.url)], [t("cancel"), () => account.cancel()]);
        break;
      case "in":
        this.text(t("loggedIn", state.name));
        this.buttons([t("logout"), () => account.logout()]);
    }
  }

  private text(text: string, className = ""): void {
    const line = document.createElement("p");
    line.className = className;
    line.textContent = text;
    this.element.append(line);
  }

  private buttons(...buttons: [string, () => void][]): void {
    const row = document.createElement("div");
    row.className = "buttons";
    for (const [text, action] of buttons) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.onclick = action;
      row.append(button);
    }
    this.element.append(row);
  }
}
