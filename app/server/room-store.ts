// Salas que sobrevivem ao reinício (ADR 0014): cada sala vira uma linha JSON no mesmo SQLite dos
// perfis (node:sqlite, embutido no Node). O servidor grava a cada poucos segundos o que mudou e tudo
// ao desligar; ao subir, remonta as salas e espera as pessoas voltarem.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ROOM_KINDS } from "../shared/protocol.ts";
import type { RoomSnapshot } from "./room.ts";

/** Sala guardada há mais tempo que isso não volta (ninguém vai lembrar dela). */
export const ROOM_MAX_AGE_MS = 24 * 3600_000;

export class RoomStore {
  private readonly db: DatabaseSync;
  /** Último JSON gravado por sala: só grava de novo quando muda. */
  private written = new Map<string, string>();

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 2000;
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        saved_at INTEGER NOT NULL
      );
    `);
  }

  /** Grava a sala se ela mudou desde a última gravação. Devolve se gravou. */
  save(snap: RoomSnapshot, now: number): boolean {
    const data = JSON.stringify(snap);
    if (this.written.get(snap.id) === data) return false;
    this.db.prepare("INSERT INTO rooms (id, data, saved_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at").run(snap.id, data, now);
    this.written.set(snap.id, data);
    return true;
  }

  delete(id: string): void {
    this.db.prepare("DELETE FROM rooms WHERE id = ?").run(id);
    this.written.delete(id);
  }

  /** Salas guardadas nas últimas ROOM_MAX_AGE_MS. As velhas ou ilegíveis são apagadas. */
  load(now: number): RoomSnapshot[] {
    this.db.prepare("DELETE FROM rooms WHERE saved_at < ?").run(now - ROOM_MAX_AGE_MS);
    const rows = this.db.prepare("SELECT id, data FROM rooms").all() as { id: string; data: string }[];
    const out: RoomSnapshot[] = [];
    for (const row of rows) {
      const snap = parse(row.data);
      if (snap && snap.id === row.id) {
        out.push(snap);
        this.written.set(row.id, row.data);
      } else {
        this.delete(row.id);
      }
    }
    return out;
  }

  close(): void {
    this.db.close();
  }
}

/** Confere o formato básico; o arquivo é local, mas uma versão antiga ou corrompida não pode derrubar o servidor. */
function parse(data: string): RoomSnapshot | null {
  try {
    const s = JSON.parse(data) as Partial<RoomSnapshot>;
    if (s.v !== 1 || typeof s.id !== "string" || typeof s.code !== "string" || typeof s.ownerKey !== "string") return null;
    if (!(ROOM_KINDS as readonly unknown[]).includes(s.kind) || !Array.isArray(s.seats) || !Array.isArray(s.djQueue)) return null;
    return s as RoomSnapshot;
  } catch {
    return null;
  }
}
