// Servidor HTTP + WebSocket do vhub.
//   POST /api/rooms            {kind: "music"|"live"} -> {roomId, code, ownerKey, kind}
//   GET  /api/rooms/:code      -> {roomId, kind}
//   GET  /api/catalog          -> faixas locais [{id, title, duration}]
//   WS   /ws?code=CODE         entrar por link
//   WS   /ws?room=ROOM_ID      voltar (exige resume ou ownerKey no hello)
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket } from "ws";
import { parseClientMessage, PROTOCOL_VERSION, type ServerMessage } from "../shared/protocol.ts";
import { LOCAL_CATALOG } from "./catalog.ts";
import { RateLimiter } from "./rate.ts";
import { Registry } from "./registry.ts";
import type { LocalTrackInfo, Out, Room } from "./room.ts";

export interface ServerOptions {
  port?: number;
  host?: string;
  now?: () => number;
  catalog?: ReadonlyMap<string, LocalTrackInfo>;
  /** Origens aceitas no WebSocket (ex.: https://vhub.example). Vazio = todas (desenvolvimento). */
  allowedOrigins?: string[];
  tickMs?: number;
}

export interface RunningServer {
  http: Server;
  registry: Registry;
  url: string;
  close(): Promise<void>;
}

const MAX_BODY = 1024;

export function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  const now = opts.now ?? Date.now;
  const registry = new Registry(opts.catalog ?? LOCAL_CATALOG);
  /** Sockets por sala e por membro. */
  const sockets = new Map<string, Map<string, WebSocket>>();
  const createLimits = new Map<string, RateLimiter>();

  function deliver(room: Room, out: Out[]): void {
    const conns = sockets.get(room.id);
    if (!conns) return;
    for (const o of out) {
      const data = JSON.stringify(o.msg);
      if (o.to) {
        const ws = conns.get(o.to);
        if (ws?.readyState === ws?.OPEN) ws?.send(data);
      } else {
        for (const [id, ws] of conns) if (id !== o.except && ws.readyState === ws.OPEN) ws.send(data);
      }
    }
  }

  function json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  }

  function handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "POST" && url.pathname === "/api/rooms") {
      const ip = req.socket.remoteAddress ?? "?";
      let lim = createLimits.get(ip);
      if (!lim) createLimits.set(ip, (lim = new RateLimiter(10, 60_000)));
      if (!lim.allow(now())) return json(res, 429, { error: "muitas salas criadas; tente daqui a pouco" });
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => {
        body += chunk;
        if (body.length > MAX_BODY) req.destroy();
      });
      req.on("end", () => {
        let kind: unknown;
        try {
          kind = (JSON.parse(body || "{}") as { kind?: unknown }).kind;
        } catch {
          return json(res, 400, { error: "JSON inválido" });
        }
        const created = registry.create(kind, now());
        if (!created) return json(res, 400, { error: "tipo de sala inválido ou limite de salas atingido" });
        json(res, 201, { roomId: created.room.id, code: created.room.code, ownerKey: created.ownerKey, kind: created.room.kind });
      });
      return;
    }
    const m = /^\/api\/rooms\/([A-Za-z0-9_-]{1,32})$/.exec(url.pathname);
    if (req.method === "GET" && m) {
      const room = registry.byLinkCode(m[1]!);
      if (!room) return json(res, 404, { error: "sala não encontrada" });
      return json(res, 200, { roomId: room.id, kind: room.kind });
    }
    if (req.method === "GET" && url.pathname === "/api/catalog") {
      return json(res, 200, [...(opts.catalog ?? LOCAL_CATALOG)].map(([id, t]) => ({ id, title: t.title, duration: t.duration })));
    }
    if (req.method === "GET" && url.pathname === "/api/health") return json(res, 200, { ok: true, rooms: registry.size });
    json(res, 404, { error: "não encontrado" });
  }

  const http = createServer(handleHttp);
  const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 32 * 1024 });

  wss.on("connection", (ws, req) => {
    const origin = req.headers.origin;
    if (opts.allowedOrigins?.length && (!origin || !opts.allowedOrigins.includes(origin))) {
      ws.close(1008, "origem não permitida");
      return;
    }
    const url = new URL(req.url ?? "/ws", "http://localhost");
    const code = url.searchParams.get("code");
    const roomId = url.searchParams.get("room");
    let room: Room | undefined;
    let memberId: string | null = null;
    const sendNow = (msg: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));
    const fail = (message: string) => {
      sendNow({ type: "error", message });
      ws.close(1008, message.slice(0, 100));
    };

    ws.on("message", (data) => {
      const msg = parseClientMessage(data.toString());
      if (!msg) return sendNow({ type: "error", message: "mensagem inválida" });

      if (!memberId) {
        if (msg.type !== "hello") return fail("a primeira mensagem deve ser hello");
        if (msg.protocol !== PROTOCOL_VERSION) return fail(`protocolo ${String(msg.protocol)} não suportado`);
        const resume = msg.resume && typeof msg.resume.memberId === "string" && typeof msg.resume.key === "string" ? msg.resume : undefined;
        const ownerKey = typeof msg.ownerKey === "string" ? msg.ownerKey : undefined;
        room = code ? registry.byLinkCode(code) : roomId ? registry.byId(roomId) : undefined;
        if (!room) return fail("sala não encontrada");
        // Pelo id da sala só volta quem já estava nela ou o dono; novatos precisam do link atual.
        if (!code && !room.canResume(resume) && !room.isOwnerKey(ownerKey)) return fail("link expirado");
        const r = room.join(msg.profile, now(), resume, ownerKey);
        if (!r.ok) return fail(r.reason === "full" ? "sala cheia" : "você foi removido desta sala");
        memberId = r.memberId;
        let conns = sockets.get(room.id);
        if (!conns) sockets.set(room.id, (conns = new Map()));
        const old = conns.get(memberId);
        conns.set(memberId, ws);
        if (old && old !== ws) old.close(4000, "conectado em outra aba");
        sendNow(room.welcome(memberId, now()));
        deliver(room, r.out);
        return;
      }

      if (!room) return;
      if (msg.type === "ping") {
        if (typeof msg.t0 === "number") sendNow({ type: "pong", t0: msg.t0, ts: now() });
        return;
      }
      if (msg.type !== "action") return;
      const before = room.code;
      const { out, disconnect } = room.act(memberId, msg.id, msg.baseVersion, msg.action, now());
      registry.syncCode(room, before);
      deliver(room, out);
      const conns = sockets.get(room.id);
      for (const id of disconnect) {
        const s = conns?.get(id);
        conns?.delete(id);
        s?.close(4001, "removido");
      }
    });

    ws.on("close", () => {
      if (!room || !memberId) return;
      const conns = sockets.get(room.id);
      if (conns?.get(memberId) !== ws) return; // substituído por outra conexão
      conns.delete(memberId);
      deliver(room, room.disconnect(memberId, now()));
    });
  });

  const timer = setInterval(() => {
    const t = now();
    for (const room of registry.all()) deliver(room, room.tick(t));
    for (const id of registry.sweep(t)) sockets.delete(id);
    if (createLimits.size > 10_000) createLimits.clear();
  }, opts.tickMs ?? 250);

  return new Promise((resolve) => {
    http.listen(opts.port ?? 8787, opts.host ?? "127.0.0.1", () => {
      const addr = http.address() as AddressInfo;
      resolve({
        http,
        registry,
        url: `http://${addr.address}:${addr.port}`,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(timer);
            for (const c of wss.clients) c.terminate();
            wss.close(() => http.close(() => done()));
          }),
      });
    });
  });
}
