import { describe, expect, it } from "vitest";
import { AVATAR_RADIUS, clampDestination, positionAt, separate, WALK_SPEED } from "../shared/space.ts";

describe("espaço da sala", () => {
  it("prende o destino dentro da sala", () => {
    expect(clampDestination(-50, 9999)).toEqual({ x: 18, y: 396 });
  });
  it("leva o destino para fora dos móveis e recusa valores inválidos", () => {
    expect(clampDestination(480, 40)).toEqual({ x: 480, y: 168 }); // clique no palco: vai até a beira da pista
    expect(clampDestination(Number.NaN, 10)).toBeNull();
  });
  it("interpola a caminhada na velocidade comum", () => {
    const p = positionAt({ x: 0, y: 0 }, { x: WALK_SPEED * 2, y: 0 }, 0, 1000);
    expect(p).toEqual({ x: WALK_SPEED, y: 0 });
    expect(positionAt({ x: 0, y: 0 }, { x: 10, y: 0 }, 0, 10_000)).toEqual({ x: 10, y: 0 });
  });
  it("afasta quem está no mesmo lugar, sempre do mesmo jeito", () => {
    const pts = [{ id: "b", x: 300, y: 200 }, { id: "a", x: 300, y: 200 }, { id: "c", x: 600, y: 200 }];
    const out = separate(pts);
    const a = out.get("a")!, b = out.get("b")!;
    expect(Math.hypot(a.x - b.x, (a.y - b.y) * 1.6)).toBeGreaterThanOrEqual(AVATAR_RADIUS * 3.3 - 0.5);
    expect(a.x).toBeLessThan(b.x); // ordem pelos ids: igual em todos os clientes
    expect(out.get("c")).toEqual({ x: 600, y: 200 }); // quem está longe não se mexe
    expect(separate([...pts].reverse()).get("a")).toEqual(a);
  });
});
