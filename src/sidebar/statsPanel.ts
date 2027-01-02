import { formatMinutes, type Language, type Translate } from "../core/i18n";
import { countTop, isEmpty, METRICS, PERIODS, scaleTop, statsFor, type AllStats, type Metric, type Period, type PeriodStats, type Watching } from "../core/watchStats";
import { confirmButton, make, pageBar } from "./dom";

interface StatsPanelOptions {
  close(): void;
  /** An empty list means all channels. */
  reset(metric: Metric, channels: readonly string[]): void;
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

/** The page with the time spent on each channel and the messages sent there. */
export class StatsPanel {
  private stats: AllStats | null = null;
  private metric: Metric = "watched";
  private period: Period = 0;
  /** The channels on the curve; none means all. */
  private selected: ReadonlySet<string> = new Set();
  private opened = false;
  private readonly content = make("div", { className: "stats" });

  constructor(
    private readonly root: HTMLElement, private readonly t: Translate, private readonly language: Language,
    private readonly options: StatsPanelOptions,
  ) {}

  open(): void {
    const { t, options } = this;
    this.opened = true;
    this.selected = new Set();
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

  setStats(stats: AllStats): void {
    this.stats = stats;
    if (this.opened) this.draw();
  }

  private draw(): void {
    const { t, stats } = this;
    if (!stats) return this.content.replaceChildren();
    const { metric } = this;
    const metrics = make("div", { className: "periods" }, ...METRICS.map((id) =>
      this.choice(t(`stats_${id}`), id === metric, () => (this.metric = id))));
    if (isEmpty(stats[metric])) {
      return this.content.replaceChildren(metrics, make("p", { className: "hint", textContent: t(`statsEmpty_${metric}`) }));
    }

    const shown = statsFor(stats[metric], this.period, new Date(), this.selected);
    // Another period or a reset can leave nothing of a selected channel.
    const selected = shown.channels.map(({ id }) => id).filter((id) => this.selected.has(id));
    this.selected = new Set(selected);
    const focus = selected.length ? shown.selected : shown.all;
    const name = selected.length === 1 ? selected[0]!.split("/")[1]! : t(selected.length ? "statsSelected" : "statsAll", selected.length);
    const reset = selected.length === 1 ? t(`statsResetOne_${metric}`, name)
      : t(`${selected.length ? "statsResetSome" : "statsReset"}_${metric}`, selected.length);
    const undated = focus.amount - focus.dated;
    this.content.replaceChildren(
      metrics,
      make("div", { className: "periods" }, ...PERIODS.map((period) =>
        this.choice(t(PERIOD_TEXTS[period]), period === this.period, () => (this.period = period)))),
      make("div", { className: "tiles" },
        this.tile("statsTotal", this.format(focus.amount)),
        this.tile(`statsDays_${metric}`, focus.activeDays.toLocaleString(this.language)),
        this.tile(`statsAverage_${metric}`, this.format(focus.dated / (focus.activeDays || 1)))),
      this.chart(shown, focus, name),
      ...(metric === "watched" && undated >= 60 ? [make("p", { className: "hint", textContent: t("statsUndated", formatMinutes(undated, t)) })] : []),
      make("h2", { textContent: t("statsChannels") }),
      ...(shown.channels.length > 1 ? [make("p", { className: "hint", textContent: t("statsSelectHint") })] : []),
      ...(shown.channels.length ? shown.channels.map((channel) => this.channel(channel, shown.channels[0]!.amount))
        : [make("p", { className: "hint", textContent: t("statsNothing") })]),
      confirmButton(reset, t("resetConfirm"), () => this.options.reset(metric, selected)),
    );
  }

  private format(amount: number): string {
    return this.metric === "watched" ? formatMinutes(amount, this.t)
      : amount.toLocaleString(this.language, { maximumFractionDigits: 1 });
  }

  /** A button that stays pressed. */
  private choice(label: string, active: boolean, choose: (event: MouseEvent) => void): HTMLButtonElement {
    const button = make("button", { type: "button", textContent: label, className: active ? "active" : "" });
    button.setAttribute("aria-pressed", String(active));
    button.onclick = (event) => {
      choose(event);
      this.draw();
    };
    return button;
  }

  private tile(label: "statsTotal" | `statsDays_${Metric}` | `statsAverage_${Metric}`, value: string): HTMLElement {
    return make("div", {}, make("strong", { textContent: value }), make("span", { textContent: this.t(label) }));
  }

  private chart({ step, points, all }: PeriodStats, focus: Watching, name: string): HTMLElement {
    const { t } = this;
    const top = (this.metric === "watched" ? scaleTop : countTop)(Math.max(...all.curve));
    const line = linePath(focus.curve, top);
    const guide = make("div", { className: "guide", hidden: true });
    const dot = make("div", { className: "dot", hidden: true });
    const plot = make("div", { className: "plot", tabIndex: 0 },
      svg(["grid", `M0,${place(top, top)}H100M0,${place(top / 2, top)}H100M0,100H100`],
        ...(focus !== all ? [["context", linePath(all.curve, top)] as [string, string]] : []),
        ["area", `${line}V100H0Z`], ["line", line]),
      ...[top, top / 2].map((value) => {
        const label = make("span", { className: "scale", textContent: this.format(value) });
        label.style.top = `${place(value, top)}%`;
        return label;
      }),
      guide, dot);
    plot.setAttribute("role", "img");

    const long = points.length * step > 300;
    const dates = new Intl.DateTimeFormat(this.language, { day: "numeric", month: "short", ...(long ? { year: "numeric" } : {}) });
    const value = make("strong");
    const label = make("span");
    const point = (index: number | null) => {
      guide.hidden = dot.hidden = index === null;
      if (index === null) {
        value.textContent = name;
        label.textContent = t(step === 1 ? "statsPerDay" : "statsPerWeek");
      } else {
        const { from, to } = points[index]!;
        const everything = focus !== all ? ` · ${t("statsOfAll", this.format(all.curve[index]!))}` : "";
        value.textContent = this.format(focus.curve[index]!);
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
    const active = this.selected.has(channel.id);
    const row = this.choice("", active, ({ metaKey }) => {
      const others = [...this.selected].filter((id) => id !== channel.id);
      if (metaKey) this.selected = new Set(active ? others : [...others, channel.id]);
      else this.selected = new Set(active && !others.length ? [] : [channel.id]);
    });
    row.classList.add("channel");
    const bar = make("span", { className: "share" });
    bar.style.width = `${(channel.amount / most) * 100}%`;
    row.append(
      make("span", { className: "themeName", textContent: name, title: name }, make("small", { textContent: ` ${PLATFORMS[platform]}` })),
      svg(["line", linePath(channel.curve, Math.max(...channel.curve) || 1)]),
      make("span", { className: "time", textContent: this.format(channel.amount) }), bar);
    return row;
  }
}
