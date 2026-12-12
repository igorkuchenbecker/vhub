// Conexão do navegador com a sala: reconexão, relógio e envio de comandos.
import { estimateOffset, type ClockSample } from "../clock.ts";
import { PROTOCOL_VERSION, type Accessory, type ClientMessage, type Member, type ServerMessage, type Species } from "../protocol.ts";
import { initialState, type Command, type PlaybackState, type Track } from "../room.ts";

export interface Profile {
  name: string;
  color: string;
  species?: Species;
  accessory?: Accessory;
}

export interface RoomEvents {
  onState?(state: PlaybackState): void;
  onMembers?(members: Map<string, Member>): void;
  onMessage?(msg: ServerMessage): void;
  onConnection?(connected: boolean): void;
}

export class RoomConnection {
  state: PlaybackState = initialState();
  members = new Map<string, Member>();
  catalog: Track[] = [];
  memberId: string | null = sessionStorage.getItem("vhub.memberId");
  connected = false;
  bytesIn = 0;

  private ws: WebSocket | null = null;
  private samples: ClockSample[] = [];
  private offset = 0;
  private blockedUntil = 0;
  private retry = 0;
  private pingTimer: number | undefined;

  private readonly profile: Profile;
  private readonly events: RoomEvents;
  private readonly url: string;

  constructor(profile: Profile, events: RoomEvents = {}, url = defaultUrl()) {
    this.profile = profile;
    this.events = events;
    this.url = url;
  }

  /** Relógio do servidor estimado, em ms. */
  serverNow(): number {
    return Date.now() + this.offset;
  }

  connect(): void {
    if (Date.now() < this.blockedUntil) {
      setTimeout(() => this.connect(), this.blockedUntil - Date.now());
      return;
    }
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.raw({ type: "hello", protocol: PROTOCOL_VERSION, ...this.profile, memberId: this.memberId ?? undefined });
    };
    ws.onmessage = (ev) => {
      const text = String(ev.data);
      this.bytesIn += text.length;
      this.receive(JSON.parse(text) as ServerMessage);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.connected = false;
      clearInterval(this.pingTimer);
      this.events.onConnection?.(false);
      const wait = Math.min(5000, 250 * 2 ** this.retry++);
      setTimeout(() => this.connect(), wait);
    };
  }

  /** Simula uma queda de rede: fecha e impede reconexão por `ms`. */
  simulateDrop(ms: number): void {
    this.blockedUntil = Date.now() + ms;
    this.ws?.close();
  }

  send(command: Command): string {
    const id = crypto.randomUUID();
    this.raw({ type: "command", envelope: { id, baseVersion: this.state.version, command } });
    return id;
  }

  raw(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private ping(): void {
    this.raw({ type: "ping", t0: Date.now() });
  }

  private receive(msg: ServerMessage): void {
    switch (msg.type) {
      case "welcome":
        this.memberId = msg.memberId;
        sessionStorage.setItem("vhub.memberId", msg.memberId);
        this.connected = true;
        this.catalog = msg.catalog;
        this.members = new Map(msg.members.map((m) => [m.id, m]));
        // Estimativa grosseira até os pings chegarem; depois, rajada de 8 pings e um a cada 2 s.
        if (this.samples.length === 0) this.offset = msg.serverNow - Date.now();
        for (let i = 0; i < 8; i++) setTimeout(() => this.ping(), i * 60);
        clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => this.ping(), 2000);
        this.setState(msg.state);
        this.events.onMembers?.(this.members);
        this.events.onConnection?.(true);
        break;
      case "pong": {
        this.samples.push({ t0: msg.t0, ts: msg.ts, t1: Date.now() });
        if (this.samples.length > 30) this.samples.shift();
        const est = estimateOffset(this.samples);
        if (est) this.offset = est.offset;
        break;
      }
      case "state":
      case "rejected":
        this.setState(msg.state);
        break;
      case "member-joined":
        this.members.set(msg.member.id, msg.member);
        this.events.onMembers?.(this.members);
        break;
      case "member-left":
        this.members.delete(msg.memberId);
        this.events.onMembers?.(this.members);
        break;
      case "member-status": {
        const m = this.members.get(msg.memberId);
        if (m) m.status = msg.status;
        this.events.onMembers?.(this.members);
        break;
      }
    }
    this.events.onMessage?.(msg);
  }

  private setState(s: PlaybackState): void {
    // Nunca aceita um estado mais velho do que o que já temos.
    if (s.version < this.state.version) return;
    this.state = s;
    this.events.onState?.(s);
  }
}

function defaultUrl(): string {
  const page = new URL(location.href);
  const ws = new URL("/ws", location.href);
  ws.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  for (const k of ["delay", "jitter"]) {
    const v = page.searchParams.get(k);
    if (v) ws.searchParams.set(k, v);
  }
  return ws.toString();
}

export function randomColor(): string {
  const palette = ["#7ee0b0", "#ff7a6b", "#c9a7ff", "#ffd36b", "#6bc7ff", "#ff9bd2"];
  return palette[Math.floor(Math.random() * palette.length)]!;
}
