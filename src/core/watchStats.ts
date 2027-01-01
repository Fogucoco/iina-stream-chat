/** Amounts, or a number of messages, by channel, such as "twitch/name". */
type Amounts = Record<string, number>;

export interface WatchStats {
  totals: Amounts;
  /** By local date, such as "2026-01-31". Totals can be larger: days were not counted at first. */
  days: Record<string, Amounts>;
}

export const METRICS = ["watched", "sent"] as const;
/** Time watched, or messages sent. */
export type Metric = (typeof METRICS)[number];
export type AllStats = Record<Metric, WatchStats>;

const CHANNEL = /^(twitch|kick)\/[\w-]{1,50}$/;
const DAY = /^20\d\d-[01]\d-[0-3]\d$/;
const DAY_MS = 86_400_000;
const DAILY_POINTS_MAX = 90;
const SHORTEST_CURVE_DAYS = 7;

const entries = (value: unknown): [string, unknown][] => (value && typeof value === "object" ? Object.entries(value) : []);

const parseAmounts = (value: unknown): Amounts =>
  Object.fromEntries(entries(value).filter((entry): entry is [string, number] =>
    CHANNEL.test(entry[0]) && Number.isFinite(entry[1]) && Number(entry[1]) > 0));

/** Keeps only what makes sense: the data can come from imported text. */
export function parseStats(value: any): WatchStats {
  const days = entries(value?.days).filter(([day]) => DAY.test(day)).map(([day, seconds]) => [day, parseAmounts(seconds)]);
  return { totals: parseAmounts(value?.totals), days: Object.fromEntries(days) };
}

export const isEmpty = ({ totals, days }: WatchStats): boolean => Object.keys(totals).length + Object.keys(days).length === 0;

const round = (seconds: number) => Math.round(seconds * 10) / 10;

export function dayKey(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function addAmount({ totals, days }: WatchStats, channel: string, amount: number, day: string): WatchStats {
  const add = (to: Amounts = {}): Amounts => ({ ...to, [channel]: round((to[channel] ?? 0) + amount) });
  return { totals: add(totals), days: { ...days, [day]: add(days[day]) } };
}

/** An empty list means all channels. */
export function removeChannels({ totals, days }: WatchStats, channels: readonly string[]): WatchStats {
  if (!channels.length) return { totals: {}, days: {} };
  const without = (amounts: Amounts): Amounts =>
    Object.fromEntries(Object.entries(amounts).filter(([channel]) => !channels.includes(channel)));
  const left = Object.entries(days).map(([day, seconds]) => [day, without(seconds)] as const);
  return { totals: without(totals), days: Object.fromEntries(left.filter(([, seconds]) => Object.keys(seconds).length > 0)) };
}

function sumDays(days: WatchStats["days"]): Amounts {
  const sums: Amounts = {};
  for (const seconds of Object.values(days)) {
    for (const [channel, value] of Object.entries(seconds)) sums[channel] = (sums[channel] ?? 0) + value;
  }
  return sums;
}

const larger = (one: Amounts = {}, two: Amounts = {}): Amounts => {
  const result = { ...one };
  for (const [channel, value] of Object.entries(two)) result[channel] = Math.max(result[channel] ?? 0, value);
  return result;
};

/** The time in the totals that belongs to no day. */
function undated({ totals, days }: WatchStats): Amounts {
  const sums = sumDays(days);
  return Object.fromEntries(Object.entries(totals).map(([channel, total]) => [channel, Math.max(0, total - (sums[channel] ?? 0))]));
}

/** The larger number wins for each day, so importing the same text twice adds nothing. */
export function mergeStats(current: WatchStats, imported: WatchStats): WatchStats {
  const days = { ...current.days };
  for (const [day, seconds] of Object.entries(imported.days)) days[day] = larger(days[day], seconds);
  const totals = sumDays(days);
  for (const [channel, seconds] of Object.entries(larger(undated(current), undated(imported)))) {
    totals[channel] = (totals[channel] ?? 0) + seconds;
  }
  return { totals: Object.fromEntries(Object.entries(totals).map(([channel, seconds]) => [channel, round(seconds)])), days };
}

/** Days up to today; 0 is all time. */
export const PERIODS = [7, 30, 364, 0] as const;
export type Period = (typeof PERIODS)[number];

export interface Watching {
  /** Channel, or empty for a sum of several. */
  id: string;
  amount: number;
  /** The part of `amount` that is on the curve. */
  dated: number;
  activeDays: number;
  curve: number[];
}

export interface PeriodStats {
  /** Days in one point of the curves. */
  step: 1 | 7;
  points: { from: Date; to: Date }[];
  all: Watching;
  /** The sum of the selected channels. */
  selected: Watching;
  /** The largest amount first. */
  channels: Watching[];
}

export function statsFor(stats: WatchStats, period: Period, now: Date, selection: ReadonlySet<string> = new Set()): PeriodStats {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const first = Object.keys(stats.days).sort()[0];
  const age = first ? Math.round((day(0).getTime() - new Date(`${first}T00:00`).getTime()) / DAY_MS) + 1 : 0;
  const length = period || Math.max(SHORTEST_CURVE_DAYS, age || 0);
  const step = length > DAILY_POINTS_MAX ? 7 : 1;
  const count = Math.ceil(length / step);
  const start = 1 - count * step;
  const points = Array.from({ length: count }, (_, i) => ({ from: day(start + i * step), to: day(start + i * step + step - 1) }));

  const create = (id: string): Watching => ({ id, amount: 0, dated: 0, activeDays: 0, curve: points.map(() => 0) });
  const all = create("");
  const selected = create("");
  const channels = new Map<string, Watching>();
  const channel = (id: string) => channels.get(id) ?? channels.set(id, create(id)).get(id)!;
  for (let i = 0; i < count * step; i++) {
    const watched = Object.entries(stats.days[dayKey(day(start + i))] ?? {});
    if (watched.length) all.activeDays++;
    if (watched.some(([id]) => selection.has(id))) selected.activeDays++;
    for (const [id, seconds] of watched) {
      channel(id).activeDays++;
      for (const target of [all, channel(id), ...(selection.has(id) ? [selected] : [])]) {
        target.dated += seconds;
        target.curve[Math.floor(i / step)]! += seconds;
      }
    }
  }
  if (period === 0) for (const id of Object.keys(stats.totals)) channel(id);
  for (const target of channels.values()) {
    target.amount = period === 0 ? Math.max(target.dated, stats.totals[target.id] ?? 0) : target.dated;
    all.amount += target.amount;
    if (selection.has(target.id)) selected.amount += target.amount;
  }
  return { step, points, all, selected, channels: [...channels.values()].sort((a, b) => b.amount - a.amount) };
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const TOPS = [10 * MINUTE, 30 * MINUTE, HOUR, 2 * HOUR, 4 * HOUR, 6 * HOUR, 8 * HOUR, 12 * HOUR, 24 * HOUR, 48 * HOUR, 96 * HOUR];

/** The end of a scale whose half is a round time too. */
export const scaleTop = (seconds: number): number => TOPS.find((top) => top >= seconds) ?? Math.ceil(seconds / (48 * HOUR)) * 48 * HOUR;

/** The same for a number of messages. */
export function countTop(count: number): number {
  for (let unit = 1; ; unit *= 10) {
    const top = [2, 4, 10].find((step) => step * unit >= count);
    if (top) return top * unit;
  }
}
