import { formatMinutes, type Language, type Translate } from "../core/i18n";
import { isEmpty, PERIODS, scaleTop, statsFor, type Period, type PeriodStats, type Watching, type WatchStats } from "../core/watchStats";
import { confirmButton, make, pageBar } from "./dom";

interface StatsPanelOptions {
  close(): void;
  /** An empty string means all channels. */
  reset(channel: string): void;
}

const PERIOD_TEXTS = { 7: "period7", 30: "period30", 364: "period364", 0: "periodAll" } as const;
const PLATFORMS: Record<string, string> = { twitch: "Twitch", kick: "Kick" };
/** Space above the line, so that its upper half is not cut off at the top of the scale. */
const TOP = 3;

const place = (value: number, top: number) => 100 - (value / top) * (100 - TOP);
const across = (index: number, count: number) => (index / (count - 1)) * 100;

/** A line through all values. Its curves are flat at each value, so they never rise above the data. */
function linePath(values: number[], top: number): string {
  return values.map((value, i) => {
    const [x, y] = [across(i, values.length), place(value, top)];
    if (i === 0) return `M${x},${y}`;
    const middle = (across(i - 1, values.length) + x) / 2;
    return `C${middle},${place(values[i - 1]!, top)} ${middle},${y} ${x},${y}`;
  }).join("");
}

function svg(...paths: [className: string, path: string][]): SVGSVGElement {
  const create = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS("http://www.w3.org/2000/svg", tag);
  const root = create("svg");
  root.setAttribute("viewBox", "0 0 100 100");
  // Stretched to any width of the sidebar; the lines keep their thickness.
  root.setAttribute("preserveAspectRatio", "none");
  root.setAttribute("aria-hidden", "true");
  for (const [className, path] of paths) {
    const element = create("path");
    element.setAttribute("class", className);
    element.setAttribute("d", path);
    root.append(element);
  }
  return root;
}

/** The page with the time spent on each channel. */
export class StatsPanel {
  private stats: WatchStats | null = null;
  private period: Period = 0;
  /** The channel on the curve, or empty for all. */
  private selected = "";
  private opened = false;
  private readonly content = make("div", { className: "stats" });

  constructor(
    private readonly root: HTMLElement, private readonly t: Translate, private readonly language: Language,
    private readonly options: StatsPanelOptions,
  ) {}

  open(): void {
    const { t, options } = this;
    this.opened = true;
    this.selected = "";
    this.root.classList.add("page");
    const title = make("span", { className: "themeName", textContent: t("stats") });
    this.root.replaceChildren(pageBar(t("settings"), () => options.close(), title), this.content);
    this.draw();
    this.content.scrollTop = 0;
  }

  leave(): void {
    this.opened = false;
    this.root.classList.remove("page");
    this.content.replaceChildren();
  }

  setStats(stats: WatchStats): void {
    this.stats = stats;
    if (this.opened) this.draw();
  }

  private draw(): void {
    const { t, stats } = this;
    if (!stats) return this.content.replaceChildren();
    if (isEmpty(stats)) return this.content.replaceChildren(make("p", { className: "hint", textContent: t("statsEmpty") }));

    const shown = statsFor(stats, this.period, new Date());
    const one = shown.channels.find(({ id }) => id === this.selected);
    if (!one) this.selected = "";
    const focus = one ?? shown.all;
    const undated = focus.seconds - focus.dated;
    this.content.replaceChildren(
      make("div", { className: "periods" }, ...PERIODS.map((period) =>
        this.choice(t(PERIOD_TEXTS[period]), period === this.period, () => (this.period = period)))),
      make("div", { className: "tiles" },
        this.tile("statsTotal", formatMinutes(focus.seconds, t)),
        this.tile("statsDays", focus.activeDays.toLocaleString(this.language)),
        this.tile("statsAverage", formatMinutes(focus.dated / (focus.activeDays || 1), t))),
      this.chart(shown, one),
      ...(undated >= 60 ? [make("p", { className: "hint", textContent: t("statsUndated", formatMinutes(undated, t)) })] : []),
      make("h2", { textContent: t("statsChannels") }),
      ...(shown.channels.length ? shown.channels.map((channel) => this.channel(channel, shown.channels[0]!.seconds))
        : [make("p", { className: "hint", textContent: t("statsNothing") })]),
      confirmButton(one ? t("statsResetOne", one.id.split("/")[1]!) : t("statsReset"), t("resetConfirm"),
        () => this.options.reset(this.selected)),
    );
  }

