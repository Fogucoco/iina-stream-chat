import type { TextKey } from "../core/i18n";

/** Public: it names this plugin to Twitch and gives no access by itself. */
export const CLIENT_ID = "flrfnser469h2hxt9c87r34al9mhml";
const SCOPES = "user:write:chat user:read:blocked_users user:read:emotes";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

const TIMEOUT_MS = 15_000;
const VALIDATE_MS = 60 * 60 * 1000;
/** How long another IINA window may need to store the tokens that it has just renewed. */
const OTHER_WINDOW_MS = 2000;

/** What the Keychain holds. Twitch and Kick renew both tokens at once. */
export interface SavedAccount {
  access: string;
  refresh: string;
  id: string;
  login: string;
  name: string;
}

export type LoginState =
  | { step: "out"; problem?: TextKey }
  | { step: "starting" }
  /** The user confirms the login on the page at `url`. Only Twitch has a code to compare. */
  | { step: "waiting"; code?: string; url: string; problem?: TextKey }
  | { step: "in"; name: string };

export interface ApiAnswer {
  status: number;
  json: any;
}

export interface AccountOptions {
  /** Stores the account in the Keychain; "{}" removes it. */
  save(json: string): void;
  /** Reads the Keychain again: another IINA window may have changed it. Fails if there is no answer. */
  read(): Promise<string>;
  openUrl(url: string): void;
  /** The login state changed; `user` tells whether it is a different user now. */
  onChange(change: { user: boolean }): void;
  onExpired(): void;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function parseSaved(json: string): SavedAccount | null {
  try {
    const saved = JSON.parse(json);
    const complete = ["access", "refresh", "id", "login", "name"].every((key) => typeof saved?.[key] === "string" && saved[key]);
    return complete ? saved : null;
  } catch {
    return null;
  }
}

export async function ask(url: string, init: RequestInit): Promise<ApiAnswer> {
  const response = await fetch(url, { ...init, credentials: "omit", signal: AbortSignal.timeout(TIMEOUT_MS) });
  return { status: response.status, json: await response.json().catch(() => null) };
}

const post = (path: string, fields: Record<string, string>) =>
  ask(`https://id.twitch.tv/oauth2/${path}`, { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }) });

/** What the Twitch and the Kick login have in common: they keep and renew the tokens, and make requests with them. */
export abstract class Account<Saved extends SavedAccount = SavedAccount> {
  state: LoginState;
  protected saved: Saved | null;
  /** Grows when a login is started or cancelled, which ends the older ones. */
  protected attempt = 0;
  private renewing: Promise<boolean> | null = null;
  /** The Keychain did not take the login, so only this page knows it. */
  onlyInMemory = false;

  constructor(json: string, protected readonly options: AccountOptions) {
    this.saved = parseSaved(json) as Saved | null;
    this.state = this.stateNow();
    void this.validate();
    // Twitch requires apps to check a login every hour.
    setInterval(() => void this.validate(), VALIDATE_MS);
  }

  get user(): { id: string; login: string; name: string } | null {
    return this.saved;
  }

  /** Checks the login, and renews it if necessary. Must not fail. */
  protected abstract validate(): Promise<void>;
  protected abstract headers(access: string): Record<string, string>;
  protected abstract requestRenewal(saved: Saved): Promise<ApiAnswer>;
  protected abstract revoke(saved: Saved): Promise<unknown>;

  /** What stays in the Keychain without a login. */
  protected loggedOut(): object {
    return {};
  }

  private stateNow(problem?: TextKey): LoginState {
    return this.saved ? { step: "in", name: this.saved.name } : { step: "out", problem };
  }

  protected setState(state: LoginState, user = false): void {
    this.state = state;
    this.options.onChange({ user });
  }

  protected use(saved: Saved | null, problem?: TextKey): void {
    const changed = saved?.id !== this.saved?.id;
    this.saved = saved;
    if (changed) this.setState(this.stateNow(problem), true);
  }

  cancel(): void {
    this.attempt++;
    this.setState(this.stateNow());
  }

  logout(): void {
    this.attempt++;
    const { saved } = this;
    if (saved) this.revoke(saved).catch(() => {});
    this.options.save(JSON.stringify(this.loggedOut()));
    this.use(null);
  }

  // Tokens

  /** Replaces a token that was refused. Returns whether there is a working login now. */
  protected renew(refused: string): Promise<boolean> {
    this.renewing ??= this.renewOnce(refused).finally(() => (this.renewing = null));
    return this.renewing;
  }

  private async stored(): Promise<Saved | null> {
    return this.onlyInMemory ? this.saved : (parseSaved(await this.options.read()) as Saved | null);
  }

