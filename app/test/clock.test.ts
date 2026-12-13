import { describe, expect, it } from "vitest";
import { estimateOffset, sampleOffset } from "../shared/clock.ts";

describe("relógio", () => {
  it("calcula offset e RTT de uma amostra simétrica", () => {
    // cliente 100 ms atrás do servidor, 40 ms de ida e 40 de volta
    expect(sampleOffset({ t0: 1000, ts: 1140, t1: 1080 })).toEqual({ offset: 100, rtt: 80 });
  });

  it("prefere amostras de menor RTT e ignora outliers", () => {
    const real = 250;
    const samples = [
      { t0: 0, ts: 10 + real, t1: 20 },        // rtt 20, exata
      { t0: 100, ts: 112 + real, t1: 122 },    // rtt 22, quase exata
      { t0: 200, ts: 450 + real, t1: 500 },    // rtt 300, assimétrica
      { t0: 600, ts: 610 + real, t1: 900 },    // rtt 300, muito assimétrica
    ];
    const est = estimateOffset(samples)!;
    expect(Math.abs(est.offset - real)).toBeLessThanOrEqual(1);
    expect(est.rtt).toBe(20);
  });

  it("retorna null sem amostras válidas", () => {
    expect(estimateOffset([])).toBeNull();
    expect(estimateOffset([{ t0: 10, ts: 5, t1: 9 }])).toBeNull();
  });
});
