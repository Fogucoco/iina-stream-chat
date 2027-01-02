import { describe, expect, it } from "vitest";
import { addAmount, countTop, mergeStats, parseStats, removeChannels, scaleTop, statsFor, type WatchStats } from "../src/core/watchStats";

const now = new Date(2026, 2, 30, 12);
const stats: WatchStats = {
  totals: { "twitch/a": 1000, "kick/b": 50 },
  days: { "2026-03-30": { "twitch/a": 100 }, "2026-03-28": { "twitch/a": 200, "kick/b": 50 }, "2026-03-01": { "twitch/a": 300 } },
};

describe("watch statistics", () => {
  it("adds time to the total and to the day", () => {
    const next = addAmount(addAmount({ totals: {}, days: {} }, "twitch/a", 10, "2026-01-01"), "twitch/a", 5, "2026-01-02");
    expect(next).toEqual({ totals: { "twitch/a": 15 }, days: { "2026-01-01": { "twitch/a": 10 }, "2026-01-02": { "twitch/a": 5 } } });
  });

  it("shows a period by day, across a change of the clock", () => {
    const { step, points, all, channels } = statsFor(stats, 7, now);
    expect([step, points.length, points[0]!.from.getDate()]).toEqual([1, 7, 24]);
    expect(all).toMatchObject({ amount: 350, activeDays: 2, curve: [0, 0, 0, 0, 250, 0, 100] });
    expect(channels.map(({ id, amount }) => [id, amount])).toEqual([["twitch/a", 300], ["kick/b", 50]]);
  });

  it("shows all time with what was counted before there were days", () => {
    const { points, all } = statsFor(stats, 0, now);
    expect([points.length, all.amount, all.dated]).toEqual([30, 1050, 650]);
    expect(statsFor({ totals: stats.totals, days: {} }, 0, now)).toMatchObject({ all: { amount: 1050, dated: 0 }, points: { length: 7 } });
  });

  it("shows long periods by week", () => {
    const { step, all } = statsFor(stats, 364, now);
    expect([step, all.curve.length, all.curve.at(-1), all.amount]).toEqual([7, 52, 350, 650]);
  });

  it("adds up selected channels, counting a shared day once", () => {
    const three = addAmount(stats, "kick/c", 7, "2026-03-30");
    const { all, selected } = statsFor(three, 7, now, new Set(["twitch/a", "kick/b"]));
    expect(selected).toMatchObject({ amount: 350, dated: 350, activeDays: 2, curve: [0, 0, 0, 0, 250, 0, 100] });
    expect(all.curve.at(-1)).toBe(107);
    expect(statsFor(three, 0, now, new Set(["twitch/a", "kick/b"])).selected).toMatchObject({ amount: 1050, dated: 650, activeDays: 3 });
    expect(statsFor(three, 7, now, new Set(["kick/gone"])).selected).toMatchObject({ amount: 0, activeDays: 0 });
  });

  it("removes several channels, or all for an empty list", () => {
    const three = addAmount(stats, "kick/c", 7, "2026-03-30");
    expect(removeChannels(three, ["twitch/a", "kick/b"])).toEqual({ totals: { "kick/c": 7 }, days: { "2026-03-30": { "kick/c": 7 } } });
    expect(removeChannels(three, [])).toEqual({ totals: {}, days: {} });
  });

  it("merges imported times without counting them twice", () => {
    expect(mergeStats(stats, stats)).toEqual(stats);
    expect(mergeStats({ totals: {}, days: {} }, stats)).toEqual(stats);
    const other = { totals: { "twitch/a": 40 }, days: { "2026-03-29": { "twitch/a": 40 } } };
    const merged = mergeStats(stats, other);
    expect(merged.totals["twitch/a"]).toBe(1040);
    expect(mergeStats(merged, other)).toEqual(merged);
  });

  it("drops damaged data", () => {
    expect(parseStats({
      totals: { "twitch/a": 5, "twitch/b": -1, "twitch/c": "9", "<b>": 3, "youtube/x": 1 },
      days: { "2026-01-01": { "kick/x": 2 }, "0001-01-01": { "kick/x": 2 }, oops: {} },
    })).toEqual({ totals: { "twitch/a": 5 }, days: { "2026-01-01": { "kick/x": 2 } } });
    for (const value of [null, 5, "x", [], { totals: 1, days: null }]) expect(parseStats(value)).toEqual({ totals: {}, days: {} });
  });

  it("ends scales at round times", () => {
    expect([0, 601, 3600, 90_000, 400_000].map(scaleTop)).toEqual([600, 1800, 3600, 172_800, 518_400]);
    expect([0, 1, 3, 5, 11, 41, 400, 401].map(countTop)).toEqual([2, 2, 4, 10, 20, 100, 400, 1000]);
  });
});
