// Placar da noite e ranking (ADR 0013).
import { describe, expect, it } from "vitest";
import type { Action, TrackInput } from "../shared/protocol.ts";
import { ProfileStore, weekStart } from "../server/profiles.ts";
import { Room } from "../server/room.ts";

const PROFILE = { name: "Ana", color: "#ff9bd2", species: "cat", accessory: "cap" } as const;
const DAY = 86_400_000;

describe("semana", () => {
  it("começa segunda 0h de Brasília", () => {
    // 2026-12-16 é quarta. Segunda 14/12 0h BRT = 03h UTC.
    expect(weekStart(Date.UTC(2026, 11, 16, 15))).toBe(Date.UTC(2026, 11, 14, 3));
    // Segunda 14/12 às 01h UTC ainda é domingo em Brasília.
    expect(weekStart(Date.UTC(2026, 11, 14, 1))).toBe(Date.UTC(2026, 11, 7, 3));
    expect(weekStart(Date.UTC(2026, 11, 14, 3))).toBe(Date.UTC(2026, 11, 14, 3));
  });
});

describe("ranking no banco", () => {
  it("semana, DJ da semana e todos os tempos; quem pede fica de fora; sem nome não entra", () => {
    const db = new ProfileStore(":memory:");
    const now = Date.UTC(2026, 11, 16, 15);
    const a = db.create(0).id;
    const b = db.create(0).id;
    const nameless = db.create(0).id;
    db.saveProfile(a, { ...PROFILE, name: "Ana", equipped: { head: "crown" } }, 0);
    db.saveProfile(b, { ...PROFILE, name: "Bia" }, 0);
    db.saveXp(a, { total: 500, day: 0, today: 0, timeToday: 0 }, 0);
    db.saveXp(b, { total: 100, day: 0, today: 0, timeToday: 0 }, 0);
    db.saveXp(nameless, { total: 999, day: 0, today: 0, timeToday: 0 }, 0);
    db.logXp(a, 30, "time", now - 8 * DAY); // semana passada
    db.logXp(a, 4, "time", now);
    db.logXp(b, 10, "woot", now);
    db.logXp(b, 2, "time", now);
    db.logXp(nameless, 50, "time", now);

    const week = db.ranking(a, "week", now);
    expect(week.top.map((e) => [e.name, e.score, e.me])).toEqual([["Bia", 12, false], ["Ana", 4, true]]);
    expect(week.mine).toEqual({ rank: 2, score: 4 });
    expect(week.since).toBe(weekStart(now));
    expect(week.top[1]?.equipped).toEqual({ head: "crown" });
    expect(JSON.stringify(week)).not.toContain(b); // nunca expõe o id de outra pessoa

    expect(db.ranking(a, "dj", now).top.map((e) => [e.name, e.score])).toEqual([["Bia", 10]]);
    expect(db.ranking(a, "dj", now).mine).toBeNull();
    expect(db.ranking(a, "all", now).top.map((e) => [e.name, e.score])).toEqual([["Ana", 500], ["Bia", 100]]);

    db.setHidden(b, true);
    expect(db.ranking(a, "week", now).top.map((e) => e.name)).toEqual(["Ana"]);
    expect(db.ranking(b, "week", now)).toMatchObject({ hidden: true, mine: null });

    db.delete(a);
    expect(db.ranking(b, "all", now).top).toEqual([]);
    db.close();
  });
});

describe("placar da noite", () => {
  it("soma o XP ganho na sala e os woots da faixa do DJ", () => {
    const catalog = new Map([["click-60", { title: "Cliques", duration: 60_000 }]]);
    const room = new Room({ id: "r", kind: "music", code: "c", ownerKey: "k", catalog, random: () => 0.5 }, 0);
    const join = (name: string) => {
      const r = room.join({ ...PROFILE, name }, 0);
      if (!r.ok) throw new Error(r.reason);
      return r.memberId;
    };
    let n = 0;
    const act = (who: string, action: Action, now = 0) => room.act(who, `a${++n}`, undefined, action, now);
    const track: TrackInput = { provider: "local", source: "click-60", title: "x", duration: 1 };
    const dj = join("DJ");
    const b = join("Bia");
    act(dj, { type: "append-track", track });
    act(dj, { type: "join-djs" });
    act(b, { type: "vote", vote: "woot" }, 1_000);
    room.tick(60_000);
    expect(room.member(dj)).toMatchObject({ roomXp: 5, woots: 1 });
    expect(room.member(b)?.roomXp ?? 0).toBe(0);
  });
});