  private async renewOnce(refused: string): Promise<boolean> {
    if (this.saved && this.saved.access !== refused) return true;
    const stored = await this.stored();
    if (!stored || stored.access !== refused) {
      this.use(stored);
      return stored !== null;
    }
    const { status, json } = await this.requestRenewal(stored);
    if (status === 200 && json?.access_token) {
      const saved = { ...stored, access: String(json.access_token), refresh: String(json.refresh_token || stored.refresh) };
      // A logout while the request was running must win.
      if (!this.saved) return false;
      this.options.save(JSON.stringify(saved));
      this.use(saved);
      return true;
    }
    if (status !== 400 && status !== 401) throw new Error(`HTTP ${status}`);

    await wait(OTHER_WINDOW_MS);
    const other = await this.stored();
    if (other && other.access !== refused) {
      this.use(other);
      return true;
    }
    if (!this.saved) return false;
    this.options.save(JSON.stringify(this.loggedOut()));
    this.use(null, "loginExpired");
    this.options.onExpired();
    return false;
  }

  /** Makes a request as the user. Fails only without a network. */
  protected async call(url: string, body?: object): Promise<ApiAnswer> {
    for (let attempt = 0; ; attempt++) {
      const { saved } = this;
      if (!saved) return { status: 401, json: null };
      const headers = { ...this.headers(saved.access), ...(body && { "Content-Type": "application/json" }) };
      const answer = await ask(url, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) });
      if (answer.status !== 401 || attempt > 0 || !(await this.renew(saved.access))) return answer;
    }
  }
}

export class TwitchAccount extends Account {
  // Login

  /** Twitch's device flow: the user confirms a code in the browser, and the page asks until that is done. */
  async login(): Promise<void> {
    const attempt = ++this.attempt;
    const current = () => attempt === this.attempt;
    this.setState({ step: "starting" });
    try {
      const { status, json } = await post("device", { scopes: SCOPES });
      if (!current()) return;
      const url = String(json?.verification_uri ?? "");
      if (status !== 200 || !url.startsWith("https://www.twitch.tv/")) throw new Error(`HTTP ${status}`);
      this.setState({ step: "waiting", code: String(json.user_code), url });
      this.options.openUrl(url);
      const tokens = await this.waitForTokens(json, current);
      if (!current()) return;
      const saved = tokens && (await this.identify(tokens));
      if (!current()) return;
      if (!saved) return this.setState({ step: "out", problem: "loginTimedOut" });
      this.options.save(JSON.stringify(saved));
      this.use(saved);
    } catch {
      if (current()) this.setState({ step: "out", problem: "loginFailed" });
    }
  }

  private async waitForTokens(device: any, current: () => boolean): Promise<any> {
    const until = Date.now() + (Number(device.expires_in) || 1800) * 1000;
    let interval = Math.max(1, Number(device.interval) || 5) * 1000;
    while (Date.now() < until) {
      await wait(interval);
      if (!current()) return null;
      const answer = await post("token", { scopes: SCOPES, device_code: String(device.device_code), grant_type: DEVICE_GRANT })
        .catch(() => null);
      if (!answer || answer.status >= 500) continue;
      if (answer.status === 200) return answer.json;
      const message = String(answer.json?.message ?? "");
      if (message === "slow_down") interval += 5000;
      else if (message !== "authorization_pending") return null;
    }
    return null;
  }

  private async identify(tokens: any): Promise<SavedAccount> {
    const access = String(tokens.access_token);
    const { status, json } = await ask("https://api.twitch.tv/helix/users", { headers: this.headers(access) });
    const user = json?.data?.[0];
    if (status !== 200 || !user) throw new Error(`HTTP ${status}`);
    return {
      access, refresh: String(tokens.refresh_token),
      id: String(user.id), login: String(user.login), name: String(user.display_name || user.login),
    };
  }

  protected headers(access: string): Record<string, string> {
    return { "Client-Id": CLIENT_ID, Authorization: `Bearer ${access}` };
  }

  protected requestRenewal({ refresh }: SavedAccount): Promise<ApiAnswer> {
    return post("token", { grant_type: "refresh_token", refresh_token: refresh });
  }

  protected revoke({ access }: SavedAccount): Promise<unknown> {
    return post("revoke", { token: access });
  }

  protected async validate(): Promise<void> {
    const { saved } = this;
    if (!saved) return;
    try {
      const { status } = await ask("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: `OAuth ${saved.access}` } });
      if (status === 401) await this.renew(saved.access);
    } catch {
      // No network: the next request will tell.
    }
  }

  /** Calls the Twitch API as the user. Fails only without a network. */
  async helix(path: string, query: Record<string, string | string[]>, body?: object): Promise<ApiAnswer> {
    const search = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => [value].flat().map((one) => [key, one]))).toString();
    const url = `https://api.twitch.tv/helix/${path}${search ? `?${search}` : ""}`;
    return this.call(url, body);
  }

  /** Loads all pages of a list. */
  async helixList(path: string, query: Record<string, string>): Promise<any[]> {
    const items: any[] = [];
    for (let after = ""; ; ) {
      const { status, json } = await this.helix(path, { ...query, ...(after && { after }) });
      if (status !== 200) throw new Error(`HTTP ${status}`);
      items.push(...(Array.isArray(json?.data) ? json.data : []));
      const next = String(json?.pagination?.cursor ?? "");
      if (!next || next === after) return items;
      after = next;
    }
  }
}
