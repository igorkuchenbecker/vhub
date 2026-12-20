// Registro das salas em memória. Com um RoomStore (ADR 0014), o servidor grava e remonta as salas daqui.
import type { RoomShape } from "../shared/iso.ts";
import { ROOM_KINDS, type RoomKind } from "../shared/protocol.ts";
import { newSecret, Room, type FurniBank, type LocalTrackInfo, type RoomSnapshot } from "./room.ts";

export const MAX_ROOMS = 500;
/** Uma sala sem ninguém conectado por este tempo (ms) é apagada. */
export const EMPTY_ROOM_TTL = 10 * 60_000;

export interface HomeSpec {
  roomId?: string;
  code?: string;
  ownerKey?: string;
  name?: string;
  listed?: boolean;
  /** Formato do quarto (ADR 0026). */
  shape?: RoomShape;
}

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

  /**
   * Cria uma sala. `home` remonta o quarto de um perfil (ADR 0018) com o mesmo id, código e chave de
   * dono de antes; se o código já estiver em uso por outra sala, o quarto ganha um código novo.
   */
  create(kind: unknown, now: number, home?: HomeSpec): { room: Room; ownerKey: string } | null {
    if (!(ROOM_KINDS as readonly unknown[]).includes(kind)) return null;
    if (this.rooms.size >= MAX_ROOMS) return null;
    if (home?.roomId && this.rooms.has(home.roomId)) return null;
    const ownerKey = home?.ownerKey ?? newSecret();
    const code = home?.code && !this.byCode.has(home.code) ? home.code : newSecret(9);
    const room = new Room(
      { id: home?.roomId ?? newSecret(9), kind: kind as RoomKind, code, ownerKey, catalog: this.catalog, xpScale: this.xpScale, ...(this.bank ? { bank: this.bank } : {}), ...(home ? { home: true, name: home.name, listed: home.listed, ...(home.shape ? { shape: home.shape } : {}) } : {}) },
      now,
    );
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

  /** Salas na lista de salas abertas: as mais cheias primeiro. */
  listed(): Room[] {
    return [...this.rooms.values()].filter((r) => r.listed).sort((a, b) => b.connectedCount() - a.connectedCount());
  }

  all(): Room[] {
    return [...this.rooms.values()];
  }

  get size(): number {
    return this.rooms.size;
  }
}
