// Móveis (ADR 0016): compra no banco, colocar na sala, sentar, guardar e voltar depois do reinício.
import { describe, expect, it } from "vitest";
import type { Action, ServerMessage } from "../shared/protocol.ts";
import { ProfileStore } from "../server/profiles.ts";
import { profileTag, Room, type Out } from "../server/room.ts";

const PROFILE = { name: "Ana", color: "#ff9bd2", species: "cat", accessory: "cap" } as const;
const rich = (db: ProfileStore, id: string) => db.saveXp(id, { total: 5000, day: 0, today: 0, timeToday: 0 }, 0);

function setup() {
  const db = new ProfileStore(":memory:");
  const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: new Map(), random: () => 0.9, bank: db }, 0);
  let n = 0;
  const join = (name: string, opts: { owner?: boolean; profile?: boolean } = {}) => {
    const pid = opts.profile === false ? undefined : db.create(0).id;
    const r = room.join({ ...PROFILE, name }, 0, undefined, opts.owner ? "dono" : undefined, undefined, 0, pid);
    if (!r.ok) throw new Error("join");
    return { id: r.memberId, pid: pid! };
  };
  const act = (who: string, action: Action, now = 0) => room.act(who, `a${++n}`, undefined, action, now + n * 2_000).out;
  return { db, room, join, act };
}
const find = <T extends ServerMessage["type"]>(out: Out[], type: T) =>
  out.find((o) => o.msg.type === type)?.msg as Extract<ServerMessage, { type: T }> | undefined;

describe("comprar e colocar móveis", () => {
  it("compra vários do mesmo tipo, cada um com id próprio", () => {
    const db = new ProfileStore(":memory:");
    const { id } = db.create(0);
    expect(db.buy(id, "mesinha", 1)).toEqual({ ok: false, reason: "points" });
    expect(db.buy(id, "sofa", 1)).toEqual({ ok: false, reason: "level" });
    rich(db, id);
    expect(db.buy(id, "sofa", 2)).toEqual({ ok: true });
    expect(db.buy(id, "sofa", 3)).toEqual({ ok: true });
    const w = db.wallet(id)!;
    expect(w.furni.map((f) => f.kind)).toEqual(["sofa", "sofa"]);
    expect(new Set(w.furni.map((f) => f.id)).size).toBe(2);
    expect(w.points).toBe(5000 - 360);
  });

  it("põe na sala, guarda de volta e manda o inventário para o dono", () => {
    const { db, room, join, act } = setup();
    const ana = join("Ana");
    rich(db, ana.pid);
    db.buy(ana.pid, "sofa", 1);
    const item = db.list(ana.pid)[0]!;
    const placed = act(ana.id, { type: "place-furni", itemId: item.id, x: 5, y: 5, rot: 0 });
    expect(find(placed, "furni")?.furni).toEqual([{ id: item.id, kind: "sofa", owner: profileTag(ana.pid), ownerName: "Ana", x: 5, y: 5, rot: 0 }]);
    expect(find(placed, "inventory")?.furni).toEqual([{ id: item.id, kind: "sofa", roomId: "r1" }]);
    // O mesmo item não entra duas vezes; em cima dele não cabe outro.
    expect(find(act(ana.id, { type: "place-furni", itemId: item.id, x: 8, y: 8, rot: 0 }), "rejected")?.reason).toBe("invalid");
    const picked = act(ana.id, { type: "pickup-furni", furniId: item.id });
    expect(find(picked, "furni")?.furni).toEqual([]);
    expect(db.list(ana.pid)[0]?.roomId).toBeNull();
  });

  it("só o dono do móvel ou a moderação mexem nele; sem perfil salvo não coloca", () => {
    const { db, join, act } = setup();
    const dona = join("Dona", { owner: true });
    const ana = join("Ana");
    const bia = join("Bia");
    const semPerfil = join("Lia", { profile: false });
    rich(db, ana.pid);
    db.buy(ana.pid, "mesinha", 1);
    const item = db.list(ana.pid)[0]!;
    expect(find(act(bia.id, { type: "place-furni", itemId: item.id, x: 5, y: 5, rot: 0 }), "rejected")?.reason).toBe("forbidden");
    expect(find(act(semPerfil.id, { type: "place-furni", itemId: item.id, x: 5, y: 5, rot: 0 }), "rejected")?.reason).toBe("forbidden");
    expect(find(act(ana.id, { type: "place-furni", itemId: item.id, x: 1, y: 1, rot: 0 }), "rejected")?.reason).toBe("invalid"); // cabine
    act(ana.id, { type: "place-furni", itemId: item.id, x: 5, y: 5, rot: 0 });
    expect(find(act(bia.id, { type: "move-furni", furniId: item.id, x: 6, y: 6, rot: 0 }), "rejected")?.reason).toBe("forbidden");
    expect(find(act(ana.id, { type: "move-furni", furniId: item.id, x: 6, y: 6, rot: 0 }), "furni")?.furni[0]).toMatchObject({ x: 6, y: 6 });
    // A dona da sala guarda o móvel da Ana: volta para o inventário da Ana, que recebe a lista nova.
    const out = act(dona.id, { type: "pickup-furni", furniId: item.id });
    expect(out.find((o) => o.msg.type === "inventory")?.to).toBe(ana.id);
    expect(db.list(ana.pid)[0]?.roomId).toBeNull();
  });
});

