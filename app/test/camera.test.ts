import { describe, expect, it } from "vitest";
import { viewFor, zoomAround } from "../web/camera.ts";

const base = { x: 0, y: -380, w: 960, h: 820 };

describe("câmera da sala (ADR 0022)", () => {
  it("sem zoom mostra a cena inteira, qualquer que seja o centro", () => {
    expect(viewFor(base, 1, 9999, -9999)).toEqual(base);
  });

  it("com zoom não deixa a vista sair da cena", () => {
    const v = viewFor(base, 2, 0, 1000);
    expect(v).toEqual({ x: 0, y: -380 + 410, w: 480, h: 410 });
  });

  it("limita o zoom entre 1 e 3", () => {
    expect(viewFor(base, 10, 480, 30).w).toBeCloseTo(320);
    expect(viewFor(base, 0.2, 480, 30).w).toBe(960);
  });

  it("o ponto sob o dedo fica parado ao dar zoom", () => {
    const view = viewFor(base, 1, 480, 30);
    const r = zoomAround(base, view, 2, 240, 100);
    const next = viewFor(base, r.zoom, r.cx, r.cy);
    expect((240 - next.x) / next.w).toBeCloseTo((240 - view.x) / view.w);
    expect((100 - next.y) / next.h).toBeCloseTo((100 - view.y) / view.h);
  });
});
