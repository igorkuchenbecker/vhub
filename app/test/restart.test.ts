// Sala que sobrevive ao reinício (ADR 0014): guardar, remontar e as pessoas voltarem à mesma vaga.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { PROTOCOL_VERSION, type ServerMessage, type TrackInput } from "../shared/protocol.ts";
import { RECONNECT_GRACE, RESTART_GRACE, Room } from "../server/room.ts";
import { RoomStore, ROOM_MAX_AGE_MS } from "../server/room-store.ts";
import { startServer, type RunningServer } from "../server/server.ts";

const CATALOG = new Map([["click-60", { title: "Cliques", duration: 60_000 }]]);
const yt = (source: string): TrackInput => ({ provider: "youtube", source, title: "Vídeo", duration: 30_000 });
let seq = 0;

describe("Room.snapshot / Room.restore", () => {
  it("volta com fila, faixa no mesmo relógio, vagas e dono", () => {
    const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: CATALOG, random: () => 0.5 }, 0);
    const a = room.join({ name: "Ana", species: "cat" }, 0, undefined, "dono");
    const b = room.join({ name: "Bia", species: "frog" }, 0);
    if (!a.ok || !b.ok) throw new Error("join");
    const keyA = (room.welcome(a.memberId, 0) as Extract<ServerMessage, { type: "welcome" }>).you.resumeKey;
    room.act(a.memberId, `x${++seq}`, undefined, { type: "append-track", track: yt("dQw4w9WgXcQ") }, 0);
    room.act(b.memberId, `x${++seq}`, undefined, { type: "append-track", track: yt("9bZkp7q19f0") }, 0);
    room.act(a.memberId, `x${++seq}`, undefined, { type: "join-djs" }, 1_000);
    room.act(b.memberId, `x${++seq}`, undefined, { type: "join-djs" }, 1_000);
    room.act(b.memberId, `x${++seq}`, undefined, { type: "vote", vote: "woot" }, 2_000);
    const before = room.state();
    expect(before.playback?.djId).toBe(a.memberId);

    const snap = JSON.parse(JSON.stringify(room.snapshot())) as ReturnType<Room["snapshot"]>;
    const back = Room.restore(snap, { catalog: CATALOG }, 10_000);
    const after = back.state();
    expect(after.playback).toEqual(before.playback);
    expect(after.djQueue).toEqual(before.djQueue);
    expect(after.votes).toEqual(before.votes);
    expect(after.version).toBeGreaterThan(before.version);
    expect(back.code).toBe("c1");
    expect(back.isOwnerKey("dono")).toBe(true);
    expect(back.members().map((m) => m.status)).toEqual(["away", "away"]);
    expect(back.playlist(b.memberId)).toEqual(room.playlist(b.memberId));

    // Volta pela chave de retorno, no mesmo lugar e com o papel de dono.
    expect(back.canResume({ memberId: a.memberId, key: keyA })).toBe(true);
    const again = back.join({ name: "Ana" }, 11_000, { memberId: a.memberId, key: keyA });
    expect(again).toMatchObject({ ok: true, resumed: true, memberId: a.memberId });
    expect(back.member(a.memberId)).toMatchObject({ status: "listening", role: "owner" });
  });

  it("guarda a vaga por RESTART_GRACE e depois solta quem não voltou", () => {
    const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: CATALOG }, 0);
    const a = room.join({ name: "Ana" }, 0);
    if (!a.ok) throw new Error("join");
    const back = Room.restore(room.snapshot(), { catalog: CATALOG }, 0);
    expect(RESTART_GRACE).toBeGreaterThan(RECONNECT_GRACE);
    back.tick(RECONNECT_GRACE + 1);
    expect(back.member(a.memberId)).toBeDefined();
    back.tick(RESTART_GRACE);
    expect(back.member(a.memberId)).toBeUndefined();
  });
});

describe("RoomStore", () => {
  it("só grava o que mudou, apaga salas velhas e ignora linhas estragadas", () => {
    const store = new RoomStore(":memory:");
    const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: CATALOG }, 0);
    expect(store.save(room.snapshot(), 0)).toBe(true);
    expect(store.save(room.snapshot(), 1)).toBe(false);
    room.join({ name: "Ana" }, 0);
    expect(store.save(room.snapshot(), 2)).toBe(true);
    expect(store.load(3).map((s) => s.id)).toEqual(["r1"]);
    expect(store.load(2 + ROOM_MAX_AGE_MS + 1)).toEqual([]);
    store.close();
  });
});

describe("servidor reiniciado", () => {
  let dir = "";
  let server: RunningServer | undefined;
  afterEach(async () => {
    await server?.close();
    server = undefined;
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function next<T extends ServerMessage["type"]>(ws: WebSocket, type: T): Promise<Extract<ServerMessage, { type: T }>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`sem ${type}`)), 2_000);
      const on = (d: unknown) => {
        const m = JSON.parse(String(d)) as ServerMessage;
        if (m.type !== type) return;
        clearTimeout(timer);
        ws.off("message", on);
        resolve(m as Extract<ServerMessage, { type: T }>);
      };
      ws.on("message", on);
    });
  }

  async function hello(url: string, query: string, extra: Record<string, unknown> = {}) {
    const ws = new WebSocket(`${url.replace("http", "ws")}/ws?${query}`);
    await new Promise((r) => ws.once("open", r));
    const welcome = next(ws, "welcome");
    ws.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, profile: { name: "Ana", species: "cat" }, ...extra }));
    return { ws, welcome: await welcome };
  }

  it("mantém sala, link e vaga depois de desligar e subir de novo", async () => {
    dir = mkdtempSync(joinPath(tmpdir(), "vhub-salas-"));
    const dbPath = joinPath(dir, "vhub.db");
    server = await startServer({ port: 0, tickMs: 50, rooms: new RoomStore(dbPath), build: "v1" });
    const created = (await (await fetch(`${server.url}/api/rooms`, { method: "POST", body: JSON.stringify({ kind: "music" }) })).json()) as { roomId: string; code: string; ownerKey: string };
    const first = await hello(server.url, `code=${created.code}`, { ownerKey: created.ownerKey });
    expect(first.welcome.build).toBe("v1");
    const resume = { memberId: first.welcome.you.memberId, key: first.welcome.you.resumeKey };
    first.ws.send(JSON.stringify({ type: "action", id: "a1", action: { type: "chat", text: "oi" } }));
    await next(first.ws, "chat");

    await server.close(); // grava ao desligar
    server = await startServer({ port: 0, tickMs: 50, rooms: new RoomStore(dbPath), build: "v2" });
    expect(server.restored).toBe(1);

    // O link continua valendo para quem chega agora.
    expect((await fetch(`${server.url}/api/rooms/${created.code}`)).status).toBe(200);
    // Quem estava volta pelo id da sala, na mesma vaga, ainda como dono, e fica sabendo da versão nova.
    const back = await hello(server.url, `room=${created.roomId}`, { resume, ownerKey: created.ownerKey });
    expect(back.welcome.you).toMatchObject({ memberId: resume.memberId, role: "owner" });
    expect(back.welcome.build).toBe("v2");
    expect(back.welcome.members).toHaveLength(1);
    back.ws.close();
  });
});
