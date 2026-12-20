import { describe, expect, it } from "vitest";
import { INK, Pix, PX, shade, toPaths } from "../web/pixel.ts";

describe("pixel art por código (ADR 0021)", () => {
  it("contorna a forma com tinta e deixa os detalhes de fora do contorno", () => {
    const p = new Pix().rect(0, 0, 2, 1, "#ff0000").dot(0, 0, "#00ff00");
    const cells = p.cells();
    expect(cells.get("0,0")).toBe("#00ff00");
    expect(cells.get("1,0")).toBe("#ff0000");
    for (const k of ["-1,0", "2,0", "0,-1", "1,-1", "0,1", "1,1"]) expect(cells.get(k)).toBe(INK);
    expect(cells.size).toBe(8);
  });

  it("emenda pixels vizinhos da mesma cor numa fileira só", () => {
    const paths = toPaths(new Map([["0,0", "#fff"], ["1,0", "#fff"], ["2,0", "#000"], ["0,1", "#fff"]]));
    expect(paths.get("#fff")).toBe(`M0 0h${2 * PX}v${PX}h${-2 * PX}zM0 ${PX}h${PX}v${PX}h${-PX}z`);
    expect(paths.get("#000")).toBe(`M${2 * PX} 0h${PX}v${PX}h${-PX}z`);
  });

  it("elipse simétrica e sombra embaixo", () => {
    const cells = new Pix().oval(0, 0, 3, 3, "#808080").fill;
    expect(cells.has("-3,0") && cells.has("2,0")).toBe(true);
    expect(cells.get("0,2")).toBe(shade("#808080", 0.78));
  });

  it("shade clareia e escurece sem sair de #rrggbb", () => {
    expect(shade("#808080", 0.5)).toBe("#404040");
    expect(shade("#000000", 2)).toBe("#ffffff");
  });
});
