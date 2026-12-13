// Login no Spotify de cada pessoa, direto do navegador (Authorization Code com PKCE).
// O servidor do vhub só informa o Client ID (público). Tokens ficam no localStorage deste
// navegador e só vão para accounts.spotify.com e api.spotify.com.
//
// Regras do Spotify (FATO VERIFICADO, docs do Spotify, 13/12/2026):
// - redirect URI em HTTPS, ou http em 127.0.0.1 com porta ("localhost" não é aceito);
// - com PKCE, qualquer porta em 127.0.0.1 serve, desde que o caminho bata com o cadastrado;
// - no tier Personal (antigo Development Mode), só até 5 contas cadastradas no Dashboard, e o
//   Web Playback SDK exige Spotify Premium.

export const SPOTIFY_CALLBACK_PATH = "/spotify/callback";

const SCOPES = [
  "streaming", // tocar no Web Playback SDK
  "user-read-email", // pedidos pelo SDK
  "user-read-private",
  "user-modify-playback-state", // mandar o SDK tocar a faixa da sala, na posição da sala
  "user-read-playback-state",
  "playlist-read-private", // listar e ler as playlists da pessoa
  "playlist-read-collaborative",
].join(" ");

const TOKEN_KEY = "vhub.spotify.token";
const PENDING_KEY = "vhub.spotify.pending";

interface StoredToken {
  access: string;
  refresh: string;
  /** Instante (ms, relógio local) em que o access token expira. */
  expiresAt: number;
  clientId: string;
}

interface Pending {
  verifier: string;
  state: string;
  clientId: string;
  redirectUri: string;
  /** Para onde voltar quando o login abre na mesma aba (popup bloqueado). */
  returnTo: string;
}

let clientIdPromise: Promise<string | null> | null = null;

/** Client ID configurado no servidor (SPOTIFY_CLIENT_ID), ou null se o Spotify estiver desligado. */
export function spotifyClientId(): Promise<string | null> {
  clientIdPromise ??= fetch("/api/config")
    .then((r) => (r.ok ? (r.json() as Promise<{ spotifyClientId?: string | null }>) : ({} as { spotifyClientId?: string | null })))
    .then((c) => (typeof c.spotifyClientId === "string" ? c.spotifyClientId : null))
    .catch(() => null);
  return clientIdPromise;
}

export function redirectUri(): string {
  return `${location.origin}${SPOTIFY_CALLBACK_PATH}`;
}

/** O Spotify recusa "localhost" na redirect URI: avisa para abrir por 127.0.0.1. */
export function localhostProblem(): string | null {
  if (location.hostname !== "localhost") return null;
  return `O Spotify não aceita "localhost". Abra o vhub por http://127.0.0.1:${location.port || "80"} para conectar.`;
}

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* modo privado: segue sem guardar */
  }
}

function randomString(bytes: number): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return base64url(a);
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** Há uma conta conectada (com o mesmo Client ID deste servidor)? */
export function isConnected(clientId: string): boolean {
  const t = read<StoredToken>(TOKEN_KEY);
  return Boolean(t && t.clientId === clientId);
}

export function disconnect(): void {
  write(TOKEN_KEY, null);
  notify();
}

const listeners = new Set<() => void>();
/** Avisa quando a conta conecta ou desconecta (inclusive pela janelinha de login). */
export function onAuthChange(fn: () => void): void {
  listeners.add(fn);
}
function notify(): void {
  for (const fn of listeners) fn();
}
addEventListener("storage", (e) => {
  if (e.key === TOKEN_KEY) notify();
});

/**
 * Abre o login do Spotify numa janelinha (a sala continua tocando). Se o navegador bloquear a
 * janelinha, o login abre nesta aba e volta para a sala depois.
 */
export async function connect(clientId: string): Promise<void> {
  const verifier = randomString(48);
  const pending: Pending = {
    verifier,
    state: randomString(16),
    clientId,
    redirectUri: redirectUri(),
    returnTo: location.pathname + location.search,
  };
  write(PENDING_KEY, pending);
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: pending.redirectUri,
    state: pending.state,
    code_challenge_method: "S256",
    code_challenge: await challenge(verifier),
  }).toString();
  const popup = window.open(url, "vhub-spotify", "popup,width=480,height=720");
  if (!popup) location.assign(url);
}

