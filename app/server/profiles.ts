// Perfis que duram (ADR 0011): id e segredo aleatórios, sem e-mail nem senha. O navegador guarda os
// dois; o servidor guarda só o hash do segredo. Banco: SQLite num arquivo (node:sqlite, embutido no
// Node, sem dependência nova). Em teste, ":memory:".
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Profile } from "../shared/protocol.ts";
import type { XpSnapshot } from "./xp.ts";
import { COSMETIC_BY_ID } from "../shared/cosmetics.ts";
import { isShape, type RoomShape } from "../shared/iso.ts";
import { FURNI_BY_KIND, furniId, MAX_FURNI_OWNED, type FurniKind, type StoredFurni } from "../shared/furniture.ts";
import type { FurniBank } from "./room.ts";
import { levelInfo, type XpReason } from "../shared/xp.ts";
import { validateProfile } from "../shared/validate.ts";

export interface ProfileKey {
  id: string;
  secret: string;
}

export interface Home {
  roomId: string;
  code: string;
  ownerKey: string;
  name: string;
  listed: boolean;
  /** Formato do quarto (ADR 0026). */
  shape: RoomShape;
}

export interface StoredProfile {
  profile: Profile | null;
  xp: number;
}

const ID_RE = /^[a-f0-9-]{36}$/;
const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;

const hash = (secret: string) => createHash("sha256").update(secret).digest();

/** Aceita só o formato que o servidor gera; o resto nem chega ao banco. */
export function cleanKey(input: unknown): ProfileKey | null {
  if (typeof input !== "object" || input === null) return null;
  const { id, secret } = input as { id?: unknown; secret?: unknown };
  if (typeof id !== "string" || typeof secret !== "string" || !ID_RE.test(id) || !SECRET_RE.test(secret)) return null;
  return { id, secret };
}

export type RankPeriod = "week" | "dj" | "likes" | "all";

export interface RankEntry extends Profile {
  score: number;
  /** Curtidas recebidas no total, para a medalha (ADR 0015). */
  likes: number;
  me: boolean;
}

export interface Ranking {
  period: RankPeriod;
  /** Começo da semana (ms), ou null nos rankings de sempre. */
  since: number | null;
  top: RankEntry[];
  mine: { rank: number; score: number } | null;
  hidden: boolean;
}

const KEEP_EVENTS_MS = 15 * 24 * 3600_000;
const BRT_MS = 3 * 3600_000;

/** Segunda-feira 0h no horário de Brasília (UTC−3, sem horário de verão), em ms UTC. */
export function weekStart(now: number): number {
  const local = now - BRT_MS;
  const day = Math.floor(local / 86_400_000);
  const dow = (new Date(day * 86_400_000).getUTCDay() + 6) % 7; // segunda = 0
  return (day - dow) * 86_400_000 + BRT_MS;
}

