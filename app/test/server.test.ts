// Integração: servidor real em processo, clientes WebSocket de verdade.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from "../shared/protocol.ts";
import { startServer, type RunningServer } from "../server/server.ts";
import { youtubeSearch } from "../server/youtube-search.ts";

let server: RunningServer;
beforeEach(async () => {
  server = await startServer({ port: 0, tickMs: 50 });
});
afterEach(async () => {
  await server.close();
});

class Client {
  readonly ws: WebSocket;
  readonly inbox: ServerMessage[] = [];
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];
  closed: Promise<number>;

  constructor(query: string, baseUrl = server.url) {
    this.ws = new WebSocket(`${baseUrl.replace("http", "ws")}/ws?${query}`);
    this.ws.on("message", (d) => {
      const m = JSON.parse(d.toString()) as ServerMessage;
      this.inbox.push(m);
      this.waiters = this.waiters.filter((w) => (w.pred(m) ? (w.resolve(m), false) : true));
    });
    this.closed = new Promise((r) => this.ws.on("close", (code) => r(code)));
  }

  async open(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise((r) => this.ws.once("open", r));
  }

  send(m: ClientMessage): void {
    this.ws.send(JSON.stringify(m));
  }

  next<T extends ServerMessage["type"]>(type: T, pred: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true): Promise<Extract<ServerMessage, { type: T }>> {
    const match = (m: ServerMessage) => m.type === type && pred(m as Extract<ServerMessage, { type: T }>);
    const found = this.inbox.find(match);
    if (found) {
      this.inbox.splice(this.inbox.indexOf(found), 1);
      return Promise.resolve(found as Extract<ServerMessage, { type: T }>);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`sem mensagem ${type}`)), 2_000);
      this.waiters.push({
        pred: match,
        resolve: (m) => {
          clearTimeout(timer);
          this.inbox.splice(this.inbox.indexOf(m), 1);
          resolve(m as Extract<ServerMessage, { type: T }>);
        },
      });
    });
  }
}

async function createRoom(kind: string, baseUrl = server.url) {
  const res = await fetch(`${baseUrl}/api/rooms`, { method: "POST", body: JSON.stringify({ kind }) });
  return { status: res.status, body: (await res.json()) as { roomId: string; code: string; ownerKey: string; kind: string } };
}

async function enter(query: string, name: string, extra: Partial<Extract<ClientMessage, { type: "hello" }>> = {}, baseUrl = server.url) {
  const c = new Client(query, baseUrl);
  await c.open();
  c.send({ type: "hello", protocol: PROTOCOL_VERSION, profile: { name, color: "#6bc7ff", species: "crow", accessory: "none" }, ...extra });
  return c;
}

