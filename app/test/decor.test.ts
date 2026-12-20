// Paredes e pisos (ADR 0025): itens de parede, papel de parede e piso.
import { describe, expect, it } from "vitest";
import type { Action, ServerMessage } from "../shared/protocol.ts";
import { canHang, coversOf, floorMap, walkable, WALL_START, type PlacedFurni } from "../shared/furniture.ts";
import { ProfileStore } from "../server/profiles.ts";
import { Room, type Out } from "../server/room.ts";

const PROFILE = { name: "Ana", color: "#ff9bd2", species: "cat", accessory: "cap" } as const;
const rich = (db: ProfileStore, id: string) => db.saveXp(id, { total: 5000, day: 0, today: 0, timeToday: 0 }, 0);

function setup() {
  const db = new ProfileStore(":memory:");
  const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: new Map(), random: () => 0.9, bank: db }, 0);
  let n = 0;
  const join = (name: string, opts: { owner?: boolean } = {}) => {
    const pid = db.create(0).id;
    const r = room.join({ ...PROFILE, name }, 0, undefined, opts.owner ? "dono" : undefined, undefined, 0, pid);
    if (!r.ok) throw new Error("join");
    rich(db, pid);
    return { id: r.memberId, pid };
  };
  const act = (who: string, action: Action) => room.act(who, `a${++n}`, undefined, action, n * 2_000).out;
  const buy = (pid: string, kind: string) => {
    db.buy(pid, kind, 1);
    return db.list(pid).filter((f) => f.kind === kind && f.roomId === null).at(-1)!.id;
  };
  return { db, room, join, act, buy };
}
const find = <T extends ServerMessage["type"]>(out: Out[], type: T) =>
  out.find((o) => o.msg.type === type)?.msg as Extract<ServerMessage, { type: T }> | undefined;

const hung = (id: string, kind: PlacedFurni["kind"], x: number, y: number, rot: 0 | 1): PlacedFurni => ({ id, kind, owner: "t", ownerName: "Ana", x, y, rot });

describe("itens de parede", () => {
  it("só cabem na parede, depois do palco e sem encostar em outro", () => {
    expect(canHang([], "janela", 5, 0, 0)).toBe(true);
    expect(canHang([], "janela", 0, 7, 1)).toBe(true);
    expect(canHang([], "janela", 5, 3, 0)).toBe(false); // fora da parede
    expect(canHang([], "janela", WALL_START - 1, 0, 0)).toBe(false); // atrás do palco (telão)
    expect(canHang([], "letreiro", 11, 0, 0)).toBe(false); // 2 de largura não cabe na última posição
    expect(canHang([], "pufe", 5, 0, 0)).toBe(false); // móvel de chão não vai na parede
    const wall = [hung("l", "letreiro", 6, 0, 0)];
    expect(canHang(wall, "janela", 7, 0, 0)).toBe(false);
    expect(canHang(wall, "janela", 8, 0, 0)).toBe(true);
    expect(canHang(wall, "janela", 0, 7, 1)).toBe(true); // a outra parede é outro lugar
    expect(canHang(wall, "letreiro", 6, 0, 0, "l")).toBe(true); // mover para o mesmo lugar
  });

  it("não ocupam o chão", () => {
    const map = floorMap([hung("j", "janela", 5, 0, 0)]);
    expect(walkable(map, 5, 0)).toBe(true);
  });

  it("a sala aceita, move para outra parede e recusa em cima de outro", () => {
    const { join, act, buy } = setup();
    const ana = join("Ana");
    const a = buy(ana.pid, "janela");
    const b = buy(ana.pid, "quadro-vinil");
    expect(find(act(ana.id, { type: "place-furni", itemId: a, x: 5, y: 0, rot: 0 }), "furni")?.furni).toHaveLength(1);
    expect(find(act(ana.id, { type: "place-furni", itemId: b, x: 5, y: 0, rot: 0 }), "rejected")?.reason).toBe("invalid");
    expect(find(act(ana.id, { type: "place-furni", itemId: b, x: 4, y: 4, rot: 0 }), "rejected")?.reason).toBe("invalid");
    expect(find(act(ana.id, { type: "move-furni", furniId: a, x: 0, y: 6, rot: 1 }), "furni")?.furni[0]).toMatchObject({ x: 0, y: 6, rot: 1 });
  });
});

describe("papel de parede e piso", () => {
  it("só dono e moderação aplicam; trocar devolve o anterior ao dono dele", () => {
    const { db, room, join, act, buy } = setup();
    const dona = join("Dona", { owner: true });
    const ana = join("Ana");
    const p1 = buy(ana.pid, "papel-estrelas");
    expect(find(act(ana.id, { type: "place-furni", itemId: p1, x: 0, y: 0, rot: 0 }), "rejected")?.reason).toBe("forbidden");
    const p2 = buy(dona.pid, "papel-tijolo");
    const piso = buy(dona.pid, "piso-madeira");
    act(dona.id, { type: "place-furni", itemId: p2, x: 0, y: 0, rot: 0 });
    act(dona.id, { type: "place-furni", itemId: piso, x: 0, y: 0, rot: 0 });
    expect(coversOf(room.furniList())).toMatchObject({ wallpaper: { kind: "papel-tijolo" }, flooring: { kind: "piso-madeira" } });
    const p3 = buy(dona.pid, "papel-ondas");
    const out = act(dona.id, { type: "place-furni", itemId: p3, x: 0, y: 0, rot: 0 });
    expect(find(out, "furni")?.furni.map((f) => f.kind).sort()).toEqual(["papel-ondas", "piso-madeira"]);
    expect(db.list(dona.pid).find((f) => f.id === p2)?.roomId).toBeNull(); // voltou para o inventário
    // Papel e piso não têm lugar: mover é recusado, guardar devolve.
    expect(find(act(dona.id, { type: "move-furni", furniId: p3, x: 0, y: 0, rot: 0 }), "rejected")?.reason).toBe("invalid");
    expect(find(act(dona.id, { type: "pickup-furni", furniId: p3 }), "furni")?.furni.map((f) => f.kind)).toEqual(["piso-madeira"]);
  });

  it("voltam depois do reinício", () => {
    const { db, room, join, act, buy } = setup();
    const dona = join("Dona", { owner: true });
    const piso = buy(dona.pid, "piso-grama");
    const j = buy(dona.pid, "janela");
    act(dona.id, { type: "place-furni", itemId: piso, x: 0, y: 0, rot: 0 });
    act(dona.id, { type: "place-furni", itemId: j, x: 0, y: 5, rot: 1 });
    const back = Room.restore(room.snapshot(), { catalog: new Map(), bank: db }, 10_000);
    expect(back.furniList().map((f) => f.kind).sort()).toEqual(["janela", "piso-grama"]);
  });
});
