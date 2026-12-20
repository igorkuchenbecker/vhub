// Arte dos móveis (ADR 0016): pixel art isométrica desenhada por código, original do vhub.
// Cada móvel é desenhado em coordenadas da cena, sobre os ladrilhos que ocupa (shared/furniture.ts).
import { FURNI_BY_KIND, placeOf, size, type FurniKind, type PlacedFurni, type Rot } from "../shared/furniture.ts";
import { drawWallItem, drawWallpaper, FLOORS, WALL_ITEM_BOX, WALL_TILE, wallPlane } from "./decor-art.ts";
import { corner, el, isoBox, pts, tilePoints } from "./scene-art.ts";
import { NS } from "./ui.ts";

type Spot = Pick<PlacedFurni, "kind" | "x" | "y" | "rot">;

const INK = "#120e2a";

/** Ponto da cena em cima do canto (gx, gy) da grade, levantado `up` pixels. */
function at(gx: number, gy: number, up = 0): [number, number] {
  const [x, y] = corner(gx, gy);
  return [x, y - up];
}

function pufe(g: SVGGElement, x: number, y: number): void {
  isoBox(g, x + 0.18, y + 0.18, x + 0.82, y + 0.82, 14, { top: "#ff7ad9", left: "#d63fb0", right: "#a82c8a" });
  const [cx, cy] = at(x + 0.5, y + 0.5, 14);
  el("ellipse", { cx, cy, rx: 4, ry: 2, fill: "#a82c8a" }, g);
}

function sofa(g: SVGGElement, x: number, y: number, rot: Rot): void {
  const { w, d } = size("sofa", rot);
  const c = { top: "#9d6bff", left: "#7446d6", right: "#5a33ad" };
  const back = { top: "#b38bff", left: "#7d52e0", right: "#6038b8" };
  if (rot === 0) {
    // Encosto no fundo (lado de y menor), braços nas pontas; olha para baixo-esquerda.
    isoBox(g, x + 0.06, y + 0.06, x + w - 0.06, y + 0.32, 34, back);
    isoBox(g, x + 0.06, y + 0.32, x + w - 0.06, y + d - 0.08, 13, c);
    isoBox(g, x + 0.06, y + 0.32, x + 0.24, y + d - 0.08, 22, back);
    isoBox(g, x + w - 0.24, y + 0.32, x + w - 0.06, y + d - 0.08, 22, back);
  } else {
    isoBox(g, x + 0.06, y + 0.06, x + 0.32, y + d - 0.06, 34, back);
    isoBox(g, x + 0.32, y + 0.06, x + w - 0.08, y + d - 0.06, 13, c);
    isoBox(g, x + 0.32, y + 0.06, x + w - 0.08, y + 0.24, 22, back);
    isoBox(g, x + 0.32, y + d - 0.24, x + w - 0.08, y + d - 0.06, 22, back);
  }
  // Fio neon na beira da frente.
  const line = rot === 0
    ? [at(x + 0.06, y + d - 0.08, 2), at(x + w - 0.06, y + d - 0.08, 2)]
    : [at(x + w - 0.08, y + 0.06, 2), at(x + w - 0.08, y + d - 0.06, 2)];
  el("polyline", { points: pts(line), fill: "none", stroke: "#3cf2ff", "stroke-width": 2, class: "neon-line" }, g);
}

function mesinha(g: SVGGElement, x: number, y: number): void {
  const leg = { top: "#6b4a2e", left: "#5a3c24", right: "#46301c" };
  for (const [lx, ly] of [[0.24, 0.24], [0.7, 0.24], [0.24, 0.7], [0.7, 0.7]] as const) isoBox(g, x + lx, y + ly, x + lx + 0.06, y + ly + 0.06, 20, leg);
  isoBox(g, x + 0.16, y + 0.16, x + 0.84, y + 0.84, 5, { top: "#c98a52", left: "#9c6538", right: "#7d4f2b" }, 20);
  // Copo com canudinho em cima.
  const [cx, cy] = at(x + 0.5, y + 0.5, 25);
  el("rect", { x: cx - 3, y: cy - 9, width: 6, height: 9, fill: "#3cf2ff", opacity: 0.85, stroke: INK, "stroke-width": 1 }, g);
  el("rect", { x: cx + 1, y: cy - 14, width: 1.5, height: 6, fill: "#ff4fd8" }, g);
}