describe("servidor", () => {
  it("mantém a busca opcional e não envia a chave do YouTube ao cliente", async () => {
    const query = "/api/youtube/search?q=Banda%20Teste";
    expect((await fetch(server.url + query)).status).toBe(403);
    const realFetch = globalThis.fetch;
    const upstream = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (!(input instanceof URL) || input.hostname !== "www.googleapis.com") return realFetch(input, init);
      expect(input.searchParams.get("q")).toBe("Banda Teste");
      expect(input.searchParams.get("videoEmbeddable")).toBe("true");
      expect(new Headers(init?.headers).get("X-Goog-Api-Key")).toBe("chave-de-teste");
      return Response.json({ items: [
        { id: { videoId: "dQw4w9WgXcQ" }, snippet: { title: "Banda Teste · Clipe", channelTitle: "Banda Teste" } },
        { id: { videoId: "aqz-KE-bpKQ" }, snippet: { title: "Ao vivo", liveBroadcastContent: "live" } },
      ] });
    });
    const configured = await startServer({ port: 0, searchVideos: youtubeSearch("chave-de-teste") });
    try {
      expect((await realFetch(configured.url + "/api/youtube/search?q=a")).status).toBe(400);
      // Fora de uma sala não busca: a cota da chave não fica aberta para quem só tem o endereço.
      expect((await realFetch(configured.url + query)).status).toBe(403);
      const created = (await (await realFetch(`${configured.url}/api/rooms`, { method: "POST", body: JSON.stringify({ kind: "music" }) })).json()) as { code: string; roomId: string };
      const ws = new WebSocket(`${configured.url.replace("http", "ws")}/ws?code=${created.code}`);
      const welcome = new Promise<Extract<ServerMessage, { type: "welcome" }>>((r) => ws.on("message", (d) => {
        const m = JSON.parse(d.toString()) as ServerMessage;
        if (m.type === "welcome") r(m);
      }));
      await new Promise((r) => ws.once("open", r));
      ws.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, profile: { name: "Ana", color: "#6bc7ff", species: "crow", accessory: "none" } }));
      const { you } = await welcome;
      const seat = `&room=${created.roomId}&member=${you.memberId}`;
      expect((await realFetch(`${configured.url}${query}${seat}&key=errada`)).status).toBe(403);
      const response = await realFetch(`${configured.url}${query}${seat}&key=${you.resumeKey}`);
      ws.close();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ results: [
        { id: "dQw4w9WgXcQ", title: "Banda Teste · Clipe", channel: "Banda Teste" },
      ] });
    } finally {
      upstream.mockRestore();
      await configured.close();
    }
  });

  it("cria sala, entra pelo link e acha a sala pelo código", async () => {
    const { status, body } = await createRoom("music");
    expect(status).toBe(201);
    expect(body.kind).toBe("music");
    const found = await fetch(`${server.url}/api/rooms/${body.code}`);
    expect(await found.json()).toEqual({ roomId: body.roomId, kind: "music" });
    expect((await fetch(`${server.url}/api/rooms/nao-existe`)).status).toBe(404);
    expect((await createRoom("cinema")).status).toBe(400);
    const catalog = (await (await fetch(`${server.url}/api/catalog`)).json()) as { id: string }[];
    expect(catalog.map((t) => t.id)).toEqual(["click-60", "tones-45"]);
  });

  it("rodízio de ponta a ponta: o dono entra, outro vê a faixa e o chat", async () => {
    const { body } = await createRoom("music");
    const dona = await enter(`code=${body.code}`, "Dona", { ownerKey: body.ownerKey });
    const w1 = await dona.next("welcome");
    expect(w1.you.role).toBe("owner");
    expect(w1.code).toBe(body.code);

    const ana = await enter(`code=${body.code}`, "Ana");
    const w2 = await ana.next("welcome");
    expect(w2.you.role).toBe("member");
    expect(w2.code).toBeUndefined();
    await dona.next("member-joined", (m) => m.member.name === "Ana");

    dona.send({ type: "action", id: "p1", action: { type: "set-playlist", tracks: [{ provider: "local", source: "click-60", title: "", duration: 1 }] } });
    await dona.next("playlist");
    dona.send({ type: "action", id: "j1", action: { type: "join-djs" } });
    const room = await ana.next("room", (m) => m.room.playback !== null);
    expect(room.room.playback?.djId).toBe(w1.you.memberId);

    ana.send({ type: "action", id: "c1", action: { type: "chat", text: "  que som!  " } });
    const chat = await dona.next("chat");
    expect(chat).toMatchObject({ memberId: w2.you.memberId, text: "que som!" });
  });

  it("recusa protocolo diferente e mensagens antes do hello", async () => {
    const { body } = await createRoom("music");
    const c = new Client(`code=${body.code}`);
    await c.open();
    c.send({ type: "ping", t0: 1 });
    expect((await c.next("error")).message).toMatch(/hello/);
    expect(await c.closed).toBe(1008);

    const d = await enter(`code=${body.code}`, "X", { protocol: 999 });
    expect((await d.next("error")).message).toMatch(/protocolo/);
  });

  it("volta à sala pelo id com a chave de retorno, mesmo depois de link novo", async () => {
    const { body } = await createRoom("music");
    const dona = await enter(`code=${body.code}`, "Dona", { ownerKey: body.ownerKey });
    await dona.next("welcome");
    const ana = await enter(`code=${body.code}`, "Ana");
    const w = await ana.next("welcome");
    ana.ws.close();
    await dona.next("member", (m) => m.member.status === "away");

    dona.send({ type: "action", id: "l1", action: { type: "new-link" } });
    const link = await dona.next("link");
    expect(link.code).not.toBe(body.code);
    expect((await fetch(`${server.url}/api/rooms/${body.code}`)).status).toBe(404);

    const back = await enter(`room=${body.roomId}`, "Ana", { resume: { memberId: w.you.memberId, key: w.you.resumeKey } });
    const w2 = await back.next("welcome");
    expect(w2.you.memberId).toBe(w.you.memberId);

    const stranger = await enter(`room=${body.roomId}`, "Estranho");
    expect((await stranger.next("error")).message).toMatch(/link expirado/);
  });

  it("expulsão fecha a conexão de quem foi expulso", async () => {
    const { body } = await createRoom("live");
    const dona = await enter(`code=${body.code}`, "Dona", { ownerKey: body.ownerKey });
    await dona.next("welcome");
    const ana = await enter(`code=${body.code}`, "Ana");
    const w = await ana.next("welcome");
    dona.send({ type: "action", id: "k1", action: { type: "kick", memberId: w.you.memberId } });
    await ana.next("kicked");
    expect(await ana.closed).toBe(4001);
    await dona.next("member-left");
  });

  it("responde ping com o relógio do servidor", async () => {
    const { body } = await createRoom("live");
    const c = await enter(`code=${body.code}`, "Ana");
    await c.next("welcome");
    c.send({ type: "ping", t0: 123 });
    const pong = await c.next("pong");
    expect(pong.t0).toBe(123);
    expect(typeof pong.ts).toBe("number");
  });
});

