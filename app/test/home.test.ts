// Quarto próprio e lista de salas abertas (ADR 0018).
import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { PROTOCOL_VERSION, type ServerMessage } from "../shared/protocol.ts";
import { ProfileStore } from "../server/profiles.ts";
import { Room } from "../server/room.ts";
import { startServer } from "../server/server.ts";

describe("lista de salas abertas na sala", () => {
  it("só o dono põe nome e lista; o estado e o snapshot levam os dois", () => {
    const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: new Map() }, 0);
    const join = (name: string, key?: string) => {
      const r = room.join({ name, color: "#ff9bd2", species: "cat", accessory: "none" }, 0, undefined, key);
      if (!r.ok) throw new Error("falhou");
      return r.memberId;
    };
    const owner = join("Igor", "dono");
    const guest = join("Bia");
    const rej = room.act(guest, "a1", undefined, { type: "set-listing", listed: true, name: "x" }, 0).out[0]!.msg;
    expect(rej).toMatchObject({ type: "rejected", reason: "forbidden" });
    const out = room.act(owner, "a2", undefined, { type: "set-listing", listed: true, name: "  Quarto\n do   Igor  " }, 0).out[0]!.msg;
    expect(out.type === "room" && out.room).toMatchObject({ name: "Quarto do Igor", listed: true });
    expect(room.openInfo()).toMatchObject({ code: "c1", name: "Quarto do Igor", ownerName: "Igor", people: 2, home: false });
    const back = Room.restore(room.snapshot(), { catalog: new Map() }, 1);
    expect(back.state()).toMatchObject({ name: "Quarto do Igor", listed: true });
    room.act(owner, "a3", undefined, { type: "set-listing", listed: false, name: "" }, 0);
    expect(room.openInfo().name).toBe("Sala de Igor");
    expect(room.state().listed).toBeUndefined();
  });
});

describe("quarto do perfil", () => {
  it("volta sempre com o mesmo link e chave, mesmo depois de apagado; aparece na lista quando o dono quer", async () => {
    const profiles = new ProfileStore(":memory:");
    const srv = await startServer({ port: 0, profiles, hostKey: "chave-do-igor" });
    const post = (path: string, body: unknown) => fetch(`${srv.url}${path}`, { method: "POST", body: JSON.stringify(body) });
    try {
      expect(await (await fetch(`${srv.url}/api/config`)).json()).toMatchObject({ homes: true });
      const key = (await (await post("/api/profile", {})).json()) as { id: string; secret: string };
      expect((await post("/api/home", { id: key.id, secret: "x".repeat(43) })).status).toBe(403);
      // Sem a chave de anfitrião, o perfil abre o próprio quarto.
      const first = (await (await post("/api/home", key)).json()) as { roomId: string; code: string; ownerKey: string };
      const again = (await (await post("/api/home", key)).json()) as typeof first;
      expect(again).toEqual({ ...first, kind: "music" });
      expect(srv.registry.size).toBe(1);

      // Dono entra, dá nome e põe na lista.
      const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws?code=${first.code}`);
      const inbox: ServerMessage[] = [];
      ws.on("message", (d) => inbox.push(JSON.parse(d.toString()) as ServerMessage));
      await new Promise((r) => ws.once("open", r));
      ws.send(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, ownerKey: first.ownerKey, profile: { name: "Igor", color: "#6bc7ff", species: "crow", accessory: "none" } }));
      await new Promise((r) => setTimeout(r, 100));
      expect(inbox[0]).toMatchObject({ type: "welcome", you: { role: "owner" }, room: { home: true } });
      expect(await (await fetch(`${srv.url}/api/rooms/open`)).json()).toEqual([]);
      ws.send(JSON.stringify({ type: "action", id: "l1", action: { type: "set-listing", listed: true, name: "Cafofo" } }));
      await new Promise((r) => setTimeout(r, 100));
      expect(await (await fetch(`${srv.url}/api/rooms/open`)).json()).toMatchObject([{ code: first.code, name: "Cafofo", home: true, people: 1, ownerName: "Igor" }]);
      ws.close();
      await new Promise((r) => setTimeout(r, 100));

      // A sala some (vazia por muito tempo); o quarto volta com o mesmo id, link, nome e lista.
      srv.registry.sweep(Date.now() + 3_600_000);
      expect(srv.registry.size).toBe(0);
      const back = (await (await post("/api/home", key)).json()) as typeof first;
      expect(back).toEqual({ ...first, kind: "music" });
      expect(srv.registry.byId(first.roomId)?.state()).toMatchObject({ name: "Cafofo", listed: true, home: true });
    } finally {
      await srv.close();
      profiles.close();
    }
  });

  it("VHUB_QUARTOS=off: sem quarto", async () => {
    const profiles = new ProfileStore(":memory:");
    const srv = await startServer({ port: 0, profiles, disableHomes: true });
    try {
      const key = await (await fetch(`${srv.url}/api/profile`, { method: "POST", body: "{}" })).json();
      expect((await fetch(`${srv.url}/api/home`, { method: "POST", body: JSON.stringify(key) })).status).toBe(403);
    } finally {
      await srv.close();
      profiles.close();
    }
  });
});
