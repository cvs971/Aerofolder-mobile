import { desktop } from "@/lib/desktop";
import { mark } from "@/lib/i18n/translate";
import Storage from "@/lib/kv";

import { GOOGLE_CLIENT_ID, MICROSOFT_CLIENT_ID, OAUTH_REDIRECT_PATH } from "./config";

/**
 * Connexion à Google Drive ou OneDrive depuis la page, sans serveur : la page part chez Google ou Microsoft,
 * l'utilisateur accepte, puis revient sur /connexion-cloud avec un jeton d'accès.
 * - Google : jeton d'une heure (flux « application côté client ») ; à l'ouverture suivante, il est
 *   redemandé discrètement (aller-retour sans écran tant que la session Google est ouverte).
 *   Dans le programme Windows, la connexion passe par le navigateur du PC et se renouvelle seule.
 * - Microsoft : code + PKCE, avec un jeton de renouvellement valable environ 24 h.
 * Les jetons restent dans ce navigateur ; ils ne donnent accès qu'au dossier de l'app.
 */

export type ProviderId = "google" | "onedrive";

export const PROVIDER_NAMES: Record<ProviderId, string> = { google: "Google Drive", onedrive: "OneDrive" };

export function providerAvailable(p: ProviderId): boolean {
  const bridge = desktop();
  if (bridge) return p === "google" && bridge.google.ready; // OneDrive : pas encore dans le programme Windows
  return p === "google" ? GOOGLE_CLIENT_ID !== "" : MICROSOFT_CLIENT_ID !== "";
}

type Tokens = { provider: ProviderId; accessToken: string; expiresAt: number; refreshToken?: string };

const TOKENS_KEY = "cloud-jetons";
const PENDING_KEY = "cloud-connexion";

export class AuthError extends Error {}

const GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const MS_AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0";
const MS_SCOPE = "Files.ReadWrite.AppFolder offline_access";

const redirectUri = () => `${window.location.origin}${OAUTH_REDIRECT_PATH}`;

