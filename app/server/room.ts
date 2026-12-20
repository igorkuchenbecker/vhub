// Regras de uma sala do vhub. Puro: sem rede e sem relógio implícito (o `now` vem de fora),
// para ser testável. Cada operação devolve as mensagens que o servidor deve enviar.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  DEFAULT_SKIP_VOTE,
  MAX_PAUSE_MS,
  GESTURES,
  REACTIONS,
  ROOM_DJ,
  SKIP_VOTE_DELAY_MS,
  SKIP_VOTE_JOIN_AGE_MS,
  type Action,
  type LiveChannel,
  type OpenRoom,
  type Member,
  type Playback,
  type Profile,
  type Reaction,
  type RejectReason,
  type Role,
  type RoomKind,
  type RoomState,
  type ServerMessage,
  type SkipVoteSettings,
  type SongRequest,
  type Track,
} from "../shared/protocol.ts";
import { expectedPosition, skipVotesNeeded } from "../shared/playback.ts";
import { findPath, GRID, inShape, isShape, walkAt, type RoomShape, type Tile } from "../shared/iso.ts";
import {
  canHang,
  canPlace,
  coversOf,
  floorMap,
  isCover,
  placeOf,
  type Rot,
  FURNI_BY_KIND,
  MAX_FURNI_PER_OWNER_IN_ROOM,
  MAX_FURNI_PER_ROOM,
  tileKey,
  walkable,
  type FurniKind,
  type PlacedFurni,
  type StoredFurni,
} from "../shared/furniture.ts";
import {
  cleanChat,
  cleanProfile,
  cleanTitle,
  cleanTrackInput,
  MAX_PLAYLIST,
  MAX_REQUESTS,
  MAX_REQUESTS_PER_MEMBER,
  cleanRoomName,
  validateProfile,
  validateSkipVoteSettings,
  validDuration,
  validLiveChannel,
} from "../shared/validate.ts";
import { makeLimiters, type LimitKind, type RateLimiter } from "./rate.ts";
import { SeatXp, type XpReason, type XpSnapshot } from "./xp.ts";
import { XP_RULES } from "../shared/xp.ts";
import { cleanEquipped } from "../shared/cosmetics.ts";

/** Quanto tempo (ms) quem caiu continua na sala como "ausente", com lugar e vez guardados. */
export const RECONNECT_GRACE = 30_000;
/**
 * Depois de um reinício do servidor (ADR 0014), quanto tempo (ms) cada vaga espera a pessoa voltar.
 * Maior que RECONNECT_GRACE porque `npm run public` refaz o build antes de subir.
 */
export const RESTART_GRACE = 3 * 60_000;
export const MAX_MEMBERS = 50;
export const MAX_DJS = 50;
const MAX_SEEN_ACTIONS = 2_000;

/** Destino de uma mensagem: `to` = id do membro, ou null para todos (menos `except`). */
export interface Out {
  to: string | null;
  except?: string;
  msg: ServerMessage;
}

export interface LocalTrackInfo {
  title: string;
  duration: number;
}

interface Seat {
  member: Member;
  resumeKey: string;
  connected: boolean;
  /** Até quando a vaga de quem caiu fica guardada (ms). */
  awayUntil: number;
  playlist: Track[];
  limits: Record<LimitKind, RateLimiter>;
  xp: SeatXp;
  /** Cosméticos comprados (ADR 0012); só eles podem ser equipados. */
  owned: Set<string>;
  /** Perfil salvo de quem está na vaga (ADR 0011): dono dos móveis que colocar (ADR 0016). */
  profileId?: string;
}

/**
 * Inventário de móveis (ADR 0016), guardado no SQLite dos perfis. A sala só pede para marcar um item
 * como colocado nela ou devolvê-lo; quem implementa é o ProfileStore.
 */
export interface FurniBank {
  /** Tipo do item, se ele é deste perfil e está guardado (fora de qualquer sala). */
  peek(itemId: string, profileId: string): FurniKind | null;
  /** Marca o item como colocado nesta sala. false se ele mudou de dono ou já saiu do inventário. */
  claim(itemId: string, profileId: string, roomId: string): boolean;
  /** Devolve o item ao inventário do dono. */
  release(itemId: string): void;
  list(profileId: string): StoredFurni[];
}

/** Etiqueta pública do perfil: resumo do id, que não deixa voltar a ele. */
export function profileTag(profileId: string): string {
  return createHash("sha256").update(`vhub-tag:${profileId}`).digest("hex").slice(0, 12);
}

/** Uma vaga como fica guardada no disco (ADR 0014). */
export interface SeatSnapshot {
  member: Member;
  resumeKey: string;
  playlist: Track[];
  owned: string[];
  xp: XpSnapshot;
  profileId?: string;
}

/**
 * Tudo o que a sala precisa para voltar igual depois de um reinício do servidor (ADR 0014). Só JSON.
 * Fica de fora o que é da conexão (limites de frequência, ações já vistas, quem está online).
 */
export interface RoomSnapshot {
  v: 1;
  id: string;
  kind: RoomKind;
  code: string;
  ownerKey: string;
  version: number;
  playback: Playback | null;
  djQueue: string[];
  requests: SongRequest[];
  lastTurn: "dj" | "room";
  live: LiveChannel | null;
  votes: { woot: string[]; meh: string[] };
  skipVotes: string[];
  skipVote: SkipVoteSettings;
  kicked: string[];
  seats: SeatSnapshot[];
  /** Móveis colocados (ADR 0016). Ausente em salas guardadas antes da sala isométrica. */
  furni?: PlacedFurni[];
  /** ADR 0018 (opcionais: salas guardadas antes disso voltam sem nome e fora da lista). */
  name?: string;
  listed?: boolean;
  home?: boolean;
  /** Formato da sala (ADR 0026). Ausente = quadrada. */
  shape?: RoomShape;
}

export type JoinResult =
  | { ok: true; memberId: string; resumed: boolean; out: Out[] }
  | { ok: false; reason: "full" | "kicked" };

export interface RoomOptions {
  id: string;
  kind: RoomKind;
  code: string;
  ownerKey: string;
  catalog: ReadonlyMap<string, LocalTrackInfo>;
  random?: () => number;
  /** Encurta os tempos do XP (1/30: 5 min viram 10 s), para testar. Padrão 1. */
  xpScale?: number;
  /** Inventário de móveis (ADR 0016). Sem ele, não dá para colocar móveis (só mexer nos que já estão). */
  bank?: FurniBank;
  /** Quarto de um perfil (ADR 0018), com nome e lista guardados no perfil. */
  home?: boolean;
  name?: string;
  listed?: boolean;
  /** Formato da sala (ADR 0026), escolhido ao criar o quarto. */
  shape?: RoomShape;
}

export function newSecret(bytes = 16): string {
  return randomBytes(bytes).toString("base64url");
}

