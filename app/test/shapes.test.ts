// Formatos de sala (ADR 0026): em L, com palco elevado, terraço.
import { describe, expect, it } from "vitest";
import type { Action, ServerMessage } from "../shared/protocol.ts";
import { findPath, inShape, L_CUT, STAGE, tileLift } from "../shared/iso.ts";
import { canHang, canPlace, floorMap, walkable } from "../shared/furniture.ts";
import { ProfileStore } from "../server/profiles.ts";
import { Room, type Out } from "../server/room.ts";
import { startServer } from "../server/server.ts";

const find = <T extends ServerMessage["type"]>(out: Out[], type: T) =>
  out.find((o) => o.msg.type === type)?.msg as Extract<ServerMessage, { type: T }> | undefined;

describe("formatos na grade", () => {
  it("em L não tem o canto da frente à direita", () => {
    expect(inShape("l", L_CUT.x, L_CUT.y)).toBe(false);
    expect(inShape("l", L_CUT.x - 1, 11)).toBe(true);
    expect(inShape("quadrada", 11, 11)).toBe(true);
    const map = floorMap([], undefined, "l");
    expect(walkable(map, 11, 11)).toBe(false);
    expect(canPlace(map, "pufe", 10, 10, 0)).toBe(false);
    // Clicar no canto que não existe leva ao ladrilho mais perto que existe.
    const path = findPath({ x: 4, y: 8 }, { x: 11, y: 11 }, (x, y) => walkable(map, x, y))!;
    const end = path.at(-1)!;
    expect(inShape("l", end.x, end.y)).toBe(true);
  });

  it("o palco elevado sobe, dá para andar nele e não aceita móveis", () => {
    expect(tileLift("palco", STAGE.x, STAGE.y)).toBe(STAGE.lift);
    expect(tileLift("quadrada", STAGE.x, STAGE.y)).toBe(0);
    const map = floorMap([], undefined, "palco");
    expect(walkable(map, STAGE.x + 1, STAGE.y + 1)).toBe(true);
    expect(canPlace(map, "pufe", STAGE.x + 1, STAGE.y + 1, 0)).toBe(false);
    expect(canPlace(map, "pufe", STAGE.x, STAGE.y + STAGE.h, 0)).toBe(true);
  });

  it("o terraço não tem paredes: nada pendurado nem papel de parede; piso pode", () => {
    const map = floorMap([], undefined, "terraco");
    expect(canHang([], "janela", 5, 0, 0, undefined, "terraco")).toBe(false);
    expect(canPlace(map, "papel-estrelas", 0, 0, 0)).toBe(false);
    expect(canPlace(map, "piso-grama", 0, 0, 0)).toBe(true);
  });
});

describe("trocar o formato na sala", () => {
  it("só o dono troca; móveis que não cabem voltam e quem estava fora vai para um ladrilho que existe", () => {
    const db = new ProfileStore(":memory:");
    const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: new Map(), random: () => 0.99, bank: db }, 0);
    let n = 0;
    const join = (name: string, owner = false) => {
      const pid = db.create(0).id;
      db.saveXp(pid, { total: 5000, day: 0, today: 0, timeToday: 0 }, 0);
      const r = room.join({ name, color: "#ff9bd2", species: "cat", accessory: "none" }, 0, undefined, owner ? "dono" : undefined, undefined, 0, pid);
      if (!r.ok) throw new Error("join");
      return { id: r.memberId, pid };
    };
    const act = (who: string, action: Action) => room.act(who, `a${++n}`, undefined, action, n * 2_000).out;
    const dona = join("Dona", true);
    const ana = join("Ana");
    db.buy(ana.pid, "pufe", 1);
    db.buy(dona.pid, "janela", 1);
    const pufe = db.list(ana.pid)[0]!.id;
    const janela = db.list(dona.pid)[0]!.id;
    act(ana.id, { type: "place-furni", itemId: pufe, x: 10, y: 10, rot: 0 });
    act(dona.id, { type: "place-furni", itemId: janela, x: 5, y: 0, rot: 0 });
    act(ana.id, { type: "move", x: 11, y: 11 });

    expect(find(act(ana.id, { type: "set-shape", shape: "l" }), "rejected")?.reason).toBe("forbidden");
    expect(find(act(dona.id, { type: "set-shape", shape: "redonda" as never }), "rejected")?.reason).toBe("invalid");
    const out = act(dona.id, { type: "set-shape", shape: "l" });
    expect(find(out, "room")?.room.shape).toBe("l");
    expect(find(out, "furni")?.furni.map((f) => f.kind)).toEqual(["janela"]);
    expect(out.find((o) => o.msg.type === "inventory")?.to).toBe(ana.id);
    expect(db.list(ana.pid)[0]?.roomId).toBeNull();
    const m = room.member(ana.id)!;
    expect(inShape("l", m.x, m.y)).toBe(true);
    // Terraço: a janela sai da parede.
    expect(find(act(dona.id, { type: "set-shape", shape: "terraco" }), "furni")?.furni).toEqual([]);
    // Volta depois do reinício.
    expect(Room.restore(room.snapshot(), { catalog: new Map(), bank: db }, 100_000).state().shape).toBe("terraco");
    db.close();
  });

  it("o quarto novo nasce no formato escolhido e guarda a troca", async () => {
    const profiles = new ProfileStore(":memory:");
    const srv = await startServer({ port: 0, profiles });
    const post = (path: string, body: unknown) => fetch(`${srv.url}${path}`, { method: "POST", body: JSON.stringify(body) });
    try {
      const key = (await (await post("/api/profile", {})).json()) as { id: string; secret: string };
      const first = (await (await post("/api/home", { ...key, shape: "palco" })).json()) as { roomId: string };
      expect(srv.registry.byId(first.roomId)?.state().shape).toBe("palco");
      expect(profiles.getHome(key.id)?.shape).toBe("palco");
      // Quarto que já existe não muda de formato pela tela inicial.
      await post("/api/home", { ...key, shape: "l" });
      expect(srv.registry.byId(first.roomId)?.state().shape).toBe("palco");
    } finally {
      await srv.close();
      profiles.close();
    }
  });
});
