import type { Translate } from "../core/i18n";
import { isCheckDue, newVersion, readLatest, UPDATE_URL, type UpdateState } from "../core/updates";
import { linkButton, make } from "./dom";
import { fade, fold, isOpen } from "./expand";
import { stepList } from "./edgeHelp";
import { fetchJson } from "./http";

const RETRY_AFTER_MS = 60 * 60 * 1000;

interface UpdateOptions {
  enabled(): boolean;
  /** Remembers what has changed. */
  save(change: Partial<UpdateState>): void;
  openReleases(): void;
  /** Shows or hides the notice without moving what the user is reading. */
  show(notice: HTMLElement, show: boolean): void;
}

/** Tells about a newer version: IINA looks for updates only while its page with the plugins is open. */
export class UpdateNotice {
  readonly element = make("div", { className: "update", hidden: true });
  private readonly title = make("strong");
  private readonly dot = make("span", { className: "dot", hidden: true });
  private readonly gearTitle: string;
  private notBefore = 0;
  private checking = false;

  constructor(private readonly t: Translate, private readonly gear: HTMLElement, private state: UpdateState, private readonly options: UpdateOptions) {
    this.gearTitle = gear.title;
    gear.append(this.dot);
    this.element.append(
      this.title,
      make("details", {}, make("summary", { textContent: t("updateHow") }), stepList(t, [
        ["updateStep1", "update-menu"], ["updateStep2", "update-page"], ["updateStep3", "update-arrow"], ["updateStep4", "update-ok"], ["edgeStep4", "plugins"],
      ])),
      make("div", { className: "updateLinks" },
        linkButton(t("updateNews"), () => options.openReleases()),
        linkButton(t("updateHide"), () => this.hide())),
    );
  }

  /** Asks for the newest version if the last answer is a day old. Without a network it stays silent. */
  async check(): Promise<void> {
    const now = Date.now();
    if (!this.options.enabled() || this.checking || now < this.notBefore || !isCheckDue(this.state, now)) return;
    this.checking = true;
    try {
      const latest = readLatest(await fetchJson(UPDATE_URL));
      if (!latest) throw new Error("no version");
      this.remember({ ...latest, checkedAt: now });
      this.update();
    } catch {
      this.notBefore = now + RETRY_AFTER_MS;
    } finally {
      this.checking = false;
    }
  }

  update(): void {
    const version = this.options.enabled() ? newVersion(this.state) : null;
    if (version) this.title.textContent = this.t("updateOut", version);
    this.gear.title = version ? `${this.gearTitle}. ${this.t("updateOut", version)}` : this.gearTitle;
    this.gear.setAttribute("aria-label", this.gear.title);
    fade(this.dot, version !== null);
    if (isOpen(this.element) !== (version !== null)) this.options.show(this.element, version !== null);
  }

  private hide(): void {
    this.remember({ hidden: this.state.latest });
    fold(this.element, false);
    this.update();
  }

  private remember(change: Partial<UpdateState>): void {
    this.state = { ...this.state, ...change };
    this.options.save(change);
  }
}
