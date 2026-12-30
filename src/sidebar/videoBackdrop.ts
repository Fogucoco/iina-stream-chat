import { make } from "./dom";

/** Twitch makes a new picture about every five minutes, and Kick allows keeping one for a minute. */
const REFRESH_MS = 60_000;
/** Right after opening, the picture's address may not be known yet. */
const RETRY_MS = 2000;
/** Longer than the transition in the style sheet. */
const FADE_MS = 2500;

/** The stream's small preview picture, blurred until only its colors are left. IINA gives plugins no video frames. */
export class VideoBackdrop {
  private timer = 0;
  /** The picture's address without the time, so that a new stream starts at once. */
  private shown = "";
  /** The same with the time, so that a change of settings does not load it again. */
  private loaded = "";
  private active = false;

  /** `url` is empty while the address is unknown. */
  constructor(private readonly root: HTMLElement, private readonly url: () => string) {}

  /** To be called when the theme, the channel or the page's visibility changes. */
  update(active: boolean): void {
    clearTimeout(this.timer);
    this.active = active;
    this.root.hidden = !active;
    if (!active) {
      this.shown = this.loaded = "";
      this.root.replaceChildren();
      return;
    }
    if (document.hidden) return;
    const url = this.url();
    if (url !== this.shown) this.root.replaceChildren();
    this.shown = url;
    if (url) this.load(url);
    this.timer = window.setTimeout(() => this.update(this.active), url ? REFRESH_MS : RETRY_MS);
  }

  private load(url: string): void {
    const address = `${url}#${Math.floor(Date.now() / REFRESH_MS)}`;
    if (address === this.loaded) return;
    this.loaded = address;
    const image = make("img", { alt: "", referrerPolicy: "no-referrer" });
    image.onload = () => {
      if (address !== this.loaded) return;
      const old = [...this.root.children];
      this.root.append(image);
      // The style has to be drawn once without the class, or there is no transition.
      image.getBoundingClientRect();
      image.classList.add("shown");
      setTimeout(() => old.forEach((element) => element.remove()), FADE_MS);
    };
    image.src = address;
  }
}