function readTokens(): Tokens | null {
  try {
    const raw = Storage.getItemSync(TOKENS_KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

function saveTokens(t: Tokens | null) {
  if (t) Storage.setItemSync(TOKENS_KEY, JSON.stringify(t));
  else Storage.removeItemSync(TOKENS_KEY);
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

type Pending = { provider: ProviderId; state: string; verifier?: string; silent?: boolean; returnTo?: string | null };

/** Part chez Google ou Microsoft ; la page revient ensuite sur /connexion-cloud. */
export async function startLogin(provider: ProviderId, o: { silent?: boolean; returnTo?: string | null } = {}): Promise<void> {
  const state = randomString();
  const bridge = desktop();
  if (provider === "google" && bridge) {
    // Programme Windows : le navigateur du PC s'ouvre ; le programme garde le jeton.
    Storage.setItemSync(PENDING_KEY, JSON.stringify({ provider, state } satisfies Pending));
    const ok = await bridge.google.login().catch(() => false);
    window.location.assign(`${OAUTH_REDIRECT_PATH}?${new URLSearchParams(ok ? { state, bureau: "1" } : { state, error: "access_denied" })}`);
    return;
  }
  if (provider === "google") {
    Storage.setItemSync(PENDING_KEY, JSON.stringify({ provider, state, silent: o.silent, returnTo: o.returnTo ?? null } satisfies Pending));
    const q = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, redirect_uri: redirectUri(), response_type: "token", scope: GOOGLE_SCOPE, include_granted_scopes: "true", state });
    if (o.silent) q.set("prompt", "none");
    window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
    return;
  }
  const verifier = randomString();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  Storage.setItemSync(PENDING_KEY, JSON.stringify({ provider, state, verifier } satisfies Pending));
  const q = new URLSearchParams({
    client_id: MICROSOFT_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: "code",
    response_mode: "query",
    scope: MS_SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  window.location.assign(`${MS_AUTHORITY}/authorize?${q}`);
}

/** Adresse de la page au chargement, avant que le routeur ne la modifie. */
const initialUrl = typeof window !== "undefined" ? window.location.href : "";

/** Renouvellement discret refusé (session Google fermée…) : il faudra toucher « Reconnecter ». */
export class SilentRenewFailed extends AuthError {
  constructor(readonly returnTo: string | null) {
    super(mark("Reconnectez votre cloud pour reprendre la copie."));
  }
}

export type LoginDone = { provider: ProviderId; returnTo: string | null };

/**
 * Termine la connexion au retour sur /connexion-cloud. Renvoie le service connecté (et la page où revenir
 * après un renouvellement discret), ou null si cette page n'est pas un retour de connexion.
 * Lève une erreur si la connexion a échoué.
 */
export async function finishLogin(): Promise<LoginDone | null> {
  const url = new URL(initialUrl || window.location.href);
  if (url.pathname !== OAUTH_REDIRECT_PATH) return null;
  const pending = (() => {
    try {
      return JSON.parse(Storage.getItemSync(PENDING_KEY) ?? "null") as Pending | null;
    } catch {
      return null;
    }
  })();
  Storage.removeItemSync(PENDING_KEY);
  const params = new URLSearchParams(url.hash ? url.hash.slice(1) : url.search);
  if (!pending || params.get("state") !== pending.state) throw new AuthError(mark("Connexion interrompue. Réessayez."));
  if (params.get("error")) {
    if (pending.silent) throw new SilentRenewFailed(pending.returnTo ?? null);
    throw new AuthError(mark("Connexion refusée ou annulée."));
  }

  if (pending.provider === "google" && params.get("bureau") === "1" && desktop()) return { provider: "google", returnTo: null };
  if (pending.provider === "google") {
    const token = params.get("access_token");
    if (!token) throw new AuthError(mark("Connexion refusée ou annulée."));
    saveTokens({ provider: "google", accessToken: token, expiresAt: Date.now() + (Number(params.get("expires_in")) || 3600) * 1000 });
    Storage.removeItemSync(RENEW_KEY);
    return { provider: "google", returnTo: pending.silent ? (pending.returnTo ?? null) : null };
  }

  const code = params.get("code");
  if (!code || !pending.verifier) throw new AuthError(mark("Connexion refusée ou annulée."));
  const tokens = await msToken({ grant_type: "authorization_code", code, code_verifier: pending.verifier, redirect_uri: redirectUri() });
  saveTokens(tokens);
  return { provider: "onedrive", returnTo: null };
}

async function msToken(body: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`${MS_AUTHORITY}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: MICROSOFT_CLIENT_ID, scope: MS_SCOPE, ...body }),
  });
  if (!res.ok) throw new AuthError(mark("Reconnectez OneDrive pour reprendre la copie."));
  const j = (await res.json()) as { access_token: string; expires_in: number; refresh_token?: string };
  return { provider: "onedrive", accessToken: j.access_token, expiresAt: Date.now() + j.expires_in * 1000, refreshToken: j.refresh_token };
}

/** Jeton valide pour le service connecté, renouvelé si possible. Lève AuthError s'il faut se reconnecter. */
export async function accessToken(provider: ProviderId): Promise<string> {
  const bridge = desktop();
  if (provider === "google" && bridge) {
    const token = await bridge.google.token(); // une panne d'Internet reste une erreur ordinaire
    if (!token) throw new AuthError(mark("Reconnectez votre cloud pour reprendre la copie."));
    return token;
  }
  const t = readTokens();
  if (!t || t.provider !== provider) throw new AuthError(mark("Reconnectez votre cloud pour reprendre la copie."));
  if (t.expiresAt - 60_000 > Date.now()) return t.accessToken;
  if (provider === "onedrive" && t.refreshToken) {
    try {
      const fresh = await msToken({ grant_type: "refresh_token", refresh_token: t.refreshToken });
      saveTokens({ ...fresh, refreshToken: fresh.refreshToken ?? t.refreshToken });
      return fresh.accessToken;
    } catch {
      // jeton de renouvellement expiré : reconnexion nécessaire
    }
  }
  throw new AuthError(mark("Reconnectez votre cloud pour reprendre la copie."));
}

/** Le jeton a été refusé par le service : on l'oublie pour proposer la reconnexion. */
export function expireToken(): void {
  const t = readTokens();
  if (t) saveTokens({ ...t, expiresAt: 0, refreshToken: t.provider === "onedrive" ? t.refreshToken : undefined });
}

export function forgetTokens(): void {
  saveTokens(null);
  void desktop()?.google.logout().catch(() => undefined);
}

const RENEW_KEY = "cloud-renouvellement";

/**
 * À l'ouverture : si le jeton Google a expiré, part le redemander discrètement (prompt=none) et renvoie true.
 * Au plus une tentative toutes les 10 minutes, pour ne jamais tourner en boucle.
 */
export function renewSilently(provider: ProviderId): boolean {
  if (provider !== "google" || desktop() || typeof window === "undefined") return false;
  if (window.location.pathname === OAUTH_REDIRECT_PATH) return false;
  const t = readTokens();
  if (!t || t.provider !== "google" || t.expiresAt - 60_000 > Date.now()) return false;
  const last = Number(Storage.getItemSync(RENEW_KEY) ?? "0");
  if (Date.now() - last < 10 * 60 * 1000) return false;
  Storage.setItemSync(RENEW_KEY, String(Date.now()));
  void startLogin("google", { silent: true, returnTo: window.location.pathname + window.location.search });
  return true;
}
