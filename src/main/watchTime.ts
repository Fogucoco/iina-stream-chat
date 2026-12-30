const TICK_MS = 10_000;
/** The Mac slept, or IINA was suspended: a longer gap between two ticks is not watching. */
const MAX_STEP_MS = 2 * TICK_MS;
const SYNC_TICKS = 6;

interface WatchTimeOptions {
  /** Seconds by channel, as JSON. All IINA windows share it. */
  read(): string;
  write(json: string, toDisk: boolean): void;
  onChange(): void;
}

/** Counts how long the user watches a channel: since opening it, and in all. Pauses do not count. */
export class WatchTime {
  channel = "";
  session = 0;
  private running = false;
  private last = 0;
  private ticks = 0;
  /** Ends the timers of earlier runs. */
  private run = 0;

  constructor(private readonly options: WatchTimeOptions) {}

  private totals(): Record<string, number> {
    try {
      const totals = JSON.parse(this.options.read());
      return totals && typeof totals === "object" ? totals : {};
    } catch {
      return {};
    }
  }

  get total(): number {
    return Number(this.totals()[this.channel]) || 0;
  }

  /** `channel` is like "twitch/name", or empty. */
  setChannel(channel: string): void {
    if (channel === this.channel) return;
    this.count(true);
    this.channel = channel;
    this.session = 0;
    this.options.onChange();
  }

  setRunning(running: boolean): void {
    if (running === this.running) return;
    if (!running) this.count(true);
    this.running = running;
    this.last = Date.now();
    this.run++;
    if (running) this.wait(this.run);
    this.options.onChange();
  }

  private wait(run: number): void {
    setTimeout(() => {
      if (run !== this.run) return;
      this.count(++this.ticks % SYNC_TICKS === 0);
      this.options.onChange();
      this.wait(run);
    }, TICK_MS);
  }

  private count(toDisk: boolean): void {
    if (!this.running) return;
    const now = Date.now();
    const seconds = Math.min(MAX_STEP_MS, Math.max(0, now - this.last)) / 1000;
    this.last = now;
    if (!this.channel) return;
    this.session += seconds;
    const totals = this.totals();
    totals[this.channel] = Math.round(((Number(totals[this.channel]) || 0) + seconds) * 10) / 10;
    this.options.write(JSON.stringify(totals), toDisk);
  }
}
