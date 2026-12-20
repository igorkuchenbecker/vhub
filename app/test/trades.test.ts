// Trocas entre pessoas (ADR 0019).
import { describe, expect, it } from "vitest";
import { ProfileStore } from "../server/profiles.ts";
import { Room } from "../server/room.ts";
import { TradeDesk } from "../server/trades.ts";
import type { ServerMessage } from "../shared/protocol.ts";

const snap = (total: number) => ({ total, day: 0, today: 0, timeToday: 0, lastTimeAt: 0, requestTimes: [] });

function setup() {
  const db = new ProfileStore(":memory:");
  const pa = db.create(0).id;
  const pb = db.create(0).id;
  db.saveXp(pa, snap(5000) as never, 1);
  db.saveXp(pb, snap(5000) as never, 1);
  db.buy(pa, "party-hat", 2);
  db.buy(pa, "cape", 2);
  db.buy(pb, "gold-name", 2);
  const profileOf: Record<string, string | null> = { A: pa, B: pb, C: null };
  const desk = new TradeDesk({
    profileOf: (m) => profileOf[m] ?? null,
    isConnected: (m) => m in profileOf,
    owned: (p) => db.owned(p),
    storedFurni: (p) => new Map(db.list(p).filter((f) => f.roomId === null).map((f) => [f.id, f.kind])),
    commit: (a, ia, b, ib) => db.trade(a, ia, b, ib),
  });
  return { db, pa, pb, desk };
}

const msgs = (r: ReturnType<TradeDesk["act"]>) => ("out" in r ? r.out.map((o) => ({ to: o.to, msg: o.msg as Extract<ServerMessage, { type: "trade" }> })) : []);

describe("balcão de trocas", () => {
  it("abre, oferece, confirma dos dois lados e troca os donos no banco", () => {
    const { db, pa, pb, desk } = setup();
    expect(msgs(desk.act("A", { type: "trade-open", with: "B" })).map((m) => m.to)).toEqual(["A", "B"]);
    expect(desk.act("C", { type: "trade-open", with: "A" })).toEqual({ reject: "unavailable" }); // sem perfil
    expect(desk.act("B", { type: "trade-open", with: "A" })).toEqual({ reject: "unavailable" }); // já em troca
    expect(desk.act("A", { type: "trade-offer", items: ["gold-name"] })).toEqual({ reject: "forbidden" }); // não é dela
    desk.act("A", { type: "trade-offer", items: ["party-hat"] });
    desk.act("B", { type: "trade-offer", items: ["gold-name"] });
    desk.act("A", { type: "trade-ready", ready: true });
    // Mudar a oferta desfaz as confirmações.
    const changed = msgs(desk.act("A", { type: "trade-offer", items: ["party-hat", "cape"] }))[0]!.msg.trade!;
    expect([changed.a.ready, changed.b.ready]).toEqual([false, false]);
    desk.act("A", { type: "trade-ready", ready: true });
    const r = desk.act("B", { type: "trade-ready", ready: true });
    expect("done" in r && r.done).toEqual({ a: "A", itemsA: ["party-hat", "cape"], b: "B", itemsB: ["gold-name"] });
    expect(msgs(r).map((m) => m.msg.result)).toEqual(["done", "done"]);
    expect([...db.owned(pa)]).toEqual(["gold-name"]);
    expect([...db.owned(pb)].sort()).toEqual(["cape", "party-hat"]);
    expect(desk.get("A")).toBeNull();
    db.close();
  });

  it("presente (um lado vazio) vale; os dois vazios não confirmam; quem sai desfaz", () => {
    const { db, pb, desk } = setup();
    desk.act("A", { type: "trade-open", with: "B" });
    expect(desk.act("A", { type: "trade-ready", ready: true })).toEqual({ reject: "invalid" });
    desk.act("A", { type: "trade-offer", items: ["cape"] });
    desk.act("A", { type: "trade-ready", ready: true });
    desk.act("B", { type: "trade-ready", ready: true });
    expect(db.owned(pb).has("cape")).toBe(true);
    desk.act("A", { type: "trade-open", with: "B" });
    expect(desk.leave("B")).toEqual([{ to: "A", msg: { type: "trade", trade: null, result: "left" } }]);
    expect(desk.get("A")).toBeNull();
    db.close();
  });

  it("no banco, nada muda se um item já não é de quem oferece ou o outro já o tem", () => {
    const { db, pa, pb } = setup();
    db.buy(pb, "party-hat", 3);
    expect(db.trade(pa, ["party-hat"], pb, [])).toBe(false);
    expect(db.trade(pa, ["cape", "crown"], pb, [])).toBe(false);
    expect([...db.owned(pa)].sort()).toEqual(["cape", "party-hat"]);
    db.close();
  });

  it("móveis guardados trocam de dono; o tipo tem que bater e móvel colocado numa sala não troca", () => {
    const { db, pa, pb, desk } = setup();
    db.buy(pa, "pufe", 3);
    db.buy(pa, "planta", 3);
    const pufe = db.list(pa).find((f) => f.kind === "pufe");
    const planta = db.list(pa).find((f) => f.kind === "planta");
    db.claim(planta!.id, pa, "sala-x"); // está numa sala
    desk.act("A", { type: "trade-open", with: "B" });
    expect(desk.act("A", { type: "trade-offer", items: [`f:sofa:${pufe!.id}`] })).toEqual({ reject: "forbidden" });
    expect(desk.act("A", { type: "trade-offer", items: [`f:planta:${planta!.id}`] })).toEqual({ reject: "forbidden" });
    desk.act("A", { type: "trade-offer", items: [`f:pufe:${pufe!.id}`] });
    desk.act("B", { type: "trade-offer", items: ["gold-name"] });
    desk.act("A", { type: "trade-ready", ready: true });
    desk.act("B", { type: "trade-ready", ready: true });
    expect(db.list(pb).map((f) => f.id)).toEqual([pufe!.id]);
    expect(db.list(pa).map((f) => f.id)).toEqual([planta!.id]);
    expect(db.owned(pa).has("gold-name")).toBe(true);
    // No banco, móvel que entrou numa sala no meio da troca não muda de dono.
    db.claim(pufe!.id, pb, "sala-y");
    expect(db.trade(pb, [`f:pufe:${pufe!.id}`], pa, [])).toBe(false);
    db.close();
  });

  it("na sala, o item que sai deixa de estar equipado", () => {
    const room = new Room({ id: "r", kind: "music", code: "c", ownerKey: "k", catalog: new Map() }, 0);
    const j = room.join({ name: "Ana", color: "#ff9bd2", species: "cat", accessory: "none", equipped: { back: "cape" } }, 0, undefined, undefined, new Set(["cape"]));
    if (!j.ok) throw new Error("join");
    expect(room.member(j.memberId)?.equipped).toEqual({ back: "cape" });
    const out = room.removeOwned(j.memberId, "cape");
    expect(out[0]?.msg.type).toBe("member");
    expect(room.member(j.memberId)?.equipped).toBeUndefined();
  });
});
