// Personagens originais e simples, desenhados em SVG por código.
// Direção de arte: noite neon, traço escuro grosso, todos com fones.
// Arte provisória e original do vhub; a arte final virá num passo próprio, com licença registrada.
// Partes com classe leg-l/leg-r, ear, tail e arm são animadas pelo CSS quando o personagem anda.
import type { Accessory, Species } from "../shared/protocol.ts";
import type { Equipped } from "../shared/cosmetics.ts";
import { drawAura, drawBack, drawHead, drawPet } from "./cosmetics-art.ts";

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

/** Duas pernas separadas (classes leg-l e leg-r) para o passo animado ao andar. */
function legs(g: Element, color = INK, width = 5): void {
  el("path", { class: "leg leg-l", d: "M -6 -10 L -7 0", ...stroke, stroke: color, "stroke-width": width }, g);
  el("path", { class: "leg leg-r", d: "M 6 -10 L 7 0", ...stroke, stroke: color, "stroke-width": width }, g);
}

function body(g: Element, color: string, legColor = INK): void {
  // Corpo e pernas genéricos para espécies "de pé". Pernas antes do corpo: o topo delas fica escondido.
  legs(g, legColor);
  el("rect", { x: -11, y: -30, width: 22, height: 22, rx: 8, fill: shade(color, 0.75), ...stroke }, g);
}

/** Bochechas rosadas. */
function cheeks(g: Element, y: number, dx: number): void {
  for (const sx of [-dx, dx]) el("ellipse", { cx: sx, cy: y, rx: 2.8, ry: 1.8, fill: "#ff8fb1", opacity: 0.75 }, g);
}

/** Cachecol na cor da pessoa (para bichos com corpo de cor fixa). */
function scarf(g: Element, color: string, y: number): void {
  el("path", { d: `M 5 ${y + 3} l 4 9 l 4 -2 l -3 -8`, fill: shade(color, 0.8), ...stroke, "stroke-width": 2 }, g);
  el("rect", { x: -12, y, width: 24, height: 6, rx: 3, fill: color, ...stroke, "stroke-width": 2.5 }, g);
}

