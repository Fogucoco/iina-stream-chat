import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { base64Url, challengeOf, sha256 } from "../src/core/pkce";
import { KickAccount } from "../src/sidebar/kickAccount";

const APP = { clientId: "app", clientSecret: "secret" };
const SAVED = { access: "old", refresh: "r1", id: "7", login: "me", name: "Me", ...APP };

/** A fake Kick: `answer` gets each request and gives its status and body. */
function setUp(saved: object, answer: (path: string, body: URLSearchParams, token: string) => [number, object | null]) {
  let stored = JSON.stringify(saved);
  const requests: { path: string; body: URLSearchParams }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace(/^https:\/\/(id\.kick\.com\/oauth|api\.kick\.com\/public\/v1)\//, "");
    const body = new URLSearchParams(init.body as URLSearchParams);
    requests.push({ path, body });
    const token = String((init.headers as Record<string, string>)?.Authorization ?? "").split(" ")[1] ?? "";
    const [status, json] = answer(path, body, token);
    return { status, json: async () => json };
  });
  const options = {
    save: vi.fn((json: string) => void (stored = json)),
    read: vi.fn(async () => stored),
    openUrl: vi.fn(), onChange: vi.fn(), onExpired: vi.fn(),
  };
  return { account: new KickAccount(stored, options), options, requests, stored: () => JSON.parse(stored) };
}

const kick = (path: string): [number, object] =>
  path === "token" ? [200, { access_token: "new", refresh_token: "r2" }] : [200, { data: [{ user_id: 7, name: "Me" }] }];

describe("PKCE", () => {
  it("hashes like SHA-256, at every length around the block size", () => {
    const hashes = Array.from({ length: 200 }, (_, length) => sha256(Uint8Array.from({ length }, (_, i) => (i * 37) & 255)));
    // Made with Python's hashlib in the same way.
    expect(base64Url(sha256(Uint8Array.from(hashes.flatMap((hash) => [...hash]))))).toBe("ggl9UWPRshPuRjwK2jZz0nckio4uysewE6UoB32VPXk");
  });

  it("matches the example of RFC 7636", () => {
    expect(challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("Kick login", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const start = (answer = kick) => {
    const test = setUp({}, answer);
    test.account.setApp({ clientId: " app ", clientSecret: "secret\n" });
    test.account.login();
    const query = new URL(test.options.openUrl.mock.calls[0]![0]).searchParams;
    return { ...test, query, address: `http://localhost:38275/?code=c1&state=${query.get("state")}` };
  };

  it("exchanges the code from the pasted address and stores the login", async () => {
    const { account, requests, query, address, stored } = start();
    expect(query.get("client_id")).toBe("app");
    expect(query.has("client_secret")).toBe(false);
    await account.finish(` ${address}\n`);
    const { body } = requests.find(({ path }) => path === "token")!;
    expect(Object.fromEntries(body)).toMatchObject({ code: "c1", client_id: "app", client_secret: "secret", redirect_uri: query.get("redirect_uri") });
    expect(challengeOf(body.get("code_verifier")!)).toBe(query.get("code_challenge"));
    expect(account.state).toEqual({ step: "in", name: "Me" });
    expect(stored()).toEqual({ ...SAVED, access: "new", refresh: "r2" });
  });

  it("refuses an address from another login and lets the user try again", async () => {
    const { account, requests, address } = start();
    for (const bad of ["", "nonsense", "http://localhost:38275/?code=c1&state=other", address.replace("code=c1&", "")]) {
      await account.finish(bad);
      expect(account.state).toMatchObject({ step: "waiting", problem: "badLoginAddress" });
    }
    expect(requests).toEqual([]);
    await account.finish(address);
    expect(account.user?.name).toBe("Me");
  });

  it("tells wrong keys from a missing network, and keeps the keys", async () => {
    const wrong = start(() => [401, {}]);
    await wrong.account.finish(wrong.address);
    expect(wrong.account.state).toEqual({ step: "out", problem: "kickRefused" });
    expect(wrong.stored()).toEqual(APP);

    const broken = start(() => [503, {}]);
    await broken.account.finish(broken.address);
    expect(broken.account.state).toEqual({ step: "out", problem: "loginFailed" });
  });

  it("renews the tokens with the app's keys", async () => {
    const { account, requests, stored } = setUp(SAVED, (path, _body, token) =>
      path === "token" ? [200, { access_token: "new", refresh_token: "r2" }] : [token === "new" ? 200 : 401, {}]);
    expect((await account.api("chat", { content: "hi" })).status).toBe(200);
    const renewals = requests.filter(({ path }) => path === "token");
    expect(renewals).toHaveLength(1);
    expect(Object.fromEntries(renewals[0]!.body)).toEqual({
      grant_type: "refresh_token", refresh_token: "r1", client_id: "app", client_secret: "secret",
    });
    expect(stored()).toEqual({ ...SAVED, access: "new", refresh: "r2" });
  });

  it("keeps only the app's keys after a logout, and forgets them when the fields are emptied", () => {
    const { account, requests, stored } = setUp(SAVED, kick);
    account.logout();
    expect(requests.at(-1)!.path).toBe("revoke");
    expect(account.user).toBeNull();
    expect(stored()).toEqual(APP);
    account.setApp({ clientId: "", clientSecret: "" });
    expect(stored()).toEqual({ clientId: "", clientSecret: "" });
    expect(account.hasApp).toBe(false);
  });
});