/**
 * Página /spotify/callback: troca o código pelo token e fecha a janelinha (ou volta para a sala).
 * Devolve o texto a mostrar se algo der errado.
 */
export async function handleCallback(): Promise<string | null> {
  const params = new URLSearchParams(location.search);
  const pending = read<Pending>(PENDING_KEY);
  write(PENDING_KEY, null);
  const finish = (): null => {
    if (window.opener && !window.opener.closed) {
      window.close();
      return null;
    }
    location.replace(pending?.returnTo || "/");
    return null;
  };
  if (params.get("error")) {
    if (params.get("error") === "access_denied") return finish();
    return `O Spotify recusou o login (${params.get("error")}).`;
  }
  const code = params.get("code");
  if (!pending || !code || params.get("state") !== pending.state) {
    return "Login do Spotify expirou ou veio de outra aba. Volte para a sala e tente de novo.";
  }
  try {
    const token = await tokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: pending.redirectUri,
      client_id: pending.clientId,
      code_verifier: pending.verifier,
    });
    save(token, pending.clientId);
  } catch (err) {
    return `Não deu para concluir o login do Spotify: ${(err as Error).message}`;
  }
  notify();
  return finish();
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const data = (await r.json().catch(() => ({}))) as Partial<TokenResponse> & { error?: string; error_description?: string };
  if (!r.ok || !data.access_token || typeof data.expires_in !== "number") {
    throw new Error(data.error_description || data.error || `erro ${r.status}`);
  }
  return data as TokenResponse;
}

function save(t: TokenResponse, clientId: string, previousRefresh = ""): StoredToken {
  const stored: StoredToken = {
    access: t.access_token,
    refresh: t.refresh_token || previousRefresh,
    expiresAt: Date.now() + t.expires_in * 1000,
    clientId,
  };
  write(TOKEN_KEY, stored);
  return stored;
}

let refreshing: Promise<string | null> | null = null;

/** Access token válido por pelo menos mais um minuto, renovando se preciso. null: não conectado. */
export function accessToken(): Promise<string | null> {
  const t = read<StoredToken>(TOKEN_KEY);
  if (!t) return Promise.resolve(null);
  if (t.expiresAt - Date.now() > 60_000) return Promise.resolve(t.access);
  refreshing ??= tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: t.clientId })
    .then((r) => save(r, t.clientId, t.refresh).access)
    .catch(() => {
      // Refresh recusado (revogado ou expirado): pede login de novo.
      disconnect();
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export class SpotifyApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Chamada à Web API com o token desta pessoa. */
export async function spotifyApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken();
  if (!token) throw new SpotifyApiError(401, "Conecte sua conta do Spotify.");
  const r = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
  });
  if (r.status === 204) return undefined as T;
  const data = (await r.json().catch(() => ({}))) as { error?: { message?: string; reason?: string } };
  if (!r.ok) throw new SpotifyApiError(r.status, explain(r.status, data.error?.message, data.error?.reason));
  return data as T;
}

function explain(status: number, message = "", reason = ""): string {
  if (status === 401) return "Sua sessão do Spotify expirou. Conecte de novo.";
  if (reason === "PREMIUM_REQUIRED" || /premium/i.test(message)) return "Tocar pelo vhub exige Spotify Premium.";
  // Tier Personal: só contas cadastradas em "User Management" no Dashboard.
  if (status === 403 && /registered|developer dashboard/i.test(message)) {
    return "Esta conta do Spotify não está liberada neste app. Peça a quem criou o app para cadastrá-la (até 5 contas).";
  }
  if (status === 404) return "O Spotify não encontrou isso ou não libera para apps (playlists criadas pelo próprio Spotify ficam de fora).";
  if (status === 429) return "O Spotify pediu para ir mais devagar. Tente daqui a pouco.";
  return message ? `Spotify: ${message}` : `O Spotify respondeu com erro ${status}.`;
}