/** Compara segredos sem vazar, pelo tempo de resposta, quantos caracteres batem. */
export function sameSecret(given: unknown, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Ações que contam como "fez algo na sala" para o XP de tempo. */
const ACTIVE_ACTIONS: ReadonlySet<string> = new Set([
  "chat", "react", "gesture", "move", "place-furni", "move-furni", "vote", "vote-skip", "vote-request", "request-track", "join-djs", "append-track", "append-tracks",
]);

export class Room {
  readonly id: string;
  readonly kind: RoomKind;
  code: string;
  private readonly ownerKey: string;
  private readonly catalog: ReadonlyMap<string, LocalTrackInfo>;
  private readonly random: () => number;
  private readonly xpScale: number;
  private readonly bank: FurniBank | undefined;

  private version = 0;
  /** Móveis colocados na sala, por id (ADR 0016). */
  private furni = new Map<string, PlacedFurni>();
  private playback: Playback | null = null;
  private djQueue: string[] = [];
  private requests: SongRequest[] = [];
  /** De quem foi a última vez: a sala (pedidos) alterna com os DJs. */
  private lastTurn: "dj" | "room" = "room";
  private live: LiveChannel | null = null;
  private votes = { woot: new Set<string>(), meh: new Set<string>() };
  private skipVotes = new Set<string>();
  private skipVote: SkipVoteSettings = { ...DEFAULT_SKIP_VOTE };
  private seats = new Map<string, Seat>();
  private kicked = new Set<string>();
  private seen = new Set<string>();
  /** Último instante com alguém conectado (para o registro apagar salas vazias). */
  lastActive: number;
  /** ADR 0018: nome dado pelo dono, se aparece na lista de salas abertas e se é o quarto de alguém. */
  name = "";
  listed = false;
  readonly home: boolean;
  /** Formato da sala (ADR 0026); o dono troca com set-shape. */
  shape: RoomShape = "quadrada";

  constructor(opts: RoomOptions, now: number) {
    this.id = opts.id;
    this.kind = opts.kind;
    this.code = opts.code;
    this.ownerKey = opts.ownerKey;
    this.catalog = opts.catalog;
    this.random = opts.random ?? Math.random;
    this.xpScale = opts.xpScale ?? 1;
    this.bank = opts.bank;
    this.lastActive = now;
    this.home = opts.home ?? false;
    this.name = cleanRoomName(opts.name);
    this.listed = opts.listed ?? false;
    if (isShape(opts.shape)) this.shape = opts.shape;
  }

  // ---------- guardar e voltar (ADR 0014) ----------

  snapshot(): RoomSnapshot {
    const st = this.state();
    return {
      v: 1,
      id: this.id,
      kind: this.kind,
      code: this.code,
      ownerKey: this.ownerKey,
      version: this.version,
      playback: st.playback,
      djQueue: st.djQueue,
      requests: st.requests,
      lastTurn: this.lastTurn,
      live: st.live ? { ...st.live } : null,
      votes: st.votes,
      skipVotes: st.skipVotes,
      skipVote: st.skipVote,
      kicked: [...this.kicked],
      name: this.name,
      listed: this.listed,
      home: this.home,
      ...(this.shape !== "quadrada" ? { shape: this.shape } : {}),
      seats: [...this.seats.values()].map((s) => ({
        member: structuredClone(s.member),
        resumeKey: s.resumeKey,
        playlist: s.playlist.map((t) => ({ ...t })),
        owned: [...s.owned],
        xp: s.xp.snapshot(),
        ...(s.profileId ? { profileId: s.profileId } : {}),
      })),
      furni: this.furniList(),
    };
  }

  /**
   * Remonta a sala guardada. Todo mundo volta como "ausente", com a vaga guardada por `grace` ms: quem
   * reconectar nesse prazo (o navegador tenta sozinho) volta ao mesmo lugar, na mesma vez da fila.
   * A faixa continua no mesmo relógio, como se o servidor não tivesse parado.
   */
  static restore(snap: RoomSnapshot, opts: Pick<RoomOptions, "catalog" | "random" | "xpScale" | "bank">, now: number, grace = RESTART_GRACE): Room {
    const room = new Room({ id: snap.id, kind: snap.kind, code: snap.code, ownerKey: snap.ownerKey, home: snap.home === true, name: snap.name, listed: snap.listed === true, ...(isShape(snap.shape) ? { shape: snap.shape } : {}), ...opts }, now);
    room.version = snap.version + 1;
    room.playback = snap.playback;
    room.djQueue = [...snap.djQueue];
    room.requests = snap.requests.map((r) => ({ ...r, votes: [...r.votes] }));
    room.lastTurn = snap.lastTurn;
    room.live = snap.live;
    room.votes = { woot: new Set(snap.votes.woot), meh: new Set(snap.votes.meh) };
    room.skipVotes = new Set(snap.skipVotes);
    room.skipVote = { ...snap.skipVote };
    room.kicked = new Set(snap.kicked);
    for (const f of snap.furni ?? []) {
      if (room.fits(f.kind, f.x, f.y, f.rot)) room.furni.set(f.id, { ...f });
    }
    for (const s of snap.seats) {
      const xp = new SeatXp(now, room.xpScale);
      xp.restore(s.xp);
      const member: Member = { ...s.member, status: "away", xp: xp.total };
      room.settle(member);
      room.seats.set(member.id, {
        member,
        resumeKey: s.resumeKey,
        connected: false,
        awayUntil: now + grace,
        playlist: s.playlist.map((t) => ({ ...t })),
        limits: makeLimiters(),
        xp,
        owned: new Set(s.owned),
        ...(s.profileId ? { profileId: s.profileId } : {}),
      });
    }
    return room;
  }

  // ---------- leitura ----------

  state(): RoomState {
    return {
      kind: this.kind,
      version: this.version,
      playback: this.playback ? { ...this.playback, ...(this.playback.paused ? { paused: { ...this.playback.paused } } : {}) } : null,
      djQueue: [...this.djQueue],
      votes: { woot: [...this.votes.woot], meh: [...this.votes.meh] },
      skipVotes: [...this.skipVotes],
      skipVote: { ...this.skipVote },
      requests: this.requests.map((r) => ({ ...r, votes: [...r.votes] })),
      live: this.live,
      ...(this.name ? { name: this.name } : {}),
      ...(this.listed ? { listed: true } : {}),
      ...(this.home ? { home: true } : {}),
      ...(this.shape !== "quadrada" ? { shape: this.shape } : {}),
    };
  }

  /** Como a sala aparece na lista de salas abertas (ADR 0018). */
  openInfo(): OpenRoom {
    const owner = [...this.seats.values()].find((s) => s.member.role === "owner")?.member;
    return {
      code: this.code,
      kind: this.kind,
      name: this.name || (owner ? `Sala de ${owner.name}` : "Sala sem nome"),
      home: this.home,
      ownerName: owner?.name ?? "",
      ...(owner ? { ownerAvatar: { color: owner.color, species: owner.species, accessory: owner.accessory } } : {}),
      people: this.connectedCount(),
      ...(this.playback && !this.playback.paused ? { playing: this.playback.track.title } : this.live ? { playing: "Ao vivo" } : {}),
    };
  }

  members(): Member[] {
    return [...this.seats.values()].map((s) => ({ ...s.member }));
  }

  member(id: string): Member | undefined {
    const s = this.seats.get(id);
    return s ? { ...s.member } : undefined;
  }

  /** Cabe aqui? Móvel de chão pelo mapa do piso; item de parede pela parede (ADR 0025). */
  private fits(kind: FurniKind, x: number, y: number, rot: Rot, ignoreId?: string): boolean {
    if (!FURNI_BY_KIND.has(kind)) return false;
    if (placeOf(kind) === "wall") return canHang(this.furni.values(), kind, x, y, rot, ignoreId, this.shape);
    return canPlace(floorMap(this.furni.values(), ignoreId, this.shape), kind, x, y, rot);
  }

  furniList(): PlacedFurni[] {
    return [...this.furni.values()].map((f) => ({ ...f }));
  }

  /**
   * Depois de um reinício (ADR 0016): fica só com os móveis que o banco diz que estão nesta sala.
   * Devolve a lista nova para todos, se algo saiu.
   */
  keepFurni(ids: ReadonlySet<string>): Out[] {
    let changed = false;
    for (const id of [...this.furni.keys()]) {
      if (ids.has(id)) continue;
      this.furni.delete(id);
      changed = true;
    }
    return changed ? [this.furniOut()] : [];
  }

  playlist(id: string): Track[] {
    return [...(this.seats.get(id)?.playlist ?? [])];
  }

  /** XP do perfil salvo (ADR 0011) passa a valer nesta vaga. Devolve o membro atualizado para todos. */
  loadXp(memberId: string, snap: XpSnapshot): Out[] {
    const s = this.seats.get(memberId);
    if (!s) return [];
    s.xp.restore(snap);
    s.member.xp = s.xp.total;
    return [this.memberOut(s.member)];
  }

  /** Item que saiu numa troca (ADR 0019): deixa de poder ser equipado e sai do bicho se estava nele. */
  removeOwned(memberId: string, itemId: string): Out[] {
    const s = this.seats.get(memberId);
    if (!s || !s.owned.delete(itemId)) return [];
    const eq = s.member.equipped;
    const slot = eq && (Object.keys(eq) as (keyof typeof eq)[]).find((k) => eq[k] === itemId);
    if (!eq || !slot) return [];
    delete eq[slot];
    if (!Object.keys(eq).length) delete s.member.equipped;
    return [this.memberOut(s.member)];
  }

  isConnected(memberId: string): boolean {
    return this.seats.get(memberId)?.connected ?? false;
  }

  /** Item comprado na loja: passa a poder ser equipado nesta vaga. */
  addOwned(memberId: string, itemId: string): void {
    this.seats.get(memberId)?.owned.add(itemId);
  }

  xpSnapshot(memberId: string): XpSnapshot | undefined {
    return this.seats.get(memberId)?.xp.snapshot();
  }

  isOwnerKey(key: string | undefined): boolean {
    return key !== undefined && sameSecret(key, this.ownerKey);
  }

  canResume(resume: { memberId: string; key: string } | undefined): boolean {
    if (!resume || this.kicked.has(resume.memberId)) return false;
    const seat = this.seats.get(resume.memberId);
    return seat !== undefined && sameSecret(resume.key, seat.resumeKey);
  }

  connectedCount(): number {
    let n = 0;
    for (const s of this.seats.values()) if (s.connected) n++;
    return n;
  }

  /** Mensagem de boas-vindas para quem acabou de entrar. */
  welcome(memberId: string, now: number): ServerMessage {
    const s = this.seats.get(memberId)!;
    return {
      type: "welcome",
      you: { memberId, resumeKey: s.resumeKey, role: s.member.role },
      serverNow: now,
      room: this.state(),
      members: this.members(),
      playlist: this.playlist(memberId),
      ...(s.member.role === "owner" ? { code: this.code } : {}),
      furni: this.furniList(),
    };
  }

  // ---------- entrada e saída ----------

  join(
    profileInput: unknown,
    now: number,
    resume?: { memberId: string; key: string },
    ownerKey?: string,
    owned: ReadonlySet<string> = new Set(),
    /** Curtidas já guardadas no perfil (ADR 0015). */
    likes = 0,
    /** Perfil salvo (ADR 0011): dono dos móveis que a pessoa colocar (ADR 0016). */
    profileId?: string,
  ): JoinResult {
    this.lastActive = now;
    if (resume && this.kicked.has(resume.memberId)) return { ok: false, reason: "kicked" };
    const existing = resume ? this.seats.get(resume.memberId) : undefined;
    if (existing && resume && existing.resumeKey === resume.key) {
      existing.connected = true;
      existing.member.status = "listening";
      existing.xp.touch(now);
      return { ok: true, memberId: existing.member.id, resumed: true, out: [{ to: null, except: existing.member.id, msg: { type: "member", member: { ...existing.member } } }] };
    }
    if (this.seats.size >= MAX_MEMBERS) return { ok: false, reason: "full" };

    const profile: Profile = cleanProfile(profileInput);
    const role: Role = this.isOwnerKey(ownerKey) ? "owner" : "member";
    const spot = this.spawnPoint();
    const id = randomUUID().slice(0, 8);
    const member: Member = {
      id,
      ...profile,
      role,
      status: "listening",
      muted: false,
      joinedAt: now,
      x: spot.x,
      y: spot.y,
      fromX: spot.x,
      fromY: spot.y,
      t0: now,
      xp: 0,
    };
    if (likes > 0) member.likes = likes;
    if (profileId) member.tag = profileTag(profileId);
    delete member.equipped;
    const equipped = cleanEquipped(profile.equipped, owned);
    if (Object.keys(equipped).length) member.equipped = equipped;
    this.seats.set(id, { member, resumeKey: newSecret(), connected: true, awayUntil: 0, playlist: [], limits: makeLimiters(), xp: new SeatXp(now, this.xpScale), owned: new Set(owned), ...(profileId ? { profileId } : {}) });
    return { ok: true, memberId: id, resumed: false, out: [{ to: null, except: id, msg: { type: "member-joined", member: { ...member } } }] };
  }

  /** A conexão caiu: a pessoa fica "ausente" e mantém lugar e vez por RECONNECT_GRACE. */
  disconnect(memberId: string, now: number): Out[] {
    const s = this.seats.get(memberId);
    if (!s || !s.connected) return [];
    s.connected = false;
    s.awayUntil = now + RECONNECT_GRACE;
    s.member.status = "away";
    if (this.connectedCount() === 0) this.lastActive = now;
    const out: Out[] = [{ to: null, msg: { type: "member", member: { ...s.member } } }];
    this.recheckSkipVotes(now, out, this.skipVotes.delete(memberId));
    return out;
  }

  /** Chamado periodicamente: termina faixas e remove quem passou do prazo de volta. */
  tick(now: number): Out[] {
    const out: Out[] = [];
    if (this.connectedCount() > 0) this.lastActive = now;
    for (const s of [...this.seats.values()]) {
      if (!s.connected && now >= s.awayUntil) out.push(...this.removeMember(s.member.id, now));
    }
    // XP de tempo na sala: só quem está conectado, não ausente e fez algo há pouco (SeatXp).
    const eligible = this.connectedCount() >= XP_RULES.minPeople;
    for (const s of this.seats.values()) {
      if (!s.connected) continue;
      this.grant(s, s.xp.tickTime(now, eligible && s.member.status !== "away"), "time", out);
    }
    let pb = this.playback;
    if (pb?.paused && now >= pb.paused.until) {
      this.resumePlayback(pb.paused.until);
      out.push(this.roomOut());
      pb = this.playback;
    }
    if (pb && !pb.paused && now >= pb.startedAt + pb.track.duration) {
      this.finishCurrent(true, pb.startedAt + pb.track.duration, out);
      this.startNext(pb.startedAt + pb.track.duration, out);
      out.push(this.roomOut());
    }
    return out;
  }

  // ---------- ações ----------

  /**
   * Aplica uma ação de um membro. `actionId` deduplica reenvios; `baseVersion` só é exigido
   * por "skip". Devolve as mensagens a enviar e, se for o caso, quem deve ser desconectado.
   */
  act(memberId: string, actionId: string, baseVersion: number | undefined, action: Action, now: number): { out: Out[]; disconnect: string[] } {
    const seat = this.seats.get(memberId);
    const none = { out: [] as Out[], disconnect: [] as string[] };
    if (!seat || !seat.connected || typeof actionId !== "string" || actionId.length > 64) return none;
    const key = `${memberId}:${actionId}`;
    const reject = (reason: RejectReason) => ({
      out: reason === "duplicate" ? [] : [{ to: memberId, msg: { type: "rejected", actionId, reason } as ServerMessage }],
      disconnect: [] as string[],
    });
    if (this.seen.has(key)) return reject("duplicate");
    this.remember(key);
    if (typeof action !== "object" || action === null) return reject("invalid");

    const limit: LimitKind =
      action.type === "chat" ? "chat"
      : action.type === "react" || action.type === "gesture" ? "react"
      : action.type === "move" ? "move"
      : action.type === "update-profile" ? "profile"
      : "other";
    if (!seat.limits[limit].allow(now)) return reject("rate-limited");
    if (ACTIVE_ACTIONS.has(action.type)) seat.xp.touch(now);

    const me = seat.member;
    const isMod = me.role === "owner" || me.role === "mod";
    const music = this.kind === "music";
    const live = this.kind === "live";

    switch (action.type) {
      case "set-playlist": {
        if (!music) return reject("wrong-room-kind");
        if (!Array.isArray(action.tracks) || action.tracks.length > MAX_PLAYLIST) return reject("invalid");
        const tracks: Track[] = [];
        for (const t of action.tracks) {
          const clean = cleanTrackInput(t, this.catalog);
          if (!clean) return reject("invalid");
          tracks.push({ id: randomUUID().slice(0, 8), ...clean });
        }
        seat.playlist = tracks;
        return { out: this.playlistChanged(seat), disconnect: [] };
      }
      case "append-track": {
        if (!music) return reject("wrong-room-kind");
        if (seat.playlist.length >= MAX_PLAYLIST) return reject("invalid");
        const track = cleanTrackInput(action.track, this.catalog);
        if (!track) return reject("invalid");
        seat.playlist.push({ id: randomUUID().slice(0, 8), ...track });
        return { out: this.playlistChanged(seat), disconnect: [] };
      }
      case "append-tracks": {
        if (!music) return reject("wrong-room-kind");
        if (!Array.isArray(action.tracks) || action.tracks.length === 0 || action.tracks.length > MAX_PLAYLIST) return reject("invalid");
        const space = MAX_PLAYLIST - seat.playlist.length;
        if (space <= 0) return reject("invalid");
        const clean: Track[] = [];
        for (const t of action.tracks) {
          const track = cleanTrackInput(t, this.catalog);
          if (!track) return reject("invalid");
          clean.push({ id: randomUUID().slice(0, 8), ...track });
        }
        // Entra o que couber; o cliente avisa quantas ficaram de fora.
        seat.playlist.push(...clean.slice(0, space));
        return { out: this.playlistChanged(seat), disconnect: [] };
      }
      case "remove-track":
      case "prioritize-track": {
        if (!music) return reject("wrong-room-kind");
        const index = seat.playlist.findIndex((track) => track.id === action.trackId);
        if (index < 0) return reject("invalid");
        const [track] = seat.playlist.splice(index, 1);
        if (action.type === "prioritize-track" && track) seat.playlist.unshift(track);
        return { out: this.playlistChanged(seat), disconnect: [] };
      }
      case "join-djs": {
        if (!music) return reject("wrong-room-kind");
        if (seat.playlist.length === 0) return reject("invalid");
        if (this.djQueue.includes(memberId) || this.playback?.djId === memberId) return reject("invalid");
        if (this.djQueue.length >= MAX_DJS) return reject("invalid");
        this.djQueue.push(memberId);
        this.version++;
        const out: Out[] = [];
        if (!this.playback) this.startNext(now, out);
        out.push(this.roomOut());
        return { out, disconnect: [] };
      }
      case "leave-djs":
      case "remove-dj": {
        if (!music) return reject("wrong-room-kind");
        if (action.type === "remove-dj" && !isMod) return reject("forbidden");
        const out: Out[] = [];
        if (!this.leaveBooth(action.type === "remove-dj" ? action.memberId : memberId, now, out)) return reject("invalid");
        out.push(this.roomOut());
        return { out, disconnect: [] };
      }
      case "skip": {
        if (!music) return reject("wrong-room-kind");
        if (!this.playback) return reject("invalid");
        if (this.playback.djId !== memberId && this.playback.request?.by !== memberId && !isMod) return reject("forbidden");
        if (baseVersion !== this.version) return reject("stale");
        const out: Out[] = [];
        this.finishCurrent(true, now, out);
        this.startNext(now, out);
        out.push(this.roomOut());
        return { out, disconnect: [] };
      }
      case "report-meta": {
        if (!music) return reject("wrong-room-kind");
        const pb = this.playback;
        if (!pb || !this.canReportMeta(pb, memberId)) return reject("forbidden");
        if (pb.track.id !== action.trackId || pb.track.durationKnown || !validDuration(action.duration)) return reject("invalid");
        const title = cleanTitle(action.title);
        const duration = Math.round(action.duration);
        const fix = (t: Track): Track => ({ ...t, duration, durationKnown: true, ...(title ? { title } : {}) });
        this.playback = {
          ...pb,
          track: fix(pb.track),
          ...(pb.paused ? { paused: { ...pb.paused, position: Math.min(pb.paused.position, duration) } } : {}),
        };
        this.version++;
        if (pb.request) return { out: [this.roomOut()], disconnect: [] };
        seat.playlist = seat.playlist.map((t) => (t.id === pb.track.id ? fix(t) : t));
        return { out: [this.roomOut(), { to: memberId, msg: { type: "playlist", tracks: [...seat.playlist] } }], disconnect: [] };
      }
      case "vote": {
        if (!music) return reject("wrong-room-kind");
        if (!this.playback || (action.vote !== "woot" && action.vote !== "meh")) return reject("invalid");
        this.votes.woot.delete(memberId);
        this.votes.meh.delete(memberId);
        this.votes[action.vote].add(memberId);
        return { out: [this.roomOut()], disconnect: [] };
      }
      case "vote-skip": {
        if (!music) return reject("wrong-room-kind");
        if (!this.skipVote.enabled) return reject("unavailable");
        if (!this.playback) return reject("invalid");
        if (this.skipVotes.has(memberId)) {
          this.skipVotes.delete(memberId);
          return { out: [this.roomOut()], disconnect: [] };
        }
        if (me.status !== "listening") return reject("invalid");
        if (now - me.joinedAt < SKIP_VOTE_JOIN_AGE_MS) return reject("invalid");
        if (expectedPosition(this.playback, now) < SKIP_VOTE_DELAY_MS) return reject("invalid");
        this.skipVotes.add(memberId);
        const out: Out[] = [];
        this.maybeSkipByVotes(now, out);
        out.push(this.roomOut());
        return { out, disconnect: [] };
      }
      case "set-skip-vote": {
        if (!music) return reject("wrong-room-kind");
        if (me.role !== "owner") return reject("forbidden");
        const next = validateSkipVoteSettings(action, this.skipVote);
        if (!next) return reject("invalid");
        this.skipVote = next;
        const out: Out[] = [];
        if (!next.enabled) this.skipVotes.clear();
        else if (this.playback && expectedPosition(this.playback, now) >= SKIP_VOTE_DELAY_MS) this.maybeSkipByVotes(now, out);
        out.push(this.roomOut());
        return { out, disconnect: [] };
      }
      case "pause-room": {
        if (!music) return reject("wrong-room-kind");
        if (me.role !== "owner") return reject("forbidden");
        if (!this.playback || typeof action.paused !== "boolean") return reject("invalid");
        if (action.paused) {
          if (this.playback.paused) return reject("invalid");
          const position = expectedPosition(this.playback, now);
          this.playback = { ...this.playback, paused: { at: now, position, until: now + MAX_PAUSE_MS, by: memberId } };
          this.version++;
          return { out: [this.roomOut()], disconnect: [] };
        }
        if (!this.playback.paused) return reject("invalid");
        this.resumePlayback(now);
        return { out: [this.roomOut()], disconnect: [] };
      }
      case "request-track": {
        if (!music) return reject("wrong-room-kind");
        if (me.muted) return reject("muted");
        const track = cleanTrackInput(action.track, this.catalog);
        if (!track) return reject("invalid");
        if (this.requests.length >= MAX_REQUESTS) return reject("invalid");
        if (this.requests.filter((r) => r.by === memberId).length >= MAX_REQUESTS_PER_MEMBER) return reject("invalid");
        // A mesma faixa duas vezes na fila: em vez de repetir, conta como voto no pedido que já existe.
        const same = this.requests.find((r) => r.track.provider === track.provider && r.track.source === track.source);
        if (same) {
          if (!same.votes.includes(memberId)) same.votes.push(memberId);
        } else {
          this.requests.push({
            id: randomUUID().slice(0, 8),
            track: { id: randomUUID().slice(0, 8), ...track },
            by: memberId,
            byName: me.name,
            byAvatar: { color: me.color, species: me.species, accessory: me.accessory },
            votes: [memberId],
            at: now,
          });
        }
        this.sortRequests();
        this.version++;
        const out: Out[] = [];
        if (!this.playback) this.startNext(now, out);
        out.push(this.roomOut());
        return { out, disconnect: [] };
      }
      case "vote-request": {
        if (!music) return reject("wrong-room-kind");
        const req = this.requests.find((r) => r.id === action.requestId);
        if (!req) return reject("invalid");
        const i = req.votes.indexOf(memberId);
        if (i >= 0) req.votes.splice(i, 1);
        else req.votes.push(memberId);
        this.sortRequests();
        this.version++;
        return { out: [this.roomOut()], disconnect: [] };
      }
      case "remove-request": {
        if (!music) return reject("wrong-room-kind");
        const req = this.requests.find((r) => r.id === action.requestId);
        if (!req) return reject("invalid");
        if (req.by !== memberId && !isMod) return reject("forbidden");
        this.requests = this.requests.filter((r) => r !== req);
        this.version++;
        return { out: [this.roomOut()], disconnect: [] };
      }
      case "react": {
        if (me.muted) return reject("muted");
        if (!(REACTIONS as readonly unknown[]).includes(action.emoji)) return reject("invalid");
        return { out: [{ to: null, msg: { type: "react", memberId, emoji: action.emoji as Reaction } }], disconnect: [] };
      }
      case "gesture": {
        if (!(GESTURES as readonly unknown[]).includes(action.gesture)) return reject("invalid");
        if (action.gesture === "wave") {
          if (me.muted) return reject("muted");
          return { out: [{ to: null, msg: { type: "wave", memberId } }], disconnect: [] };
        }
        const pose = action.gesture === "stand" ? undefined : action.gesture;
        if (me.pose === pose) return none;
        if (pose) me.pose = pose;
        else delete me.pose;
        return { out: [this.memberOut(me)], disconnect: [] };
      }
      case "chat": {
        if (me.muted) return reject("muted");
        const text = cleanChat(action.text);
        if (!text) return reject("invalid");
        // Repassado como texto puro; o cliente usa textContent, nunca HTML.
        return { out: [{ to: null, msg: { type: "chat", memberId, text, at: now } }], disconnect: [] };
      }
      case "move": {
        if (typeof action.x !== "number" || typeof action.y !== "number" || !Number.isFinite(action.x) || !Number.isFinite(action.y)) return reject("invalid");
        // Parte de onde a pessoa está agora (pode ser o meio de um passo) e segue o caminho pela grade.
        const at = walkAt({ x: me.fromX, y: me.fromY }, me.path, me, me.t0, now);
        const from = { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 };
        const map = floorMap(this.furni.values(), undefined, this.shape);
        const busySeats = new Set<number>();
        for (const s of this.seats.values()) if (s.member.id !== memberId && s.member.sitting) busySeats.add(tileKey(s.member.x, s.member.y));
        const path = findPath(from, { x: action.x, y: action.y }, (x, y) => walkable(map, x, y), (x, y) => walkable(map, x, y) && !busySeats.has(tileKey(x, y)));
        if (!path) return reject("invalid");
        const dest = path[path.length - 1] ?? { x: Math.round(from.x), y: Math.round(from.y) };
        me.fromX = from.x;
        me.fromY = from.y;
        me.t0 = now;
        me.x = dest.x;
        me.y = dest.y;
        delete me.pose; // andar levanta quem estava sentado no chão ou dançando (gestos, ADR 0017)
        me.path = path;
        const seatHere = map.seats.get(tileKey(dest.x, dest.y));
        if (seatHere && !busySeats.has(tileKey(dest.x, dest.y))) me.sitting = seatHere.id;
        else delete me.sitting;
        const msg: ServerMessage = { type: "moved", memberId, fromX: me.fromX, fromY: me.fromY, x: me.x, y: me.y, t0: now, path, ...(me.sitting ? { sitting: me.sitting } : {}) };
        return { out: [{ to: null, msg }], disconnect: [] };
      }
      case "place-furni": {
        if (!this.bank) return reject("unavailable");
        if (!seat.profileId || !me.tag) return reject("forbidden");
        if (this.home && me.role !== "owner") return reject("forbidden"); // no quarto, só o dono decora (ADR 0020)
        const { itemId, x, y, rot } = action;
        if (typeof itemId !== "string" || itemId.length > 64 || !inShape(undefined, x, y) || (rot !== 0 && rot !== 1)) return reject("invalid");
        if (this.furni.size >= MAX_FURNI_PER_ROOM || this.furni.has(itemId)) return reject("invalid");
        if ([...this.furni.values()].filter((f) => f.owner === me.tag).length >= MAX_FURNI_PER_OWNER_IN_ROOM) return reject("invalid");
        const kind = this.bank.peek(itemId, seat.profileId);
        if (!kind) return reject("forbidden");
        // Papel de parede e piso valem para a sala toda: só dono e moderação trocam (ADR 0025).
        if (isCover(kind) && !isMod) return reject("forbidden");
        if (!this.fits(kind, x, y, rot)) return reject("invalid");
        if (!this.bank.claim(itemId, seat.profileId, this.id)) return reject("forbidden");
        const out: Out[] = [];
        const replaced = isCover(kind) ? coversOf(this.furni.values())[placeOf(kind) as "wallpaper" | "flooring"] : undefined;
        if (replaced) {
          // O papel (ou piso) de antes volta para o inventário de quem é dono.
          this.furni.delete(replaced.id);
          this.bank.release(replaced.id);
          if (replaced.owner !== me.tag) out.push(...this.inventoryOut(replaced.owner));
        }
        this.furni.set(itemId, { id: itemId, kind, owner: me.tag, ownerName: me.name, x, y, rot });
        out.unshift(this.furniOut());
        out.push(...this.inventoryOut(me.tag));
        return { out, disconnect: [] };
      }
      case "move-furni": {
        const f = typeof action.furniId === "string" ? this.furni.get(action.furniId) : undefined;
        if (!f) return reject("invalid");
        if (f.owner !== me.tag && !isMod) return reject("forbidden");
        const { x, y, rot } = action;
        if (!inShape(undefined, x, y) || (rot !== 0 && rot !== 1) || isCover(f.kind)) return reject("invalid");
        if (!this.fits(f.kind, x, y, rot, f.id)) return reject("invalid");
        const out: Out[] = [];
        if (f.x !== x || f.y !== y || f.rot !== rot) this.standUp(f.id, out);
        Object.assign(f, { x, y, rot });
        out.push(this.furniOut());
        return { out, disconnect: [] };
      }
      case "pickup-furni": {
        const f = typeof action.furniId === "string" ? this.furni.get(action.furniId) : undefined;
        if (!f) return reject("invalid");
        if (f.owner !== me.tag && !isMod) return reject("forbidden");
        this.furni.delete(f.id);
        this.bank?.release(f.id);
        const out: Out[] = [];
        this.standUp(f.id, out);
        out.push(this.furniOut(), ...this.inventoryOut(f.owner));
        return { out, disconnect: [] };
      }
      case "status": {
        if (action.status !== "listening" && action.status !== "away" && action.status !== "cant-play") return reject("invalid");
        me.status = action.status;
        const out: Out[] = [this.memberOut(me)];
        this.recheckSkipVotes(now, out, action.status !== "listening" && this.skipVotes.delete(memberId));
        return { out, disconnect: [] };
      }
      case "update-profile": {
        const next = validateProfile(action.profile);
        if (!next) return reject("invalid");
        const equipped = cleanEquipped(next.equipped, seat.owned);
        if (Object.keys(equipped).length !== Object.keys(next.equipped ?? {}).length) return reject("forbidden");
        me.name = next.name;
        me.color = next.color;
        me.species = next.species;
        me.accessory = next.accessory;
        if (Object.keys(equipped).length) me.equipped = equipped;
        else delete me.equipped;
        const avatar = { color: me.color, species: me.species, accessory: me.accessory };
        let roomChanged = false;
        for (const req of this.requests) {
          if (req.by === memberId) {
            req.byName = me.name;
            req.byAvatar = avatar;
            roomChanged = true;
          }
        }
        if (this.playback?.request?.by === memberId) {
          this.playback = {
            ...this.playback,
            request: { ...this.playback.request, byName: me.name, byAvatar: avatar },
          };
          roomChanged = true;
        }
        const out: Out[] = [this.memberOut(me)];
        if (roomChanged) {
          this.version++;
          out.push(this.roomOut());
        }
        return { out, disconnect: [] };
      }
      case "set-live": {
        if (!live) return reject("wrong-room-kind");
        if (!isMod) return reject("forbidden");
        const ch = validLiveChannel(action.provider, action.channel);
        if (!ch) return reject("invalid");
        this.live = { ...ch, setBy: memberId };
        this.version++;
        return { out: [this.roomOut()], disconnect: [] };
      }
      case "clear-live": {
        if (!live) return reject("wrong-room-kind");
        if (!isMod) return reject("forbidden");
        if (!this.live) return reject("invalid");
        this.live = null;
        this.version++;
        return { out: [this.roomOut()], disconnect: [] };
      }
      case "kick": {
        const target = this.seats.get(action.memberId);
        if (!target || !this.canModerate(me, target.member)) return reject(target ? "forbidden" : "invalid");
        this.kicked.add(target.member.id);
        const out: Out[] = [{ to: target.member.id, msg: { type: "kicked" } }];
        out.push(...this.removeMember(target.member.id, now));
        return { out, disconnect: [target.member.id] };
      }
      case "mute": {
        const target = this.seats.get(action.memberId);
        if (!target || !this.canModerate(me, target.member)) return reject(target ? "forbidden" : "invalid");
        target.member.muted = action.muted === true;
        return { out: [this.memberOut(target.member)], disconnect: [] };
      }
      case "set-role": {
        const target = this.seats.get(action.memberId);
        if (me.role !== "owner") return reject("forbidden");
        if (!target || target.member.role === "owner" || (action.role !== "mod" && action.role !== "member")) return reject("invalid");
        target.member.role = action.role;
        return { out: [this.memberOut(target.member)], disconnect: [] };
      }
      case "new-link": {
        if (me.role !== "owner") return reject("forbidden");
        this.code = newSecret(9);
        const out: Out[] = [];
        for (const s of this.seats.values()) if (s.member.role === "owner") out.push({ to: s.member.id, msg: { type: "link", code: this.code } });
        return { out, disconnect: [] };
      }
      case "set-shape": {
        // Formato da sala (ADR 0026): só o dono. Móveis que não cabem mais voltam para quem é dono; quem
        // estava num ladrilho que sumiu vai para um livre.
        if (me.role !== "owner") return reject("forbidden");
        if (!isShape(action.shape)) return reject("invalid");
        if (action.shape === this.shape) return none;
        this.shape = action.shape;
        this.version++;
        const out: Out[] = [this.roomOut()];
        const evicted = new Set<string>();
        const kept: PlacedFurni[] = [];
        for (const f of this.furni.values()) {
          const fitsNow = placeOf(f.kind) === "wall"
            ? canHang(kept, f.kind, f.x, f.y, f.rot, undefined, this.shape)
            : canPlace(floorMap(kept, undefined, this.shape), f.kind, f.x, f.y, f.rot);
          if (fitsNow) kept.push(f);
          else evicted.add(f.id);
        }
        if (evicted.size) {
          const owners = new Set<string>();
          for (const id of evicted) {
            const f = this.furni.get(id)!;
            this.furni.delete(id);
            this.bank?.release(id);
            this.standUp(id, out);
            owners.add(f.owner);
          }
          out.push(this.furniOut());
          for (const tag of owners) out.push(...this.inventoryOut(tag));
        }
        for (const s of this.seats.values()) {
          const m = s.member;
          const wasSitting = m.sitting;
          const before = `${m.x},${m.y}`;
          this.settle(m);
          if (`${m.x},${m.y}` !== before || m.sitting !== wasSitting) out.push(this.memberOut(m));
        }
        return { out, disconnect: [] };
      }
      case "set-listing": {
        if (me.role !== "owner") return reject("forbidden");
        if (typeof action.listed !== "boolean") return reject("invalid");
        const name = cleanRoomName(action.name);
        if (name === this.name && action.listed === this.listed) return none;
        this.name = name;
        this.listed = action.listed;
        this.version++;
        return { out: [this.roomOut()], disconnect: [] };
      }
      default:
        return reject("invalid");
    }
  }

  // ---------- internos ----------

  private playlistOut(seat: Seat): Out {
    return { to: seat.member.id, msg: { type: "playlist", tracks: [...seat.playlist] } };
  }

  private playlistChanged(seat: Seat): Out[] {
    const out = [this.playlistOut(seat)];
    if (seat.playlist.length === 0 && this.djQueue.includes(seat.member.id)) {
      this.djQueue = this.djQueue.filter((id) => id !== seat.member.id);
      this.version++;
      out.push(this.roomOut());
    }
    return out;
  }

  private canModerate(me: Member, target: Member): boolean {
    if (me.id === target.id || target.role === "owner") return false;
    if (me.role === "owner") return true;
    return me.role === "mod" && target.role === "member";
  }

  /** Tira alguém da cabine ou da fila de DJs. Se estiver tocando, a faixa acaba agora. */
  private leaveBooth(memberId: string, now: number, out: Out[]): boolean {
    if (this.playback?.djId === memberId) {
      this.finishCurrent(false, now, out);
      this.startNext(now, out);
      return true;
    }
    if (!this.djQueue.includes(memberId)) return false;
    this.djQueue = this.djQueue.filter((id) => id !== memberId);
    this.version++;
    return true;
  }

  /**
   * Encerra a faixa atual. `requeueDj`: o DJ volta para o fim da fila de DJs.
   * O DJ ganha XP pelos woots de outras pessoas (o próprio woot não conta). Curtidas (ADR 0015):
   * os mesmos woots contam para o DJ, ou para quem pediu, na vez da sala.
   */
  private finishCurrent(requeueDj: boolean, now: number, out: Out[]): void {
    const pb = this.playback;
    if (!pb) return;
    const dj = this.seats.get(pb.djId);
    if (dj) {
      const woots = [...this.votes.woot].filter((id) => id !== pb.djId).length;
      if (woots > 0) {
        dj.member.woots = (dj.member.woots ?? 0) + woots;
        this.like(dj, woots, out);
        this.grant(dj, dj.xp.wooted(woots, now), "woot", out);
      }
    }
    const asker = pb.request ? this.seats.get(pb.request.by) : undefined;
    if (asker && asker !== dj) {
      const woots = [...this.votes.woot].filter((id) => id !== asker.member.id).length;
      if (woots > 0) {
        asker.member.woots = (asker.member.woots ?? 0) + woots;
        this.like(asker, woots, out);
      }
    }
    this.playback = null;
    this.skipVotes.clear();
    if (requeueDj && this.seats.has(pb.djId) && !this.djQueue.includes(pb.djId)) this.djQueue.push(pb.djId);
    this.version++;
  }

  /**
   * Rodízio: o primeiro DJ da fila toca a primeira faixa da própria lista, que vai para o fim dela.
   * A sala entra no rodízio como mais um DJ: com pedidos esperando, ela alterna com os DJs e toca
   * o pedido mais votado. Sem DJs, os pedidos tocam em sequência.
   */
  private startNext(at: number, out: Out[]): void {
    this.votes = { woot: new Set(), meh: new Set() };
    this.skipVotes.clear();
    if (this.requests.length > 0 && (this.lastTurn === "dj" || this.djQueue.length === 0)) {
      this.playRequest(at, out);
      return;
    }
    while (this.djQueue.length > 0) {
      const djId = this.djQueue.shift()!;
      const seat = this.seats.get(djId);
      const track = seat?.playlist.shift();
      if (!seat || !track) continue; // sem faixas: sai da fila
      seat.playlist.push(track);
      out.push(this.playlistOut(seat));
      this.playback = { track, djId, startedAt: at };
      this.lastTurn = "dj";
      this.version++;
      return;
    }
    if (this.requests.length > 0) {
      this.playRequest(at, out);
      return;
    }
    this.version++;
  }

  private playRequest(at: number, out: Out[]): void {
    const req = this.requests.shift()!;
    const by = this.seats.get(req.by);
    if (by) this.grant(by, by.xp.requestPlayed(at), "request", out);
    this.playback = {
      track: req.track,
      djId: ROOM_DJ,
      startedAt: at,
      request: { by: req.by, byName: req.byName, ...(req.byAvatar ? { byAvatar: req.byAvatar } : {}), votes: req.votes.length },
    };
    this.lastTurn = "room";
    this.version++;
  }

  private sortRequests(): void {
    this.requests.sort((a, b) => b.votes.length - a.votes.length || a.at - b.at);
  }

  private activeListenerCount(): number {
    let n = 0;
    for (const s of this.seats.values()) if (s.connected && s.member.status === "listening") n++;
    return n;
  }

  private pruneSkipVotes(): boolean {
    let changed = false;
    for (const id of [...this.skipVotes]) {
      const s = this.seats.get(id);
      if (!s || !s.connected || s.member.status !== "listening") {
        this.skipVotes.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  private maybeSkipByVotes(now: number, out: Out[]): boolean {
    if (!this.skipVote.enabled || !this.playback) return false;
    this.pruneSkipVotes();
    const needed = skipVotesNeeded(this.activeListenerCount(), this.skipVote);
    if (this.skipVotes.size < needed) return false;
    this.finishCurrent(true, now, out);
    this.startNext(now, out);
    return true;
  }

  /**
   * Quando sai alguém ou alguém deixa de ouvir, a meta de votos pode cair abaixo dos votos que
   * já existem: reavalia na hora, em vez de esperar um voto novo. Envia o estado da sala uma vez
   * se a faixa pulou ou se `changed` diz que algo já mudou.
   */
  private recheckSkipVotes(now: number, out: Out[], changed: boolean): void {
    const skipped = this.skipVotes.size > 0 && this.maybeSkipByVotes(now, out);
    if (skipped || changed) out.push(this.roomOut());
  }

  private resumePlayback(at: number): void {
    const pb = this.playback;
    if (!pb?.paused) return;
    const { paused, ...rest } = pb;
    this.playback = { ...rest, startedAt: at - paused.position };
    this.version++;
  }

  /**
   * Duração real de um vídeo: informa o DJ; num pedido, quem pediu. Se quem pediu não estiver
   * conectado, qualquer pessoa conectada informa (senão a faixa ficaria com a duração provisória).
   */
  private canReportMeta(pb: Playback, memberId: string): boolean {
    if (!pb.request) return pb.djId === memberId;
    if (pb.request.by === memberId) return true;
    return !this.seats.get(pb.request.by)?.connected;
  }

  private removeMember(memberId: string, now: number): Out[] {
    const s = this.seats.get(memberId);
    if (!s) return [];
    const wasPlaying = this.playback?.djId === memberId;
    const inQueue = this.djQueue.includes(memberId);
    const out: Out[] = [];
    if (wasPlaying || inQueue) this.leaveBooth(memberId, now, out);
    this.seats.delete(memberId);
    let hadVote = this.votes.woot.delete(memberId) || this.votes.meh.delete(memberId);
    const hadSkipVote = this.skipVotes.delete(memberId);
    let resumedFromPause = false;
    if (this.playback?.paused && (this.playback.paused.by === memberId || ![...this.seats.values()].some((seat) => seat.member.role === "owner"))) {
      this.resumePlayback(now);
      resumedFromPause = true;
    }
    for (const r of this.requests) {
      const i = r.votes.indexOf(memberId);
      if (i >= 0 && r.by !== memberId) {
        r.votes.splice(i, 1);
        hadVote = true;
      }
    }
    if (hadVote) this.sortRequests();
    out.push({ to: null, msg: { type: "member-left", memberId } });
    this.recheckSkipVotes(now, out, wasPlaying || inQueue || hadVote || hadSkipVote || resumedFromPause);
    return out;
  }

  private remember(key: string): void {
    this.seen.add(key);
    if (this.seen.size > MAX_SEEN_ACTIONS) {
      const first = this.seen.values().next().value;
      if (first !== undefined) this.seen.delete(first);
    }
  }

  /** Ladrilho livre para quem chega: na metade da frente da sala, longe da cabine. */
  private spawnPoint(): Tile {
    const map = floorMap(this.furni.values(), undefined, this.shape);
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(this.random() * GRID.cols);
      const y = Math.floor(this.random() * GRID.rows);
      if (x + y >= 8 && walkable(map, x, y) && !map.seats.has(tileKey(x, y))) return { x, y };
    }
    for (let y = GRID.rows - 1; y >= 0; y--) for (let x = GRID.cols - 1; x >= 0; x--) if (walkable(map, x, y)) return { x, y };
    return { x: GRID.cols - 1, y: GRID.rows - 1 };
  }

  /** Quem estava fora da grade (sala guardada antes da sala isométrica) ou num lugar ocupado vai para um ladrilho livre. */
  private settle(m: Member): void {
    const map = floorMap(this.furni.values(), undefined, this.shape);
    const sat = m.sitting ? this.furni.get(m.sitting) : undefined;
    if (inShape(this.shape, m.x, m.y) && walkable(map, m.x, m.y) && (!m.sitting || (sat && map.seats.get(tileKey(m.x, m.y))?.id === sat.id))) {
      if (!sat) delete m.sitting;
    } else {
      const p = this.spawnPoint();
      m.x = p.x;
      m.y = p.y;
      delete m.sitting;
    }
    m.fromX = m.x;
    m.fromY = m.y;
    delete m.path;
  }

  /** Quem estava sentado neste móvel levanta (ele mudou de lugar ou foi guardado). */
  private standUp(furniId: string, out: Out[]): void {
    for (const s of this.seats.values()) {
      if (s.member.sitting !== furniId) continue;
      delete s.member.sitting;
      out.push(this.memberOut(s.member));
    }
  }

  private furniOut(): Out {
    return { to: null, msg: { type: "furni", furni: this.furniList() } };
  }

  /** Inventário atualizado para quem é dono (pelas vagas com essa etiqueta nesta sala). */
  private inventoryOut(tag: string): Out[] {
    if (!this.bank) return [];
    const out: Out[] = [];
    for (const s of this.seats.values()) {
      if (s.profileId && s.member.tag === tag) out.push({ to: s.member.id, msg: { type: "inventory", furni: this.bank.list(s.profileId) } });
    }
    return out;
  }

  /** Registra XP já calculado por SeatXp: avisa quem ganhou e atualiza o membro para todos. */
  private like(seat: Seat, count: number, out: Out[]): void {
    seat.member.likes = (seat.member.likes ?? 0) + count;
    out.push({ to: seat.member.id, msg: { type: "likes", count, total: seat.member.likes } });
    out.push(this.memberOut(seat.member));
  }

  private grant(seat: Seat, amount: number, reason: XpReason, out: Out[]): void {
    if (amount <= 0) return;
    seat.member.xp = seat.xp.total;
    seat.member.roomXp = (seat.member.roomXp ?? 0) + amount;
    out.push({ to: seat.member.id, msg: { type: "xp", amount, reason, total: seat.xp.total } });
    out.push(this.memberOut(seat.member));
  }

  private roomOut(): Out {
    return { to: null, msg: { type: "room", room: this.state() } };
  }

  private memberOut(m: Member): Out {
    return { to: null, msg: { type: "member", member: { ...m } } };
  }
}
