// Validação de entradas que vêm do cliente. Usada no servidor (autoridade) e no cliente (avisos).
import { cleanEquipped, COSMETICS, equippedShapeOk, type Equipped } from "./cosmetics.ts";
import {
  ACCESSORIES,
  COLORS,
  DEFAULT_COLOR,
  SPECIES,
  type Accessory,
  type LiveProvider,
  type Profile,
  type ProfileColor,
  type SkipVoteSettings,
  type Species,
  type TrackInput,
} from "./protocol.ts";

export const MAX_NAME = 24;
export const MAX_TITLE = 120;
export const MAX_CHAT = 500;
export const MAX_PLAYLIST = 50;
/** Fila colaborativa: até quantos pedidos a sala guarda, e quantos cada pessoa pode ter esperando. */
export const MAX_REQUESTS = 40;
export const MAX_REQUESTS_PER_MEMBER = 3;
/** Faixas acima de 2 h não entram (evita uma faixa "eterna" travar o rodízio). */
export const MAX_TRACK_MS = 2 * 3600_000;
/** Duração usada para um vídeo até o player do DJ informar a real. */
export const PROVISIONAL_TRACK_MS = 10 * 60_000;

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
/** Logins da Twitch: letras, números e "_", até 25 caracteres. */
const TWITCH_LOGIN = /^[A-Za-z0-9_]{1,25}$/;
const LOCAL_ID = /^[a-z0-9-]{1,40}$/;
/** Ids do Spotify são base62 com 22 caracteres. */
export const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
/** Capas vêm do CDN de imagens do Spotify; nada de URL arbitrária na tela dos outros. */
const SPOTIFY_IMAGE = /^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]{16,64}$/;
const CONTROL = /[\u0000-\u001f\u007f]/g;

function normalizeName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(CONTROL, "").replace(/\s+/g, " ").trim();
}

function allowedColor(c: unknown): ProfileColor | null {
  if (typeof c !== "string") return null;
  const low = c.toLowerCase();
  return (COLORS as readonly string[]).includes(low) ? (low as ProfileColor) : null;
}

export function cleanProfile(p: unknown): Profile {
  const o = (typeof p === "object" && p !== null ? p : {}) as Record<string, unknown>;
  const name = normalizeName(o.name).slice(0, MAX_NAME);
  return {
    name: name || "anônimo",
    color: allowedColor(o.color) ?? DEFAULT_COLOR,
    species: (SPECIES as readonly unknown[]).includes(o.species) ? (o.species as Species) : "kid",
    accessory: (ACCESSORIES as readonly unknown[]).includes(o.accessory) ? (o.accessory as Accessory) : "none",
    ...withEquipped(o.equipped),
  };
}

/** Itens conhecidos no slot certo (a posse é conferida no servidor). Vazio = sem o campo. */
function withEquipped(input: unknown): { equipped?: Equipped } {
  if (!equippedShapeOk(input)) return {};
  const e = cleanEquipped(input, new Set(COSMETICS.map((c) => c.id)));
  return Object.keys(e).length ? { equipped: e } : {};
}

export function validateProfile(p: unknown): Profile | null {
  if (typeof p !== "object" || p === null) return null;
  const o = p as Record<string, unknown>;
  const name = normalizeName(o.name);
  if (!name || name.length > MAX_NAME) return null;
  const color = allowedColor(o.color);
  if (!color) return null;
  if (!(SPECIES as readonly unknown[]).includes(o.species)) return null;
  if (!(ACCESSORIES as readonly unknown[]).includes(o.accessory)) return null;
  if (!equippedShapeOk(o.equipped)) return null;
  return {
    name,
    color,
    species: o.species as Species,
    accessory: o.accessory as Accessory,
    ...withEquipped(o.equipped),
  };
}

