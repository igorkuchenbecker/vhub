// Cabine: conectar a conta do Spotify e pôr playlists, álbuns ou faixas na lista do DJ.
// As faixas entram com título, artistas, capa e duração lidos da Web API, com o token desta
// pessoa. Na sala, cada ouvinte toca a faixa na própria conta.
import type { Action, ServerMessage, TrackInput } from "../shared/protocol.ts";
import { parseSpotifyLink, toTrackInput, type ApiTrack } from "../shared/spotify.ts";
import { MAX_PLAYLIST, MAX_TITLE } from "../shared/validate.ts";
import type { RoomConnection } from "./connection.ts";
import { connect, disconnect, isConnected, localhostProblem, onAuthChange, spotifyApi, SpotifyApiError, spotifyClientId } from "./spotify-auth.ts";
import { REJECT_PT } from "./ui.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Mensagens grandes (50 faixas com nomes longos) vão em partes, abaixo do limite do WebSocket. */
const CHUNK = 25;

interface Page<T> {
  items?: T[];
  next?: string | null;
}

export function mountSpotifyPanel(conn: RoomConnection): (message: ServerMessage) => void {
  const status = $("sp-panel-status");
  const login = $("sp-login");
  const tools = $("sp-tools");
  const select = $<HTMLSelectElement>("sp-playlists");
  const input = $<HTMLInputElement>("sp-input");
  let clientId: string | null = null;
  let pending = new Set<string>();
  let loadedFor = "";

  function say(text: string): void {
    status.textContent = text;
  }

  async function render(): Promise<void> {
    clientId = await spotifyClientId();
    if (!clientId) {
      login.hidden = tools.hidden = true;
      say("O Spotify não está ligado neste servidor (falta SPOTIFY_CLIENT_ID). Veja o README.");
      return;
    }
    const connected = isConnected(clientId);
    login.hidden = connected;
    tools.hidden = !connected;
    const lh = localhostProblem();
    $<HTMLButtonElement>("sp-login-btn").disabled = Boolean(lh) && !connected;
    if (!connected) {
      loadedFor = "";
      say(lh ?? "");
      return;
    }
    if (loadedFor === clientId) return;
    loadedFor = clientId;
    say("");
    try {
      const me = await spotifyApi<{ display_name?: string | null; id?: string }>("/me");
      $("sp-who").textContent = `Conectado como ${me.display_name || me.id || "você"}.`;
      const lists = await spotifyApi<Page<{ id: string; name: string }>>("/me/playlists?limit=50");
      const items = (lists.items ?? []).filter((p) => p && /^[A-Za-z0-9]{22}$/.test(p.id));
      select.replaceChildren(...items.map((p) => new Option(p.name.slice(0, MAX_TITLE) || "Sem nome", p.id)));
      if (!items.length) select.append(new Option("Nenhuma playlist na sua conta", ""));
    } catch (err) {
      loadedFor = "";
      say(err instanceof SpotifyApiError ? err.message : "O Spotify não respondeu. Tente de novo em instantes.");
    }
  }

  $<HTMLButtonElement>("sp-login-btn").onclick = () => {
    if (clientId) void connect(clientId);
  };
  $<HTMLButtonElement>("sp-logout").onclick = () => disconnect();
  onAuthChange(() => void render());

  async function collect(kind: "track" | "playlist" | "album", id: string, space: number): Promise<TrackInput[]> {
    if (kind === "track") {
      const t = toTrackInput(await spotifyApi<ApiTrack>(`/tracks/${id}`));
      return t ? [t] : [];
    }
    const out: TrackInput[] = [];
    if (kind === "album") {
      const album = await spotifyApi<{ images?: { url?: string; width?: number | null }[]; tracks?: Page<ApiTrack> }>(`/albums/${id}`);
      for (const t of album.tracks?.items ?? []) {
        const clean = toTrackInput(t, { images: album.images });
        if (clean) out.push(clean);
      }
      return out.slice(0, space);
    }
    // Playlist: até 4 páginas de 50 (episódios e arquivos locais ficam de fora).
    let path: string | null = `/playlists/${id}/items?limit=50`;
    for (let page = 0; path && page < 4 && out.length < space; page++) {
      const data: Page<{ item?: ApiTrack | null; track?: ApiTrack | null }> = await spotifyApi(path);
      for (const entry of data.items ?? []) {
        // Desde fevereiro de 2026 a faixa vem em `item` (antes, `track`).
        const clean = toTrackInput(entry?.item ?? entry?.track);
        if (clean) out.push(clean);
      }
      path = data.next ? data.next.replace("https://api.spotify.com/v1", "") : null;
      if (path && !path.startsWith("/playlists/")) path = null;
    }
    return out.slice(0, space);
  }

  async function add(kind: "track" | "playlist" | "album", id: string): Promise<boolean> {
    const space = MAX_PLAYLIST - conn.playlist.length;
    if (space <= 0) {
      say(`Sua lista está cheia (${MAX_PLAYLIST} faixas). Remova alguma antes.`);
      return false;
    }
    if (!conn.connected) {
      say("Reconectando à sala. Tente novamente em instantes.");
      return false;
    }
    say("Lendo do Spotify…");
    let tracks: TrackInput[];
    try {
      tracks = await collect(kind, id, space);
    } catch (err) {
      say(err instanceof SpotifyApiError ? err.message : "O Spotify não respondeu. Tente de novo em instantes.");
      return false;
    }
    if (!tracks.length) {
      say("Nada para adicionar: só músicas entram (podcasts e arquivos locais ficam de fora).");
      return false;
    }
    pending = new Set();
    for (let i = 0; i < tracks.length; i += CHUNK) {
      const action: Action = { type: "append-tracks", tracks: tracks.slice(i, i + CHUNK) };
      pending.add(conn.act(action));
    }
    say(`${tracks.length} ${tracks.length === 1 ? "faixa adicionada" : "faixas adicionadas"} à sua lista.${tracks.length === space ? " A lista encheu." : ""}`);
    return true;
  }

  $<HTMLFormElement>("sp-form").onsubmit = async (event) => {
    event.preventDefault();
    const link = parseSpotifyLink(input.value);
    if (!link) {
      say("Cole um link do Spotify de playlist, álbum ou faixa (open.spotify.com/...).");
      return;
    }
    if (await add(link.kind, link.id)) input.value = "";
  };
  $<HTMLButtonElement>("sp-add-playlist").onclick = () => {
    if (select.value) void add("playlist", select.value);
  };

  void render();
  return (message) => {
    if (message.type === "rejected" && pending.has(message.actionId)) say(REJECT_PT[message.reason]);
  };
}
