import type { Message } from "../core/messages";

const OVERSCAN_PX = 600;
const BOTTOM_SLACK_PX = 4;
const ESTIMATED_HEIGHT = 26;
const IDLE_MS = 150;

interface Row {
  element: HTMLElement;
  revision: number;
}

/**
 * Shows a long list with only the visible rows in the page. Follows the newest message until the
 * user scrolls up; after that the text under the user's eyes stays in place.
 */
export class ChatView {
  private readonly top = document.createElement("div");
  private readonly list = document.createElement("div");
  private readonly bottom = document.createElement("div");
  private readonly rows = new Map<number, Row>();
  private readonly heights = new WeakMap<Message, number>();
  private readonly byElement = new WeakMap<Element, Message>();
  private readonly resizes: ResizeObserver;
  private items: Message[] = [];
  private following = true;
  /** First visible message and its distance from the top edge, while not following. */
  private anchor: { key: number; offset: number } | null = null;
  /** Error in the position of the first item, corrected when scrolling stops. */
  private base = 0;
  private correctBase = false;
  private frame = 0;
  private idleTimer = 0;
  private lastScrollTop = 0;
  private width = 0;

  constructor(
    private readonly scroller: HTMLElement,
    private readonly getMessages: () => Message[],
    private readonly buildRow: (message: Message) => HTMLElement,
    private readonly onFollow: (following: boolean) => void,
  ) {
    this.list.className = "rows";
    scroller.append(this.top, this.list, this.bottom);
    scroller.addEventListener("scroll", () => this.scrolled(), { passive: true });
    document.addEventListener("visibilitychange", () => this.invalidate());
    this.resizes = new ResizeObserver((entries) => this.resized(entries));
    this.resizes.observe(scroller);
  }

  /** Asks for a redraw in the next frame. Hidden pages draw nothing until they are shown again. */
  invalidate(): void {
    if (this.frame || document.hidden) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  /** Rebuilds all rows, for example after a settings change. */
  reset(): void {
    for (const { element } of this.rows.values()) this.removeRow(element);
    this.rows.clear();
    this.invalidate();
  }

  /** The message whose row contains this element. */
  messageAt(element: Element): Message | undefined {
    const row = element.closest(".row");
    return row ? this.byElement.get(row) : undefined;
  }

  toBottom(): void {
    this.setFollowing(true);
    this.invalidate();
  }

  private setFollowing(following: boolean): void {
    if (this.following === following) return;
    this.following = following;
    if (following) this.anchor = null;
    this.onFollow(following);
  }

  private height(message: Message): number {
    return this.heights.get(message) ?? ESTIMATED_HEIGHT;
  }

  private scrolled(): void {
    const { scrollTop, scrollHeight, clientHeight } = this.scroller;
    if (Math.abs(scrollTop - this.lastScrollTop) < 1) return;
    this.lastScrollTop = scrollTop;
    this.setFollowing(scrollHeight - scrollTop - clientHeight < BOTTOM_SLACK_PX);
    if (!this.following) {
      let y = this.base;
      for (const message of this.items) {
        const height = this.height(message);
        if (y + height > scrollTop) {
          this.anchor = { key: message.key, offset: y - scrollTop };
          break;
        }
        y += height;
      }
    }
    this.invalidate();
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => this.settle(), IDLE_MS);
  }

  /** Moves the accumulated position error into the scroll offset, where the user cannot see it. */
  private settle(): void {
    if (this.base === 0 || this.following) return;
    this.correctBase = true;
    this.invalidate();
  }

  private resized(entries: ResizeObserverEntry[]): void {
    let changed = false;
    for (const entry of entries) {
      if (entry.target === this.scroller) {
        changed = true;
        continue;
      }
      const message = this.byElement.get(entry.target);
      const height = entry.borderBoxSize[0]?.blockSize ?? 0;
      if (!message || !entry.target.isConnected || Math.abs(this.height(message) - height) < 0.5) continue;
      this.heights.set(message, height);
      changed = true;
    }
    if (changed) this.invalidate();
  }

