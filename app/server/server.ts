// Servidor HTTP + WebSocket do vhub.
//   POST /api/rooms            {kind: "music"|"live", hostKey?} -> {roomId, code, ownerKey, kind}
//   GET  /api/rooms/:code      -> {roomId, kind}
//   GET  /api/catalog          -> faixas locais [{id, title, duration}]
//   GET  /api/youtube/search?q&room&member&key -> vídeos encontrados (só para quem está numa sala)
//   GET  /api/config           -> {twitch, spotifyClientId, hostKeyRequired, profiles} (o que está ligado aqui)
//   POST /api/profile          -> {id, secret}: perfil novo que dura (ADR 0011)
//   POST /api/profile/load     {id, secret} -> {profile, xp}
//   POST /api/profile/delete   {id, secret} -> {ok}
//   POST /api/shop/me          {id, secret} -> {xp, points, owned}   (loja, ADR 0012)
//   POST /api/shop/buy         {id, secret, item} -> {xp, points, owned, furni} ou {error}  (item = cosmético ou móvel, ADR 0016)
//   POST /api/ranking          {id, secret, period?, hidden?} -> {top, mine, hidden}  (ADR 0013)
//   POST /api/home             {id, secret} -> {roomId, code, ownerKey, kind}: o quarto do perfil (ADR 0018)
//   GET  /api/rooms/open       -> salas na lista de salas abertas [{code, kind, name, people, ...}]
//   GET  /*                    -> site pronto (dist/), se staticDir for informado
//   WS   /ws?code=CODE         entrar por link
//   WS   /ws?room=ROOM_ID      voltar (exige resume ou ownerKey no hello)
import { isShape } from "../shared/iso.ts";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve as resolvePath, sep } from "node:path";
import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket } from "ws";
import { parseClientMessage, PROTOCOL_VERSION, type ServerMessage, type VideoSearchResult } from "../shared/protocol.ts";
import { LOCAL_CATALOG } from "./catalog.ts";
import type { ProfileStore } from "./profiles.ts";
import type { RoomStore } from "./room-store.ts";
import { RateLimiter } from "./rate.ts";
import { Registry } from "./registry.ts";
import { isFurniItem, isTradeAction, TradeDesk, type TradeDone } from "./trades.ts";
import { sameSecret, type LocalTrackInfo, type Out, type Room } from "./room.ts";

export interface ServerOptions {
  port?: number;
  host?: string;
  now?: () => number;
  catalog?: ReadonlyMap<string, LocalTrackInfo>;
  /** Origens aceitas no WebSocket (ex.: https://vhub.example). Vazio = todas (desenvolvimento). */
  allowedOrigins?: string[];
  tickMs?: number;
  /** Encurta os tempos do XP para testar (1/30: 5 min viram 10 s). Padrão 1. */
  xpScale?: number;
  searchVideos?: (query: string) => Promise<VideoSearchResult[]>;
  /** Pasta do site pronto (`npm run build` gera `dist/`). Sem ela, só API e WebSocket. */
  staticDir?: string;
  /** Desliga a Twitch nas salas de live (pendência: ler o Twitch Developer Agreement). */
  disableTwitch?: boolean;
  /** Atrás do túnel da Cloudflare: IP real vem em CF-Connecting-IP e o WebSocket exige mesma origem. */
  behindTunnel?: boolean;
  /**
   * Client ID do app no Spotify Developer Dashboard. É público (vai para o navegador, que faz o
   * login com PKCE direto no Spotify); o vhub não tem client secret nem vê os tokens de ninguém.
   */
  spotifyClientId?: string;
  /**
   * Chave de anfitrião: com ela definida, só cria sala quem a informar (no modo público, quem tem
   * o endereço do túnel não cria salas nem usa o servidor). Entrar numa sala continua exigindo o
   * código de convite da sala.
   */
  hostKey?: string;
  /** Desliga os quartos (ADR 0018): sem eles, só cria sala quem tem a chave de anfitrião. */
  disableHomes?: boolean;
  /** Perfis que duram (SQLite). Sem isso, o perfil vive só no navegador, como antes. */
  profiles?: ProfileStore;
  /** Salas que sobrevivem ao reinício (ADR 0014). Sem isso, reiniciar apaga as salas, como antes. */
  rooms?: RoomStore;
  /** De quanto em quanto tempo (ms) grava as salas que mudaram. Padrão 3 s. */
  saveMs?: number;
  /**
   * Versão do site servido. Vai no welcome: o navegador que conectou a uma versão e reconecta a
   * outra recarrega a página sozinho, para pegar o site novo depois de uma atualização.
   */
  build?: string;
}


