import { describe, expect, it } from "vitest";
import { advanceIfEnded, applyCommand, expectedPosition, initialState, type CommandEnvelope, type Track } from "../shared/room.ts";

const track = (id: string, duration = 60_000): Track => ({ id, title: id, duration, provider: "local", source: `/${id}.wav`, addedBy: "a" });
const env = (id: string, baseVersion: number, command: CommandEnvelope["command"]): CommandEnvelope => ({ id, baseVersion, command });

describe("estado da sala", () => {
  it("começa a tocar quando a primeira faixa entra na fila", () => {
    const seen = new Set<string>();
    const r = applyCommand(initialState(), env("c1", 0, { type: "enqueue", track: track("a") }), 1000, seen);
    expect(r.accepted).toBe(true);
    expect(r.state.current?.id).toBe("a");
    expect(expectedPosition(r.state, 6000)).toBe(5000);
  });

  it("quem entra no meio da faixa calcula a posição certa", () => {
    const seen = new Set<string>();
    const s = applyCommand(initialState(), env("c1", 0, { type: "enqueue", track: track("a") }), 10_000, seen).state;
    expect(expectedPosition(s, 10_000 + 42_500)).toBe(42_500);
  });

  it("dois 'pular' simultâneos pulam exatamente uma faixa", () => {
    const seen = new Set<string>();
    let s = applyCommand(initialState(), env("c1", 0, { type: "enqueue", track: track("a") }), 0, seen).state;
    s = applyCommand(s, env("c2", s.version, { type: "enqueue", track: track("b") }), 0, seen).state;
    s = applyCommand(s, env("c3", s.version, { type: "enqueue", track: track("c") }), 0, seen).state;
    const v = s.version;
    const first = applyCommand(s, env("skip-ana", v, { type: "skip" }), 100, seen);
    const second = applyCommand(first.state, env("skip-bruno", v, { type: "skip" }), 101, seen);
    expect(first.accepted).toBe(true);
    expect(second.accepted).toBe(false);
    expect(second.state.current?.id).toBe("b");
  });

  it("ignora comando duplicado (mesmo id entregue duas vezes)", () => {
    const seen = new Set<string>();
    const e = env("c1", 0, { type: "enqueue", track: track("a") });
    const s = applyCommand(initialState(), e, 0, seen).state;
    const again = applyCommand(s, e, 1, seen);
    expect(again.accepted).toBe(false);
    if (!again.accepted) expect(again.reason).toBe("duplicate");
    expect(again.state.queue).toHaveLength(0);
  });

  it("aceita enqueue com versão antiga (é comutativo)", () => {
    const seen = new Set<string>();
    let s = applyCommand(initialState(), env("c1", 0, { type: "enqueue", track: track("a") }), 0, seen).state;
    s = applyCommand(s, env("c2", 0, { type: "enqueue", track: track("b") }), 0, seen).state;
    s = applyCommand(s, env("c3", 0, { type: "enqueue", track: track("c") }), 0, seen).state;
    expect(s.queue.map((t) => t.id)).toEqual(["b", "c"]);
  });

  it("pausa congela a posição e tocar retoma dela", () => {
    const seen = new Set<string>();
    let s = applyCommand(initialState(), env("c1", 0, { type: "enqueue", track: track("a") }), 0, seen).state;
    s = applyCommand(s, env("p", s.version, { type: "pause" }), 7000, seen).state;
    expect(expectedPosition(s, 50_000)).toBe(7000);
    s = applyCommand(s, env("r", s.version, { type: "play" }), 60_000, seen).state;
    expect(expectedPosition(s, 61_000)).toBe(8000);
  });

  it("seek é limitado à duração da faixa", () => {
    const seen = new Set<string>();
    let s = applyCommand(initialState(), env("c1", 0, { type: "enqueue", track: track("a", 30_000) }), 0, seen).state;
    s = applyCommand(s, env("s", s.version, { type: "seek", position: 99_000 }), 1000, seen).state;
    expect(expectedPosition(s, 1000)).toBe(30_000);
  });

  it("avança para a próxima faixa quando a atual termina, sem perder tempo", () => {
    const seen = new Set<string>();
    let s = applyCommand(initialState(), env("c1", 0, { type: "enqueue", track: track("a", 10_000) }), 0, seen).state;
    s = applyCommand(s, env("c2", s.version, { type: "enqueue", track: track("b") }), 0, seen).state;
    const later = advanceIfEnded(s, 10_250);
    expect(later.current?.id).toBe("b");
    expect(expectedPosition(later, 10_250)).toBe(250);
    expect(advanceIfEnded(later, 10_300)).toBe(later);
  });
});
