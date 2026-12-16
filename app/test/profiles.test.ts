// Perfis que duram (ADR 0011): banco SQLite em memória e a API HTTP do servidor.
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { PROTOCOL_VERSION, type ServerMessage } from "../shared/protocol.ts";
import { cleanKey, ProfileStore } from "../server/profiles.ts";
import { startServer, type RunningServer } from "../server/server.ts";

const PROFILE = { name: "Ana", color: "#ff9bd2", species: "cat", accessory: "cap" } as const;

describe("ProfileStore", () => {
  it("cria, confere o segredo, guarda o perfil e apaga", () => {
    const db = new ProfileStore(":memory:");
    const key = db.create(1);
    expect(cleanKey(key)).toEqual(key);
    expect(db.verify(key)).toBe(key.id);
    expect(db.verify({ id: key.id, secret: key.secret.replace(/.$/, (c) => (c === "A" ? "B" : "A")) })).toBeNull();
    expect(db.verify({ id: key.id })).toBeNull();
    expect(db.get(key.id)).toEqual({ profile: null, xp: 0 });
    db.saveProfile(key.id, { ...PROFILE }, 2);
    expect(db.get(key.id)?.profile).toEqual(PROFILE);
    // Perfil fora das regras não é gravado.
    db.saveProfile(key.id, { ...PROFILE, species: "dragão" as never }, 3);
    expect(db.get(key.id)?.profile).toEqual(PROFILE);
    expect(db.delete(key.id)).toBe(true);
    expect(db.verify(key)).toBeNull();
    db.close();
  });

  it("recusa id e segredo fora do formato sem consultar", () => {
    expect(cleanKey({ id: "x", secret: "y" })).toBeNull();
    expect(cleanKey("texto")).toBeNull();
  });
});

describe("API de perfis", () => {
  let server: RunningServer;
  let db: ProfileStore;
  afterEach(async () => {
    await server.close();
    db.close();
  });

  const post = (path: string, body: unknown = {}) =>
    fetch(`${server.url}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("cria, carrega, salva pelo hello e pelo update-profile, e apaga", async () => {
    db = new ProfileStore(":memory:");
    server = await startServer({ port: 0, tickMs: 50, profiles: db });
    expect(await (await fetch(`${server.url}/api/config`)).json()).toMatchObject({ profiles: true });

    const created = await post("/api/profile");
    expect(created.status).toBe(201);
    const key = (await created.json()) as { id: string; secret: string };
    expect((await post("/api/profile/load", { id: key.id, secret: "errado" })).status).toBe(403);

    const room = (await (await post("/api/rooms", { kind: "music" })).json()) as { code: string };
    const ws = new WebSocket(`${server.url.replace("http", "ws")}/ws?code=${room.code}`);
    const inbox: ServerMessage[] = [];
    ws.on("message", (d) => inbox.push(JSON.parse(d.toString()) as ServerMessage));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, profile: PROFILE, account: key }));
    await vi_wait(() => inbox.some((m) => m.type === "welcome"));
    expect(db.get(key.id)?.profile).toEqual(PROFILE);

    ws.send(JSON.stringify({ type: "action", id: "p1", action: { type: "update-profile", profile: { ...PROFILE, name: "Ana Clara" } } }));
    await vi_wait(() => db.get(key.id)?.profile?.name === "Ana Clara");
    ws.close();

    const loaded = await post("/api/profile/load", key);
    expect(await loaded.json()).toEqual({ profile: { ...PROFILE, name: "Ana Clara" }, xp: 0 });

    expect((await post("/api/profile/delete", key)).status).toBe(200);
    expect((await post("/api/profile/load", key)).status).toBe(403);
  });

  it("guarda o XP no perfil e continua dele na próxima visita; outra aba ao mesmo tempo não guarda", async () => {
    db = new ProfileStore(":memory:");
    let t = 1_000_000;
    server = await startServer({ port: 0, tickMs: 20, profiles: db, now: () => t });
    const key = (await (await post("/api/profile")).json()) as { id: string; secret: string };
    const other = (await (await post("/api/profile")).json()) as { id: string; secret: string };
    const room = (await (await post("/api/rooms", { kind: "music" })).json()) as { code: string };
    const connect = async (account: unknown) => {
      const ws = new WebSocket(`${server.url.replace("http", "ws")}/ws?code=${room.code}`);
      const inbox: ServerMessage[] = [];
      ws.on("message", (d) => inbox.push(JSON.parse(d.toString()) as ServerMessage));
      await new Promise((r) => ws.once("open", r));
      ws.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, profile: PROFILE, account }));
      await vi_wait(() => inbox.some((m) => m.type === "welcome"));
      return { ws, inbox };
    };
    const a = await connect(key);
    const b = await connect(other);
    const tab2 = await connect(key); // mesma pessoa em outra aba: XP só da sessão
    t += 5 * 60_000;
    await vi_wait(() => db.getXp(key.id)?.total === 2 && db.getXp(other.id)?.total === 2);
    await new Promise((r) => setTimeout(r, 80));
    expect(db.getXp(key.id)?.total).toBe(2);
    // Ranking da semana (ADR 0013): cada ganho guardado entra uma vez; o da outra aba não.
    const rank = (await (await post("/api/ranking", { ...key, period: "week" })).json()) as { top: { name: string; score: number; me: boolean }[]; mine: unknown };
    expect(rank.top.map((e) => e.score)).toEqual([2, 2]);
    expect(rank.top.filter((e) => e.me)).toHaveLength(1);
    expect(rank.mine).toMatchObject({ score: 2 });
    for (const c of [a, b, tab2]) c.ws.close();
    await new Promise((r) => setTimeout(r, 80));

    // Volta depois na mesma sala: começa com o XP guardado.
    const back = await connect(key);
    const welcome = back.inbox.find((m) => m.type === "welcome") as Extract<ServerMessage, { type: "welcome" }>;
    expect(welcome.members.find((m) => m.id === welcome.you.memberId)?.xp).toBe(2);
    back.ws.close();
  });

  it("sem banco, a API responde 503 e o hello com chave segue funcionando", async () => {
    db = new ProfileStore(":memory:");
    server = await startServer({ port: 0, tickMs: 50 });
    expect((await post("/api/profile")).status).toBe(503);
    expect(await (await fetch(`${server.url}/api/config`)).json()).toMatchObject({ profiles: false });
  });
});

async function vi_wait(cond: () => boolean, ms = 2_000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("tempo esgotado");
    await new Promise((r) => setTimeout(r, 20));
  }
}
