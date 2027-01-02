import { moves } from "./motion";

/** The colored background of the marked item in a list. It glides from item to item when the user presses a key. */
export class Marker {
  private readonly element = document.createElement("div");
  private at: HTMLElement | null = null;

  constructor(private readonly list: HTMLElement) {
    this.element.className = "marker";
    list.classList.add("hasMarker");
  }

  /** `glide` is for keys: under the pointer the marker has to be there at once. */
  move(item: HTMLElement | null, glide = false): void {
    const { element, list } = this;
    const smooth = glide && moves() && this.at?.parentElement === list;
    this.at = item;
    if (!item) return element.remove();
    // The lists are drawn again when the user types.
    if (element.parentElement !== list) list.append(element);
    element.classList.toggle("gliding", smooth);
    element.style.height = `${item.offsetHeight}px`;
    element.style.transform = `translateY(${item.offsetTop}px)`;
    if (glide) item.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "instant" });
  }
}