function planta(g: SVGGElement, x: number, y: number): void {
  isoBox(g, x + 0.28, y + 0.28, x + 0.72, y + 0.72, 16, { top: "#3a2416", left: "#d0704a", right: "#a8553a" });
  const [cx, cy] = at(x + 0.5, y + 0.5, 16);
  const leaves = el("g", { class: "leaves" }, g);
  // Folhas em "pixels" grandes, de três verdes.
  const blocks: [number, number, number, string][] = [
    [-10, -16, 8, "#2fb36b"], [2, -18, 8, "#3fd67f"], [-4, -28, 8, "#4ef0a0"], [-14, -26, 6, "#2fb36b"],
    [8, -28, 6, "#2fb36b"], [-6, -38, 6, "#3fd67f"], [2, -40, 6, "#4ef0a0"], [-2, -10, 6, "#258f56"],
  ];
  for (const [dx, dy, s, fill] of blocks) el("rect", { x: cx + dx, y: cy + dy, width: s, height: s, fill, stroke: INK, "stroke-width": 1 }, leaves);
}

function lava(g: SVGGElement, x: number, y: number): void {
  const [cx, cy] = at(x + 0.5, y + 0.5);
  el("ellipse", { cx, cy, rx: 30, ry: 15, fill: "url(#g-glow-warm)", class: "lamp-glow" }, g);
  isoBox(g, x + 0.34, y + 0.34, x + 0.66, y + 0.66, 8, { top: "#c0c4ff", left: "#6b6fa8", right: "#4d5085" });
  const top = cy - 8;
  el("rect", { x: cx - 6, y: top - 30, width: 12, height: 30, rx: 5, fill: "#ff9f43", opacity: 0.9, stroke: INK, "stroke-width": 1.5 }, g);
  el("rect", { x: cx - 3, y: top - 24, width: 6, height: 6, rx: 3, fill: "#ff4fd8", class: "blob" }, g);
  el("rect", { x: cx - 2, y: top - 12, width: 5, height: 5, rx: 2.5, fill: "#ff4fd8", class: "blob alt" }, g);
  el("rect", { x: cx - 5, y: top - 34, width: 10, height: 5, fill: "#c0c4ff", stroke: INK, "stroke-width": 1 }, g);
}

function caixa(g: SVGGElement, x: number, y: number): void {
  isoBox(g, x + 0.14, y + 0.14, x + 0.86, y + 0.86, 46, { top: "#3a3d55", left: "#23253a", right: "#1a1b2c" });
  // Dois alto-falantes na face da frente-esquerda; pulsam com a música (classe cone, room.css).
  for (const [up, r] of [[32, 7], [14, 10]] as const) {
    const [cx, cy] = at(x + 0.5, y + 0.86, up);
    el("ellipse", { cx, cy, rx: r, ry: r * 0.9, fill: "#0b0920", stroke: "#3cf2ff", "stroke-width": 1.5, class: "cone" }, g);
    el("ellipse", { cx, cy, rx: r * 0.35, ry: r * 0.3, fill: "#4ef0a0", class: "cone" }, g);
  }
  // Fileira de luzinhas na face da direita: piscam na batida e todas juntas num "Curti!" (scene.css).
  for (let i = 0; i < 4; i++) {
    const [lx, ly] = at(x + 0.86, y + 0.28 + i * 0.15, 38);
    el("rect", { x: lx - 2, y: ly - 2, width: 3, height: 3, fill: ["#ff4fd8", "#3cf2ff", "#4ef0a0", "#ffd36b"][i]!, class: `led${i % 2 ? " alt" : ""}` }, g);
  }
}

function tapete(g: SVGGElement, x: number, y: number, rot: Rot): void {
  const { w, d } = size("tapete", rot);
  const ring = (inset: number, fill: string) =>
    el("polygon", { points: pts([at(x + inset, y + inset, 1), at(x + w - inset, y + inset, 1), at(x + w - inset, y + d - inset, 1), at(x + inset, y + d - inset, 1)]), fill, stroke: inset === 0.1 ? INK : "none", "stroke-width": 1 }, g);
  ring(0.1, "#ff4fd8");
  ring(0.25, "#7a2fb0");
  ring(0.45, "#ffd36b");
  ring(0.6, "#7a2fb0");
  ring(0.8, "#3cf2ff");
}

function globo(g: SVGGElement, x: number, y: number): void {
  isoBox(g, x + 0.32, y + 0.32, x + 0.68, y + 0.68, 6, { top: "#5a5d7a", left: "#3a3d55", right: "#2a2c40" });
  const [cx, cy] = at(x + 0.5, y + 0.5, 6);
  el("rect", { x: cx - 1.5, y: cy - 52, width: 3, height: 52, fill: "#8a8ea8", stroke: INK, "stroke-width": 0.5 }, g);
  const ball = el("g", { class: "disco" }, g);
  const by = cy - 66;
  el("circle", { cx, cy: by, r: 14, fill: "#c9cde8", stroke: INK, "stroke-width": 1.5 }, ball);
  // Espelhinhos em grade de pixels.
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      if (i * i + j * j > 5) continue;
      el("rect", { x: cx + i * 5 - 2, y: by + j * 5 - 2, width: 4, height: 4, fill: (i + j) % 2 ? "#ffffff" : "#8fe9ff", class: (i * 3 + j) % 4 === 0 ? "sparkle" : "" }, ball);
    }
  }
}

