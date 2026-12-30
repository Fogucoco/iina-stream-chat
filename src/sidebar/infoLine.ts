import { formatMinutes, type Language, type Translate } from "../core/i18n";

/** A stream that is on now. */
export interface Live {
  viewers: number;
  startedAt: number;
}

export interface Watched {
  session: number;
  total: number;
}

/** The line under the channel name: viewers, how long the stream lasts and how long the user watches. */
export class InfoLine {
  live: Live | null = null;
  watched: Watched | null = null;

  constructor(private readonly root: HTMLElement, private readonly t: Translate, private readonly language: Language) {}

  draw(): void {
    const { t, live, watched } = this;
    const parts: [text: string, title: string, className?: string][] = [];
    if (live) {
      parts.push([live.viewers.toLocaleString(this.language), t("viewers"), "viewers"]);
      if (live.startedAt) parts.push([t("liveFor", formatMinutes((Date.now() - live.startedAt) / 1000, t)), t("liveForHint")]);
    }
    if (watched) {
      parts.push([t("watched", formatMinutes(watched.session, t)), t("watchedHint")]);
      parts.push([t("watchedTotal", formatMinutes(watched.total, t)), t("watchedTotalHint")]);
    }
    this.root.hidden = parts.length === 0;
    this.root.replaceChildren(...parts.map(([text, title, className = ""]) => {
      const item = document.createElement("span");
      item.textContent = text;
      item.title = title;
      item.className = className;
      return item;
    }));
  }
}
