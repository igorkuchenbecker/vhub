import { describe, expect, it } from "vitest";
import { OrderedDelayQueue, parseNetSim } from "../shared/netsim.ts";

describe("simulador de rede", () => {
  it("preserva a ordem mesmo com jitter", () => {
    let now = 0;
    const randoms = [0.9, 0.0, 0.5, 0.1];
    const q = new OrderedDelayQueue({ delay: 100, jitter: 50 }, () => now, () => randoms.shift() ?? 0, () => undefined);
    const dues = [q.nextDue(), q.nextDue(), q.nextDue(), q.nextDue()];
    for (let i = 1; i < dues.length; i++) expect(dues[i]!).toBeGreaterThanOrEqual(dues[i - 1]!);
    expect(dues[0]).toBe(145);
  });
  it("lê parâmetros da URL com limites", () => {
    expect(parseNetSim(new URLSearchParams("delay=200&jitter=50"))).toEqual({ delay: 200, jitter: 50 });
    expect(parseNetSim(new URLSearchParams("delay=-1&jitter=abc"))).toEqual({ delay: 0, jitter: 0 });
    expect(parseNetSim(new URLSearchParams("delay=999999"))).toEqual({ delay: 5000, jitter: 0 });
  });
});