describe("modo público (túnel)", () => {
  it("serve o site pronto, cai na página do app nas rotas e não sai da pasta", async () => {
    const { mkdtemp, mkdir, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const base = await mkdtemp(join(tmpdir(), "vhub-"));
    const dist = join(base, "dist");
    await mkdir(join(dist, "assets"), { recursive: true });
    await writeFile(join(dist, "index.html"), "<!doctype html><title>app</title>");
    await writeFile(join(dist, "assets", "a.js"), "console.log(1)");
    await writeFile(join(base, "segredo.txt"), "não pode sair");
    const pub = await startServer({ port: 0, staticDir: dist, disableTwitch: true, behindTunnel: true });
    try {
      const home = await fetch(`${pub.url}/`);
      expect(home.headers.get("content-type")).toContain("text/html");
      expect(home.headers.get("x-content-type-options")).toBe("nosniff");
      expect(await home.text()).toContain("<title>app</title>");
      expect(await (await fetch(`${pub.url}/r/ABC123`)).text()).toContain("<title>app</title>");
      const js = await fetch(`${pub.url}/assets/a.js`);
      expect(js.headers.get("content-type")).toContain("text/javascript");
      expect(js.headers.get("cache-control")).toContain("immutable");
      for (const evil of ["/../segredo.txt", "/%2e%2e/segredo.txt", "/..%2fsegredo.txt", "/..%5csegredo.txt"]) {
        expect(await (await fetch(`${pub.url}${evil}`)).text()).not.toContain("não pode sair");
      }
      expect(await (await fetch(`${pub.url}/api/config`)).json()).toEqual({ twitch: false, spotifyClientId: null, hostKeyRequired: false, profiles: false, homes: false });
      expect((await fetch(`${pub.url}/api/nada`)).status).toBe(404);
    } finally {
      await pub.close();
    }
  });

  it("informa o Client ID do Spotify (público) quando configurado", async () => {
    const srv = await startServer({ port: 0, spotifyClientId: "0123456789abcdef0123456789abcdef" });
    try {
      expect(await (await fetch(`${srv.url}/api/config`)).json()).toEqual({ twitch: true, spotifyClientId: "0123456789abcdef0123456789abcdef", hostKeyRequired: false, profiles: false, homes: false });
      // A rota de volta do login cai na página do app (sem staticDir, só a API responde).
      expect((await fetch(`${srv.url}/api/spotify/callback`)).status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it("recusa Twitch e WebSocket de outra origem; aceita a mesma origem", async () => {
    const pub = await startServer({ port: 0, disableTwitch: true, behindTunnel: true });
    try {
      const res = await fetch(`${pub.url}/api/rooms`, { method: "POST", body: JSON.stringify({ kind: "live" }) });
      const room = (await res.json()) as { code: string; ownerKey: string };
      const wsUrl = `${pub.url.replace("http", "ws")}/ws?code=${room.code}`;
      const host = new URL(pub.url).host;

      const other = new WebSocket(wsUrl, { origin: "https://site-estranho.example" });
      const code = await new Promise<number>((r) => other.on("close", (c) => r(c)));
      expect(code).toBe(1008);

      const ok = new WebSocket(wsUrl, { origin: `http://${host}` });
      const inbox: ServerMessage[] = [];
      ok.on("message", (d) => inbox.push(JSON.parse(d.toString()) as ServerMessage));
      await new Promise((r) => ok.once("open", r));
      ok.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, ownerKey: room.ownerKey, profile: { name: "Dona", color: "#6bc7ff", species: "crow", accessory: "none" } }));
      const waitFor = async (pred: (m: ServerMessage) => boolean) => {
        for (let i = 0; i < 100; i++) {
          const m = inbox.find(pred);
          if (m) return m;
          await new Promise((r) => setTimeout(r, 20));
        }
        throw new Error("sem resposta");
      };
      await waitFor((m) => m.type === "welcome");
      ok.send(JSON.stringify({ type: "action", id: "t1", action: { type: "set-live", provider: "twitch", channel: "canal" } }));
      expect(await waitFor((m) => m.type === "rejected")).toMatchObject({ actionId: "t1", reason: "unavailable" });
      ok.send(JSON.stringify({ type: "action", id: "y1", action: { type: "set-live", provider: "youtube", channel: "dQw4w9WgXcQ" } }));
      const roomMsg = (await waitFor((m) => m.type === "room" && Boolean((m as { room?: { live?: unknown } }).room?.live))) as unknown as { room: { live: { provider: string } } };
      expect(roomMsg.room.live.provider).toBe("youtube");
      ok.close();
    } finally {
      await pub.close();
    }
  });

  it("com chave de anfitrião, só quem a tem cria sala; entrar exige o código de convite", async () => {
    const pub = await startServer({ port: 0, hostKey: "chave-do-igor" });
    const post = (body: unknown) => fetch(`${pub.url}/api/rooms`, { method: "POST", body: JSON.stringify(body) });
    try {
      expect(await (await fetch(`${pub.url}/api/config`)).json()).toMatchObject({ hostKeyRequired: true });
      expect((await post({ kind: "music" })).status).toBe(403);
      expect((await post({ kind: "music", hostKey: "chave-errada" })).status).toBe(403);
      expect((await post({ kind: "music", hostKey: ["chave-do-igor"] })).status).toBe(403);
      const res = await post({ kind: "music", hostKey: "chave-do-igor" });
      expect(res.status).toBe(201);
      const room = (await res.json()) as { roomId: string; code: string };

      // WebSocket: código errado, ou o id da sala sem vaga anterior, não entra.
      const tryJoin = (query: string) =>
        new Promise<ServerMessage[]>((resolve) => {
          const ws = new WebSocket(`${pub.url.replace("http", "ws")}/ws?${query}`);
          const inbox: ServerMessage[] = [];
          ws.on("message", (d) => inbox.push(JSON.parse(d.toString()) as ServerMessage));
          ws.on("open", () => ws.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, profile: { name: "X", color: "#6bc7ff", species: "crow", accessory: "none" } })));
          ws.on("close", () => resolve(inbox));
          setTimeout(() => ws.close(), 500);
        });
      expect((await tryJoin("code=codigo-errado"))[0]).toMatchObject({ type: "error", message: "sala não encontrada" });
      expect((await tryJoin(`room=${room.roomId}`))[0]).toMatchObject({ type: "error", message: "link expirado" });
      expect((await tryJoin(`code=${room.code}`))[0]).toMatchObject({ type: "welcome" });
    } finally {
      await pub.close();
    }
  });
});

