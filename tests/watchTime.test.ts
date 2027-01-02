import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WatchStats } from "../src/core/watchStats";
import { WatchTime } from "../src/main/watchTime";

describe("watch time", () => {
  let saved: WatchStats;
  const write = vi.fn((stats: WatchStats) => void (saved = stats));
  const create = () => new WatchTime({ read: () => saved, write, onChange: () => {} });

  beforeEach(() => {
    vi.useFakeTimers();
    write.mockClear();
    saved = { totals: {}, days: {} };
  });

  it("counts the session and the total, but not pauses", () => {
    const time = create();
    time.setChannel("twitch/a");
    time.setRunning(true);
    vi.advanceTimersByTime(65_000);
    time.setRunning(false);
    vi.advanceTimersByTime(600_000);
    time.setRunning(true);
    vi.advanceTimersByTime(5_000);
    time.setRunning(false);
    expect([time.session, time.total]).toEqual([70, 70]);
  });

  it("starts a new session on another channel and keeps each total", () => {
    const time = create();
    time.setChannel("twitch/a");
    time.setRunning(true);
    vi.advanceTimersByTime(30_000);
    time.setChannel("kick/b");
    vi.advanceTimersByTime(10_000);
    time.setChannel("twitch/a");
    expect([time.session, time.total]).toEqual([0, 30]);
    vi.advanceTimersByTime(10_000);
    expect([time.session, time.total]).toEqual([10, 40]);
    expect(saved.totals).toEqual({ "twitch/a": 40, "kick/b": 10 });
  });

  it("does not count the time while the Mac slept", () => {
    const time = create();
    time.setChannel("twitch/a");
    time.setRunning(true);
    vi.setSystemTime(Date.now() + 8 * 3600_000);
    vi.advanceTimersByTime(10_000);
    expect(time.session).toBeLessThanOrEqual(20);
  });

  it("puts the time after midnight on the next day", () => {
    vi.setSystemTime(new Date(2026, 0, 1, 23, 59, 45));
    const time = create();
    time.setChannel("twitch/a");
    time.setRunning(true);
    vi.advanceTimersByTime(30_000);
    expect(saved.days).toEqual({ "2026-01-01": { "twitch/a": 10 }, "2026-01-02": { "twitch/a": 20 } });
  });

  it("starts from zero after a reset", () => {
    const time = create();
    time.setChannel("twitch/a");
    time.setRunning(true);
    vi.advanceTimersByTime(25_000);
    time.reset([]);
    expect([time.session, time.total]).toEqual([0, 0]);
    vi.advanceTimersByTime(5_000);
    expect([time.session, time.total]).toEqual([5, 5]);
  });

  it("resets one channel and keeps the others", () => {
    const time = create();
    time.setRunning(true);
    time.setChannel("kick/b");
    vi.advanceTimersByTime(10_000);
    time.setChannel("twitch/a");
    vi.advanceTimersByTime(10_000);
    time.reset(["kick/b"]);
    expect([time.session, saved.totals]).toEqual([10, { "twitch/a": 10 }]);
    time.reset(["twitch/a"]);
    expect([time.session, saved]).toEqual([0, { totals: {}, days: {} }]);
  });

  it("adds up the time of two windows", () => {
    const [one, two] = [create(), create()];
    for (const time of [one, two]) {
      time.setChannel("twitch/a");
      time.setRunning(true);
    }
    vi.advanceTimersByTime(20_000);
    expect(one.total).toBe(40);
  });
});
