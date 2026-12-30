import { EMOTE_TABS, type EmoteGroup, type EmoteTab } from "../core/emoteGroups";
import type { Emote, ImageSet } from "../core/emotes";
import type { Translate } from "../core/i18n";

interface EmoteMenuOptions {
  groups(tab: EmoteTab, search: string): EmoteGroup[];
  choose(name: string): void;
  onOpen(): void;
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function emoteImage(name: string, srcset: ImageSet["srcset"]): HTMLImageElement {
  const img = document.createElement("img");
  img.decoding = "async";
  img.alt = name;
  img.srcset = srcset.map(({ url, density }) => `${url} ${density}x`).join(", ");
  return img;
}

/** Puts an emote into a button. It moves only under the pointer, to keep hundreds of them light. */
function showEmote(button: HTMLButtonElement, emote: Emote): void {
  let still: HTMLElement;
  let hovered = false;
  const img = emoteImage(emote.name, []);
  img.loading = "lazy";
  if (emote.animated && !emote.still) {
    // BetterTTV has no still versions: keep the first frame.
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d")?.drawImage(img, 0, 0);
      still = canvas;
      if (img.isConnected) img.replaceWith(canvas);
    };
  }
  img.srcset = (emote.still ?? emote.srcset).map(({ url, density }) => `${url} ${density}x`).join(", ");
  still = img;
  button.append(img);
  if (!emote.animated) return;
  button.onmouseenter = () => {
    hovered = true;
    const moving = emoteImage(emote.name, emote.srcset);
    moving.onload = () => hovered && button.replaceChildren(moving);
  };
  button.onmouseleave = () => {
    hovered = false;
    button.replaceChildren(still);
  };
}

/** The menu with all emotes that the user can send. */
export class EmoteMenu {
  private readonly root = byId("emoteMenu");
  private readonly search = byId<HTMLInputElement>("emoteSearch");
  private readonly list = byId("emoteList");
  private readonly toggle = byId("emoteButton");
  /** Null until the user picks one; then the first tab that has emotes is shown. */
  private tab: EmoteTab | null = null;

  constructor(private readonly t: Translate, private readonly options: EmoteMenuOptions) {
    this.search.placeholder = t("searchEmotes");
    this.toggle.onclick = () => (this.shown ? this.close() : this.open());
    this.search.oninput = () => this.draw();
    this.search.onkeydown = (event) => {
      if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
      event.preventDefault();
      if (event.key === "Escape") return this.close();
      const first = this.list.querySelector<HTMLElement>("[data-emote]");
      if (first) options.choose(first.dataset.emote!);
    };
    this.list.onclick = (event) => {
      const emote = (event.target as Element).closest<HTMLElement>("[data-emote]")?.dataset.emote;
      if (emote) options.choose(emote);
    };
    byId("emoteTabs").onclick = (event) => {
      const tab = (event.target as Element).closest<HTMLElement>("[data-tab]")?.dataset.tab;
      if (!tab) return;
      this.tab = tab as EmoteTab;
      this.search.value = "";
      this.draw();
    };
  }

  private get shown(): boolean {
    return !this.root.hidden;
  }

  private open(): void {
    this.root.hidden = false;
    this.toggle.classList.add("active");
    this.search.value = "";
    this.draw();
    this.search.focus();
    this.options.onOpen();
  }

  close(): void {
    this.root.hidden = true;
    this.toggle.classList.remove("active");
    this.list.replaceChildren();
  }

  /** More emotes have loaded. */
  refresh(): void {
    if (this.shown) this.draw();
  }

  private draw(): void {
    const { t, options } = this;
    const search = this.search.value;
    const tab = this.tab ?? EMOTE_TABS.find((id) => options.groups(id, "").length > 0) ?? "channel";
    byId("emoteTabs").replaceChildren(...EMOTE_TABS.map((id) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.tab = id;
      button.textContent = t(`emotes_${id}`);
      button.classList.toggle("active", !search.trim() && id === tab);
      return button;
    }));

    const groups = options.groups(tab, search);
    this.list.replaceChildren(...groups.map(({ title, emotes }) => {
      const section = document.createElement("section");
      const heading = document.createElement("h3");
      heading.textContent = title;
      section.append(heading, ...emotes.map((emote) => {
        const button = document.createElement("button");
        button.type = "button";
        button.title = emote.name;
        button.dataset.emote = emote.name;
        showEmote(button, emote);
        return button;
      }));
      return section;
    }));
    if (groups.length === 0) this.list.textContent = t("noEmotes");
    this.list.scrollTop = 0;
  }
}
