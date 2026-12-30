import { beforeEach, describe, expect, it, vi } from "vitest";
import { WatchTime } from "../src/main/watchTime";

describe("watch time", () => {
  let saved = "{}";
  const write = vi.fn((json: string) => void (saved = json));
  const create = () => new WatchTime({ read: () => saved, write, onChange: () => {} });

  beforeEach(() => {
    vi.useFakeTimers();
    write.mockClear();
    saved = "{}";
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
    expect(JSON.parse(saved)).toEqual({ "twitch/a": 40, "kick/b": 10 });
  });

  it("does not count the time while the Mac slept", () => {
    const time = create();
    time.setChannel("twitch/a");
    time.setRunning(true);
    vi.setSystemTime(Date.now() + 8 * 3600_000);
    vi.advanceTimersByTime(10_000);
    expect(time.session).toBeLessThanOrEqual(20);
  });

  it("adds up the time of two windows and survives damaged data", () => {
    saved = "oops";
    const [one, two] = [create(), create()];
    for (const time of [one, two]) {
      time.setChannel("twitch/a");
      time.setRunning(true);
    }
    vi.advanceTimersByTime(20_000);
    expect(one.total).toBe(40);
  });
});
