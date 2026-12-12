// Servidor único dos três PoCs: uma sala, estado autoritativo, presença,
// posições no espaço e chat. WebSocket na porta 8787 (ou PORT).
// Simulação de rede ruim por conexão: ws://host/ws?delay=200&jitter=50
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import {
  advanceIfEnded,
  applyCommand,
  initialState,
  type CommandEnvelope,
  type PlaybackState,
  type Track,
} from "../shared/room.ts";
import { ACCESSORIES, PROTOCOL_VERSION, SPECIES, parseClientMessage, type Accessory, type Member, type ServerMessage, type Species } from "../shared/protocol.ts";
import { OrderedDelayQueue, parseNetSim } from "../shared/netsim.ts";
import { clampDestination, positionAt } from "../shared/space.ts";

const PORT = Number(process.env.PORT ?? 8787);
/** Quanto tempo (ms) um membro desconectado continua na sala como "ausente". */
const RECONNECT_GRACE = 30_000;
const MAX_CHAT = 500;
const REACTIONS = new Set(["❤️", "🔥", "👏", "🎵", "😂", "👀"]);

export const CATALOG: Track[] = [
  { id: "click-60", title: "Faixa de cliques (60 s)", duration: 60_000, provider: "local", source: "/audio/click-60.wav", addedBy: "catalog" },
  { id: "tones-45", title: "Arpejo de teste (45 s)", duration: 45_000, provider: "local", source: "/audio/tones-45.wav", addedBy: "catalog" },
];

interface Session {
  member: Member;
  ws: WebSocket | null;
  out: OrderedDelayQueue | null;
  inbound: OrderedDelayQueue | null;
  /** Para animar a caminhada: de onde saiu e quando. */
  moveFrom: { x: number; y: number };
  moveT0: number;
  removeTimer: NodeJS.Timeout | null;
}

let state: PlaybackState = initialState();
const seen = new Set<string>();
/** Votos da faixa atual (estilo "woot/meh"). Zeram quando a faixa muda. */
let votes = { trackKey: "", woot: new Set<string>(), meh: new Set<string>() };

function trackKey(s: PlaybackState): string {
  return s.current ? `${s.current.id}@${s.startedAt}` : "";
}

function votesMessage(): ServerMessage {
  return { type: "votes", trackKey: votes.trackKey, woot: [...votes.woot], meh: [...votes.meh] };
}

/** Chamado sempre que o estado muda: zera votos se a faixa trocou. */
function setState(next: PlaybackState): void {
  state = next;
  broadcast({ type: "state", state });
  const key = trackKey(state);
  if (key !== votes.trackKey) {
    votes = { trackKey: key, woot: new Set(), meh: new Set() };
    broadcast(votesMessage());
  }
}
const sessions = new Map<string, Session>();

function send(s: Session, msg: ServerMessage): void {
  const ws = s.ws;
  const out = s.out;
  if (!ws || !out) return;
  const data = JSON.stringify(msg);
  out.push(() => {
    if (ws.readyState === ws.OPEN) ws.send(data);
  });
}

function broadcast(msg: ServerMessage, except?: string): void {
  for (const [id, s] of sessions) if (id !== except) send(s, msg);
}

function members(): Member[] {
  const now = Date.now();
  return [...sessions.values()].map((s) => {
    const p = positionAt(s.moveFrom, s.member, s.moveT0, now);
    return { ...s.member, x: Math.round(p.x), y: Math.round(p.y) };
  });
}

function isTrack(t: unknown): t is Track {
  if (typeof t !== "object" || t === null) return false;
  const o = t as Record<string, unknown>;
  return (
    typeof o.id === "string" && o.id.length <= 64 &&
    typeof o.title === "string" && o.title.length <= 200 &&
    typeof o.duration === "number" && o.duration > 0 && o.duration < 4 * 3600_000 &&
    (o.provider === "local" || o.provider === "youtube") &&
    typeof o.source === "string" && o.source.length <= 200
  );
}

