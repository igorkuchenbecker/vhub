import { describe, expect, it } from "vitest";
import type { Action, ServerMessage, TrackInput } from "../shared/protocol.ts";
import { levelInfo, XP_RULES, xpToNext } from "../shared/xp.ts";
import { Room, type Out } from "../server/room.ts";
import { SeatXp } from "../server/xp.ts";

const MIN = 60_000;
const CATALOG = new Map([["click-60", { title: "Cliques", duration: 60_000 }]]);
const local = (source: string): TrackInput => ({ provider: "local", source, title: "x", duration: 1 });

let seq = 0;
function setup(xpScale?: number) {
  const room = new Room({ id: "r1", kind: "music", code: "c1", ownerKey: "dono", catalog: CATALOG, random: () => 0.5, ...(xpScale ? { xpScale } : {}) }, 0);
  const join = (name: string, now = 0) => {
    const r = room.join({ name, color: "#ff9bd2", species: "cat", accessory: "cap" }, now);
    if (!r.ok) throw new Error(r.reason);
    return r.memberId;
  };
  const act = (who: string, action: Action, now = 0) => room.act(who, `x${++seq}`, undefined, action, now);
  return { room, join, act };
}

type XpMsg = Extract<ServerMessage, { type: "xp" }>;
const xpFor = (out: Out[], id: string): XpMsg[] => out.filter((o) => o.to === id && o.msg.type === "xp").map((o) => o.msg as XpMsg);

describe("níveis", () => {
  it("segue 50 × nível^1,5 e acumula", () => {
    expect(xpToNext(1)).toBe(50);
    expect(xpToNext(4)).toBe(400);
    expect(levelInfo(0)).toEqual({ level: 1, into: 0, need: 50 });
    expect(levelInfo(49).level).toBe(1);
    expect(levelInfo(50)).toEqual({ level: 2, into: 0, need: 141 });
    expect(levelInfo(851).level).toBe(5);
    expect(levelInfo(5552).level).toBe(10);
  });
});

describe("XP de tempo na sala", () => {
  it("dá XP a cada 5 min para quem fez algo nos últimos 10 min, com 2+ pessoas", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    const b = join("Bia");
    act(a, { type: "chat", text: "oi" }, 4 * MIN);
    const out = room.tick(5 * MIN);
    expect(xpFor(out, a)).toEqual([{ type: "xp", amount: XP_RULES.timeAmount, reason: "time", total: 2 }]);
    expect(room.member(a)?.xp).toBe(2);
    // Bia não fez nada desde que entrou, mas entrar conta como atividade (há menos de 10 min).
    expect(room.member(b)?.xp).toBe(2);
    // Outros veem o XP novo pelo membro atualizado.
    expect(out.some((o) => o.to === null && o.msg.type === "member" && o.msg.member.id === a && o.msg.member.xp === 2)).toBe(true);
  });

  it("não dá XP para quem está parado há mais de 10 min, só olhando", () => {
    const { room, join, act } = setup();
    const a = join("Ana");
    join("Bia");
    room.tick(5 * MIN);
    room.tick(10 * MIN);
    act(a, { type: "move", x: 300, y: 300 }, 12 * MIN);
    const out = room.tick(15 * MIN);
    const b = room.members().find((m) => m.name === "Bia")!.id;
    expect(xpFor(out, a)).toHaveLength(1);
    expect(xpFor(out, b)).toHaveLength(0);
  });

  it("não dá XP com uma pessoa só na sala, nem para quem está ausente", () => {
    const { room, join } = setup();
    const a = join("Ana");
    expect(xpFor(room.tick(5 * MIN), a)).toHaveLength(0);
    const b = join("Bia", 5 * MIN);
    room.disconnect(b, 6 * MIN);
    expect(xpFor(room.tick(10 * MIN), a)).toHaveLength(0);
  });

  it("para no teto diário de tempo e volta no dia seguinte (Brasília)", () => {
    // 0 h em Brasília = 3 h UTC.
    const midnight = 3 * 60 * MIN;
    const xp = new SeatXp(midnight);
    let total = 0;
    for (let t = midnight + 5 * MIN; t <= midnight + 10 * 60 * MIN; t += 5 * MIN) {
      xp.touch(t);
      total += xp.tickTime(t, true);
    }
    expect(total).toBe(XP_RULES.timeDailyCap);
    const nextDay = midnight + 24 * 60 * MIN;
    xp.touch(nextDay);
    expect(xp.tickTime(nextDay, true)).toBe(XP_RULES.timeAmount);
  });

  it("modo rápido: com escala 1/30, 10 s de sala valem um passo", () => {
    const { room, join } = setup(1 / 30);
    const a = join("Ana");
    join("Bia");
    expect(xpFor(room.tick(9_000), a)).toHaveLength(0);
    expect(xpFor(room.tick(10_000), a)).toHaveLength(1);
  });
});

describe("XP que vem dos outros", () => {
  it("o DJ ganha por woot de outra pessoa quando a faixa acaba; o próprio woot não conta", () => {
    const { room, join, act } = setup();
    const dj = join("DJ");
    const b = join("Bia");
    const c = join("Caio");
    act(dj, { type: "append-track", track: local("click-60") });
    act(dj, { type: "join-djs" });
    act(dj, { type: "vote", vote: "woot" }, 1_000);
    act(b, { type: "vote", vote: "woot" }, 1_000);
    act(c, { type: "vote", vote: "woot" }, 1_000);
    const out = room.tick(60_000);
    expect(xpFor(out, dj)).toEqual([{ type: "xp", amount: 2 * XP_RULES.wootAmount, reason: "woot", total: 10 }]);
  });

  it("quem pediu ganha quando o pedido toca, até 3 por hora", () => {
    const { join, act } = setup();
    const a = join("Ana");
    join("Bia");
    const first = act(a, { type: "request-track", track: local("click-60") }, 0);
    expect(xpFor(first.out, a)).toEqual([{ type: "xp", amount: XP_RULES.requestAmount, reason: "request", total: 10 }]);
    const xp = new SeatXp(0);
    expect([1, 2, 3, 4].map((i) => xp.requestPlayed(i * MIN))).toEqual([10, 10, 10, 0]);
    expect(xp.requestPlayed(62 * MIN)).toBe(10);
  });

  it("o teto do dia continua valendo ao voltar com o perfil salvo, e zera no dia seguinte", () => {
    const midnight = 3 * 60 * MIN;
    const first = new SeatXp(midnight);
    first.wooted(100, midnight);
    const back = new SeatXp(midnight + 60 * MIN);
    back.restore(first.snapshot());
    expect(back.total).toBe(XP_RULES.dailyCap);
    expect(back.wooted(1, midnight + 60 * MIN)).toBe(0);
    expect(back.wooted(1, midnight + 24 * 60 * MIN)).toBe(XP_RULES.wootAmount);
  });

  it("nada passa do teto diário de 300", () => {
    const xp = new SeatXp(0);
    expect(xp.wooted(100, 0)).toBe(XP_RULES.dailyCap);
    expect(xp.wooted(1, 1)).toBe(0);
  });
});
