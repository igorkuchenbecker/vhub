import { describe, expect, it } from "vitest";
import { decideCorrection, DEFAULT_POLICY } from "../shared/sync.ts";

describe("correção de desvio", () => {
  it("não mexe em desvios dentro da zona morta", () => {
    expect(decideCorrection(1010, 1000)).toEqual({ kind: "none", rate: 1 });
  });
  it("desacelera quando adiantado e acelera quando atrasado", () => {
    const ahead = decideCorrection(1100, 1000);
    const behind = decideCorrection(900, 1000);
    expect(ahead.kind).toBe("rate");
    expect(ahead.rate).toBeLessThan(1);
    expect(behind.rate).toBeGreaterThan(1);
  });
  it("limita a variação de velocidade", () => {
    const c = decideCorrection(1190, 1000);
    expect(Math.abs(c.rate - 1)).toBeLessThanOrEqual(DEFAULT_POLICY.maxRateDelta + 1e-9);
  });
  it("salta quando o desvio é grande", () => {
    expect(decideCorrection(5000, 1000)).toEqual({ kind: "seek", to: 1000, rate: 1 });
  });
  it("sem controle de velocidade, tolera mais antes de saltar", () => {
    expect(decideCorrection(1150, 1000, DEFAULT_POLICY, false).kind).toBe("none");
    expect(decideCorrection(1250, 1000, DEFAULT_POLICY, false).kind).toBe("seek");
  });
});