export function validateSkipVoteSettings(
  input: { enabled?: unknown; ratio?: unknown; minVotes?: unknown },
  current: SkipVoteSettings,
): SkipVoteSettings | null {
  if (typeof input.enabled !== "boolean") return null;
  let ratio = current.ratio;
  if (input.ratio !== undefined) {
    if (typeof input.ratio !== "number" || !Number.isFinite(input.ratio) || input.ratio < 0.3 || input.ratio > 1) {
      return null;
    }
    ratio = Math.round(input.ratio * 100) / 100;
  }
  let minVotes = current.minVotes;
  if (input.minVotes !== undefined) {
    if (typeof input.minVotes !== "number" || !Number.isInteger(input.minVotes) || input.minVotes < 2 || input.minVotes > 10) {
      return null;
    }
    minVotes = input.minVotes;
  }
  return { enabled: input.enabled, ratio, minVotes };
}

/**
 * Valida um item de lista. Faixas locais só podem vir do catálogo do servidor
 * (`localCatalog`), para ninguém apontar a sala para um arquivo arbitrário.
 */
export interface CleanTrack {
  title: string;
  duration: number;
  provider: TrackInput["provider"];
  source: string;
  durationKnown: boolean;
  artist?: string;
  image?: string;
}

export function cleanTrackInput(t: unknown, localCatalog: ReadonlyMap<string, { title: string; duration: number }>): CleanTrack | null {
  if (typeof t !== "object" || t === null) return null;
  const o = t as Record<string, unknown>;
  if (typeof o.source !== "string") return null;
  if (o.provider === "local") {
    if (!LOCAL_ID.test(o.source)) return null;
    const item = localCatalog.get(o.source);
    if (!item) return null;
    // Título e duração das faixas locais vêm do catálogo, não do cliente.
    return { provider: "local", source: o.source, title: item.title, duration: item.duration, durationKnown: true };
  }
  if (o.provider === "youtube") {
    if (!YOUTUBE_ID.test(o.source)) return null;
    const title = typeof o.title === "string" ? o.title.trim().slice(0, MAX_TITLE) : "";
    if (o.duration === undefined || o.duration === null) {
      return { provider: "youtube", source: o.source, title: title || `YouTube ${o.source}`, duration: PROVISIONAL_TRACK_MS, durationKnown: false };
    }
    if (!validDuration(o.duration)) return null;
    return { provider: "youtube", source: o.source, title: title || `YouTube ${o.source}`, duration: Math.round(o.duration), durationKnown: true };
  }
  if (o.provider === "spotify") {
    // A Web API sempre informa título e duração: sem eles a faixa não entra.
    if (!SPOTIFY_ID.test(o.source)) return null;
    const title = cleanTitle(o.title);
    if (!title || !validDuration(o.duration)) return null;
    const clean: CleanTrack = { provider: "spotify", source: o.source, title, duration: Math.round(o.duration), durationKnown: true };
    const artist = cleanTitle(o.artist);
    if (artist) clean.artist = artist;
    if (typeof o.image === "string" && SPOTIFY_IMAGE.test(o.image)) clean.image = o.image;
    return clean;
  }
  return null;
}

export function validDuration(d: unknown): d is number {
  return typeof d === "number" && Number.isFinite(d) && d >= 1000 && d <= MAX_TRACK_MS;
}

export function cleanTitle(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const s = t.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE);
  return s || null;
}

export function validLiveChannel(provider: unknown, channel: unknown): { provider: LiveProvider; channel: string } | null {
  if (typeof channel !== "string") return null;
  if (provider === "youtube" && YOUTUBE_ID.test(channel)) return { provider, channel };
  if (provider === "twitch" && TWITCH_LOGIN.test(channel)) return { provider, channel: channel.toLowerCase() };
  return null;
}

/** Nome da sala na lista de salas abertas (ADR 0018). */
export const MAX_ROOM_NAME = 40;
export function cleanRoomName(raw: unknown): string {
  return normalizeName(raw).slice(0, MAX_ROOM_NAME);
}

export function cleanChat(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const t = text.trim().slice(0, MAX_CHAT);
  return t || null;
}