describe("perfil em tempo real", () => {
  it("sincroniza atualização de perfil na hora entre os membros e rejeita dados inválidos", async () => {
    const { body } = await createRoom("music");
    const dona = await enter(`code=${body.code}`, "Dona", { ownerKey: body.ownerKey });
    await dona.next("welcome");
    const ana = await enter(`code=${body.code}`, "Ana");
    const wAna = await ana.next("welcome");
    await dona.next("member-joined", (m) => m.member.id === wAna.you.memberId);

    ana.send({
      type: "action",
      id: "prof-1",
      action: {
        type: "update-profile",
        profile: { name: "Ana Rock", color: "#ff7a6b", species: "fox", accessory: "goggles" },
      },
    });
    const anaUpdated = await ana.next("member", (m) => m.member.id === wAna.you.memberId);
    const donaSaw = await dona.next("member", (m) => m.member.id === wAna.you.memberId);
    expect(anaUpdated.member).toMatchObject({ name: "Ana Rock", color: "#ff7a6b", species: "fox", accessory: "goggles" });
    expect(donaSaw.member).toEqual(anaUpdated.member);

    ana.send({
      type: "action",
      id: "prof-bad",
      action: {
        type: "update-profile",
        profile: { name: "Ana", color: "#123456", species: "fox", accessory: "goggles" },
      },
    });
    const rej = await ana.next("rejected", (m) => m.actionId === "prof-bad");
    expect(rej.reason).toBe("invalid");

    // Garante que nenhuma mudança inválida vazou para outros membros antes de uma ação posterior.
    ana.send({ type: "action", id: "c1", action: { type: "chat", text: "ok" } });
    await dona.next("chat", (m) => m.memberId === wAna.you.memberId);
    expect(dona.inbox.some((m) => m.type === "member" && m.member.id === wAna.you.memberId)).toBe(false);
  });

  it("limita a frequência de alterações de perfil por pessoa via WebSocket", async () => {
    const { body } = await createRoom("live");
    const ana = await enter(`code=${body.code}`, "Ana");
    const wAna = await ana.next("welcome");

    for (let i = 1; i <= 6; i++) {
      ana.send({
        type: "action",
        id: `p-${i}`,
        action: {
          type: "update-profile",
          profile: { name: `Ana ${i}`, color: "#ffd36b", species: "cat", accessory: "cap" },
        },
      });
      await ana.next("member", (m) => m.member.id === wAna.you.memberId && m.member.name === `Ana ${i}`);
    }

    ana.send({
      type: "action",
      id: "p-7",
      action: {
        type: "update-profile",
        profile: { name: "Ana 7", color: "#ffd36b", species: "cat", accessory: "cap" },
      },
    });
    const rej = await ana.next("rejected", (m) => m.actionId === "p-7");
    expect(rej.reason).toBe("rate-limited");
  });

  it("mantém o perfil atualizado ao reconectar com resume e ao reentrar com perfil salvo", async () => {
    const { body } = await createRoom("music");
    const dona = await enter(`code=${body.code}`, "Dona", { ownerKey: body.ownerKey });
    await dona.next("welcome");

    const ana = await enter(`code=${body.code}`, "Ana");
    const wAna = await ana.next("welcome");
    const updated = { name: "Ana Nova", color: "#ffd36b", species: "bunny" as const, accessory: "beanie" as const };
    ana.send({ type: "action", id: "u1", action: { type: "update-profile", profile: updated } });
    await ana.next("member", (m) => m.member.id === wAna.you.memberId);

    ana.ws.close();
    await dona.next("member", (m) => m.member.id === wAna.you.memberId && m.member.status === "away");

    const resumed = await enter(`room=${body.roomId}`, "Ana Antiga", { resume: { memberId: wAna.you.memberId, key: wAna.you.resumeKey } });
    const wResumed = await resumed.next("welcome");
    expect(wResumed.members.find((m) => m.id === wAna.you.memberId)).toMatchObject(updated);

    const savedEnter = new Client(`code=${body.code}`);
    await savedEnter.open();
    savedEnter.send({ type: "hello", protocol: PROTOCOL_VERSION, profile: updated });
    const wSaved = await savedEnter.next("welcome");
    expect(wSaved.members.find((m) => m.id === wSaved.you.memberId)).toMatchObject(updated);
  });
});

