// The login flow follows Chatterino7 (widgets/dialogs/KickLoginPage.cpp, providers/kick/KickAccount.cpp). See THIRD_PARTY.md.
import { challengeOf, randomText } from "../core/pkce";
import { Account, ask, type AccountOptions, type ApiAnswer, type SavedAccount } from "./account";

/** Kick must know this address. Nothing listens there: the user copies it from the browser, with the code in it. */
export const REDIRECT_URL = "http://localhost:38275";
export const KICK_APPS_URL = "https://kick.com/settings/developer";
const SCOPES = "user:read chat:write";

/** The user's own Kick app. Kick gives no tokens without a secret, and a plugin cannot keep a shared one. */
export interface KickApp {
  clientId: string;
  clientSecret: string;
}

type SavedKickAccount = SavedAccount & KickApp;

const token = (fields: Record<string, string>) =>
  ask("https://id.kick.com/oauth/token", { method: "POST", body: new URLSearchParams(fields) });

function parseApp(json: string): KickApp {
  try {
    const saved = JSON.parse(json);
    return { clientId: String(saved?.clientId ?? ""), clientSecret: String(saved?.clientSecret ?? "") };
  } catch {
    return { clientId: "", clientSecret: "" };
  }
}

/** The Kick login: the user confirms it in the browser and brings the resulting address back. */
export class KickAccount extends Account<SavedKickAccount> {
  private ownApp: KickApp;
  private pending: { verifier: string; state: string; url: string } | null = null;

  constructor(json: string, options: AccountOptions) {
    super(json, options);
    this.ownApp = parseApp(json);
  }

  get app(): KickApp {
    return this.ownApp;
  }

  /** Remembers the app; it stays in the Keychain after a logout, until the user empties the fields. */
  setApp({ clientId, clientSecret }: KickApp): void {
    if (this.saved) return;
    this.ownApp = { clientId: clientId.trim(), clientSecret: clientSecret.trim() };
    this.options.save(JSON.stringify(this.loggedOut()));
  }

  get hasApp(): boolean {
    return this.app.clientId !== "" && this.app.clientSecret !== "";
  }

  // Login

  login(): void {
    if (!this.hasApp) return;
    this.attempt++;
    const verifier = randomText();
    const state = randomText();
    const query = new URLSearchParams({
      response_type: "code", client_id: this.app.clientId, redirect_uri: REDIRECT_URL, scope: SCOPES,
      code_challenge: challengeOf(verifier), code_challenge_method: "S256", state,
    });
    const url = `https://id.kick.com/oauth/authorize?${query}`;
    this.pending = { verifier, state, url };
    this.setState({ step: "waiting", url });
    this.options.openUrl(url);
  }

  /** Takes the address to which Kick has sent the browser. */
  async finish(address: string): Promise<void> {
    const { pending } = this;
    if (!pending || this.state.step !== "waiting") return;
    const query = new URLSearchParams(address.trim().replace(/^[^?]*\?/, "").replace(/#.*$/, ""));
    const code = query.get("code");
    // The state proves that the address belongs to this login.
    if (query.get("state") !== pending.state || !(code || query.has("error"))) {
      return this.setState({ step: "waiting", url: pending.url, problem: "badLoginAddress" });
    }
    this.pending = null;
    if (!code) return this.setState({ step: "out", problem: "loginTimedOut" });

    const attempt = ++this.attempt;
    const current = () => attempt === this.attempt;
    this.setState({ step: "starting" });
    try {
      const { app } = this;
      const { status, json } = await token({
        grant_type: "authorization_code", client_id: app.clientId, client_secret: app.clientSecret,
        redirect_uri: REDIRECT_URL, code_verifier: pending.verifier, code,
      });
      if (!current()) return;
      if (status >= 400 && status < 500) return this.setState({ step: "out", problem: "kickRefused" });
      if (status !== 200 || !json?.access_token) throw new Error(`HTTP ${status}`);
      const saved = await this.identify(json, app);
      if (!current()) return;
      this.options.save(JSON.stringify(saved));
      this.use(saved);
    } catch {
      if (current()) this.setState({ step: "out", problem: "loginFailed" });
    }
  }

  private async identify(tokens: any, app: KickApp): Promise<SavedKickAccount> {
    const access = String(tokens.access_token);
    const { status, json } = await ask("https://api.kick.com/public/v1/users", { headers: this.headers(access) });
    const user = json?.data?.[0];
    if (status !== 200 || !user?.user_id || !user.name) throw new Error(`HTTP ${status}`);
    const name = String(user.name);
    return { access, refresh: String(tokens.refresh_token), id: String(user.user_id), login: name.toLowerCase(), name, ...app };
  }

  // Tokens

  protected headers(access: string): Record<string, string> {
    return { Authorization: `Bearer ${access}` };
  }

  protected async validate(): Promise<void> {
    // A refused token is renewed on the way. Without a network, the next request will tell.
    await this.api("users").catch(() => {});
  }

  protected requestRenewal({ refresh, clientId, clientSecret }: SavedKickAccount): Promise<ApiAnswer> {
    return token({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId, client_secret: clientSecret });
  }

  protected revoke({ access, clientId, clientSecret }: SavedKickAccount): Promise<unknown> {
    return ask("https://id.kick.com/oauth/revoke", {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}` },
      body: new URLSearchParams({ token: access, token_type_hint: "access_token" }),
    });
  }

  protected override loggedOut(): object {
    return this.app;
  }

  /** Calls the Kick API as the user. Fails only without a network. */
  api(path: string, body?: object): Promise<ApiAnswer> {
    return this.call(`https://api.kick.com/public/v1/${path}`, body);
  }
}
