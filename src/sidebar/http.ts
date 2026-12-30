const TIMEOUT_MS = 15_000;
const RETRY_MS = [2000, 10_000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Loads JSON. Returns null for 404, which the emote services use for "this channel has nothing". */
export async function fetchJson(url: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: "omit" });
      if (response.status === 404) return null;
      if (response.ok) return await response.json();
      if (response.status < 500 && response.status !== 429) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (attempt >= RETRY_MS.length) throw error;
    }
    if (attempt >= RETRY_MS.length) throw new Error("no answer");
    await wait(RETRY_MS[attempt]!);
  }
}
