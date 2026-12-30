import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TwitchAccount } from "../src/sidebar/account";

const SAVED = { access: "old", refresh: "r1", id: "7", login: "me", name: "Me" };
const TOKENS = { access_token: "new", refresh_token: "r2" };

/** A fake Twitch: `answer` gets each request and gives its status and body. */
function setUp(saved: object, answer: (path: string, body: URLSearchParams, token: string) => [number, object]) {
  let stored = JSON.stringify(saved);
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace(/^https:\/\/(id|api)\.twitch\.tv\/(oauth2|helix)\//, "");
    requests.push(path);
    const token = String((init.headers as Record<string, string>)?.Authorization ?? "").split(" ")[1] ?? "";
    const [status, json] = answer(path, new URLSearchParams(init.body as URLSearchParams), token);
    return { status, json: async () => json };
  });
  const options = {
    save: vi.fn((json: string) => void (stored = json)),
    read: vi.fn(async () => stored),
    openUrl: vi.fn(), onChange: vi.fn(), onExpired: vi.fn(),
  };
  const account = new TwitchAccount(stored, options);
  return { account, options, requests, stored: () => JSON.parse(stored), store: (value: object) => (stored = JSON.stringify(value)) };
}

describe("Twitch login", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("waits until the user confirms the code, then stores the login", async () => {
    let polls = 0;
    const { account, options, stored } = setUp({}, (path) => {
      if (path === "device") {
        return [200, { device_code: "d", user_code: "ABCD", interval: 5, expires_in: 1800, verification_uri: "https://www.twitch.tv/activate?device-code=ABCD" }];
      }
      if (path === "token") return ++polls < 3 ? [400, { message: "authorization_pending" }] : [200, TOKENS];
      return [200, { data: [{ id: "7", login: "me", display_name: "Me" }] }];
    });
    const login = account.login();
    await vi.advanceTimersByTimeAsync(1000);
    expect(account.state).toMatchObject({ step: "waiting", code: "ABCD" });
    expect(options.openUrl).toHaveBeenCalledOnce();
    expect(options.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15_000);
    await login;
    expect(account.state).toEqual({ step: "in", name: "Me" });
    expect(stored()).toEqual({ ...SAVED, access: "new", refresh: "r2" });
    expect(options.onChange).toHaveBeenLastCalledWith({ user: true });
  });

  it("never opens a page outside Twitch, and stops when cancelled", async () => {
    const bad = setUp({}, () => [200, { verification_uri: "https://evil.example/" }]);
    await bad.account.login();
    expect(bad.options.openUrl).not.toHaveBeenCalled();
    expect(bad.account.state).toEqual({ step: "out", problem: "loginFailed" });

    const { account, options, requests } = setUp({}, () => [200, { interval: 5, verification_uri: "https://www.twitch.tv/activate" }]);
    const login = account.login();
    await vi.advanceTimersByTimeAsync(1000);
    account.cancel();
    await vi.advanceTimersByTimeAsync(10_000);
    await login;
    expect(requests).toEqual(["device"]);
    expect(options.save).not.toHaveBeenCalled();
  });

  it("renews a refused token once for several requests and stores the new pair", async () => {
    const { account, requests, stored } = setUp(SAVED, (path, body, token) => {
      if (path === "token") return body.get("refresh_token") === "r1" ? [200, TOKENS] : [400, {}];
      return [token === "new" ? 200 : 401, {}];
    });
    const answers = await Promise.all([account.helix("a", {}), account.helix("b", {}, { x: 1 })]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(requests.filter((path) => path === "token")).toHaveLength(1);
    expect(stored()).toMatchObject({ access: "new", refresh: "r2" });
  });

  it("takes the token that another window has renewed", async () => {
    const { account, options, requests, store } = setUp(SAVED, (_path, _body, token) => [token === "new" ? 200 : 401, {}]);
    store({ ...SAVED, access: "new", refresh: "r2" });
    expect((await account.helix("a", {})).status).toBe(200);
    expect(requests).not.toContain("token");
    expect(options.save).not.toHaveBeenCalled();
  });

  it("logs out when Twitch refuses to renew, but not when the network fails", async () => {
    const refused = setUp(SAVED, (path) => [path === "token" ? 400 : 401, {}]);
    const request = refused.account.helix("a", {});
    await vi.advanceTimersByTimeAsync(3000);
    expect((await request).status).toBe(401);
    expect(refused.account.state).toEqual({ step: "out", problem: "loginExpired" });
    expect(refused.options.onExpired).toHaveBeenCalledOnce();
    expect(refused.stored()).toEqual({});

    const broken = setUp(SAVED, (path) => [path === "token" ? 503 : 401, {}]);
    await expect(broken.account.helix("a", {})).rejects.toThrow();
    expect(broken.account.user).not.toBeNull();
    expect(broken.stored()).toEqual(SAVED);
  });

  it("revokes the token on logout", () => {
    const { account, options, requests } = setUp(SAVED, () => [200, {}]);
    account.logout();
    expect(requests).toContain("revoke");
    expect(options.save).toHaveBeenCalledWith("{}");
    expect(account.user).toBeNull();
  });
});
