import { describe, expect, it } from "vitest";
import { BEAT_MS, beatDelay, energyLevel, rippleDistance } from "../web/dance-floor.ts";

describe("pista que reage à música (ADR 0024)", () => {
  it("energia sobe com as curtidas de quem ouve", () => {
    expect(energyLevel(false, 5, 6)).toBe(0);
    expect(energyLevel(true, 0, 6)).toBe(1);
    expect(energyLevel(true, 1, 6)).toBe(2);
    expect(energyLevel(true, 3, 7)).toBe(3); // 3 de 6 ouvintes (quem toca não conta)
    expect(energyLevel(true, 1, 1)).toBe(3); // sozinho na sala: a própria curtida já enche a pista
  });

  it("todo mundo fica na mesma batida, contada do início da faixa", () => {
    const pb = { startedAt: 10_000 };
    expect(beatDelay(undefined, 12_345)).toBe(0);
    expect(beatDelay(pb, 10_000)).toBe(-0);
    expect(beatDelay(pb, 10_000 + BEAT_MS * 2 + 120)).toBe(-120);
    // Dois clientes em momentos diferentes do mesmo compasso chegam à mesma fase.
    const a = 10_000 + 7 * BEAT_MS * 2 + 300;
    expect(beatDelay(pb, a)).toBe(beatDelay(pb, a + BEAT_MS * 2 * 3));
    expect(beatDelay(pb, 9_900)).toBe(-900); // relógio um pouco antes do início ainda dá fase válida
  });

  it("a onda de luz anda em 8 direções", () => {
    expect(rippleDistance(0, 0, 3, 1)).toBe(3);
    expect(rippleDistance(5, 5, 5, 5)).toBe(0);
  });
});
