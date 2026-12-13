// Peças puras da integração com o Spotify, testáveis fora do navegador.
import type { TrackInput } from "./protocol.ts";

export type SpotifyLink = { kind: "track" | "playlist" | "album"; id: string };

/** Aceita links open.spotify.com (com ou sem /intl-xx/) e URIs spotify:tipo:id. */
export function parseSpotifyLink(input: string): SpotifyLink | null {
  const s = input.trim();
  const uri = /^spotify:(track|playlist|album):([A-Za-z0-9]{22})$/.exec(s);
  if (uri) return { kind: uri[1] as SpotifyLink["kind"], id: uri[2]! };
  try {
    const u = new URL(s);
    if (u.hostname !== "open.spotify.com") return null;
    const m = /^\/(?:intl-[a-z-]+\/)?(track|playlist|album)\/([A-Za-z0-9]{22})(?:\/|$)/.exec(u.pathname);
    if (m) return { kind: m[1] as SpotifyLink["kind"], id: m[2]! };
  } catch {
    /* não é URL */
  }
  return null;
}

/** Faixa como a Web API devolve (só os campos que usamos). */
export interface ApiTrack {
  type?: string;
  id?: string | null;
  name?: string;
  duration_ms?: number;
  is_local?: boolean;
  artists?: { name?: string }[];
  album?: { images?: { url?: string; width?: number | null }[] };
}

/**
 * Converte uma faixa da Web API no item da lista do DJ. Episódios, arquivos locais e faixas
 * sem id ficam de fora (null). `albumImages` serve para faixas de álbum, que vêm sem capa.
 */
export function toTrackInput(t: ApiTrack | null | undefined, albumImages?: ApiTrack["album"]): TrackInput | null {
  if (!t || (t.type && t.type !== "track") || t.is_local || !t.id || !t.name || typeof t.duration_ms !== "number") return null;
  const images = t.album?.images ?? albumImages?.images ?? [];
  // A menor capa com pelo menos 200 px (a lista vem da maior para a menor).
  const image = [...images].reverse().find((i) => (i.width ?? 0) >= 200)?.url ?? images[0]?.url;
  const artist = (t.artists ?? []).map((a) => a.name).filter(Boolean).join(", ");
  return {
    provider: "spotify",
    source: t.id,
    title: t.name,
    duration: t.duration_ms,
    ...(artist ? { artist } : {}),
    ...(image ? { image } : {}),
  };
}

/** Link de volta para a faixa no Spotify (exigido pela política junto da capa e do nome). */
export function spotifyTrackUrl(id: string): string {
  return `https://open.spotify.com/track/${encodeURIComponent(id)}`;
}
