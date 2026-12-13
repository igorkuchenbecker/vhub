// Cenário da pista desenhado por código em SVG (vetor, sempre suavizado pelo navegador):
// piso em perspectiva com ladrilhos que acendem, palco com a cabine de DJ, feixes de luz e sofá.
// Arte original e provisória do vhub, na direção "noite neon" das referências do Igor.
import { DEFAULT_BOUNDS } from "../shared/space.ts";
import { NS } from "./ui.ts";

type Attrs = Record<string, string | number>;
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

const INK = "#120e2a";
const W = DEFAULT_BOUNDS.width;
const H = DEFAULT_BOUNDS.height;
/** Ponto de fuga acima do telão: as linhas do piso convergem para ele. */
const VX = W / 2;
const VY = -900;
/** O piso passa das bordas da pista para preencher telas mais largas que 960×440. */
const FLOOR_X0 = -1520;
const FLOOR_X1 = W + 1520;
const TILE = 96;

function gradient(defs: Element, id: string, stops: [number, string, number?][], attrs: Attrs = {}, kind: "linearGradient" | "radialGradient" = "linearGradient"): void {
  const g = el(kind, { id, ...attrs }, defs);
  for (const [offset, color, opacity] of stops) el("stop", { offset, "stop-color": color, "stop-opacity": opacity ?? 1 }, g);
}

