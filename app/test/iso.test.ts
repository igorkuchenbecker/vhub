// Sala isométrica (ADR 0016): grade, conversão de tela e caminho pelos ladrilhos.
import { describe, expect, it } from "vitest";
import { BOOTH, findPath, fromScreen, GRID, inBooth, separate, toScreen, walkAt, walkDuration, WALK_SPEED } from "../shared/iso.ts";
import { canPlace, floorMap, footprint, walkable, type PlacedFurni } from "../shared/furniture.ts";

const free = (x: number, y: number) => !inBooth(x, y);
const sofa = (id: string, x: number, y: number, rot: 0 | 1 = 0): PlacedFurni => ({ id, kind: "sofa", owner: "t", ownerName: "Ana", x, y, rot });
const table = (id: string, x: number, y: number): PlacedFurni => ({ id, kind: "mesinha", owner: "t", ownerName: "Ana", x, y, rot: 0 });

describe("grade isométrica", () => {
  it("converte ladrilho em ponto da cena e volta", () => {
    for (const [x, y] of [[0, 0], [5, 7], [11, 11], [3.5, 2.25]] as const) {
      const p = toScreen(x, y);
      const t = fromScreen(p.x, p.y);
      expect(t.x).toBeCloseTo(x);
      expect(t.y).toBeCloseTo(y);
    }
    // Mesmo x - y = mesma coluna na tela; o canto da frente fica embaixo do de trás.
    expect(toScreen(4, 4).x).toBe(toScreen(0, 0).x);
    expect(toScreen(GRID.cols - 1, GRID.rows - 1).y).toBeGreaterThan(toScreen(0, 0).y);
  });

  it("acha o caminho em diagonal e não corta quina de móvel", () => {
    expect(findPath({ x: 5, y: 5 }, { x: 8, y: 8 }, free)).toEqual([{ x: 6, y: 6 }, { x: 7, y: 7 }, { x: 8, y: 8 }]);
    const map = floorMap([table("m", 6, 5), table("n", 5, 6)]);
    const path = findPath({ x: 5, y: 5 }, { x: 6, y: 6 }, (x, y) => walkable(map, x, y))!;
    expect(path.at(-1)).toEqual({ x: 6, y: 6 });
    expect(path.length).toBeGreaterThan(1); // a diagonal direta passaria entre as duas mesas
    for (const t of path) expect(walkable(map, t.x, t.y)).toBe(true);
  });

  it("clique num lugar onde não dá para ficar leva ao ladrilho livre mais perto", () => {
    const edge = findPath({ x: 6, y: 6 }, { x: 1, y: 1 }, free)!.at(-1)!; // cabine: para na beira
    expect(inBooth(edge.x, edge.y)).toBe(false);
    expect(Math.hypot(edge.x - 1, edge.y - 1)).toBe(BOOTH.w - 1);
    const map = floorMap([table("m", 8, 8)]);
    const end = findPath({ x: 4, y: 8 }, { x: 8, y: 8 }, (x, y) => walkable(map, x, y))?.at(-1);
    expect(end).toEqual({ x: 7, y: 8 });
    expect(findPath({ x: 5, y: 5 }, { x: 5, y: 5 }, free)).toEqual([]);
  });

  it("anda pelo caminho na velocidade comum, com a direção do trecho", () => {
    const path = [{ x: 6, y: 5 }, { x: 7, y: 5 }];
    expect(walkAt({ x: 5, y: 5 }, path, { x: 7, y: 5 }, 0, 0)).toEqual({ x: 5, y: 5, dx: 1, dy: 0 });
    const mid = walkAt({ x: 5, y: 5 }, path, { x: 7, y: 5 }, 0, (1.5 / WALK_SPEED) * 1000);
    expect(mid.x).toBeCloseTo(6.5);
    expect(walkAt({ x: 5, y: 5 }, path, { x: 7, y: 5 }, 0, 60_000)).toEqual({ x: 7, y: 5, dx: 0, dy: 0 });
    expect(walkDuration({ x: 5, y: 5 }, path, { x: 7, y: 5 })).toBeCloseTo((2 / WALK_SPEED) * 1000);
  });

  it("afasta no desenho quem está no mesmo ladrilho, sempre igual", () => {
    const pts = [{ id: "b", x: 5, y: 5 }, { id: "a", x: 5, y: 5 }, { id: "c", x: 9, y: 9 }];
    const out = separate(pts);
    const a = out.get("a")!, b = out.get("b")!;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.3);
    expect(out.get("c")).toEqual({ x: 9, y: 9 });
    expect(separate([...pts].reverse()).get("a")).toEqual(a);
  });
});

describe("móveis na grade", () => {
  it("ocupa os ladrilhos certos e girar troca largura e fundo", () => {
    expect(footprint(sofa("s", 4, 4))).toEqual([{ x: 4, y: 4 }, { x: 5, y: 4 }]);
    expect(footprint(sofa("s", 4, 4, 1))).toEqual([{ x: 4, y: 4 }, { x: 4, y: 5 }]);
  });

  it("não deixa pôr na cabine, fora da grade ou em cima de outro; tapete aceita móvel por cima", () => {
    const map = floorMap([sofa("s", 4, 4), { id: "t", kind: "tapete", owner: "t", ownerName: "Ana", x: 8, y: 8, rot: 0 }]);
    expect(canPlace(map, "pufe", 1, 1, 0)).toBe(false);
    expect(canPlace(map, "sofa", 11, 5, 0)).toBe(false);
    expect(canPlace(map, "pufe", 5, 4, 0)).toBe(false);
    expect(canPlace(map, "pufe", 9, 9, 0)).toBe(true);
    expect(canPlace(map, "tapete", 9, 9, 0)).toBe(false);
    expect(walkable(map, 4, 4)).toBe(true); // assento: dá para passar e sentar
    expect(walkable(map, 9, 9)).toBe(true); // tapete
  });
});