  private removeRow(element: HTMLElement): void {
    this.resizes.unobserve(element);
    element.remove();
  }

  private render(): void {
    const { scroller } = this;
    const viewport = scroller.clientHeight;
    if (viewport === 0) return;
    this.items = this.getMessages();
    if (scroller.clientWidth !== this.width) {
      this.width = scroller.clientWidth;
      for (const message of this.items) this.heights.delete(message);
    }

    // Heights of new rows are only known after inserting them, which can change what fits.
    let range = this.range(viewport);
    for (let pass = 0; pass < 4 && this.drawRows(range); pass++) range = this.range(viewport);
    this.drawRows(range);

    let before = this.base;
    for (let i = 0; i < range.start; i++) before += this.height(this.items[i]!);
    let after = 0;
    for (let i = range.end; i < this.items.length; i++) after += this.height(this.items[i]!);

    // The space above cannot be negative, and must be exact once its beginning is drawn.
    if (this.following || this.correctBase || before < 0 || (range.start === 0 && this.base !== 0)) {
      before -= this.base;
      range.scrollTop -= this.base;
      this.base = 0;
      this.correctBase = false;
    }
    this.top.style.height = `${before}px`;
    this.bottom.style.height = `${after}px`;
    const target = this.following ? scroller.scrollHeight - viewport : range.scrollTop;
    if (Math.abs(scroller.scrollTop - target) >= 1) scroller.scrollTop = target;
    this.lastScrollTop = scroller.scrollTop;
  }

  /** Finds which items to draw, and places item 0 so that the anchor does not move. */
  private range(viewport: number): { start: number; end: number; scrollTop: number } {
    const { items } = this;
    if (this.following) {
      let start = items.length;
      for (let y = 0; start > 0 && y < viewport + OVERSCAN_PX; ) y += this.height(items[--start]!);
      return { start, end: items.length, scrollTop: 0 };
    }

    const { scrollTop } = this.scroller;
    let index = items.findIndex((message) => message.key === this.anchor?.key);
    let offset = this.anchor?.offset ?? 0;
    if (index < 0) {
      index = 0;
      offset = 0;
      if (items[0]) this.anchor = { key: items[0].key, offset };
    }
    let above = 0;
    for (let i = 0; i < index; i++) above += this.height(items[i]!);
    this.base = scrollTop + offset - above;

    let y = this.base;
    let start = 0;
    while (start < items.length && y + this.height(items[start]!) < scrollTop - OVERSCAN_PX) {
      y += this.height(items[start++]!);
    }
    let end = start;
    while (end < items.length && y < scrollTop + viewport + OVERSCAN_PX) y += this.height(items[end++]!);
    return { start, end, scrollTop };
  }

  /** Puts exactly these rows into the page. Returns whether any height turned out different. */
  private drawRows({ start, end }: { start: number; end: number }): boolean {
    const wanted = this.items.slice(start, end);
    const keys = new Set(wanted.map((message) => message.key));
    for (const [key, { element }] of this.rows) {
      if (keys.has(key)) continue;
      this.removeRow(element);
      this.rows.delete(key);
    }

    const fresh: [Message, HTMLElement][] = [];
    let next = this.list.firstElementChild;
    for (const message of wanted) {
      let row = this.rows.get(message.key);
      if (!row || row.revision !== message.revision) {
        const element = this.buildRow(message);
        if (row) {
          if (next === row.element) next = next.nextElementSibling;
          this.removeRow(row.element);
        }
        row = { element, revision: message.revision };
        this.rows.set(message.key, row);
        this.byElement.set(element, message);
        fresh.push([message, element]);
      }
      if (row.element === next) next = next.nextElementSibling;
      else this.list.insertBefore(row.element, next);
    }

    let changed = false;
    for (const [message, element] of fresh) {
      const height = element.getBoundingClientRect().height;
      if (Math.abs(this.height(message) - height) >= 0.5) changed = true;
      this.heights.set(message, height);
      this.resizes.observe(element);
    }
    return changed;
  }
}
