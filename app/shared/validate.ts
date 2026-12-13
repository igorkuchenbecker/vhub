// Validação de entradas que vêm do cliente. Usada no servidor (autoridade) e no cliente (avisos).
import {
  ACCESSORIES,
  SPECIES,
  type Accessory,
  type LiveProvider,
  type Profile,
  type Species,
  type TrackInput,
} from "./protocol.ts";

export const MAX_NAME = 24;
export const MAX_TITLE = 120;
export const MAX_CHAT = 500;
export const MAX_PLAYLIST = 50;
/** Faixas acima de 2 h não entram (evita uma faixa "eterna" travar o rodízio). */
export const MAX_TRACK_MS = 2 * 3600_000;

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
/** Logins da Twitch: letras, números e "_", até 25 caracteres. */
const TWITCH_LOGIN = /^[A-Za-z0-9_]{1,25}$/;
const LOCAL_ID = /^[a-z0-9-]{1,40}$/;
const COLOR = /^#[0-9a-f]{6}$/i;

export function cleanProfile(p: unknown): Profile {
  const o = (typeof p === "object" && p !== null ? p : {}) as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "";
  return {
    name: name || "anônimo",
    color: typeof o.color === "string" && COLOR.test(o.color) ? o.color.toLowerCase() : "#7ee0b0",
    species: (SPECIES as readonly unknown[]).includes(o.species) ? (o.species as Species) : "kid",
    accessory: (ACCESSORIES as readonly unknown[]).includes(o.accessory) ? (o.accessory as Accessory) : "none",
  };
}

/**
 * Valida um item de lista. Faixas locais só podem vir do catálogo do servidor
 * (`localCatalog`), para ninguém apontar a sala para um arquivo arbitrário.
 */
export function cleanTrackInput(t: unknown, localCatalog: ReadonlyMap<string, { title: string; duration: number }>): TrackInput | null {
  if (typeof t !== "object" || t === null) return null;
  const o = t as Record<string, unknown>;
  if (typeof o.source !== "string") return null;
  if (o.provider === "local") {
    if (!LOCAL_ID.test(o.source)) return null;
    const item = localCatalog.get(o.source);
    if (!item) return null;
    // Título e duração das faixas locais vêm do catálogo, não do cliente.
    return { provider: "local", source: o.source, title: item.title, duration: item.duration };
  }
  if (o.provider === "youtube") {
    if (!YOUTUBE_ID.test(o.source)) return null;
    if (typeof o.duration !== "number" || !Number.isFinite(o.duration) || o.duration <= 0 || o.duration > MAX_TRACK_MS) return null;
    const title = typeof o.title === "string" ? o.title.trim().slice(0, MAX_TITLE) : "";
    return { provider: "youtube", source: o.source, title: title || o.source, duration: Math.round(o.duration) };
  }
  return null;
}

export function validLiveChannel(provider: unknown, channel: unknown): { provider: LiveProvider; channel: string } | null {
  if (typeof channel !== "string") return null;
  if (provider === "youtube" && YOUTUBE_ID.test(channel)) return { provider, channel };
  if (provider === "twitch" && TWITCH_LOGIN.test(channel)) return { provider, channel: channel.toLowerCase() };
  return null;
}

export function cleanChat(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const t = text.trim().slice(0, MAX_CHAT);
  return t || null;
}
