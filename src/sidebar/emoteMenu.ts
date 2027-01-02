import { EMOTE_TABS, type EmoteGroup, type EmoteTab } from "../core/emoteGroups";
import type { Emote, ImageSet } from "../core/emotes";
import type { Translate } from "../core/i18n";
import type { Settings } from "../core/settings";
import { fade, isOpen } from "./expand";

interface EmoteMenuOptions {
  groups(tab: EmoteTab, search: string): EmoteGroup[];
  /** Which emotes move. */
  motion(): Settings["menuEmotes"];
  choose(name: string): void;
  onOpen(): void;
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function emoteImage(name: string): HTMLImageElement {
  const img = document.createElement("img");
  img.decoding = "async";
  img.alt = name;
  return img;
}

const srcsetOf = (images: ImageSet["srcset"]) => images.map(({ url, density }) => `${url} ${density}x`).join(", ");

/** Puts an emote into a button, without animation, to keep hundreds of them light. */
function showEmote(button: HTMLButtonElement, emote: Emote): void {
  const img = emoteImage(emote.name);
  img.loading = "lazy";
  if (emote.animated && !emote.still) {
    // BetterTTV and Kick have no still versions: keep the first frame.
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d")?.drawImage(img, 0, 0);
      img.replaceWith(canvas);
    };
  }
  img.srcset = srcsetOf(emote.still ?? emote.srcset);
  button.append(img);
}

/** The menu with all emotes that the user can send. */
export class EmoteMenu {
  private readonly root = byId("emoteMenu");
  private readonly search = byId<HTMLInputElement>("emoteSearch");
  private readonly list = byId("emoteList");
  private readonly toggle = byId("emoteButton");
  /** Null until the user picks one; then the first tab that has emotes is shown. */
  private tab: EmoteTab | null = null;
  private readonly emotes = new WeakMap<Element, Emote>();
  /** The buttons whose emotes move, with the moving images. */
  private readonly moving = new Map<Element, HTMLImageElement>();
  /** Lets emotes move only while they are in sight. */
  private readonly sight = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) this.start(target);
      else this.stop(target);
    }
  }, { root: this.list });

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
    // Watched for the whole list: a fast pointer does not leave every single button in a way that WebKit reports.
    this.list.onpointerover = (event) => this.hover((event.target as Element).closest("[data-emote]"));
    this.list.onpointerleave = () => this.hover(null);
    byId("emoteTabs").onclick = (event) => {
      const tab = (event.target as Element).closest<HTMLElement>("[data-tab]")?.dataset.tab;
      if (!tab) return;
      this.tab = tab as EmoteTab;
      this.search.value = "";
      this.draw();
    };
  }

  private get shown(): boolean {
    return isOpen(this.root);
  }

  private hover(button: Element | null): void {
    if (this.options.motion() !== "hover") return;
    for (const other of this.moving.keys()) if (other !== button) this.stop(other);
    if (button) this.start(button);
  }

  private start(button: Element): void {
    const emote = this.emotes.get(button);
    if (!emote?.animated || this.moving.has(button)) return;
    const img = emoteImage(emote.name);
    this.moving.set(button, img);
    img.onload = () => {
      if (this.moving.get(button) !== img) return;
      button.append(img);
      button.classList.add("moving");
    };
    img.srcset = srcsetOf(emote.srcset);
  }

  private stop(button: Element): void {
    this.moving.get(button)?.remove();
    this.moving.delete(button);
    button.classList.remove("moving");
  }

  private stopAll(): void {
    this.sight.disconnect();
    for (const button of this.moving.keys()) this.stop(button);
  }

  private open(): void {
    fade(this.root, true);
    this.toggle.classList.add("active");
    this.search.value = "";
    this.draw();
    this.search.focus();
    this.options.onOpen();
  }

  close(): void {
    this.toggle.classList.remove("active");
    fade(this.root, false, () => {
      this.stopAll();
      this.list.replaceChildren();
    });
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

    this.stopAll();
    const motion = options.motion();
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
        this.emotes.set(button, emote);
        showEmote(button, emote);
        if (motion === "all" && emote.animated) this.sight.observe(button);
        return button;
      }));
      return section;
    }));
    if (groups.length === 0) this.list.textContent = t("noEmotes");
    this.list.scrollTop = 0;
  }
}
