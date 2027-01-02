/** Drawn with lines like the other icons, on a 16 by 16 grid. */
const ICONS = {
  star: "M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z",
  bug: "M8 5.5c2 0 3 1.5 3 3.8S10 13.8 8 13.8 5 11.6 5 9.3s1-3.8 3-3.8zM6 5.8C6 4.4 6.8 3.6 8 3.6s2 .8 2 2.2M6.6 3.8L5.4 2.2M9.4 3.8l1.2-1.6M5 9.5H2M14 9.5h-3M5.2 7.2L2.8 5.6M10.8 7.2l2.4-1.6M5.3 11.6l-2.2 1.8M10.7 11.6l2.2 1.8",
  tag: "M2.2 2.2h5.3l6.3 6.3-5.3 5.3-6.3-6.3zM5.2 5.2v.1",
  /** The logo of GitHub from its Octicons, see THIRD_PARTY.md. The only filled one. */
  github: "M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656",
};

export function icon(name: keyof typeof ICONS): SVGSVGElement {
  const create = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS("http://www.w3.org/2000/svg", tag);
  const root = create("svg");
  root.setAttribute("viewBox", "0 0 16 16");
  root.setAttribute("class", `icon ${name}`);
  root.setAttribute("aria-hidden", "true");
  const path = create("path");
  path.setAttribute("d", ICONS[name]);
  root.append(path);
  return root;
}
