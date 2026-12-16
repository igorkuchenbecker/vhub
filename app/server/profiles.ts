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
import { levelInfo } from "../shared/xp.ts";
import { validateProfile } from "../shared/validate.ts";

export interface ProfileKey {
  id: string;
  secret: string;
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

export class ProfileStore {
  private readonly db: DatabaseSync;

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
    for (const col of ["xp_day", "xp_today", "xp_time_today", "points_spent"]) {
      if (!cols.has(col)) this.db.exec(`ALTER TABLE profiles ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`);
    }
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
    this.db.prepare("DELETE FROM inventory WHERE profile_id = ?").run(id);
    return Number(this.db.prepare("DELETE FROM profiles WHERE id = ?").run(id).changes) > 0;
  }

  close(): void {
    this.db.close();
  }
}