describe("votação para pular e pausa da sala", () => {
  it("sincroniza pausa do dono e votação para pular entre todos na sala", async () => {
    let clock = 0;
    const srv = await startServer({ port: 0, tickMs: 50, now: () => clock });
    try {
      const { body } = await createRoom("music", srv.url);
      const dona = await enter(`code=${body.code}`, "Dona", { ownerKey: body.ownerKey }, srv.url);
      await dona.next("welcome");
      const ana = await enter(`code=${body.code}`, "Ana", {}, srv.url);
      await ana.next("welcome");
      const bia = await enter(`code=${body.code}`, "Bia", {}, srv.url);
      await bia.next("welcome");
      const caio = await enter(`code=${body.code}`, "Caio", {}, srv.url);
      await caio.next("welcome");

      clock = 60_000;
      dona.send({
        type: "action",
        id: "pl1",
        action: {
          type: "set-playlist",
          tracks: [
            { provider: "local", source: "click-60", title: "", duration: 1 },
            { provider: "local", source: "tones-45", title: "", duration: 1 },
          ],
        },
      });
      await dona.next("playlist");
      dona.send({ type: "action", id: "dj1", action: { type: "join-djs" } });
      await ana.next("room", (m) => m.room.playback?.track.source === "click-60");

      // Só o dono pausa a sala
      clock = 80_000;
      ana.send({ type: "action", id: "p-no", action: { type: "pause-room", paused: true } });
      expect((await ana.next("rejected", (m) => m.actionId === "p-no")).reason).toBe("forbidden");

      dona.send({ type: "action", id: "p-on", action: { type: "pause-room", paused: true } });
      const pausedMsg = await ana.next("room", (m) => Boolean(m.room.playback?.paused));
      expect(pausedMsg.room.playback?.paused?.position).toBe(20_000);

      clock = 100_000;
      dona.send({ type: "action", id: "p-off", action: { type: "pause-room", paused: false } });
      const resumedMsg = await ana.next("room", (m) => !m.room.playback?.paused && m.room.playback?.startedAt === 80_000);
      expect(resumedMsg.room.playback?.track.source).toBe("click-60");

      // 4 ouvintes ativos -> 3 votos pulam para tones-45 e limpam skipVotes
      ana.send({ type: "action", id: "vs1", action: { type: "vote-skip" } });
      await dona.next("room", (m) => m.room.skipVotes.length === 1);
      bia.send({ type: "action", id: "vs2", action: { type: "vote-skip" } });
      await dona.next("room", (m) => m.room.skipVotes.length === 2);
      caio.send({ type: "action", id: "vs3", action: { type: "vote-skip" } });

      const skippedDona = await dona.next("room", (m) => m.room.playback?.track.source === "tones-45");
      const skippedAna = await ana.next("room", (m) => m.room.playback?.track.source === "tones-45");
      expect(skippedDona.room.skipVotes).toEqual([]);
      expect(skippedAna.room.skipVotes).toEqual([]);
    } finally {
      await srv.close();
    }
  });
});
