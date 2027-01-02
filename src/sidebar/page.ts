import { moves } from "./motion";

const MS = 200;
const WAY_PX = 24;
let turning = false;

const shownPage = () => [...document.querySelectorAll<HTMLElement>("body > #main, body > #settings")].find((page) => !page.hidden);

/** A picture of a page that stays for a moment after the page itself has changed. */
function pictureOf(page: HTMLElement): { element: HTMLElement; place: () => void } {
  const copy = page.cloneNode(true) as HTMLElement;
  const element = document.createElement("div");
  element.className = "leaving";
  element.inert = true;
  element.append(copy);
  const { left, top, width, height } = page.getBoundingClientRect();
  Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  const [originals, copies] = [[page, ...page.querySelectorAll<HTMLElement>("*")], [copy, ...copy.querySelectorAll<HTMLElement>("*")]];
  const fixes: (() => void)[] = [];
  originals.forEach((original, i) => {
    const { scrollTop } = original;
    if (scrollTop) fixes.push(() => (copies[i]!.scrollTop = scrollTop));
    // Copies of menus forget what was chosen.
    if (original instanceof HTMLSelectElement) (copies[i] as HTMLSelectElement).value = original.value;
  });
  return { element, place: () => fixes.forEach((fix) => fix()) };
}

/** Changes the page below the bar: the old one fades out while the new one comes in from the side. */
export function turnPage(forward: boolean, change: () => void): void {
  const old = shownPage();
  if (turning || !old || !moves()) return change();
  document.querySelector(".leaving")?.remove();
  turning = true;
  const picture = pictureOf(old);
  try {
    change();
  } finally {
    turning = false;
  }
  const page = shownPage();
  if (!page) return;
  // At the end of the document, so that ids are found in the page itself first.
  document.body.append(picture.element);
  picture.place();
  picture.element.animate({ opacity: [1, 0] }, { duration: MS, fill: "forwards" }).onfinish = () => picture.element.remove();
  page.animate({ opacity: [0, 1], transform: [`translateX(${forward ? WAY_PX : -WAY_PX}px)`, "none"] }, { duration: MS, easing: "ease-out" });
}
