// Cenário da sala isométrica (ADR 0016), em pixel art desenhada por código: duas paredes no fundo, piso de
// ladrilhos quadriculados vistos na diagonal e, no canto de trás, embaixo do telão, o palco do DJ.
// Por cima do piso ficam as camadas vivas: tapetes, cursor do ladrilho, marcas de destino, a multidão
// (bichos e móveis, ordenados pela profundidade) e os balões. Arte original do vhub.
// Coordenadas: as da cena (viewBox do index.html); ladrilho <-> cena em shared/iso.ts.
import { BOOTH, GRID, hasWalls, inBooth, inShape, ORIGIN, TILE_H, TILE_W, tileLift, toScreen, type RoomShape } from "../shared/iso.ts";
import type { FurniKind } from "../shared/furniture.ts";
import { drawWallpaper, FLOORS, wallPlane } from "./decor-art.ts";
import { NS } from "./ui.ts";
import "./scene.css";

type Attrs = Record<string, string | number>;
export function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

/** Área que a cena mostra (ver viewBox no index.html): a parede do telão em cima, o piso embaixo. */
export const SCENE_TOP = -380;
const SCENE_W = 960;
const SCENE_H = 440;
/** Altura das paredes do fundo, em pixels da cena. */
const WALL_H = 300;
/** Altura do palco do DJ. */
const STAGE_H = 14;

