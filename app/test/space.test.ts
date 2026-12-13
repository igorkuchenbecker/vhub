import { describe, expect, it } from "vitest";
import { clampDestination, positionAt, WALK_SPEED } from "../shared/space.ts";

describe("espaço da sala", () => {
  it("prende o destino dentro da sala", () => {
    expect(clampDestination(-50, 9999)).toEqual({ x: 18, y: 422 });
  });
  it("recusa destino dentro de um móvel e valores inválidos", () => {
    expect(clampDestination(480, 40)).toBeNull();
    expect(clampDestination(Number.NaN, 10)).toBeNull();
  });
  it("interpola a caminhada na velocidade comum", () => {
    const p = positionAt({ x: 0, y: 0 }, { x: WALK_SPEED * 2, y: 0 }, 0, 1000);
    expect(p).toEqual({ x: WALK_SPEED, y: 0 });
    expect(positionAt({ x: 0, y: 0 }, { x: 10, y: 0 }, 0, 10_000)).toEqual({ x: 10, y: 0 });
  });
});