  /** A button that stays pressed. */
  private choice(label: string, active: boolean, choose: () => void): HTMLButtonElement {
    const button = make("button", { type: "button", textContent: label, className: active ? "active" : "" });
    button.setAttribute("aria-pressed", String(active));
    button.onclick = () => {
      choose();
      this.draw();
    };
    return button;
  }

  private tile(label: "statsTotal" | "statsDays" | "statsAverage", value: string): HTMLElement {
    return make("div", {}, make("strong", { textContent: value }), make("span", { textContent: this.t(label) }));
  }

  private chart({ step, points, all }: PeriodStats, one: Watching | undefined): HTMLElement {
    const { t } = this;
    const top = scaleTop(Math.max(...all.curve));
    const focus = one ?? all;
    const line = linePath(focus.curve, top);
    const guide = make("div", { className: "guide", hidden: true });
    const dot = make("div", { className: "dot", hidden: true });
    const plot = make("div", { className: "plot", tabIndex: 0 },
      svg(["grid", `M0,${place(top, top)}H100M0,${place(top / 2, top)}H100M0,100H100`],
        ...(one ? [["context", linePath(all.curve, top)] as [string, string]] : []),
        ["area", `${line}V100H0Z`], ["line", line]),
      ...[top, top / 2].map((value) => {
        const label = make("span", { className: "scale", textContent: formatMinutes(value, t) });
        label.style.top = `${place(value, top)}%`;
        return label;
      }),
      guide, dot);
    plot.setAttribute("role", "img");

    const long = points.length * step > 300;
    const dates = new Intl.DateTimeFormat(this.language, { day: "numeric", month: "short", ...(long ? { year: "numeric" } : {}) });
    const name = one ? one.id.split("/")[1]! : t("statsAll");
    const value = make("strong");
    const label = make("span");
    const point = (index: number | null) => {
      guide.hidden = dot.hidden = index === null;
      if (index === null) {
        value.textContent = name;
        label.textContent = t(step === 1 ? "statsPerDay" : "statsPerWeek");
      } else {
        const { from, to } = points[index]!;
        const everything = one ? ` · ${t("statsOfAll", formatMinutes(all.curve[index]!, t))}` : "";
        value.textContent = formatMinutes(focus.curve[index]!, t);
        label.textContent = (step === 1 ? dates.format(from) : dates.formatRange(from, to)) + everything;
        guide.style.left = dot.style.left = `${across(index, points.length)}%`;
        dot.style.top = `${place(focus.curve[index]!, top)}%`;
      }
      plot.setAttribute("aria-label", `${value.textContent}, ${label.textContent}`);
    };
    point(null);

    let marked = points.length - 1;
    plot.onpointermove = (event) => {
      const { left, width } = plot.getBoundingClientRect();
      const index = Math.round(((event.clientX - left) / width) * (points.length - 1));
      point((marked = Math.min(points.length - 1, Math.max(0, index))));
    };
    plot.onpointerleave = plot.onblur = () => point(null);
    plot.onkeydown = (event) => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!move) return;
      event.preventDefault();
      point((marked = Math.min(points.length - 1, Math.max(0, marked + (guide.hidden ? 0 : move)))));
    };
    return make("div", { className: "chart" },
      make("div", { className: "readout" }, value, label), plot,
      make("div", { className: "dates" }, make("span", { textContent: dates.format(points[0]!.from) }), make("span", { textContent: t("today") })));
  }

  private channel(channel: Watching, most: number): HTMLElement {
    const [platform = "", name = ""] = channel.id.split("/");
    const active = channel.id === this.selected;
    const row = this.choice("", active, () => (this.selected = active ? "" : channel.id));
    row.classList.add("channel");
    const bar = make("span", { className: "share" });
    bar.style.width = `${(channel.seconds / most) * 100}%`;
    row.append(
      make("span", { className: "themeName", textContent: name, title: name }, make("small", { textContent: ` ${PLATFORMS[platform]}` })),
      svg(["line", linePath(channel.curve, Math.max(...channel.curve) || 1)]),
      make("span", { className: "time", textContent: formatMinutes(channel.seconds, this.t) }), bar);
    return row;
  }
}
