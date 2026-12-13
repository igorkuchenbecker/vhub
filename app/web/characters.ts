// Personagens originais e simples, desenhados em SVG por código.
// Direção de arte: noite neon, traço escuro grosso, todos com fones.
// Arte provisória e original do vhub; a arte final virá num passo próprio, com licença registrada.
import type { Accessory, Species } from "../shared/protocol.ts";

const NS = "http://www.w3.org/2000/svg";
const INK = "#16122b";

type Attrs = Record<string, string | number>;
function el(tag: string, attrs: Attrs, parent?: Element): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

const stroke = { stroke: INK, "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round" };

/** Olhos fechados e felizes (como quem curte a música). */
function happyEyes(g: Element, y: number, dx = 7): void {
  for (const sx of [-dx, dx]) el("path", { d: `M ${sx - 4} ${y} q 4 -4 8 0`, fill: "none", ...stroke }, g);
}

function headphones(g: Element, cy: number, r: number): void {
  el("path", { d: `M ${-r} ${cy} a ${r} ${r} 0 0 1 ${2 * r} 0`, fill: "none", stroke: INK, "stroke-width": 4 }, g);
  for (const sx of [-r, r]) {
    el("rect", { x: sx - 5, y: cy - 6, width: 10, height: 14, rx: 4, fill: "#4ef0a0", ...stroke }, g);
    el("rect", { x: sx - 2.5, y: cy - 3, width: 3, height: 6, rx: 1.5, fill: "#d9fff0", opacity: 0.8 }, g);
  }
}

function body(g: Element, color: string): void {
  // Corpo e pernas genéricos para espécies "de pé".
  el("rect", { x: -11, y: -30, width: 22, height: 22, rx: 8, fill: shade(color, 0.75), ...stroke }, g);
  el("path", { d: "M -6 -9 L -7 0 M 6 -9 L 7 0", ...stroke, "stroke-width": 5 }, g);
}

const draw: Record<Species, (g: Element, color: string) => number> = {
  octopus(g, c) {
    for (let i = 0; i < 6; i++) {
      const x = -15 + i * 6;
      el("path", { d: `M ${x} -14 q ${i % 2 ? 6 : -6} 8 ${i < 3 ? -4 : 4} 14`, fill: "none", stroke: c, "stroke-width": 6, "stroke-linecap": "round" }, g);
    }
    el("ellipse", { cx: 0, cy: -28, rx: 19, ry: 18, fill: c, ...stroke }, g);
    happyEyes(g, -28);
    return -28;
  },
  cat(g, c) {
    body(g, c);
    el("path", { d: "M 10 -14 q 18 -4 12 -22", fill: "none", stroke: c, "stroke-width": 5, "stroke-linecap": "round" }, g);
    el("path", { d: "M -16 -44 L -12 -58 L -4 -48 Z M 16 -44 L 12 -58 L 4 -48 Z", fill: c, ...stroke }, g);
    el("ellipse", { cx: 0, cy: -40, rx: 17, ry: 14, fill: c, ...stroke }, g);
    happyEyes(g, -41, 6);
    return -40;
  },
  skull(g, c) {
    el("rect", { x: -12, y: -30, width: 24, height: 22, rx: 6, fill: shade(c, 0.6), ...stroke }, g);
    for (const y of [-25, -19, -13]) el("path", { d: `M -6 ${y} h 12`, stroke: "#e9ecff", "stroke-width": 2 }, g);
    el("path", { d: "M -6 -9 L -7 0 M 6 -9 L 7 0", stroke: "#e9ecff", "stroke-width": 4, "stroke-linecap": "round" }, g);
    el("circle", { cx: 0, cy: -42, r: 15, fill: "#f2f0e6", ...stroke }, g);
    for (const sx of [-6, 6]) el("ellipse", { cx: sx, cy: -43, rx: 4, ry: 5, fill: INK }, g);
    el("path", { d: "M -5 -32 h 10", ...stroke, "stroke-width": 2 }, g);
    return -42;
  },
  mushroom(g, c) {
    body(g, "#f2d7c2");
    el("ellipse", { cx: 0, cy: -38, rx: 13, ry: 12, fill: "#f7e3d3", ...stroke }, g);
    happyEyes(g, -37, 5);
    el("path", { d: "M -24 -44 q 24 -34 48 0 Z", fill: c, ...stroke }, g);
    for (const [x, y] of [[-12, -50], [2, -58], [13, -49]]) el("circle", { cx: x!, cy: y!, r: 3.5, fill: "#f7e3d3" }, g);
    return -40;
  },
  crow(g, c) {
    body(g, "#2b2650");
    el("path", { d: "M -12 -24 q -12 4 -10 14 M 12 -24 q 12 4 10 14", fill: "none", stroke: "#2b2650", "stroke-width": 6, "stroke-linecap": "round" }, g);
    el("circle", { cx: 0, cy: -40, r: 14, fill: "#2b2650", ...stroke }, g);
    el("path", { d: "M 8 -42 L 24 -38 L 8 -34 Z", fill: "#ffd36b", ...stroke, "stroke-width": 2 }, g);
    el("circle", { cx: 2, cy: -44, r: 2.5, fill: "#e9ecff" }, g);
    el("path", { d: "M -14 -46 q 14 -8 28 0", fill: "none", stroke: c, "stroke-width": 4 }, g);
    return -40;
  },
  kid(g, c) {
    body(g, c);
    el("circle", { cx: 0, cy: -40, r: 14, fill: "#f7d2b5", ...stroke }, g);
    el("path", { d: "M -15 -42 q 2 -18 16 -16 q 14 -2 14 16 q -8 -10 -16 -8 q -8 -2 -14 8 Z", fill: shade(c, 0.5), ...stroke }, g);
    happyEyes(g, -39, 5);
    return -40;
  },
};

function accessory(g: Element, kind: Accessory, headY: number, color: string): void {
  if (kind === "beanie") el("path", { d: `M -14 ${headY - 8} q 14 -20 28 0 Z`, fill: shade(color, 0.45), ...stroke }, g);
  if (kind === "cap") el("path", { d: `M -13 ${headY - 8} q 13 -16 26 0 h 10`, fill: "#ff6b6b", ...stroke }, g);
  if (kind === "goggles") {
    for (const sx of [-6, 6]) el("circle", { cx: sx, cy: headY - 11, r: 5, fill: "#6bc7ff", ...stroke, "stroke-width": 2 }, g);
  }
}

/** Monta um personagem. Os pés ficam em (0, 0). */
export function createCharacter(species: Species, color: string, acc: Accessory): SVGGElement {
  const root = el("g", { class: "char" }) as SVGGElement;
  // Sombra com borda suave (duas elipses, sem filtro: barato com muita gente na sala).
  el("ellipse", { class: "shadow", cx: 0, cy: 1, rx: 20, ry: 6, fill: "rgba(5,3,20,.28)" }, root);
  el("ellipse", { class: "shadow", cx: 0, cy: 1, rx: 13, ry: 3.8, fill: "rgba(5,3,20,.4)" }, root);
  const bob = el("g", { class: "bob" }, root);
  const headY = (draw[species] ?? draw.kid)(bob, color);
  // Brilho no alto da cabeça: dá volume ao desenho.
  el("ellipse", { cx: -6, cy: headY - 8, rx: 5, ry: 2.6, fill: "#fff", opacity: 0.38, transform: `rotate(-20 -6 ${headY - 8})` }, bob);
  headphones(bob, headY - 2, species === "octopus" ? 20 : 16);
  accessory(bob, acc, headY, color);
  return root;
}