export class ProfileStore implements FurniBank {
  private readonly db: DatabaseSync;
  private logged = 0;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        secret_hash BLOB NOT NULL,
        profile TEXT,
        xp INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        seen_at INTEGER NOT NULL
      );
    `);
    // Tetos diários do XP (ADR 0010), guardados para não zerarem ao sair e voltar.
    const cols = new Set((this.db.prepare("PRAGMA table_info(profiles)").all() as { name: string }[]).map((c) => c.name));
    // Loja (ADR 0012): pontos gastos e itens comprados.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS inventory (
        profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL,
        price INTEGER NOT NULL,
        bought_at INTEGER NOT NULL,
        PRIMARY KEY (profile_id, item_id)
      );
    `);
    // hidden: fora do ranking (ADR 0013).
    for (const col of ["xp_day", "xp_today", "xp_time_today", "points_spent", "hidden", "likes"]) {
      if (!cols.has(col)) this.db.exec(`ALTER TABLE profiles ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`);
    }
    // Ranking da semana (ADR 0013): cada ganho de XP guardado, só com quantia, motivo e hora.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS xp_events (
        profile_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS xp_events_at ON xp_events (at);
      CREATE TABLE IF NOT EXISTS like_events (
        profile_id TEXT NOT NULL,
        count INTEGER NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS like_events_at ON like_events (at);
      CREATE TABLE IF NOT EXISTS homes (
        profile_id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL UNIQUE,
        code TEXT NOT NULL,
        owner_key TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        listed INTEGER NOT NULL DEFAULT 0
      );
    `);
    // Móveis (ADR 0016): cada um é uma linha com id próprio, para poder ir de um perfil a outro
    // (trocas). room_id NULL = guardado no inventário; senão, colocado nessa sala.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS furni_items (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        price INTEGER NOT NULL,
        room_id TEXT,
        bought_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS furni_items_profile ON furni_items (profile_id);
      CREATE INDEX IF NOT EXISTS furni_items_room ON furni_items (room_id);
    `);
    // Formato do quarto (ADR 0026). Quartos de antes ficam quadrados.
    const homeCols = new Set((this.db.prepare("PRAGMA table_info(homes)").all() as { name: string }[]).map((c) => c.name));
    if (!homeCols.has("shape")) this.db.exec("ALTER TABLE homes ADD COLUMN shape TEXT NOT NULL DEFAULT 'quadrada'");
  }

  // ---------- móveis (ADR 0016) ----------

  /** Móveis do perfil, guardados e colocados, do mais antigo ao mais novo. */
  list(profileId: string): StoredFurni[] {
    const rows = this.db.prepare("SELECT id, kind, room_id FROM furni_items WHERE profile_id = ? ORDER BY bought_at, id").all(profileId) as
      { id: string; kind: string; room_id: string | null }[];
    return rows.filter((r) => FURNI_BY_KIND.has(r.kind)).map((r) => ({ id: r.id, kind: r.kind as FurniKind, roomId: r.room_id }));
  }

  peek(itemId: string, profileId: string): FurniKind | null {
    const row = this.db.prepare("SELECT kind FROM furni_items WHERE id = ? AND profile_id = ? AND room_id IS NULL").get(itemId, profileId) as { kind: string } | undefined;
    return row && FURNI_BY_KIND.has(row.kind) ? (row.kind as FurniKind) : null;
  }

  claim(itemId: string, profileId: string, roomId: string): boolean {
    return Number(this.db.prepare("UPDATE furni_items SET room_id = ? WHERE id = ? AND profile_id = ? AND room_id IS NULL").run(roomId, itemId, profileId).changes) === 1;
  }

  release(itemId: string): void {
    this.db.prepare("UPDATE furni_items SET room_id = NULL WHERE id = ?").run(itemId);
  }

  /** A sala acabou: tudo o que estava nela volta para o inventário de cada dono. */
  releaseRoom(roomId: string): void {
    this.db.prepare("UPDATE furni_items SET room_id = NULL WHERE room_id = ?").run(roomId);
  }

  /**
   * Ao subir o servidor: cada móvel marcado numa sala que não voltou, ou que a sala não tem, volta
   * para o inventário. Devolve, por sala, os ids que o banco confirma que estão nela.
   */
  reconcileFurni(rooms: ReadonlyMap<string, ReadonlySet<string>>): Map<string, Set<string>> {
    const rows = this.db.prepare("SELECT id, room_id FROM furni_items WHERE room_id IS NOT NULL").all() as { id: string; room_id: string }[];
    const kept = new Map<string, Set<string>>([...rooms.keys()].map((id) => [id, new Set<string>()]));
    for (const r of rows) {
      if (rooms.get(r.room_id)?.has(r.id)) kept.get(r.room_id)!.add(r.id);
      else this.release(r.id);
    }
    return kept;
  }

  /** Quarto do perfil (ADR 0018): mesmo id, link e chave de dono sempre que ele voltar. */
  getHome(id: string): Home | null {
    const row = this.db.prepare("SELECT room_id, code, owner_key, name, listed, shape FROM homes WHERE profile_id = ?").get(id) as
      | { room_id: string; code: string; owner_key: string; name: string; listed: number; shape: string }
      | undefined;
    return row
      ? { roomId: row.room_id, code: row.code, ownerKey: row.owner_key, name: row.name, listed: Number(row.listed) === 1, shape: isShape(row.shape) ? row.shape : "quadrada" }
      : null;
  }

  saveHome(id: string, home: Home): void {
    this.db
      .prepare("INSERT INTO homes (profile_id, room_id, code, owner_key, name, listed, shape) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(profile_id) DO UPDATE SET room_id = excluded.room_id, code = excluded.code, owner_key = excluded.owner_key, name = excluded.name, listed = excluded.listed, shape = excluded.shape")
      .run(id, home.roomId, home.code, home.ownerKey, home.name, home.listed ? 1 : 0, home.shape);
  }

  /** O dono mudou o nome, a lista ou o código do quarto dentro da sala. */
  updateHomeByRoom(roomId: string, change: { code: string; name: string; listed: boolean; shape: RoomShape }): void {
    this.db.prepare("UPDATE homes SET code = ?, name = ?, listed = ?, shape = ? WHERE room_id = ?").run(change.code, change.name, change.listed ? 1 : 0, change.shape, roomId);
  }

  /** Anota um ganho de XP para o ranking da semana. Apaga o que passou de 15 dias. */
  logXp(id: string, amount: number, reason: XpReason, now: number): void {
    this.db.prepare("INSERT INTO xp_events (profile_id, amount, reason, at) VALUES (?, ?, ?, ?)").run(id, amount, reason, now);
    if (++this.logged % 200 === 0) this.db.prepare("DELETE FROM xp_events WHERE at < ?").run(now - KEEP_EVENTS_MS);
  }

  /** Curtidas recebidas (ADR 0015): soma no total do perfil e anota para o DJ da semana. */
  addLikes(id: string, count: number, now: number): void {
    this.db.prepare("UPDATE profiles SET likes = likes + ? WHERE id = ?").run(count, id);
    this.db.prepare("INSERT INTO like_events (profile_id, count, at) VALUES (?, ?, ?)").run(id, count, now);
    if (++this.logged % 200 === 0) this.db.prepare("DELETE FROM like_events WHERE at < ?").run(now - KEEP_EVENTS_MS);
  }

  getLikes(id: string): number {
    const row = this.db.prepare("SELECT likes FROM profiles WHERE id = ?").get(id) as { likes: number } | undefined;
    return Number(row?.likes ?? 0);
  }

  setHidden(id: string, hidden: boolean): void {
    this.db.prepare("UPDATE profiles SET hidden = ? WHERE id = ?").run(hidden ? 1 : 0, id);
  }

  /**
   * Ranking (ADR 0013). "week": XP ganho desde segunda 0h de Brasília; "dj": curtidas recebidas na
   * semana; "likes": curtidas recebidas desde sempre (ADR 0015); "all": XP total. Só entra quem tem perfil com nome e não pediu para ficar de fora.
   */
  ranking(id: string, period: RankPeriod, now: number, limit = 20): Ranking {
    const since = weekStart(now);
    const base = "p.hidden = 0 AND p.profile IS NOT NULL";
    const sql = {
      all: `SELECT p.id, p.profile, p.likes, p.xp AS score FROM profiles p WHERE ${base} AND p.xp > 0`,
      likes: `SELECT p.id, p.profile, p.likes, p.likes AS score FROM profiles p WHERE ${base} AND p.likes > 0`,
      week: `SELECT p.id, p.profile, p.likes, SUM(e.amount) AS score FROM xp_events e JOIN profiles p ON p.id = e.profile_id
             WHERE ${base} AND e.at >= ? GROUP BY p.id`,
      dj: `SELECT p.id, p.profile, p.likes, SUM(e.count) AS score FROM like_events e JOIN profiles p ON p.id = e.profile_id
           WHERE ${base} AND e.at >= ? GROUP BY p.id`,
    }[period];
    const weekly = period === "week" || period === "dj";
    const rows = (weekly ? this.db.prepare(sql).all(since) : this.db.prepare(sql).all()) as { id: string; profile: string; likes: number; score: number }[];
    rows.sort((a, b) => Number(b.score) - Number(a.score) || a.id.localeCompare(b.id));
    const top: RankEntry[] = [];
    let mine: { rank: number; score: number } | null = null;
    rows.forEach((r, i) => {
      if (r.id === id) mine = { rank: i + 1, score: Number(r.score) };
      if (top.length >= limit) return;
      let profile: Profile | null = null;
      try {
        profile = validateProfile(JSON.parse(r.profile));
      } catch {
        profile = null;
      }
      if (profile) top.push({ ...profile, score: Number(r.score), likes: Number(r.likes), me: r.id === id });
    });
    const hidden = (this.db.prepare("SELECT hidden FROM profiles WHERE id = ?").get(id) as { hidden: number } | undefined)?.hidden;
    return { period, since: weekly ? since : null, top, mine, hidden: Number(hidden) === 1 };
  }

  create(now: number): ProfileKey {
    const key = { id: randomUUID(), secret: randomBytes(32).toString("base64url") };
    this.db.prepare("INSERT INTO profiles (id, secret_hash, created_at, seen_at) VALUES (?, ?, ?, ?)").run(key.id, hash(key.secret), now, now);
    return key;
  }

  /** Confere id e segredo. Devolve o id válido, ou null. */
  verify(input: unknown): string | null {
    const key = cleanKey(input);
    if (!key) return null;
    const row = this.db.prepare("SELECT secret_hash FROM profiles WHERE id = ?").get(key.id) as { secret_hash: Uint8Array } | undefined;
    if (!row) return null;
    const a = Buffer.from(row.secret_hash);
    const b = hash(key.secret);
    return a.length === b.length && timingSafeEqual(a, b) ? key.id : null;
  }

  get(id: string): StoredProfile | null {
    const row = this.db.prepare("SELECT profile, xp FROM profiles WHERE id = ?").get(id) as { profile: string | null; xp: number } | undefined;
    if (!row) return null;
    let profile: Profile | null = null;
    try {
      profile = row.profile ? validateProfile(JSON.parse(row.profile)) : null;
    } catch {
      profile = null;
    }
    return { profile, xp: Number(row.xp) };
  }

  getXp(id: string): XpSnapshot | null {
    const row = this.db.prepare("SELECT xp, xp_day, xp_today, xp_time_today FROM profiles WHERE id = ?").get(id) as
      | { xp: number; xp_day: number; xp_today: number; xp_time_today: number }
      | undefined;
    if (!row) return null;
    return { total: Number(row.xp), day: Number(row.xp_day), today: Number(row.xp_today), timeToday: Number(row.xp_time_today) };
  }

  saveXp(id: string, s: XpSnapshot, now: number): void {
    this.db
      .prepare("UPDATE profiles SET xp = ?, xp_day = ?, xp_today = ?, xp_time_today = ?, seen_at = ? WHERE id = ?")
      .run(s.total, s.day, s.today, s.timeToday, now, id);
  }

  saveProfile(id: string, profile: Profile, now: number): void {
    const clean = validateProfile(profile);
    if (!clean) return;
    this.db.prepare("UPDATE profiles SET profile = ?, seen_at = ? WHERE id = ?").run(JSON.stringify(clean), now, id);
  }

  /** Itens comprados por este perfil. */
  owned(id: string): Set<string> {
    const rows = this.db.prepare("SELECT item_id FROM inventory WHERE profile_id = ?").all(id) as { item_id: string }[];
    return new Set(rows.map((r) => r.item_id));
  }

  /** Saldo da loja: 1 ponto por XP ganho, menos o que já gastou. Gastar não baixa o nível. */
  wallet(id: string): { xp: number; points: number; owned: string[]; furni: StoredFurni[] } | null {
    const row = this.db.prepare("SELECT xp, points_spent FROM profiles WHERE id = ?").get(id) as { xp: number; points_spent: number } | undefined;
    if (!row) return null;
    return { xp: Number(row.xp), points: Number(row.xp) - Number(row.points_spent), owned: [...this.owned(id)], furni: this.list(id) };
  }

  /**
   * Troca (ADR 0019) numa transação: cada item precisa ser de quem o oferece e o outro ainda não pode
   * tê-lo. Se qualquer item falhar, nada muda. O preço pago fica registrado na linha, como estava.
   */
  trade(a: string, itemsA: readonly string[], b: string, itemsB: readonly string[]): boolean {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      // Móveis (ADR 0020) vêm como "f:TIPO:ID" e só trocam se estiverem guardados, fora de qualquer sala.
      const has = this.db.prepare("SELECT 1 FROM inventory WHERE profile_id = ? AND item_id = ?");
      const stored = this.db.prepare("SELECT 1 FROM furni_items WHERE id = ? AND profile_id = ? AND room_id IS NULL");
      const can = (from: string, to: string, i: string) =>
        i.startsWith("f:") ? Boolean(stored.get(furniId(i), from)) : Boolean(has.get(from, i)) && !has.get(to, i);
      const ok = itemsA.every((i) => can(a, b, i)) && itemsB.every((i) => can(b, a, i)) && (itemsA.length > 0 || itemsB.length > 0);
      if (ok) {
        const move = this.db.prepare("UPDATE inventory SET profile_id = ? WHERE profile_id = ? AND item_id = ?");
        const moveFurni = this.db.prepare("UPDATE furni_items SET profile_id = ? WHERE id = ? AND profile_id = ? AND room_id IS NULL");
        const run = (from: string, to: string, i: string) => (i.startsWith("f:") ? moveFurni.run(to, furniId(i), from) : move.run(to, from, i));
        for (const i of itemsA) run(a, b, i);
        for (const i of itemsB) run(b, a, i);
      }
      this.db.exec(ok ? "COMMIT" : "ROLLBACK");
      return ok;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** Compra com preço fixo, numa transação. Devolve o motivo quando não dá. */
  buy(id: string, itemId: string, now: number): { ok: true } | { ok: false; reason: "item" | "owned" | "level" | "points" | "full" } {
    const furni = FURNI_BY_KIND.get(itemId);
    if (furni) return this.buyFurni(id, furni.kind, now);
    const item = COSMETIC_BY_ID.get(itemId);
    if (!item) return { ok: false, reason: "item" };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const w = this.wallet(id);
      let result: { ok: true } | { ok: false; reason: "item" | "owned" | "level" | "points" } = { ok: true };
      if (!w) result = { ok: false, reason: "item" };
      else if (w.owned.includes(itemId)) result = { ok: false, reason: "owned" };
      else if (levelInfo(w.xp).level < item.minLevel) result = { ok: false, reason: "level" };
      else if (w.points < item.price) result = { ok: false, reason: "points" };
      if (result.ok) {
        this.db.prepare("INSERT INTO inventory (profile_id, item_id, price, bought_at) VALUES (?, ?, ?, ?)").run(id, itemId, item.price, now);
        this.db.prepare("UPDATE profiles SET points_spent = points_spent + ? WHERE id = ?").run(item.price, id);
      }
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** Móvel: pode comprar vários do mesmo tipo, até MAX_FURNI_OWNED no total. */
  private buyFurni(id: string, kind: FurniKind, now: number): { ok: true } | { ok: false; reason: "item" | "level" | "points" | "full" } {
    const f = FURNI_BY_KIND.get(kind)!;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const w = this.wallet(id);
      let result: { ok: true } | { ok: false; reason: "item" | "level" | "points" | "full" } = { ok: true };
      if (!w) result = { ok: false, reason: "item" };
      else if (w.furni.length >= MAX_FURNI_OWNED) result = { ok: false, reason: "full" };
      else if (levelInfo(w.xp).level < f.minLevel) result = { ok: false, reason: "level" };
      else if (w.points < f.price) result = { ok: false, reason: "points" };
      if (result.ok) {
        this.db.prepare("INSERT INTO furni_items (id, profile_id, kind, price, room_id, bought_at) VALUES (?, ?, ?, ?, NULL, ?)").run(randomUUID(), id, kind, f.price, now);
        this.db.prepare("UPDATE profiles SET points_spent = points_spent + ? WHERE id = ?").run(f.price, id);
      }
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  delete(id: string): boolean {
    this.db.prepare("DELETE FROM furni_items WHERE profile_id = ?").run(id);
    this.db.prepare("DELETE FROM xp_events WHERE profile_id = ?").run(id);
    this.db.prepare("DELETE FROM like_events WHERE profile_id = ?").run(id);
    this.db.prepare("DELETE FROM inventory WHERE profile_id = ?").run(id);
    this.db.prepare("DELETE FROM homes WHERE profile_id = ?").run(id);
    return Number(this.db.prepare("DELETE FROM profiles WHERE id = ?").run(id).changes) > 0;
  }

  close(): void {
    this.db.close();
  }
}