/** Móveis de chão. Itens de parede, papéis e pisos ficam em web/decor-art.ts (ADR 0025). */
const DRAW: Partial<Record<FurniKind, (g: SVGGElement, x: number, y: number, rot: Rot) => void>> = {
  pufe, sofa, mesinha, planta, lava, caixa, tapete, globo,
};

/** Desenha o móvel na cena. `ghost`: prévia ao colocar (verde se cabe, vermelho se não). */
export function drawFurni(f: Spot, opts: { ghost?: "ok" | "bad" } = {}): SVGGElement {
  const g = document.createElementNS(NS, "g") as SVGGElement;
  g.setAttribute("class", `furni furni-${f.kind}${opts.ghost ? ` ghost ghost-${opts.ghost}` : ""}`);
  g.setAttribute("shape-rendering", "crispEdges");
  if (placeOf(f.kind) === "wall") {
    // Pendurado na parede: desenhado no plano dela, a partir da posição do item.
    const w = FURNI_BY_KIND.get(f.kind)!.w;
    const plane = wallPlane(g, f.rot, f.rot === 0 ? f.x : f.y, w);
    drawWallItem(plane, f.kind, { width: w * WALL_TILE, ghost: Boolean(opts.ghost) });
    return g;
  }
  if (opts.ghost) {
    const { w, d } = size(f.kind, f.rot);
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) el("polygon", { points: tilePoints(f.x + i, f.y + j), class: "ghost-tile" }, g);
  }
  DRAW[f.kind]?.(g, f.x, f.y, f.rot);
  return g;
}

/** Altura de cada móvel acima do chão (pixels da cena), para a miniatura não sobrar espaço. */
const TALL: Partial<Record<FurniKind, number>> = { pufe: 16, sofa: 38, mesinha: 36, planta: 58, lava: 50, caixa: 50, tapete: 4, globo: 84 };

/** Miniatura do móvel (para a loja e o inventário), num SVG próprio. */
export function furniThumb(kind: FurniKind, px = 64): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg") as SVGSVGElement;
  svg.setAttribute("width", String(px));
  svg.setAttribute("height", String(px));
  svg.setAttribute("aria-hidden", "true");
  const place = placeOf(kind);
  if (place === "wall") {
    // De frente, como num catálogo.
    const w = FURNI_BY_KIND.get(kind)!.w * WALL_TILE;
    const h = WALL_ITEM_BOX.bottom - WALL_ITEM_BOX.top;
    const side = Math.max(w, h);
    svg.setAttribute("viewBox", `${w / 2 - side / 2} ${WALL_ITEM_BOX.top - (side - h) / 2} ${side} ${side}`);
    const g = document.createElementNS(NS, "g") as SVGGElement;
    g.setAttribute("shape-rendering", "crispEdges");
    drawWallItem(g, kind, { inScene: false });
    svg.append(g);
    return svg;
  }
  if (place === "wallpaper") {
    svg.setAttribute("viewBox", "0 -128 128 128");
    const g = document.createElementNS(NS, "g") as SVGGElement;
    g.setAttribute("shape-rendering", "crispEdges");
    drawWallpaper(g, kind, 2, 128, 0);
    svg.append(g);
    return svg;
  }
  if (place === "flooring") {
    // Pedaço de 3 × 3 ladrilhos.
    const style = FLOORS[kind];
    const [lx] = corner(0, 3);
    const [rx] = corner(3, 0);
    const [, ty] = corner(0, 0);
    const [, by] = corner(3, 3);
    svg.setAttribute("viewBox", `${lx} ${ty - (rx - lx - (by - ty)) / 2} ${rx - lx} ${rx - lx}`);
    const g = document.createElementNS(NS, "g") as SVGGElement;
    g.setAttribute("shape-rendering", "crispEdges");
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
      el("polygon", { points: tilePoints(x, y), fill: style?.fill(x, y) ?? "#43387f", stroke: style?.stroke ?? "#2a2160", "stroke-width": 1 }, g);
      style?.detail?.(g, x, y, (inset) => tilePoints(x, y, 0, inset));
    }
    svg.append(g);
    return svg;
  }
  const { w, d } = size(kind, 0);
  // Moldura em volta do móvel colocado no ladrilho (0, 0).
  const [lx] = corner(0, d);
  const [rx] = corner(w, 0);
  const [, by] = corner(w, d);
  const [, ty] = corner(0, 0);
  const top = ty - (TALL[kind] ?? 40);
  svg.setAttribute("viewBox", `${lx - 4} ${top} ${rx - lx + 8} ${by - top + 4}`);
  svg.append(drawFurni({ kind, x: 0, y: 0, rot: 0 }));
  return svg;
}
