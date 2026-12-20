// Registro das salas em memória. Com um RoomStore (ADR 0014), o servidor grava e remonta as salas daqui.
import { ROOM_KINDS, type RoomKind } from "../shared/protocol.ts";
import { newSecret, Room, type FurniBank, type LocalTrackInfo, type RoomSnapshot } from "./room.ts";

export const MAX_ROOMS = 500;
/** Uma sala sem ninguém conectado por este tempo (ms) é apagada. */
export const EMPTY_ROOM_TTL = 10 * 60_000;

export class Registry {
  private rooms = new Map<string, Room>();
  private byCode = new Map<string, string>();
  private readonly catalog: ReadonlyMap<string, LocalTrackInfo>;
  private readonly xpScale: number;
  private readonly bank: FurniBank | undefined;

  constructor(catalog: ReadonlyMap<string, LocalTrackInfo>, xpScale = 1, bank?: FurniBank) {
    this.catalog = catalog;
    this.xpScale = xpScale;
    this.bank = bank;
  }

  create(kind: unknown, now: number): { room: Room; ownerKey: string } | null {
    if (!(ROOM_KINDS as readonly unknown[]).includes(kind)) return null;
    if (this.rooms.size >= MAX_ROOMS) return null;
    const ownerKey = newSecret();
    const room = new Room({ id: newSecret(9), kind: kind as RoomKind, code: newSecret(9), ownerKey, catalog: this.catalog, xpScale: this.xpScale, ...(this.bank ? { bank: this.bank } : {}) }, now);
    this.rooms.set(room.id, room);
    this.byCode.set(room.code, room.id);
    return { room, ownerKey };
  }

  /** Remonta uma sala guardada antes do reinício. Ignora ids ou códigos repetidos. */
  restore(snap: RoomSnapshot, now: number): Room | null {
    if (this.rooms.has(snap.id) || this.byCode.has(snap.code) || this.rooms.size >= MAX_ROOMS) return null;
    const room = Room.restore(snap, { catalog: this.catalog, xpScale: this.xpScale, ...(this.bank ? { bank: this.bank } : {}) }, now);
    this.rooms.set(room.id, room);
    this.byCode.set(room.code, room.id);
    return room;
  }

  byLinkCode(code: string): Room | undefined {
    const id = this.byCode.get(code);
    return id ? this.rooms.get(id) : undefined;
  }

  byId(id: string): Room | undefined {
    return this.rooms.get(id);
  }

  /** Atualiza o índice depois que o dono gerou um link novo; o antigo para de funcionar. */
  syncCode(room: Room, previous: string): void {
    if (room.code === previous) return;
    this.byCode.delete(previous);
    this.byCode.set(room.code, room.id);
  }

  /** Apaga salas vazias há mais de EMPTY_ROOM_TTL. Devolve os ids apagados. */
  sweep(now: number): string[] {
    const gone: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.connectedCount() === 0 && now - room.lastActive >= EMPTY_ROOM_TTL) {
        this.rooms.delete(room.id);
        this.byCode.delete(room.code);
        gone.push(room.id);
      }
    }
    return gone;
  }

  all(): Room[] {
    return [...this.rooms.values()];
  }

  get size(): number {
    return this.rooms.size;
  }
}
