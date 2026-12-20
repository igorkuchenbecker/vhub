// Loja de cosméticos (ADR 0012): compra no banco e posse conferida pela sala.
import { describe, expect, it } from "vitest";
import { COSMETIC_BY_ID } from "../shared/cosmetics.ts";
import { validateProfile } from "../shared/validate.ts";
import { ProfileStore } from "../server/profiles.ts";
import { Room } from "../server/room.ts";

const PROFILE = { name: "Ana", color: "#ff9bd2", species: "cat", accessory: "cap" } as const;
const snap = (total: number) => ({ total, day: 0, today: 0, timeToday: 0 });

describe("compra", () => {
  it("cobra o preço fixo, exige nível e pontos, e não vende duas vezes", () => {
    const db = new ProfileStore(":memory:");
    const { id } = db.create(0);
    expect(db.buy(id, "party-hat", 1)).toEqual({ ok: false, reason: "points" });
    db.saveXp(id, snap(150), 1);
    expect(db.buy(id, "party-hat", 2)).toEqual({ ok: true });
    expect(db.wallet(id)).toEqual({ xp: 150, points: 50, owned: ["party-hat"], furni: [] });
    expect(db.buy(id, "party-hat", 3)).toEqual({ ok: false, reason: "owned" });
    // Asas de morcego (raro): nível 5 = 851 XP.
    db.saveXp(id, snap(800), 4);
    expect(db.buy(id, "bat-wings", 5)).toEqual({ ok: false, reason: "level" });
    db.saveXp(id, snap(900), 6);
    expect(db.buy(id, "bat-wings", 7)).toEqual({ ok: true });
    expect(db.wallet(id)?.points).toBe(900 - 100 - COSMETIC_BY_ID.get("bat-wings")!.price);
    expect(db.buy(id, "nada", 8)).toEqual({ ok: false, reason: "item" });
    db.delete(id);
    expect(db.wallet(id)).toBeNull();
    db.close();
  });
});

describe("equipar", () => {
  it("só equipa o que a pessoa tem; item errado no slot invalida o perfil", () => {
    expect(validateProfile({ ...PROFILE, equipped: { head: "bat-wings" } })).toBeNull();
    expect(validateProfile({ ...PROFILE, equipped: { head: "crown" } })).toEqual({ ...PROFILE, equipped: { head: "crown" } });

    const room = new Room({ id: "r", kind: "music", code: "c", ownerKey: "k", catalog: new Map() }, 0);
    const a = room.join({ ...PROFILE, equipped: { head: "crown", back: "cape" } }, 0, undefined, undefined, new Set(["cape"]));
    if (!a.ok) throw new Error("join");
    expect(room.member(a.memberId)?.equipped).toEqual({ back: "cape" });

    const tryEquip = (n: number, equipped: Record<string, string>) =>
      room.act(a.memberId, `e${n}`, undefined, { type: "update-profile", profile: { ...PROFILE, equipped } }, n * 10_000);
    const denied = tryEquip(1, { head: "crown" });
    expect(denied.out[0]?.msg).toMatchObject({ type: "rejected", reason: "forbidden" });
    expect(room.member(a.memberId)?.name).toBe("Ana");
    room.addOwned(a.memberId, "crown");
    tryEquip(2, { head: "crown", back: "cape" });
    expect(room.member(a.memberId)?.equipped).toEqual({ head: "crown", back: "cape" });
    tryEquip(3, {});
    expect(room.member(a.memberId)?.equipped).toBeUndefined();
  });
});