const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
};

/** Mesma origem: o host do Origin bate com o Host pedido (o túnel repassa o Host público). */
export function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export interface RunningServer {
  http: Server;
  registry: Registry;
  url: string;
  /** Quantas salas voltaram do disco ao subir. */
  restored: number;
  close(): Promise<void>;
}

const MAX_BODY = 1024;

export function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  const now = opts.now ?? Date.now;
  const registry = new Registry(opts.catalog ?? LOCAL_CATALOG, opts.xpScale, opts.profiles);
  const restored = opts.rooms ? opts.rooms.load(now()).filter((snap) => registry.restore(snap, now())).length : 0;
  // Móveis (ADR 0016): banco e salas guardadas podem ter divergido (sala que não voltou, gravação a
  // cada 3 s). O banco manda: o que não bate volta para o inventário do dono.
  if (opts.profiles) {
    const kept = opts.profiles.reconcileFurni(new Map(registry.all().map((r) => [r.id, new Set(r.furniList().map((f) => f.id))])));
    for (const room of registry.all()) room.keepFurni(kept.get(room.id) ?? new Set());
  }
  function saveRooms(): void {
    if (!opts.rooms) return;
    const t = now();
    for (const room of registry.all()) {
      try {
        opts.rooms.save(room.snapshot(), t);
      } catch (err) {
        console.error(`Não consegui guardar a sala ${room.id}:`, err);
      }
    }
  }
  /** Sockets por sala e por membro. */
  const sockets = new Map<string, Map<string, WebSocket>>();
  const createLimits = new Map<string, RateLimiter>();
  const searchLimit = new RateLimiter(12, 60_000);
  const profileLimits = new Map<string, RateLimiter>();
  /**
   * Perfil que dura de cada vaga ("sala/membro"), para guardar o XP (ADR 0011). Um perfil ganha XP
   * guardado numa vaga por vez: em outra aba ou sala ao mesmo tempo, o XP vale só pela sessão.
   */
  const seatProfile = new Map<string, string>();
  const profileSeat = new Map<string, string>();
  /** Balcão de trocas de cada sala (ADR 0019); só existe com perfis ligados. */
  const desks = new Map<string, TradeDesk>();
  function deskOf(room: Room): TradeDesk | null {
    const store = opts.profiles;
    if (!store) return null;
    let desk = desks.get(room.id);
    if (!desk) {
      desk = new TradeDesk({
        profileOf: (m) => seatProfile.get(`${room.id}/${m}`) ?? null,
        isConnected: (m) => room.isConnected(m),
        owned: (pid) => store.owned(pid),
        storedFurni: (pid) => new Map(store.list(pid).filter((f) => f.roomId === null).map((f) => [f.id, f.kind])),
        commit: (a, ia, b, ib) => store.trade(a, ia, b, ib),
      });
      desks.set(room.id, desk);
    }
    return desk;
  }
  /** Depois da troca no banco: cada vaga passa a ter (e a poder equipar) o que recebeu. */
  function applyTrade(room: Room, done: TradeDone): Out[] {
    const out: Out[] = [];
    for (const [from, to, items] of [[done.a, done.b, done.itemsA], [done.b, done.a, done.itemsB]] as const) {
      for (const item of items) {
        if (isFurniItem(item)) continue; // móvel: só muda o dono no banco
        out.push(...room.removeOwned(from, item));
        room.addOwned(to, item);
      }
    }
    for (const id of [done.a, done.b]) {
      const pid = seatProfile.get(`${room.id}/${id}`);
      const m = room.member(id);
      if (pid && m) opts.profiles!.saveProfile(pid, m, now());
      if (pid) out.push({ to: id, msg: { type: "inventory", furni: opts.profiles!.list(pid) } });
    }
    return out;
  }

  function deliver(room: Room, out: Out[]): void {
    for (const o of out) {
      if ((o.msg.type !== "xp" && o.msg.type !== "likes") || !o.to || !opts.profiles) continue;
      const pid = seatProfile.get(`${room.id}/${o.to}`);
      if (o.msg.type === "likes") {
        if (pid) opts.profiles.addLikes(pid, o.msg.count, now());
        continue;
      }
      const snap = pid ? room.xpSnapshot(o.to) : undefined;
      if (pid && snap) {
        opts.profiles.saveXp(pid, snap, now());
        opts.profiles.logXp(pid, o.msg.amount, o.msg.reason, now());
      }
    }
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

  function clientIp(req: IncomingMessage): string {
    const cf = req.headers["cf-connecting-ip"];
    if (opts.behindTunnel && typeof cf === "string" && cf) return cf;
    return req.socket.remoteAddress ?? "?";
  }

  const root = opts.staticDir ? resolvePath(opts.staticDir) : null;
  async function serveStatic(pathname: string, res: ServerResponse): Promise<void> {
    // Caminho dentro de root, sem "..": qualquer outra coisa vira a página do app.
    let rel: string;
    try {
      rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
    } catch {
      rel = "";
    }
    let file = join(root!, rel);
    if (!file.startsWith(root! + sep) && file !== root) file = join(root!, "index.html");
    try {
      if (!(await stat(file)).isFile()) throw new Error("dir");
    } catch {
      file = join(root!, "index.html"); // rotas do app (/, /r/CODIGO) caem na página principal
    }
    try {
      const body = await readFile(file);
      const type = TYPES[extname(file)] ?? "application/octet-stream";
      const cache = file.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache";
      res.writeHead(200, { "content-type": type, "cache-control": cache, ...SECURITY_HEADERS });
      res.end(body);
    } catch {
      json(res, 404, { error: "não encontrado" });
    }
  }

  /** Lê um corpo JSON pequeno e chama `then` com ele (ou responde 400). */
  function readJson(req: IncomingMessage, res: ServerResponse, then: (body: Record<string, unknown>) => void): void {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      body += chunk;
      if (body.length > MAX_BODY) req.destroy();
    });
    req.on("end", () => {
      let data: unknown;
      try {
        data = JSON.parse(body || "{}");
      } catch {
        return json(res, 400, { error: "JSON inválido" });
      }
      if (typeof data !== "object" || data === null) return json(res, 400, { error: "JSON inválido" });
      then(data as Record<string, unknown>);
    });
  }

  function handleProfile(req: IncomingMessage, res: ServerResponse, path: string): void {
    const store = opts.profiles;
    if (!store) return json(res, 503, { error: "perfis desligados neste servidor" });
    const ip = clientIp(req);
    let lim = profileLimits.get(ip);
    if (!lim) profileLimits.set(ip, (lim = new RateLimiter(20, 60_000)));
    if (!lim.allow(now())) return json(res, 429, { error: "muitas tentativas; tente daqui a pouco" });
    readJson(req, res, (body) => {
      if (path === "/api/profile") return json(res, 201, store.create(now()));
      const id = store.verify(body);
      if (!id) return json(res, 403, { error: "perfil não encontrado ou link de recuperação errado" });
      if (path === "/api/profile/load") return json(res, 200, store.get(id));
      if (path === "/api/shop/me") return json(res, 200, store.wallet(id));
      if (path === "/api/home") {
        if (opts.disableHomes) return json(res, 403, { error: "quartos desligados neste servidor" });
        const saved = store.getHome(id);
        let room = saved ? registry.byId(saved.roomId) : undefined;
        let ownerKey = saved?.ownerKey;
        if (!room) {
          // Formato escolhido na tela inicial só vale para o quarto novo; o de um quarto que já existe fica.
          const created = registry.create("music", now(), saved ?? (isShape(body.shape) ? { shape: body.shape } : {}));
          if (!created) return json(res, 503, { error: "limite de salas atingido; tente mais tarde" });
          room = created.room;
          ownerKey = created.ownerKey;
        }
        store.saveHome(id, { roomId: room.id, code: room.code, ownerKey: ownerKey!, name: room.name, listed: room.listed, shape: room.shape });
        return json(res, 200, { roomId: room.id, code: room.code, ownerKey, kind: room.kind });
      }
      if (path === "/api/ranking") {
        if (typeof body.hidden === "boolean") store.setHidden(id, body.hidden);
        const period = body.period === "dj" || body.period === "likes" || body.period === "all" ? body.period : "week";
        return json(res, 200, store.ranking(id, period, now()));
      }
      if (path === "/api/shop/buy") {
        const r = store.buy(id, typeof body.item === "string" ? body.item : "", now());
        if (!r.ok) {
          const error = { item: "item não existe", owned: "você já tem este item", level: "nível ainda baixo para este item", points: "pontos insuficientes", full: "seu inventário de móveis está cheio" }[r.reason];
          return json(res, 409, { error, ...store.wallet(id) });
        }
        // A vaga em que o perfil está agora já pode equipar o item.
        const seat = profileSeat.get(id);
        if (seat) {
          const [roomIdOf, memberOf] = seat.split("/");
          registry.byId(roomIdOf ?? "")?.addOwned(memberOf ?? "", body.item as string);
        }
        return json(res, 200, store.wallet(id));
      }
      store.delete(id);
      json(res, 200, { ok: true });
    });
  }

  function handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "POST" && ["/api/profile", "/api/profile/load", "/api/profile/delete", "/api/shop/me", "/api/shop/buy", "/api/ranking", "/api/home"].includes(url.pathname)) {
      return handleProfile(req, res, url.pathname);
    }
    if (req.method === "POST" && url.pathname === "/api/rooms") {
      const ip = clientIp(req);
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
        let hostKey: unknown;
        try {
          ({ kind, hostKey } = JSON.parse(body || "{}") as { kind?: unknown; hostKey?: unknown });
        } catch {
          return json(res, 400, { error: "JSON inválido" });
        }
        if (opts.hostKey && !sameSecret(hostKey, opts.hostKey)) {
          return json(res, 403, { error: "chave de anfitrião errada: só quem abriu o servidor cria salas" });
        }
        const created = registry.create(kind, now());
        if (!created) return json(res, 400, { error: "tipo de sala inválido ou limite de salas atingido" });
        json(res, 201, { roomId: created.room.id, code: created.room.code, ownerKey: created.ownerKey, kind: created.room.kind });
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/rooms/open") {
      return json(res, 200, registry.listed().slice(0, 100).map((r) => r.openInfo()));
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
    if (req.method === "GET" && url.pathname === "/api/youtube/search") {
      const query = url.searchParams.get("q")?.trim() ?? "";
      if (query.length < 2 || query.length > 120) return json(res, 400, { error: "Busque por um título ou artista (2 a 120 caracteres)." });
      // Só quem está numa sala busca: a cota da chave do YouTube não fica aberta para quem tem o endereço.
      const seat = { memberId: url.searchParams.get("member") ?? "", key: url.searchParams.get("key") ?? "" };
      if (!registry.byId(url.searchParams.get("room") ?? "")?.canResume(seat)) return json(res, 403, { error: "Entre numa sala para buscar vídeos." });
      if (!opts.searchVideos) return json(res, 503, { error: "Busca indisponível neste servidor. Você ainda pode adicionar por link ou ID." });
      if (!searchLimit.allow(now())) return json(res, 429, { error: "Muitas buscas agora. Tente novamente em instantes." });
      void opts.searchVideos(query).then(
        (results) => json(res, 200, { results }),
        () => json(res, 502, { error: "O YouTube não respondeu à busca. Tente novamente ou adicione por link." }),
      );
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/health") return json(res, 200, { ok: true, rooms: registry.size });
    if (req.method === "GET" && url.pathname === "/api/config") return json(res, 200, { twitch: !opts.disableTwitch, spotifyClientId: opts.spotifyClientId ?? null, hostKeyRequired: Boolean(opts.hostKey), profiles: Boolean(opts.profiles), homes: Boolean(opts.profiles) && !opts.disableHomes });
    if (root && (req.method === "GET" || req.method === "HEAD") && !url.pathname.startsWith("/api/")) {
      void serveStatic(url.pathname, res);
      return;
    }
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
    if (opts.behindTunnel && !opts.allowedOrigins?.length && !sameOrigin(origin, req.headers.host)) {
      ws.close(1008, "origem não permitida");
      return;
    }
    const url = new URL(req.url ?? "/ws", "http://localhost");
    const code = url.searchParams.get("code");
    const roomId = url.searchParams.get("room");
    let room: Room | undefined;
    let memberId: string | null = null;
    /** Perfil que dura desta conexão (ADR 0011), se o hello trouxe id e segredo válidos. */
    let profileId: string | null = null;
    const tradeLimit = new RateLimiter(20, 10_000);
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
        profileId = opts.profiles?.verify(msg.account) ?? null;
        const r = room.join(msg.profile, now(), resume, ownerKey, profileId ? opts.profiles!.owned(profileId) : undefined, profileId ? opts.profiles!.getLikes(profileId) : 0, profileId ?? undefined);
        if (!r.ok) return fail(r.reason === "full" ? "sala cheia" : "você foi removido desta sala");
        memberId = r.memberId;
        const seatKey = `${room.id}/${memberId}`;
        const xpOut: Out[] = [];
        if (profileId) {
          const m = room.member(memberId);
          if (m) opts.profiles!.saveProfile(profileId, m, now());
          const busy = profileSeat.get(profileId);
          if (!busy || busy === seatKey) {
            profileSeat.set(profileId, seatKey);
            seatProfile.set(seatKey, profileId);
            const snap = opts.profiles!.getXp(profileId);
            if (!r.resumed && snap) xpOut.push(...room.loadXp(memberId, snap));
          }
        }
        let conns = sockets.get(room.id);
        if (!conns) sockets.set(room.id, (conns = new Map()));
        const old = conns.get(memberId);
        conns.set(memberId, ws);
        if (old && old !== ws) old.close(4000, "conectado em outra aba");
        sendNow({ ...room.welcome(memberId, now()), ...(opts.build ? { build: opts.build } : {}) });
        if (profileId) sendNow({ type: "inventory", furni: opts.profiles!.list(profileId) });
        deliver(room, [...r.out, ...xpOut]);
        return;
      }

      if (!room) return;
      if (msg.type === "ping") {
        if (typeof msg.t0 === "number") sendNow({ type: "pong", t0: msg.t0, ts: now() });
        return;
      }
      if (msg.type !== "action") return;
      if (opts.disableTwitch && msg.action.type === "set-live" && msg.action.provider === "twitch") {
        return sendNow({ type: "rejected", actionId: msg.id, reason: "unavailable" });
      }
      if (isTradeAction(msg.action)) {
        const desk = deskOf(room);
        if (!desk) return sendNow({ type: "rejected", actionId: msg.id, reason: "unavailable" });
        if (typeof msg.id !== "string" || !tradeLimit.allow(now())) return sendNow({ type: "rejected", actionId: String(msg.id), reason: "rate-limited" });
        const r = desk.act(memberId, msg.action);
        if ("reject" in r) return sendNow({ type: "rejected", actionId: msg.id, reason: r.reject });
        deliver(room, [...r.out, ...(r.done ? applyTrade(room, r.done) : [])]);
        return;
      }
      const before = room.code;
      const { out, disconnect } = room.act(memberId, msg.id, msg.baseVersion, msg.action, now());
      registry.syncCode(room, before);
      if (room.home && opts.profiles && (msg.action.type === "set-listing" || msg.action.type === "new-link" || msg.action.type === "set-shape")) {
        opts.profiles.updateHomeByRoom(room.id, { code: room.code, name: room.name, listed: room.listed, shape: room.shape });
      }
      if (profileId && msg.action.type === "update-profile" && out.some((o) => o.msg.type === "member")) {
        const m = room.member(memberId);
        if (m) opts.profiles!.saveProfile(profileId, m, now());
      }
      deliver(room, out);
      const conns = sockets.get(room.id);
      for (const id of disconnect) {
        const s = conns?.get(id);
        conns?.delete(id);
        s?.close(4001, "removido");
        deliver(room, desks.get(room.id)?.leave(id) ?? []);
      }
    });

    ws.on("close", () => {
      if (!room || !memberId) return;
      const conns = sockets.get(room.id);
      if (conns?.get(memberId) !== ws) return; // substituído por outra conexão
      conns.delete(memberId);
      // A vaga solta o perfil: outra aba pode passar a guardar o XP dele.
      const seatKey = `${room.id}/${memberId}`;
      const pid = seatProfile.get(seatKey);
      if (pid) {
        seatProfile.delete(seatKey);
        if (profileSeat.get(pid) === seatKey) profileSeat.delete(pid);
      }
      deliver(room, [...(desks.get(room.id)?.leave(memberId) ?? []), ...room.disconnect(memberId, now())]);
    });
  });

  const timer = setInterval(() => {
    const t = now();
    for (const room of registry.all()) deliver(room, room.tick(t));
    for (const id of registry.sweep(t)) {
      sockets.delete(id);
      desks.delete(id);
      opts.rooms?.delete(id);
      opts.profiles?.releaseRoom(id); // os móveis voltam para o inventário de cada dono
    }
    if (createLimits.size > 10_000) createLimits.clear();
    if (profileLimits.size > 10_000) profileLimits.clear();
  }, opts.tickMs ?? 250);
  const saveTimer = opts.rooms ? setInterval(saveRooms, opts.saveMs ?? 3_000) : undefined;

  return new Promise((resolve, reject) => {
    // O WebSocketServer repassa os erros do http: sem ouvinte nele, porta ocupada derrubaria o processo.
    wss.once("error", reject);
    http.listen(opts.port ?? 8787, opts.host ?? "127.0.0.1", () => {
      const addr = http.address() as AddressInfo;
      resolve({
        http,
        registry,
        restored,
        url: `http://${addr.address}:${addr.port}`,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(timer);
            clearInterval(saveTimer);
            saveRooms(); // antes de derrubar as conexões, para ninguém aparecer como "saiu"
            for (const c of wss.clients) c.terminate();
            wss.close(() => http.close(() => done()));
          }),
      });
    });
  });
}