const draw: Record<Species, (g: Element, color: string) => number> = {
  octopus(g, c) {
    for (let i = 0; i < 6; i++) {
      const x = -15 + i * 6;
      el("path", { class: `leg ${i % 2 ? "leg-r" : "leg-l"}`, d: `M ${x} -14 q ${i % 2 ? 6 : -6} 8 ${i < 3 ? -4 : 4} 14`, fill: "none", stroke: c, "stroke-width": 6, "stroke-linecap": "round" }, g);
    }
    el("ellipse", { cx: 0, cy: -28, rx: 19, ry: 18, fill: c, ...stroke }, g);
    happyEyes(g, -28);
    return -28;
  },
  cat(g, c) {
    body(g, c);
    el("path", { class: "tail", d: "M 10 -14 q 18 -4 12 -22", fill: "none", stroke: c, "stroke-width": 5, "stroke-linecap": "round" }, g);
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
  frog(g, c) {
    legs(g, shade(c, 0.6), 6);
    el("rect", { x: -12, y: -30, width: 24, height: 22, rx: 10, fill: shade(c, 0.85), ...stroke }, g);
    el("ellipse", { cx: 0, cy: -18, rx: 7, ry: 6, fill: "#f4ffe0", opacity: 0.7 }, g);
    for (const sx of [-9, 9]) el("circle", { cx: sx, cy: -49, r: 7, fill: c, ...stroke }, g);
    el("ellipse", { cx: 0, cy: -38, rx: 20, ry: 13, fill: c, ...stroke }, g);
    for (const sx of [-9, 9]) {
      el("circle", { cx: sx, cy: -49, r: 4.2, fill: "#fff" }, g);
      el("circle", { cx: sx + 0.8, cy: -48.5, r: 2.2, fill: INK }, g);
    }
    el("path", { d: "M -9 -36 q 9 7 18 0", fill: "none", ...stroke, "stroke-width": 2.5 }, g);
    cheeks(g, -35, 13);
    return -38;
  },
  chicken(g, c) {
    legs(g, "#ffa53b", 3.5);
    el("path", { class: "tail", d: "M -11 -22 q -12 -6 -9 -18 q 4 7 8 8 q -2 -9 3 -13 q 2 9 8 13 Z", fill: "#fbf7ee", ...stroke, "stroke-width": 2.5 }, g);
    el("ellipse", { cx: 0, cy: -19, rx: 14, ry: 12, fill: "#fbf7ee", ...stroke }, g);
    el("path", { d: "M 6 -23 q 10 3 4 12 q -6 -2 -4 -12 Z", fill: "#e8e0cc", ...stroke, "stroke-width": 2 }, g);
    el("path", { d: "M -6 -51 q -3 -8 3 -7 q 2 -8 7 -3 q 6 -3 4 5 Z", fill: "#ff4f6d", ...stroke, "stroke-width": 2.5 }, g);
    el("circle", { cx: 0, cy: -40, r: 13, fill: "#fbf7ee", ...stroke }, g);
    happyEyes(g, -42, 5);
    el("path", { d: "M -4 -37 L 4 -37 L 0 -31 Z", fill: "#ffb020", ...stroke, "stroke-width": 2 }, g);
    cheeks(g, -36, 9);
    scarf(g, c, -29);
    return -40;
  },
  panda(g, c) {
    body(g, c, INK);
    for (const sx of [-12, 12]) el("circle", { cx: sx, cy: -51, r: 5.5, fill: INK }, g);
    el("ellipse", { cx: 0, cy: -40, rx: 17, ry: 15, fill: "#f7f5ef", ...stroke }, g);
    for (const sx of [-7, 7]) {
      el("ellipse", { cx: sx, cy: -41, rx: 4.5, ry: 5.5, fill: INK, transform: `rotate(${sx < 0 ? 25 : -25} ${sx} -41)` }, g);
      el("circle", { cx: sx + (sx < 0 ? 1 : -1), cy: -42, r: 1.6, fill: "#fff" }, g);
    }
    el("ellipse", { cx: 0, cy: -35, rx: 2.4, ry: 1.7, fill: INK }, g);
    el("path", { d: "M -3 -32.5 q 1.5 2 3 0 q 1.5 2 3 0", fill: "none", ...stroke, "stroke-width": 1.5 }, g);
    cheeks(g, -35, 12);
    return -40;
  },
  bear(g, c) {
    legs(g, shade(c, 0.55), 6);
    el("rect", { x: -12, y: -30, width: 24, height: 22, rx: 9, fill: shade(c, 0.8), ...stroke }, g);
    el("ellipse", { cx: 0, cy: -19, rx: 6.5, ry: 6, fill: "#f6e3cf", opacity: 0.8 }, g);
    for (const sx of [-13, 13]) {
      el("circle", { cx: sx, cy: -51, r: 6, fill: c, ...stroke }, g);
      el("circle", { cx: sx, cy: -51, r: 2.8, fill: shade(c, 0.6) }, g);
    }
    el("circle", { cx: 0, cy: -40, r: 16, fill: c, ...stroke }, g);
    el("ellipse", { cx: 0, cy: -34.5, rx: 7, ry: 5, fill: "#f6e3cf", ...stroke, "stroke-width": 2 }, g);
    el("ellipse", { cx: 0, cy: -36.5, rx: 2.8, ry: 2, fill: INK }, g);
    el("path", { d: "M -2.5 -33 q 2.5 2 5 0", fill: "none", ...stroke, "stroke-width": 1.5 }, g);
    happyEyes(g, -43, 6);
    return -40;
  },
  shark(g, c) {
    legs(g, shade(c, 0.6), 5);
    el("path", { class: "tail", d: "M -10 -14 q -10 -2 -14 -14 q 0 10 -4 20 q 9 -1 18 -3 Z", fill: shade(c, 0.85), ...stroke }, g);
    el("path", { d: "M -4 -57 L 3 -73 L 10 -52 Z", fill: shade(c, 0.9), ...stroke }, g);
    for (const sx of [-1, 1]) el("path", { d: `M ${13 * sx} -28 l ${9 * sx} 9 l ${-9 * sx} -1 Z`, fill: shade(c, 0.8), ...stroke, "stroke-width": 2.5 }, g);
    el("path", { d: "M -14 -9 Q -17 -48 0 -60 Q 17 -48 14 -9 Q 0 -5 -14 -9 Z", fill: c, ...stroke }, g);
    el("path", { d: "M -9 -11 Q -10 -30 0 -33 Q 10 -30 9 -11 Q 0 -8 -9 -11 Z", fill: "#eef6ff" }, g);
    for (const sx of [-6, 6]) {
      el("circle", { cx: sx, cy: -45, r: 2.7, fill: INK }, g);
      el("circle", { cx: sx + 0.9, cy: -45.9, r: 0.9, fill: "#fff" }, g);
    }
    el("path", { d: "M -9 -38 q 9 8 18 0 Z", fill: "#3b1030", ...stroke, "stroke-width": 2.2 }, g);
    el("path", { d: "M -7 -37.6 l 2 2.6 l 2 -2.4 l 2 2.6 l 2 -2.6 l 2 2.4 l 2 -2.6 Z", fill: "#fff" }, g);
    cheeks(g, -40, 11);
    return -45;
  },
  bunny(g, c) {
    body(g, c, shade(c, 0.55));
    for (const sx of [-1, 1]) {
      const ear = el("g", { class: `ear ${sx < 0 ? "ear-l" : "ear-r"}` }, g);
      const t = `rotate(${sx * 10} ${7 * sx} -60)`;
      el("ellipse", { cx: 7 * sx, cy: -60, rx: 5.5, ry: 13, fill: c, ...stroke, transform: t }, ear);
      el("ellipse", { cx: 7 * sx, cy: -59, rx: 2.4, ry: 8.5, fill: "#ff9bd2", opacity: 0.85, transform: t }, ear);
    }
    el("ellipse", { cx: 0, cy: -40, rx: 15, ry: 14, fill: c, ...stroke }, g);
    happyEyes(g, -42, 5.5);
    el("ellipse", { cx: 0, cy: -37, rx: 2.2, ry: 1.6, fill: "#ff6b9a" }, g);
    el("rect", { x: -2.2, y: -35, width: 4.4, height: 4, rx: 1, fill: "#fff", ...stroke, "stroke-width": 1.3 }, g);
    cheeks(g, -36, 10);
    return -40;
  },
  fox(g, c) {
    el("path", { class: "tail", d: "M 9 -13 q 22 -1 19 -25 q -8 7 -16 6 Z", fill: c, ...stroke }, g);
    el("path", { d: "M 23 -31 q 5 -4 5 -7 q -3 3 -8 3 Z", fill: "#fff4e6" }, g);
    body(g, c);
    for (const sx of [-1, 1]) {
      el("path", { d: `M ${15 * sx} -45 L ${13 * sx} -62 L ${4 * sx} -51 Z`, fill: c, ...stroke }, g);
      el("path", { d: `M ${12.5 * sx} -49 L ${12 * sx} -57 L ${7.5 * sx} -51 Z`, fill: shade(c, 0.55) }, g);
    }
    el("ellipse", { cx: 0, cy: -40, rx: 17, ry: 13.5, fill: c, ...stroke }, g);
    el("path", { d: "M -15 -38 q 7 9 15 5 q 8 4 15 -5 q -5 11 -15 11 q -10 0 -15 -11 Z", fill: "#fff4e6" }, g);
    el("ellipse", { cx: 0, cy: -34.5, rx: 2.6, ry: 2, fill: INK }, g);
    happyEyes(g, -42, 6.5);
    return -40;
  },
  penguin(g, c) {
    for (const sx of [-1, 1]) el("ellipse", { class: `leg ${sx < 0 ? "leg-l" : "leg-r"}`, cx: 6 * sx, cy: -1.5, rx: 5.5, ry: 2.8, fill: "#ffa53b", ...stroke, "stroke-width": 2 }, g);
    for (const sx of [-1, 1]) el("path", { class: "arm", d: `M ${13 * sx} -30 q ${8 * sx} 8 ${4 * sx} 16 q ${-4 * sx} -6 ${-5 * sx} -12 Z`, fill: "#2b2650", ...stroke, "stroke-width": 2.5 }, g);
    el("ellipse", { cx: 0, cy: -22, rx: 15, ry: 18, fill: "#2b2650", ...stroke }, g);
    el("ellipse", { cx: 0, cy: -19, rx: 10, ry: 13, fill: "#f4f6ff" }, g);
    el("circle", { cx: 0, cy: -41, r: 14, fill: "#2b2650", ...stroke }, g);
    for (const sx of [-5, 5]) el("circle", { cx: sx, cy: -40, r: 6, fill: "#f4f6ff" }, g);
    happyEyes(g, -41, 5);
    el("path", { d: "M -3.5 -36 L 3.5 -36 L 0 -31.5 Z", fill: "#ffa53b", ...stroke, "stroke-width": 1.8 }, g);
    cheeks(g, -36, 9);
    scarf(g, c, -30);
    return -41;
  },
};

/** Raio do arco dos fones: acompanha a largura da cabeça de cada bicho. */
const HEADPHONE_R: Partial<Record<Species, number>> = { octopus: 20, frog: 21, chicken: 15, panda: 18, bear: 17, shark: 15, bunny: 16, fox: 18, penguin: 15 };

function accessory(g: Element, kind: Accessory, headY: number, color: string): void {
  if (kind === "beanie") el("path", { d: `M -14 ${headY - 8} q 14 -20 28 0 Z`, fill: shade(color, 0.45), ...stroke }, g);
  if (kind === "cap") el("path", { d: `M -13 ${headY - 8} q 13 -16 26 0 h 10`, fill: "#ff6b6b", ...stroke }, g);
  if (kind === "goggles") {
    for (const sx of [-6, 6]) el("circle", { cx: sx, cy: headY - 11, r: 5, fill: "#6bc7ff", ...stroke, "stroke-width": 2 }, g);
  }
}

export const HEAD_Y: Record<Species, number> = {
  octopus: -28,
  cat: -40,
  skull: -42,
  mushroom: -40,
  crow: -40,
  kid: -40,
  frog: -38,
  chicken: -40,
  panda: -40,
  bear: -40,
  shark: -45,
  bunny: -40,
  fox: -40,
  penguin: -41,
};

/** Recorte quadrado centrado na cabeça e fones/acessórios (exclui pernas e sombra no chão). */
export function headViewBox(species: Species): string {
  const hy = HEAD_Y[species] ?? HEAD_Y.kid;
  return `-28 ${hy - 33} 56 56`;
}

/** Monta um personagem. Os pés ficam em (0, 0). */
export function createCharacter(species: Species, color: string, acc: Accessory, eq: Equipped = {}): SVGGElement {
  const root = el("g", { class: "char" }) as SVGGElement;
  // Sombra com borda suave (duas elipses, sem filtro: barato com muita gente na sala).
  el("ellipse", { class: "shadow", cx: 0, cy: 1, rx: 20, ry: 6, fill: "rgba(5,3,20,.28)" }, root);
  el("ellipse", { class: "shadow", cx: 0, cy: 1, rx: 13, ry: 3.8, fill: "rgba(5,3,20,.4)" }, root);
  const hy = HEAD_Y[species] ?? HEAD_Y.kid;
  if (eq.aura) drawAura(root, eq, hy);
  drawPet(root, eq);
  const bob = el("g", { class: "bob" }, root);
  if (eq.back) drawBack(bob, eq, hy, color);
  const headY = (draw[species] ?? draw.kid)(bob, color);
  // Brilho no alto da cabeça: dá volume ao desenho.
  el("ellipse", { cx: -6, cy: headY - 8, rx: 5, ry: 2.6, fill: "#fff", opacity: 0.38, transform: `rotate(-20 -6 ${headY - 8})` }, bob);
  headphones(bob, headY - 2, HEADPHONE_R[species] ?? 16);
  if (!drawHead(bob, eq, headY)) accessory(bob, acc, headY, color);
  return root;
}