function handle(session: Session, raw: string): void {
  const msg = parseClientMessage(raw);
  if (!msg) return send(session, { type: "error", message: "mensagem inválida" });
  const now = Date.now();
  switch (msg.type) {
    case "ping":
      if (typeof msg.t0 === "number") send(session, { type: "pong", t0: msg.t0, ts: Date.now() });
      return;
    case "command": {
      const env = msg.envelope as CommandEnvelope | undefined;
      if (!env || typeof env.id !== "string" || typeof env.baseVersion !== "number" || !env.command) return;
      if (env.command.type === "enqueue") {
        if (!isTrack(env.command.track)) return send(session, { type: "error", message: "faixa inválida" });
        env.command.track.addedBy = session.member.id; // autoria vem do servidor, não do cliente
      }
      state = advanceIfEnded(state, now);
      const r = applyCommand(state, env, now, seen);
      if (r.accepted) {
        setState(r.state);
      } else if (r.reason !== "duplicate") {
        send(session, { type: "rejected", commandId: env.id, reason: r.reason, state });
      }
      return;
    }
    case "status":
      if (!["listening", "away", "cant-play"].includes(msg.status)) return;
      session.member.status = msg.status;
      broadcast({ type: "member-status", memberId: session.member.id, status: msg.status });
      return;
    case "move": {
      const dest = clampDestination(msg.x, msg.y);
      if (!dest) return;
      const from = positionAt(session.moveFrom, session.member, session.moveT0, now);
      session.moveFrom = { x: Math.round(from.x), y: Math.round(from.y) };
      session.moveT0 = now;
      session.member.x = dest.x;
      session.member.y = dest.y;
      broadcast({ type: "moved", memberId: session.member.id, fromX: session.moveFrom.x, fromY: session.moveFrom.y, x: dest.x, y: dest.y, t0: now });
      return;
    }
    case "chat": {
      if (typeof msg.text !== "string") return;
      const text = msg.text.trim().slice(0, MAX_CHAT);
      if (!text) return;
      // O texto é repassado cru; o cliente o insere como texto (textContent), nunca como HTML.
      broadcast({ type: "chat", memberId: session.member.id, text, at: now });
      return;
    }
    case "vote": {
      if ((msg.vote !== "woot" && msg.vote !== "meh") || !votes.trackKey) return;
      const id = session.member.id;
      votes.woot.delete(id);
      votes.meh.delete(id);
      votes[msg.vote].add(id);
      broadcast(votesMessage());
      return;
    }
    case "react":
      if (typeof msg.emoji !== "string" || !REACTIONS.has(msg.emoji)) return;
      broadcast({ type: "react", memberId: session.member.id, emoji: msg.emoji });
      return;
    case "hello":
      return; // hello só vale como primeira mensagem
  }
}

function startSession(ws: WebSocket, url: URL, firstRaw: string): Session | null {
  const hello = parseClientMessage(firstRaw);
  if (!hello || hello.type !== "hello") return null;
  if (hello.protocol !== PROTOCOL_VERSION) {
    ws.send(JSON.stringify({ type: "error", message: `protocolo ${hello.protocol} não suportado` }));
    return null;
  }
  const net = parseNetSim(url.searchParams);
  let session = hello.memberId ? sessions.get(hello.memberId) : undefined;
  if (session) {
    // Reconexão: mesma identidade, mesma posição.
    if (session.removeTimer) clearTimeout(session.removeTimer);
    session.removeTimer = null;
    session.ws?.terminate();
  } else {
    const id = randomUUID().slice(0, 8);
    const spot = clampDestination(200 + Math.random() * 560, 160 + Math.random() * 260) ?? { x: 480, y: 300 };
    session = {
      member: {
        id,
        name: String(hello.name ?? "anônimo").slice(0, 24) || "anônimo",
        color: /^#[0-9a-f]{6}$/i.test(String(hello.color)) ? hello.color : "#7ee0b0",
        species: (SPECIES as readonly string[]).includes(String(hello.species)) ? (hello.species as Species) : "kid",
        accessory: (ACCESSORIES as readonly string[]).includes(String(hello.accessory)) ? (hello.accessory as Accessory) : "none",
        status: "listening",
        ...spot,
      },
      ws: null,
      out: null,
      inbound: null,
      moveFrom: spot,
      moveT0: 0,
      removeTimer: null,
    };
    sessions.set(id, session);
    broadcast({ type: "member-joined", member: session.member }, id);
  }
  session.ws = ws;
  session.out = new OrderedDelayQueue(net);
  session.inbound = new OrderedDelayQueue(net);
  session.member.status = "listening";
  broadcast({ type: "member-status", memberId: session.member.id, status: "listening" }, session.member.id);
  state = advanceIfEnded(state, Date.now());
  send(session, { type: "welcome", memberId: session.member.id, serverNow: Date.now(), state, members: members(), catalog: CATALOG });
  send(session, votesMessage());
  return session;
}

const http = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  res.end("vhub PoC server: use WebSocket em /ws\n");
});
const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 16 * 1024 });

wss.on("connection", (ws, req) => {
  const url = new URL(req.url ?? "/ws", "http://localhost");
  let session: Session | null = null;
  ws.on("message", (data) => {
    const raw = data.toString();
    if (!session) {
      // O hello também passa pelo atraso simulado, para medir entrada sob rede ruim.
      const net = parseNetSim(url.searchParams);
      new OrderedDelayQueue(net).push(() => {
        if (session) return;
        session = startSession(ws, url, raw);
        if (!session) ws.close(1008, "hello inválido");
      });
      return;
    }
    const s = session;
    s.inbound?.push(() => {
      if (s.ws === ws) handle(s, raw);
    });
  });
  ws.on("close", () => {
    const s = session;
    if (!s || s.ws !== ws) return;
    s.ws = null;
    s.member.status = "away";
    broadcast({ type: "member-status", memberId: s.member.id, status: "away" });
    s.removeTimer = setTimeout(() => {
      sessions.delete(s.member.id);
      votes.woot.delete(s.member.id);
      votes.meh.delete(s.member.id);
      broadcast({ type: "member-left", memberId: s.member.id });
    }, RECONNECT_GRACE);
  });
});

// Avança a fila quando uma faixa termina, mesmo sem ninguém mandar comando.
setInterval(() => {
  const next = advanceIfEnded(state, Date.now());
  if (next !== state) setState(next);
}, 250);

http.listen(PORT, () => {
  console.log(`vhub PoC server em http://localhost:${PORT} (WebSocket em /ws)`);
});