/** Canto da grade (linhas entre ladrilhos: 0..cols, 0..rows) na cena. */
export function corner(gx: number, gy: number): [number, number] {
  return [ORIGIN.x + ((gx - gy) * TILE_W) / 2, ORIGIN.y + ((gx + gy) * TILE_H) / 2];
}
export const pts = (list: [number, number][]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** Losango do ladrilho (x, y), levantado `lift` pixels. */
export function tilePoints(x: number, y: number, lift = 0, inset = 0): string {
  const c = (gx: number, gy: number): [number, number] => {
    const [sx, sy] = corner(gx, gy);
    return [sx, sy - lift];
  };
  return pts([c(x + inset, y + inset), c(x + 1 - inset, y + inset), c(x + 1 - inset, y + 1 - inset), c(x + inset, y + 1 - inset)]);
}

/** Pés de quem toca: em cima do palco, atrás da mesa. */
const djCenter = toScreen(BOOTH.x + 0.85, BOOTH.y + 0.85);
export const DJ_SPOT = { x: djCenter.x, y: djCenter.y - STAGE_H, scale: 1.15 };

function gradient(defs: Element, id: string, stops: [number, string, number?][], attrs: Attrs = {}, kind: "linearGradient" | "radialGradient" = "linearGradient"): void {
  const g = el(kind, { id, ...attrs }, defs);
  for (const [offset, color, opacity] of stops) el("stop", { offset, "stop-color": color, "stop-opacity": opacity ?? 1 }, g);
}

function defs(svg: SVGSVGElement): void {
  const d = el("defs", {}, svg);
  gradient(d, "g-vignette", [[0.55, "#000", 0], [1, "#000", 0.5]], { cx: "50%", cy: "62%", r: "75%" }, "radialGradient");
  gradient(d, "g-void", [[0, "#0d0b24"], [1, "#05040f"]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-spot", [[0, "#ff4fd8", 0.35], [1, "#ff4fd8", 0]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  gradient(d, "g-spot-cyan", [[0, "#3cf2ff", 0.3], [1, "#3cf2ff", 0]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  gradient(d, "g-glow-warm", [[0, "#ffb347", 0.45], [1, "#ffb347", 0]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  const glow = el("filter", { id: "f-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, d);
  el("feGaussianBlur", { in: "SourceGraphic", stdDeviation: 2.5, result: "b" }, glow);
  const merge = el("feMerge", {}, glow);
  el("feMergeNode", { in: "b" }, merge);
  el("feMergeNode", { in: "SourceGraphic" }, merge);
}

/** Fundo fora da sala: noite com pontinhos de luz (pixels quadrados). */
function backdrop(svg: SVGSVGElement): void {
  const g = el("g", { id: "backdrop", "aria-hidden": "true" }, svg);
  el("rect", { x: -1520, y: SCENE_TOP, width: SCENE_W + 3040, height: SCENE_H - SCENE_TOP, fill: "url(#g-void)" }, g);
  const stars = el("g", { fill: "#6b5cff", "shape-rendering": "crispEdges" }, g);
  // Posições fixas (pseudoaleatórias), para a cena ser igual em todo carregamento.
  for (let i = 0; i < 70; i++) {
    const x = ((i * 397) % 1900) - 470;
    const y = SCENE_TOP + ((i * 211) % 800);
    el("rect", { x, y, width: i % 7 === 0 ? 4 : 2, height: i % 7 === 0 ? 4 : 2, opacity: 0.25 + (i % 5) * 0.12, class: i % 9 === 0 ? "twinkle" : "" }, stars);
  }
}

/** Paredes do fundo: painéis verticais em pixel art (ou o papel de parede da sala), faixa neon no rodapé e no alto. */
function walls(g: SVGGElement, wallpaper?: FurniKind, shape?: RoomShape): void {
  g.replaceChildren();
  if (!hasWalls(shape)) {
    terrace(g);
    return;
  }
  const [tx, ty] = corner(0, 0);
  const [lx, ly] = corner(0, GRID.rows);
  const [rx, ry] = corner(GRID.cols, 0);
  // Parede esquerda (ao longo de y) e direita (ao longo de x), com espessura no topo.
  el("polygon", { points: pts([[lx, ly], [tx, ty], [tx, ty - WALL_H], [lx, ly - WALL_H]]), fill: "#2a2368" }, g);
  el("polygon", { points: pts([[tx, ty], [rx, ry], [rx, ry - WALL_H], [tx, ty - WALL_H]]), fill: "#352c80" }, g);
  // Papel de parede (ADR 0025) no lugar dos painéis, nas duas paredes.
  const papered = wallpaper !== undefined
    && drawWallpaper(wallPlane(g, 1, 0, GRID.rows), wallpaper, GRID.rows, WALL_H, 1)
    && drawWallpaper(wallPlane(g, 0, 0, GRID.cols), wallpaper, GRID.cols, WALL_H, 0);
  // Painéis: uma faixa mais escura a cada ladrilho, para dar ritmo de pixel art.
  for (let i = 0; i < GRID.rows && !papered; i++) {
    const [ax, ay] = corner(0, i + 0.08);
    const [bx, by] = corner(0, i + 0.92);
    el("polygon", { points: pts([[ax, ay - 18], [bx, by - 18], [bx, by - WALL_H + 30], [ax, ay - WALL_H + 30]]), fill: i % 2 ? "#251f5c" : "#2e2770" }, g);
  }
  for (let i = 0; i < GRID.cols && !papered; i++) {
    const [ax, ay] = corner(i + 0.08, 0);
    const [bx, by] = corner(i + 0.92, 0);
    el("polygon", { points: pts([[ax, ay - 18], [bx, by - 18], [bx, by - WALL_H + 30], [ax, ay - WALL_H + 30]]), fill: i % 2 ? "#30287a" : "#3a318c" }, g);
  }
  // Rodapé neon e friso no alto (rosa à esquerda, ciano à direita).
  const band = (a: [number, number], b: [number, number], lift: number, h: number, fill: string, cls = "") =>
    el("polygon", { points: pts([[a[0], a[1] - lift], [b[0], b[1] - lift], [b[0], b[1] - lift - h], [a[0], a[1] - lift - h]]), fill, class: cls }, g);
  band([lx, ly], [tx, ty], 0, 8, "#ff4fd8", "neon-trim");
  band([tx, ty], [rx, ry], 0, 8, "#3cf2ff", "neon-trim alt");
  band([lx, ly], [tx, ty], WALL_H - 22, 6, "#ff4fd8", "neon-trim");
  band([tx, ty], [rx, ry], WALL_H - 22, 6, "#3cf2ff", "neon-trim alt");
  // Espessura da parede no alto e na quina de trás.
  el("polygon", { points: pts([[lx - 10, ly - WALL_H + 5], [tx, ty - WALL_H - 5], [tx, ty - WALL_H], [lx, ly - WALL_H]]), fill: "#4a3fb0" }, g);
  el("polygon", { points: pts([[tx, ty - WALL_H - 5], [rx + 10, ry - WALL_H + 5], [rx, ry - WALL_H], [tx, ty - WALL_H]]), fill: "#5a4fc4" }, g);
  el("rect", { x: lx - 10, y: ly - WALL_H + 5, width: 10, height: WALL_H - 5, fill: "#1b1648" }, g);
  el("rect", { x: rx, y: ry - WALL_H + 5, width: 10, height: WALL_H - 5, fill: "#241d5e" }, g);
}

/**
 * Terraço (ADR 0026): no lugar das paredes, a cidade à noite ao fundo e um parapeito baixo com corrimão neon.
 * Prédios em posições fixas, iguais em todo carregamento.
 */
function terrace(g: SVGGElement): void {
  const [tx, ty] = corner(0, 0);
  const [lx, ly] = corner(0, GRID.rows);
  const [rx, ry] = corner(GRID.cols, 0);
  const city = el("g", { class: "skyline" }, g);
  for (let i = 0; i < 22; i++) {
    const w = 34 + ((i * 37) % 40);
    const h = 70 + ((i * 89) % 190);
    const x = lx - 60 + i * ((rx - lx + 120) / 22);
    const base = ty + 40;
    el("rect", { x, y: base - h, width: w, height: h, fill: i % 2 ? "#1a1648" : "#211c58" }, city);
    for (let wy = base - h + 8; wy < base - 10; wy += 12) {
      for (let wx = x + 5; wx < x + w - 6; wx += 9) {
        if ((wx * 7 + wy * 3 + i) % 5 === 0) el("rect", { x: wx, y: wy, width: 4, height: 5, fill: (i + wy) % 3 ? "#ffd36b" : "#3cf2ff", opacity: 0.8 }, city);
      }
    }
  }
  // Lua.
  el("rect", { x: rx - 120, y: ty - 260, width: 30, height: 30, fill: "#fff3c4" }, g);
  // Parapeito: mureta baixa nas duas bordas de trás, com postes e corrimão neon.
  const RAIL = 34;
  el("polygon", { points: pts([[lx, ly], [tx, ty], [tx, ty - RAIL], [lx, ly - RAIL]]), fill: "#2a2368" }, g);
  el("polygon", { points: pts([[tx, ty], [rx, ry], [rx, ry - RAIL], [tx, ty - RAIL]]), fill: "#352c80" }, g);
  for (let i = 0; i <= GRID.rows; i += 2) {
    const [px, py] = corner(0, i);
    el("rect", { x: px - 2, y: py - RAIL - 18, width: 4, height: 18, fill: "#8f87d8" }, g);
  }
  for (let i = 0; i <= GRID.cols; i += 2) {
    const [px, py] = corner(i, 0);
    el("rect", { x: px - 2, y: py - RAIL - 18, width: 4, height: 18, fill: "#8f87d8" }, g);
  }
  el("polyline", { points: pts([[lx, ly - RAIL - 18], [tx, ty - RAIL - 18], [rx, ry - RAIL - 18]]), fill: "none", stroke: "#ff4fd8", "stroke-width": 4, class: "neon-trim" }, g);
}

/** Espessura do piso na borda (a sala "flutua" na noite). */
const FLOOR_EDGE = 12;

/**
 * Piso: ladrilhos em xadrez (ou o piso da sala), com luzes por cima que acendem com a música. Segue o
 * formato da sala (ADR 0026): só os ladrilhos que existem, com a espessura nas bordas da frente, e o palco
 * elevado levantado, com a lateral à mostra. Desenhado de trás para a frente, para os degraus ficarem certos.
 */
function floor(g: SVGGElement, flooring?: FurniKind, shape?: RoomShape): void {
  g.replaceChildren();
  const style = flooring ? FLOORS[flooring] : shape === "terraco" ? FLOORS["piso-madeira"] : undefined;
  // Cada ladrilho tem uma luz por cima (classe dance-tile). Quanto mais gente curte a faixa, mais anéis
  // da pista acendem a partir do centro (web/dance-floor.ts e scene.css); o anel 0-1 é a pista escura.
  const lights = el("g", { id: "dance-lights", "pointer-events": "none" });
  const edges: string[] = [];
  const at = (gx: number, gy: number, up: number): [number, number] => {
    const [sx, sy] = corner(gx, gy);
    return [sx, sy - up];
  };
  for (let sum = 0; sum <= GRID.cols + GRID.rows - 2; sum++) {
    for (let x = 0; x <= sum; x++) {
      const y = sum - x;
      if (!inShape(shape, x, y)) continue;
      const lift = tileLift(shape, x, y);
      // Laterais da frente: onde o vizinho não existe (borda da sala) ou é mais baixo (degrau do palco).
      const front = inShape(shape, x, y + 1) ? tileLift(shape, x, y + 1) : -FLOOR_EDGE;
      const side = inShape(shape, x + 1, y) ? tileLift(shape, x + 1, y) : -FLOOR_EDGE;
      if (front < lift) {
        el("polygon", { points: pts([at(x, y + 1, lift), at(x + 1, y + 1, lift), at(x + 1, y + 1, front), at(x, y + 1, front)]), fill: lift ? "#2b2366" : "#1c1740" }, g);
        edges.push(pts([at(x, y + 1, lift), at(x + 1, y + 1, lift)]));
      }
      if (side < lift) {
        el("polygon", { points: pts([at(x + 1, y, lift), at(x + 1, y + 1, lift), at(x + 1, y + 1, side), at(x + 1, y, side)]), fill: lift ? "#211b52" : "#141032" }, g);
        edges.push(pts([at(x + 1, y, lift), at(x + 1, y + 1, lift)]));
      }
      const ring = danceRing(x, y);
      const dance = ring <= 1 && !lift;
      const odd = (x + y) % 2 === 1;
      const fill = style ? style.fill(x, y) : lift ? (odd ? "#352a78" : "#2d2468") : dance ? (odd ? "#3b2a7a" : "#2c2063") : odd ? "#4b3f8f" : "#43387f";
      el("polygon", { points: tilePoints(x, y, lift), fill, stroke: style?.stroke ?? "#2a2160", "stroke-width": 1 }, g);
      style?.detail?.(g, x, y, (inset) => tilePoints(x, y, lift, inset));
      if (inBooth(x, y)) continue;
      el("polygon", {
        points: tilePoints(x, y, lift, 0.12),
        fill: DANCE_COLORS[(x * 3 + y) % 4]!,
        class: `dance-tile${odd ? " odd" : ""}`,
        "data-ring": ring,
        "data-x": x,
        "data-y": y,
      }, lights);
    }
  }
  g.append(lights);
  // Brilho de pixel na borda da frente (e no degrau do palco).
  for (const e of edges) el("polyline", { points: e, fill: "none", stroke: shape === "palco" ? "#3cf2ff" : "#7d6fe0", "stroke-width": 2, "stroke-opacity": 0.9 }, g);
}

/** Holofotes que passeiam pelo piso. */
function spotlights(svg: SVGSVGElement): void {
  const spots = el("g", { id: "spots", "pointer-events": "none" }, svg);
  const a = toScreen(3.5, 8.5);
  const b = toScreen(8.5, 3.5);
  el("ellipse", { cx: a.x, cy: a.y, rx: 150, ry: 75, fill: "url(#g-spot)", class: "pool" }, spots);
  el("ellipse", { cx: b.x, cy: b.y, rx: 150, ry: 75, fill: "url(#g-spot-cyan)", class: "pool alt" }, spots);
}

const DANCE_COLORS = ["#ff4fd8", "#3cf2ff", "#4ef0a0", "#ffd36b"] as const;
/** Centro da pista de dança, em ladrilhos (meio da grade). */
export const DANCE_CENTER = { x: GRID.cols / 2, y: GRID.rows / 2 } as const;

/** Anel do ladrilho a partir do centro da pista: 0 e 1 são a pista 4 × 4 do meio; cresce para as bordas. */
export function danceRing(x: number, y: number): number {
  return Math.max(Math.abs(x + 0.5 - DANCE_CENTER.x), Math.abs(y + 0.5 - DANCE_CENTER.y)) - 0.5;
}

/**
 * Globo espelhado pendurado em cima da pista, com feixes de luz que giram pelo chão quando a música toca.
 * Fica atrás da multidão (quem passa embaixo aparece na frente) e não pega clique.
 */
function discoBall(svg: SVGSVGElement): SVGGElement {
  const floorAt = toScreen(DANCE_CENTER.x - 0.5, DANCE_CENTER.y - 0.5);
  // Feixes no chão: um disco achatado (escala 1 : 0,5, como o piso) que gira com pontinhos de luz.
  const beams = el("g", { id: "beams", "pointer-events": "none", "aria-hidden": "true", transform: `translate(${floorAt.x} ${floorAt.y}) scale(1 0.5)` }, svg);
  const spin = el("g", { class: "beam-spin" }, beams);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = 70 + ((i * 53) % 150);
    el("circle", { cx: Math.cos(a) * r, cy: Math.sin(a) * r, r: 6 + (i % 3) * 2, fill: DANCE_COLORS[i % 4]!, class: "beam" }, spin);
  }
  // O globo fica pendurado em cima da pista, à direita do palco (no meio, cairia na frente do DJ), e é
  // desenhado por cima da multidão, porque está no alto.
  const g = el("g", { id: "disco-ball", class: "disco-ball", "pointer-events": "none", "aria-hidden": "true", "shape-rendering": "crispEdges" });
  const hang = toScreen(DANCE_CENTER.x + 2, DANCE_CENTER.y - 2);
  const cx = hang.x;
  const cy = hang.y - 150;
  el("rect", { x: cx - 1, y: SCENE_TOP, width: 2, height: cy - 16 - SCENE_TOP, fill: "#8f87d8", opacity: 0.6 }, g);
  el("circle", { cx, cy, r: 17, fill: "#2b2a5e" }, g);
  // Facetas em xadrez que "giram": duas camadas trocam de lugar no ritmo (scene.css).
  const clip = el("clipPath", { id: "disco-clip" }, g);
  el("circle", { cx, cy, r: 16 }, clip);
  const facets = el("g", { "clip-path": "url(#disco-clip)" }, g);
  for (const [layer, shift] of [["facets-a", 0], ["facets-b", 4]] as const) {
    const lg = el("g", { class: layer }, facets);
    for (let i = -5; i <= 4; i++) {
      for (let j = -4; j <= 3; j++) {
        if ((i + j) % 2) continue;
        el("rect", { x: cx + i * 4 + shift, y: cy + j * 4, width: 4, height: 4, fill: (i * 7 + j * 3) % 5 === 0 ? "#ffffff" : "#b9f3ff", opacity: 0.85 }, lg);
      }
    }
  }
  el("circle", { cx: cx - 6, cy: cy - 6, r: 3, fill: "#ffffff", class: "disco-glint" }, g);
  return g;
}

/** Caixa isométrica sobre os ladrilhos [x0,x1]×[y0,y1], de `lift` até `lift + h` pixels. */
export function isoBox(
  parent: Element,
  x0: number, y0: number, x1: number, y1: number,
  h: number,
  colors: { top: string; left: string; right: string; edge?: string },
  lift = 0,
  attrs: Attrs = {},
): SVGGElement {
  const g = el("g", attrs, parent);
  const c = (gx: number, gy: number, up: number): [number, number] => {
    const [sx, sy] = corner(gx, gy);
    return [sx, sy - up];
  };
  const edge = colors.edge ?? "#120e2a";
  el("polygon", { points: pts([c(x0, y1, lift), c(x1, y1, lift), c(x1, y1, lift + h), c(x0, y1, lift + h)]), fill: colors.left, stroke: edge, "stroke-width": 1 }, g);
  el("polygon", { points: pts([c(x1, y0, lift), c(x1, y1, lift), c(x1, y1, lift + h), c(x1, y0, lift + h)]), fill: colors.right, stroke: edge, "stroke-width": 1 }, g);
  el("polygon", { points: pts([c(x0, y0, lift + h), c(x1, y0, lift + h), c(x1, y1, lift + h), c(x0, y1, lift + h)]), fill: colors.top, stroke: edge, "stroke-width": 1 }, g);
  return g;
}

/** Palco do DJ no canto de trás: degrau, quem toca e, na frente, a mesa com os toca-discos. */
function booth(svg: SVGSVGElement): void {
  const g = el("g", { id: "booth", "shape-rendering": "crispEdges" }, svg);
  const { x, y, w, h } = BOOTH;
  isoBox(g, x, y, x + w, y + h, STAGE_H, { top: "#1d1846", left: "#2b2366", right: "#211b52" });
  // Ladrilhos do palco com luz própria.
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) el("polygon", { points: tilePoints(x + i, y + j, STAGE_H, 0.1), fill: (i + j) % 2 ? "#2a2160" : "#241c55", stroke: "#3cf2ff", "stroke-opacity": 0.25, "stroke-width": 1 }, g);
  el("g", { id: "dj-slot" }, g);
  // Mesa: caixa na frente do palco, com dois toca-discos em cima e painel neon na frente.
  const desk = el("g", { class: "dj-desk", "aria-hidden": "true" }, g);
  const dx0 = x + 1.35, dy0 = y + 1.35, dx1 = x + w - 0.15, dy1 = y + h - 0.15;
  isoBox(desk, dx0, dy0, dx1, dy1, 26, { top: "#3a3d8a", left: "#1a1640", right: "#141032" }, STAGE_H);
  for (const [tx, ty] of [[dx0 + 0.35, dy0 + 0.85], [dx0 + 0.85, dy0 + 0.35]] as const) {
    const [cx, cy] = corner(tx, ty);
    el("ellipse", { cx, cy: cy - STAGE_H - 26, rx: 13, ry: 6.5, fill: "#0b0920", stroke: "#3cf2ff", "stroke-width": 1.5 }, desk);
    el("ellipse", { cx, cy: cy - STAGE_H - 26, rx: 3, ry: 1.5, fill: "#ff4fd8", class: "vinyl" }, desk);
  }
  // Letreiro com o nome de quem toca, na frente do palco.
  const [px, py] = corner(x + w, y + h);
  const plate = el("g", { class: "dj-plate" }, g);
  el("rect", { x: px - 80, y: py + 6, width: 160, height: 18, rx: 4, fill: "#0b0920", opacity: 0.9, stroke: "#3cf2ff", "stroke-width": 1.5, filter: "url(#f-glow)" }, plate);
  const label = el("text", { id: "dj-name", x: px, y: py + 19, "text-anchor": "middle", class: "dj-label" }, plate);
  label.textContent = "";
}

/** Papel de parede e piso da sala (ADR 0025): redesenha as paredes e o piso só quando mudam. */
export function setDecor(svg: SVGSVGElement, decor: { wallpaper?: FurniKind; flooring?: FurniKind; shape?: RoomShape }): void {
  const key = `${decor.wallpaper ?? ""}|${decor.flooring ?? ""}|${decor.shape ?? ""}`;
  if (svg.dataset.decor === key) return;
  svg.dataset.decor = key;
  const w = svg.querySelector<SVGGElement>("#walls");
  const f = svg.querySelector<SVGGElement>("#floor");
  if (w) walls(w, decor.wallpaper, decor.shape);
  if (f) floor(f, decor.flooring, decor.shape);
}

/** Monta o cenário na ordem: fundo, paredes, piso, palco; a multidão e os balões ficam por cima. */
export function buildScene(svg: SVGSVGElement): void {
  svg.replaceChildren();
  delete svg.dataset.decor;
  svg.setAttribute("shape-rendering", "geometricPrecision");
  defs(svg);
  backdrop(svg);
  walls(el("g", { id: "walls", "shape-rendering": "crispEdges", "aria-hidden": "true" }, svg));
  el("g", { id: "wall-items" }, svg);
  floor(el("g", { id: "floor", "shape-rendering": "crispEdges", "aria-hidden": "true" }, svg));
  spotlights(svg);
  el("g", { id: "rugs" }, svg);
  el("polygon", { id: "tile-cursor", points: tilePoints(0, 0), class: "tile-cursor", visibility: "hidden", "pointer-events": "none" }, svg);
  booth(svg);
  const ball = discoBall(svg);
  el("g", { id: "marks", "pointer-events": "none" }, svg);
  el("g", { id: "crowd" }, svg);
  el("g", { id: "ghost", "pointer-events": "none" }, svg);
  svg.append(ball);
  el("rect", { x: -1520, y: SCENE_TOP, width: SCENE_W + 3040, height: SCENE_H - SCENE_TOP, fill: "url(#g-vignette)", "pointer-events": "none" }, svg);
  el("g", { id: "bubbles", "pointer-events": "none", "aria-hidden": "true" }, svg);
}
