// Cenário da sala: a ilustração "pista neon" (web/public/art/pista-neon.webp) é o fundo da sala
// inteira, atrás do telão. Por cima dela fica só o que precisa estar vivo: poças de luz, quem toca
// atrás da mesa, a frente da mesa (recorte da mesma imagem, para o DJ ficar atrás dela) e o letreiro.
// Coordenadas: a pista vai de y=0 a y=440 (DEFAULT_BOUNDS); acima de 0 fica a parede do telão.
import { DEFAULT_BOUNDS } from "../shared/space.ts";
import { NS } from "./ui.ts";

type Attrs = Record<string, string | number>;
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

const W = DEFAULT_BOUNDS.width;
const H = DEFAULT_BOUNDS.height;

/** Área que a cena mostra: a pista e, acima dela, a parede onde fica o telão (ver viewBox no index.html). */
export const SCENE_TOP = -380;

/**
 * Onde a ilustração fica na cena. As medidas da arte estão em "pixels de referência" de uma cópia com
 * 2000 px de largura (proporção 16:9). Escala e deslocamento põem o tampo da mesa do DJ em y≈40 e o
 * começo do piso quadriculado perto de FLOOR_TOP (shared/space.ts), onde a pista livre começa.
 */
const ART = { href: "/art/pista-neon.webp", refW: 2000, refH: 1125, scale: 0.63 };
const ART_X = W / 2 - (ART.refW / 2) * ART.scale;
const ART_Y = 40 - 490 * ART.scale;
const ART_W = ART.refW * ART.scale;
const ART_H = ART.refH * ART.scale;
/** Ponto da arte (pixels de referência) em coordenadas da cena. */
const at = (x: number, y: number): [number, number] => [ART_X + x * ART.scale, ART_Y + y * ART.scale];
const pts = (list: [number, number][]) => list.map(([x, y]) => at(x, y).map((v) => v.toFixed(1)).join(",")).join(" ");

/** Pés de quem toca: atrás da mesa, aparecem cabeça, fones e tronco. */
export const DJ_SPOT = { x: W / 2, y: 70, scale: 1.25 };

function gradient(defs: Element, id: string, stops: [number, string, number?][], attrs: Attrs = {}, kind: "linearGradient" | "radialGradient" = "linearGradient"): void {
  const g = el(kind, { id, ...attrs }, defs);
  for (const [offset, color, opacity] of stops) el("stop", { offset, "stop-color": color, "stop-opacity": opacity ?? 1 }, g);
}

function defs(svg: SVGSVGElement): void {
  const d = el("defs", {}, svg);
  gradient(d, "g-vignette", [[0.6, "#000", 0], [1, "#000", 0.45]], { cx: "50%", cy: "60%", r: "75%" }, "radialGradient");
  gradient(d, "g-pool", [[0, "#ff4fd8", 0.3], [1, "#ff4fd8", 0]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  gradient(d, "g-pool-cyan", [[0, "#3cf2ff", 0.26], [1, "#3cf2ff", 0]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  // Bordas da arte somem aos poucos no fundo da moldura: em telas largas ou altas não aparece um corte seco.
  gradient(d, "g-fade-y", [[0, "#fff", 0], [0.1, "#fff", 1]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-fade-x", [[0, "#fff", 0], [0.06, "#fff", 1], [0.94, "#fff", 1], [1, "#fff", 0]], { x1: 0, y1: 0, x2: 1, y2: 0 });
  const fy = el("mask", { id: "m-art-y", maskContentUnits: "objectBoundingBox" }, d);
  el("rect", { width: 1, height: 1, fill: "url(#g-fade-y)" }, fy);
  const fx = el("mask", { id: "m-art-x", maskContentUnits: "objectBoundingBox" }, d);
  el("rect", { width: 1, height: 1, fill: "url(#g-fade-x)" }, fx);
  // Frente da mesa do DJ (tampo com os toca-discos e painel): desenhada de novo por cima de quem toca.
  const desk = el("clipPath", { id: "c-desk" }, d);
  el("polygon", { points: pts([[778, 506], [1224, 506], [1224, 512], [1218, 620], [784, 620], [778, 512]]) }, desk);
  const glow = el("filter", { id: "f-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, d);
  el("feGaussianBlur", { in: "SourceGraphic", stdDeviation: 3, result: "b" }, glow);
  const merge = el("feMerge", {}, glow);
  el("feMergeNode", { in: "b" }, merge);
  el("feMergeNode", { in: "SourceGraphic" }, merge);
}

function artImage(parent: Element, attrs: Attrs = {}): SVGImageElement {
  return el("image", { href: ART.href, x: ART_X, y: ART_Y, width: ART_W, height: ART_H, preserveAspectRatio: "none", ...attrs }, parent);
}

function backdrop(svg: SVGSVGElement): void {
  const g = el("g", { id: "backdrop", mask: "url(#m-art-y)" }, svg);
  artImage(g, { id: "art", mask: "url(#m-art-x)", "aria-hidden": "true" });
  // Poças de luz que respiram no piso: o único movimento do cenário (a arte é estática).
  const floor = el("g", { id: "floor", "pointer-events": "none" }, svg);
  el("ellipse", { cx: 250, cy: 320, rx: 230, ry: 80, fill: "url(#g-pool)", class: "pool" }, floor);
  el("ellipse", { cx: 720, cy: 280, rx: 230, ry: 80, fill: "url(#g-pool-cyan)", class: "pool alt" }, floor);
}

function booth(svg: SVGSVGElement): void {
  const g = el("g", { id: "booth" }, svg);
  el("g", { id: "dj-slot" }, g);
  artImage(g, { class: "desk-front", "clip-path": "url(#c-desk)", "aria-hidden": "true" });
  // Letreiro com o nome de quem toca, no painel da frente da mesa.
  const [lx, ly] = at(1000, 582);
  const plate = el("g", { class: "dj-plate" }, g);
  el("rect", { x: lx - 92, y: ly - 10, width: 184, height: 18, rx: 4, fill: "#0b0920", opacity: 0.88, stroke: "#3cf2ff", "stroke-width": 1.5, filter: "url(#f-glow)" }, plate);
  const label = el("text", { id: "dj-name", x: lx, y: ly + 3.5, "text-anchor": "middle", class: "dj-label" }, plate);
  label.textContent = "";
}

/** Monta o cenário na ordem: arte de fundo, luzes, cabine; a multidão e os efeitos ficam por cima. */
export function buildScene(svg: SVGSVGElement): void {
  svg.replaceChildren();
  svg.setAttribute("shape-rendering", "geometricPrecision");
  defs(svg);
  backdrop(svg);
  booth(svg);
  el("g", { id: "marks" }, svg);
  el("g", { id: "crowd" }, svg);
  el("rect", { x: -1520, y: SCENE_TOP, width: W + 3040, height: H - SCENE_TOP, fill: "url(#g-vignette)", "pointer-events": "none" }, svg);
  el("g", { id: "bubbles", "pointer-events": "none", "aria-hidden": "true" }, svg);
}