describe("andar e sentar", () => {
  it("andar até um assento senta; o mesmo lugar não cabe duas pessoas; guardar levanta", () => {
    const { db, room, join, act } = setup();
    const ana = join("Ana");
    const bia = join("Bia");
    rich(db, ana.pid);
    db.buy(ana.pid, "pufe", 1);
    const item = db.list(ana.pid)[0]!;
    act(ana.id, { type: "place-furni", itemId: item.id, x: 6, y: 6, rot: 1 });
    const moved = find(act(ana.id, { type: "move", x: 6, y: 6 }, 10_000), "moved")!;
    expect(moved).toMatchObject({ x: 6, y: 6, sitting: item.id });
    expect(moved.path.at(-1)).toEqual({ x: 6, y: 6 });
    // Bia tenta o mesmo pufe: para no ladrilho livre mais perto, em pé.
    const biaMoved = find(act(bia.id, { type: "move", x: 6, y: 6 }, 10_000), "moved")!;
    expect(biaMoved.sitting).toBeUndefined();
    expect([biaMoved.x, biaMoved.y]).not.toEqual([6, 6]);
    const out = act(ana.id, { type: "pickup-furni", furniId: item.id }, 20_000);
    expect(out.some((o) => o.msg.type === "member" && o.msg.member.id === ana.id && o.msg.member.sitting === undefined)).toBe(true);
    expect(room.member(ana.id)?.sitting).toBeUndefined();
  });

  it("móvel sólido desvia o caminho", () => {
    const { db, room, join, act } = setup();
    const ana = join("Ana");
    rich(db, ana.pid);
    for (let i = 0; i < 3; i++) db.buy(ana.pid, "planta", 1);
    const items = db.list(ana.pid);
    // Parede de plantas em x = 8, y de 7 a 9.
    items.forEach((it, i) => act(ana.id, { type: "place-furni", itemId: it.id, x: 8, y: 7 + i, rot: 0 }));
    const start = room.member(ana.id)!;
    act(ana.id, { type: "move", x: 7, y: 8 }, 0);
    const moved = find(act(ana.id, { type: "move", x: 9, y: 8 }, 60_000), "moved")!;
    expect(start).toBeDefined();
    expect(moved.path.at(-1)).toEqual({ x: 9, y: 8 });
    expect(moved.path.some((t) => t.x === 8 && t.y >= 7 && t.y <= 9)).toBe(false);
  });
});

describe("reinício", () => {
  it("o banco manda: móvel de sala que não voltou retorna ao inventário", () => {
    const { db, room, join, act } = setup();
    const ana = join("Ana");
    rich(db, ana.pid);
    db.buy(ana.pid, "sofa", 1);
    db.buy(ana.pid, "pufe", 2);
    const [sofa, pufe] = db.list(ana.pid);
    act(ana.id, { type: "place-furni", itemId: sofa!.id, x: 5, y: 5, rot: 0 });
    act(ana.id, { type: "place-furni", itemId: pufe!.id, x: 8, y: 8, rot: 0 });
    const snap = room.snapshot();
    // O pufe foi guardado depois da última gravação da sala.
    db.release(pufe!.id);
    const back = Room.restore(snap, { catalog: new Map(), bank: db }, 1_000);
    const kept = db.reconcileFurni(new Map([[back.id, new Set(back.furniList().map((f) => f.id))]]));
    back.keepFurni(kept.get(back.id)!);
    expect(back.furniList().map((f) => f.kind)).toEqual(["sofa"]);
    // Sala que não voltou: o sofá também volta para o inventário.
    db.reconcileFurni(new Map());
    expect(db.list(ana.pid).every((f) => f.roomId === null)).toBe(true);
  });

  it("quem estava numa sala guardada antes da grade volta num ladrilho válido", () => {
    const { room, join } = setup();
    const ana = join("Ana");
    const snap = room.snapshot();
    const m = snap.seats.find((s) => s.member.id === ana.id)!.member;
    Object.assign(m, { x: 700, y: 300, fromX: 700, fromY: 300 });
    const back = Room.restore(snap, { catalog: new Map(), random: () => 0.9 }, 1_000);
    const again = back.member(ana.id)!;
    expect(again.x).toBeLessThan(12);
    expect(again.y).toBeLessThan(12);
    expect(again.fromX).toBe(again.x);
  });
});

describe("quarto (ADR 0020)", () => {
  it("só o dono do quarto coloca móveis", () => {
    const db = new ProfileStore(":memory:");
    const room = new Room({ id: "q1", kind: "music", code: "c1", ownerKey: "dono", catalog: new Map(), bank: db, home: true }, 0);
    const join = (name: string, owner: boolean) => {
      const pid = db.create(0).id;
      rich(db, pid);
      db.buy(pid, "pufe", 1);
      const r = room.join({ ...PROFILE, name }, 0, undefined, owner ? "dono" : undefined, undefined, 0, pid);
      if (!r.ok) throw new Error("join");
      return { id: r.memberId, item: db.list(pid)[0]!.id };
    };
    const dono = join("Igor", true);
    const visita = join("Bia", false);
    const out = (who: string, item: string, x: number) => room.act(who, `p${x}`, undefined, { type: "place-furni", itemId: item, x, y: 5, rot: 0 }, 0).out;
    expect(find(out(visita.id, visita.item, 3), "rejected")?.reason).toBe("forbidden");
    expect(find(out(dono.id, dono.item, 6), "furni")?.furni).toHaveLength(1);
  });
});
