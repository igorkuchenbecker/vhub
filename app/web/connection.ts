// Conexão do navegador com uma sala: hello, reconexão com a mesma identidade, relógio e ações.
import { estimateOffset, type ClockSample } from "../shared/clock.ts";
import {
  PROTOCOL_VERSION,
  type Action,
  type ClientMessage,
  type Member,
  type Profile,
  type Role,
  type RoomState,
  type ServerMessage,
  type Track,
} from "../shared/protocol.ts";
import type { PlacedFurni, StoredFurni } from "../shared/furniture.ts";
import { store } from "./store.ts";

export interface RoomEvents {
  /** Qualquer mensagem do servidor, depois de aplicada ao estado local. */
  onMessage(msg: ServerMessage): void;
  onConnection(connected: boolean): void;
  /** Erro definitivo (sala não existe, expulso): não tenta reconectar. */
  onFatal(message: string): void;
}

export class RoomConnection {
  readonly roomId: string;
  room: RoomState | null = null;
  members = new Map<string, Member>();
  playlist: Track[] = [];
  /** Móveis colocados na sala (ADR 0016). */
  furni: PlacedFurni[] = [];
  /** Meus móveis (guardados e colocados), quando tenho perfil salvo. */
  inventory: StoredFurni[] = [];
  memberId: string | null = null;
  role: Role = "member";
  code: string;
  connected = false;

  private ws: WebSocket | null = null;
  private samples: ClockSample[] = [];
  private offset = 0;
  private retry = 0;
  private pingTimer: number | undefined;
  private stopped = false;
  private profile: Profile;
  private readonly events: RoomEvents;
  /** Versão do site no servidor da primeira conexão desta página (ADR 0014). */
  private build: string | undefined;

  constructor(roomId: string, code: string, profile: Profile, events: RoomEvents) {
    this.roomId = roomId;
    this.code = code;
    this.profile = profile;
    this.events = events;
  }

  /** Relógio do servidor estimado, em ms. */
  serverNow(): number {
    return Date.now() + this.offset;
  }

  me(): Member | undefined {
    return this.memberId ? this.members.get(this.memberId) : undefined;
  }

  isMod(): boolean {
    return this.role === "owner" || this.role === "mod";
  }

  connect(): void {
    if (this.stopped) return;
    const resume = store.resume(this.roomId);
    const url = new URL("/ws", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    // Quem já está na sala volta pelo id (vale mesmo se o dono trocou o link); novatos usam o link.
    if (resume || store.ownerKey(this.roomId)) url.searchParams.set("room", this.roomId);
    else url.searchParams.set("code", this.code);
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      this.raw({
        type: "hello",
        protocol: PROTOCOL_VERSION,
        profile: this.profile,
        ...(resume ? { resume } : {}),
        ...(store.ownerKey(this.roomId) ? { ownerKey: store.ownerKey(this.roomId) } : {}),
        ...(store.account() ? { account: store.account()! } : {}),
      });
    };
    ws.onmessage = (ev) => this.receive(JSON.parse(String(ev.data)) as ServerMessage);
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.connected = false;
      clearInterval(this.pingTimer);
      this.events.onConnection(false);
      if (ev.code === 1008 || ev.code === 4001) {
        // 1008: recusado (sala não existe, link expirado). 4001: expulso.
        if (ev.reason === "link expirado" && resume) {
          store.clearResume(this.roomId); // a vaga expirou: tenta de novo como novato
          return this.connect();
        }
        this.stopped = true;
        this.events.onFatal(ev.code === 4001 ? "Você foi removido desta sala." : ev.reason || "Não foi possível entrar na sala.");
        return;
      }
      if (ev.code === 4000) {
        this.stopped = true;
        this.events.onFatal("Você abriu esta sala em outra aba.");
        return;
      }
      const wait = Math.min(5000, 250 * 2 ** this.retry++);
      setTimeout(() => this.connect(), wait);
    };
  }

  close(): void {
    this.stopped = true;
    this.ws?.close();
  }

  /** Envia uma ação. "skip" leva a versão atual, para dois pulos simultâneos valerem um. */
  act(action: Action): string {
    const id = crypto.randomUUID();
    this.raw({ type: "action", id, ...(action.type === "skip" ? { baseVersion: this.room?.version ?? 0 } : {}), action });
    return id;
  }

  private raw(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private ping(): void {
    this.raw({ type: "ping", t0: Date.now() });
  }

  private receive(msg: ServerMessage): void {
    switch (msg.type) {
      case "welcome":
        // O servidor foi atualizado enquanto a página estava aberta: recarrega para pegar o site novo.
        // A chave de retorno fica nesta aba, então a página nova volta à mesma vaga.
        if (msg.build && this.build && msg.build !== this.build) {
          store.setResume(this.roomId, { memberId: msg.you.memberId, key: msg.you.resumeKey });
          this.stopped = true;
          this.ws?.close();
          location.reload();
          return;
        }
        this.build ??= msg.build;
        this.memberId = msg.you.memberId;
        this.role = msg.you.role;
        store.setResume(this.roomId, { memberId: msg.you.memberId, key: msg.you.resumeKey });
        if (msg.code) this.code = msg.code;
        this.connected = true;
        this.retry = 0;
        this.room = msg.room;
        this.playlist = msg.playlist;
        this.furni = msg.furni ?? [];
        this.members = new Map(msg.members.map((m) => [m.id, m]));
        {
          const me = this.me();
          if (me) this.profile = { name: me.name, color: me.color, species: me.species, accessory: me.accessory };
        }
        // Estimativa grosseira até os pings voltarem; depois rajada de 8 e um a cada 2 s.
        if (this.samples.length === 0) this.offset = msg.serverNow - Date.now();
        for (let i = 0; i < 8; i++) setTimeout(() => this.ping(), i * 60);
        clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => this.ping(), 2000);
        this.events.onConnection(true);
        break;
      case "pong": {
        this.samples.push({ t0: msg.t0, ts: msg.ts, t1: Date.now() });
        if (this.samples.length > 30) this.samples.shift();
        const est = estimateOffset(this.samples);
        if (est) this.offset = est.offset;
        break;
      }
      case "room":
        if (!this.room || msg.room.version >= this.room.version) this.room = msg.room;
        break;
      case "member-joined":
      case "member":
        this.members.set(msg.member.id, msg.member);
        if (msg.member.id === this.memberId) {
          this.role = msg.member.role;
          this.profile = { name: msg.member.name, color: msg.member.color, species: msg.member.species, accessory: msg.member.accessory };
        }
        break;
      case "member-left":
        this.members.delete(msg.memberId);
        break;
      case "moved": {
        const m = this.members.get(msg.memberId);
        if (m) {
          Object.assign(m, { fromX: msg.fromX, fromY: msg.fromY, x: msg.x, y: msg.y, t0: msg.t0, path: msg.path });
          if (msg.sitting) m.sitting = msg.sitting;
          else delete m.sitting;
          delete m.pose; // andar levanta (o servidor faz o mesmo)
        }
        break;
      }
      case "furni":
        this.furni = msg.furni;
        break;
      case "inventory":
        this.inventory = msg.furni;
        break;
      case "playlist":
        this.playlist = msg.tracks;
        break;
      case "link":
        this.code = msg.code;
        break;
      case "kicked":
        store.clearResume(this.roomId);
        break;
    }
    this.events.onMessage(msg);
  }
}
