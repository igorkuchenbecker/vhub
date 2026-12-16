// Perfis que duram (ADR 0011): id e segredo aleatórios, sem e-mail nem senha. O navegador guarda os
// dois; o servidor guarda só o hash do segredo. Banco: SQLite num arquivo (node:sqlite, embutido no
// Node, sem dependência nova). Em teste, ":memory:".
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Profile } from "../shared/protocol.ts";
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

  saveProfile(id: string, profile: Profile, now: number): void {
    const clean = validateProfile(profile);
    if (!clean) return;
    this.db.prepare("UPDATE profiles SET profile = ?, seen_at = ? WHERE id = ?").run(JSON.stringify(clean), now, id);
  }

  delete(id: string): boolean {
    return Number(this.db.prepare("DELETE FROM profiles WHERE id = ?").run(id).changes) > 0;
  }

  close(): void {
    this.db.close();
  }
}
