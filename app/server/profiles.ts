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

export class ProfileStore {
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
  }

  /** Quarto do perfil (ADR 0018): mesmo id, link e chave de dono sempre que ele voltar. */
  getHome(id: string): Home | null {
    const row = this.db.prepare("SELECT room_id, code, owner_key, name, listed FROM homes WHERE profile_id = ?").get(id) as
      | { room_id: string; code: string; owner_key: string; name: string; listed: number }
      | undefined;
    return row ? { roomId: row.room_id, code: row.code, ownerKey: row.owner_key, name: row.name, listed: Number(row.listed) === 1 } : null;
  }

  saveHome(id: string, home: Home): void {
    this.db
      .prepare("INSERT INTO homes (profile_id, room_id, code, owner_key, name, listed) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(profile_id) DO UPDATE SET room_id = excluded.room_id, code = excluded.code, owner_key = excluded.owner_key, name = excluded.name, listed = excluded.listed")
      .run(id, home.roomId, home.code, home.ownerKey, home.name, home.listed ? 1 : 0);
  }

  /** O dono mudou o nome, a lista ou o código do quarto dentro da sala. */
  updateHomeByRoom(roomId: string, change: { code: string; name: string; listed: boolean }): void {
    this.db.prepare("UPDATE homes SET code = ?, name = ?, listed = ? WHERE room_id = ?").run(change.code, change.name, change.listed ? 1 : 0, roomId);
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
  wallet(id: string): { xp: number; points: number; owned: string[] } | null {
    const row = this.db.prepare("SELECT xp, points_spent FROM profiles WHERE id = ?").get(id) as { xp: number; points_spent: number } | undefined;
    if (!row) return null;
    return { xp: Number(row.xp), points: Number(row.xp) - Number(row.points_spent), owned: [...this.owned(id)] };
  }

  /**
   * Troca (ADR 0019) numa transação: cada item precisa ser de quem o oferece e o outro ainda não pode
   * tê-lo. Se qualquer item falhar, nada muda. O preço pago fica registrado na linha, como estava.
   */
  trade(a: string, itemsA: readonly string[], b: string, itemsB: readonly string[]): boolean {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const has = this.db.prepare("SELECT 1 FROM inventory WHERE profile_id = ? AND item_id = ?");
      const ok =
        itemsA.every((i) => has.get(a, i) && !has.get(b, i)) &&
        itemsB.every((i) => has.get(b, i) && !has.get(a, i)) &&
        (itemsA.length > 0 || itemsB.length > 0);
      if (ok) {
        const move = this.db.prepare("UPDATE inventory SET profile_id = ? WHERE profile_id = ? AND item_id = ?");
        for (const i of itemsA) move.run(b, a, i);
        for (const i of itemsB) move.run(a, b, i);
      }
      this.db.exec(ok ? "COMMIT" : "ROLLBACK");
      return ok;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** Compra com preço fixo, numa transação. Devolve o motivo quando não dá. */
  buy(id: string, itemId: string, now: number): { ok: true } | { ok: false; reason: "item" | "owned" | "level" | "points" } {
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

  delete(id: string): boolean {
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