function defs(svg: SVGSVGElement): void {
  const d = el("defs", {}, svg);
  gradient(d, "g-fog", [[0, "#05031a", 0.85], [0.35, "#05031a", 0.15], [1, "#05031a", 0]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-vignette", [[0.55, "#000", 0], [1, "#000", 0.55]], { cx: "50%", cy: "45%", r: "75%" }, "radialGradient");
  gradient(d, "g-beam-pink", [[0, "#ff4fd8", 0.55], [1, "#ff4fd8", 0]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-beam-cyan", [[0, "#3cf2ff", 0.5], [1, "#3cf2ff", 0]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-stage-top", [[0, "#2b2366"], [1, "#3b2f86"]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-stage-front", [[0, "#1d1748"], [1, "#120e2a"]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-desk", [[0, "#3a3f8f"], [0.5, "#262a66"], [1, "#171a45"]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-desk-top", [[0, "#5a60c0"], [1, "#3a3f8f"]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-vinyl", [[0, "#3a3550"], [0.25, "#0c0a18"], [0.3, "#2a2640"], [0.55, "#0c0a18"], [0.6, "#24203a"], [1, "#0c0a18"]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  gradient(d, "g-sofa", [[0, "#b65bc0"], [1, "#7a3584"]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-sofa-seat", [[0, "#d27ad8"], [1, "#9a49a6"]], { x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient(d, "g-pool", [[0, "#ff4fd8", 0.35], [1, "#ff4fd8", 0]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  gradient(d, "g-pool-cyan", [[0, "#3cf2ff", 0.3], [1, "#3cf2ff", 0]], { cx: "50%", cy: "50%", r: "50%" }, "radialGradient");
  // Brilho neon: desfoque somado ao traço original. Só em peças fixas (barato).
  const glow = el("filter", { id: "f-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, d);
  el("feGaussianBlur", { in: "SourceGraphic", stdDeviation: 3, result: "b" }, glow);
  const merge = el("feMerge", {}, glow);
  el("feMergeNode", { in: "b" }, merge);
  el("feMergeNode", { in: "SourceGraphic" }, merge);
  const soft = el("filter", { id: "f-soft", x: "-50%", y: "-50%", width: "200%", height: "200%" }, d);
  el("feGaussianBlur", { stdDeviation: 6 }, soft);
}

/** x na altura y de uma linha que sai de xb no pé da pista e vai ao ponto de fuga. */
function lineX(xb: number, y: number): number {
  return VX + (xb - VX) * ((y - VY) / (H - VY));
}

function floor(svg: SVGSVGElement): void {
  const g = el("g", { id: "floor", "shape-rendering": "geometricPrecision" }, svg);
  el("rect", { x: FLOOR_X0, y: 0, width: FLOOR_X1 - FLOOR_X0, height: H, fill: "#160f3a" }, g);
  // Linhas horizontais mais próximas ao fundo: perspectiva.
  const rows: number[] = [];
  for (let k = 0, y = H; y > 0; k++) {
    rows.push(y);
    y -= 70 * Math.pow(0.86, k);
  }
  rows.push(0);
  rows.reverse();
  const cols: number[] = [];
  for (let x = FLOOR_X0; x <= FLOOR_X1; x += TILE) cols.push(x);
  const tiles = el("g", { class: "tiles" }, g);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < rows.length - 1; r++) {
    const y0 = rows[r]!, y1 = rows[r + 1]!;
    for (let c = 0; c < cols.length - 1; c++) {
      const a = cols[c]!, b = cols[c + 1]!;
      const pts = [[lineX(a, y0), y0], [lineX(b, y0), y0], [lineX(b, y1), y1], [lineX(a, y1), y1]];
      const dark = (r + c) % 2 === 0;
      const lit = !dark && rand() < 0.22;
      const cls = lit ? (rand() < 0.5 ? "tile lit pink" : "tile lit cyan") : dark ? "tile" : "tile alt";
      const p = el("polygon", { points: pts.map(([x, y]) => `${x!.toFixed(1)},${y!.toFixed(1)}`).join(" "), class: cls }, tiles);
      if (lit) p.style.animationDelay = `${Math.round(rand() * 3000)}ms`;
    }
  }
  // Rejunte fino e claro entre os ladrilhos.
  const grout = el("g", { class: "grout" }, g);
  for (const y of rows) el("line", { x1: lineX(FLOOR_X0, y), y1: y, x2: lineX(FLOOR_X1, y), y2: y }, grout);
  for (const x of cols) el("line", { x1: lineX(x, 0), y1: 0, x2: x, y2: H }, grout);
  // Poças de luz no chão (iluminação dos feixes) e névoa perto do palco.
  el("ellipse", { cx: 250, cy: 300, rx: 230, ry: 90, fill: "url(#g-pool)", class: "pool" }, g);
  el("ellipse", { cx: 720, cy: 260, rx: 230, ry: 90, fill: "url(#g-pool-cyan)", class: "pool alt" }, g);
  el("rect", { x: FLOOR_X0, y: 0, width: FLOOR_X1 - FLOOR_X0, height: 160, fill: "url(#g-fog)" }, g);
}

function beams(svg: SVGSVGElement): void {
  const g = el("g", { id: "beams", "pointer-events": "none" }, svg);
  const beam = (x: number, angle: number, color: string, cls: string) => {
    const b = el("g", { class: `beam ${cls}`, transform: `translate(${x} 10)` }, g);
    const inner = el("g", { transform: `rotate(${angle})` }, b);
    el("polygon", { points: "-6,0 6,0 120,460 -120,460", fill: `url(#${color})`, opacity: 0.55 }, inner);
  };
  beam(370, 28, "g-beam-pink", "b1");
  beam(590, -28, "g-beam-cyan", "b2");
  beam(420, 8, "g-beam-cyan", "b3");
  beam(540, -8, "g-beam-pink", "b4");
}

function stage(svg: SVGSVGElement): void {
  const g = el("g", { id: "booth" }, svg);
  // Plataforma do palco.
  el("polygon", { points: "352,0 608,0 628,108 332,108", fill: "url(#g-stage-top)", stroke: INK, "stroke-width": 3, "stroke-linejoin": "round" }, g);
  el("rect", { x: 332, y: 108, width: 296, height: 16, rx: 3, fill: "url(#g-stage-front)", stroke: INK, "stroke-width": 3 }, g);
  el("line", { x1: 338, y1: 116, x2: 622, y2: 116, stroke: "#ff4fd8", "stroke-width": 3, "stroke-linecap": "round", filter: "url(#f-glow)", class: "neon-strip" }, g);
  // Caixas de som nos cantos do palco.
  for (const x of [352, 572]) {
    el("rect", { x, y: 18, width: 36, height: 62, rx: 6, fill: "#1b1640", stroke: INK, "stroke-width": 3 }, g);
    el("circle", { cx: x + 18, cy: 38, r: 9, fill: "#0c0a18", stroke: "#5a4fd0", "stroke-width": 2, class: "woofer" }, g);
    el("circle", { cx: x + 18, cy: 64, r: 6, fill: "#0c0a18", stroke: "#5a4fd0", "stroke-width": 2, class: "woofer" }, g);
  }
  // Quem toca fica atrás da mesa: aparecem cabeça, fones e tronco.
  el("g", { id: "dj-slot" }, g);
  // Mesa: tampo em perspectiva com dois toca-discos e mixer, frente com letreiro.
  el("polygon", { points: "404,74 556,74 570,88 390,88", fill: "url(#g-desk-top)", stroke: INK, "stroke-width": 3, "stroke-linejoin": "round" }, g);
  for (const cx of [432, 528]) {
    el("ellipse", { cx, cy: 81, rx: 19, ry: 5.5, fill: "url(#g-vinyl)", stroke: INK, "stroke-width": 1.5, class: "vinyl" }, g);
    el("ellipse", { cx, cy: 81, rx: 4, ry: 1.4, fill: "#ff4fd8" }, g);
  }
  el("rect", { x: 466, y: 77, width: 28, height: 8, rx: 2, fill: "#120e2a" }, g);
  for (const x of [471, 480, 489]) el("circle", { cx: x, cy: 81, r: 1.8, fill: "#3cf2ff" }, g);
  el("rect", { x: 390, y: 88, width: 180, height: 22, rx: 5, fill: "url(#g-desk)", stroke: INK, "stroke-width": 3 }, g);
  el("rect", { x: 398, y: 91, width: 164, height: 16, rx: 3, fill: "#0b0920", stroke: "#3cf2ff", "stroke-width": 1.5, filter: "url(#f-glow)" }, g);
  const label = el("text", { id: "dj-name", x: 480, y: 103.5, "text-anchor": "middle", class: "dj-label" }, g);
  label.textContent = "";
}

/** Sofá como peça da multidão: entra na ordem de profundidade junto com os personagens. */
export function createSofa(): SVGGElement {
  const g = el("g", { class: "prop sofa", "data-y": 392 });
  el("ellipse", { cx: 155, cy: 434, rx: 122, ry: 9, fill: "rgba(0,0,0,.45)" }, g);
  // Encosto
  el("rect", { x: 48, y: 352, width: 214, height: 52, rx: 20, fill: "url(#g-sofa)", stroke: INK, "stroke-width": 3.5 }, g);
  for (const x of [62, 156]) el("rect", { x, y: 362, width: 90, height: 34, rx: 12, fill: "#c46ccc", stroke: INK, "stroke-width": 2.5 }, g);
  // Assento
  el("rect", { x: 56, y: 392, width: 198, height: 36, rx: 12, fill: "url(#g-sofa-seat)", stroke: INK, "stroke-width": 3.5 }, g);
  el("path", { d: "M 155 396 V 424", stroke: INK, "stroke-width": 2, "stroke-linecap": "round" }, g);
  // Braços
  for (const x of [40, 246]) el("rect", { x, y: 374, width: 26, height: 58, rx: 11, fill: "#8d3f98", stroke: INK, "stroke-width": 3.5 }, g);
  // Brilho no encosto
  el("path", { d: "M 70 360 h 170", stroke: "#f3b8f7", "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0.6 }, g);
  return g;
}

/** Monta o cenário na ordem: piso, luzes, palco; a multidão e os efeitos ficam por cima. */
export function buildScene(svg: SVGSVGElement): void {
  svg.replaceChildren();
  svg.setAttribute("shape-rendering", "geometricPrecision");
  defs(svg);
  floor(svg);
  beams(svg);
  stage(svg);
  el("g", { id: "marks" }, svg);
  el("g", { id: "crowd" }, svg);
  el("rect", { x: FLOOR_X0, y: 0, width: FLOOR_X1 - FLOOR_X0, height: H, fill: "url(#g-vignette)", "pointer-events": "none" }, svg);
  el("g", { id: "bubbles", "pointer-events": "none", "aria-hidden": "true" }, svg);
}
