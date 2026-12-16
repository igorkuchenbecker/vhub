// Arte dos cosméticos da loja (ADR 0012): original do vhub, desenhada por código no mesmo traço
// dos bichos (tinta escura grossa, cores neon). Licença: a mesma do código (AGPL-3.0-only).
import type { Equipped } from "../shared/cosmetics.ts";

const NS = "http://www.w3.org/2000/svg";
const INK = "#16122b";
const stroke = { stroke: INK, "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" };

type Attrs = Record<string, string | number>;
function el(tag: string, attrs: Attrs, parent: Element): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent.append(e);
  return e;
}

/** Aura: atrás de tudo, centrada no corpo. */
export function drawAura(root: Element, eq: Equipped, headY: number): void {
  const g = el("g", { class: "cos-aura" }, root);
  const cy = headY / 2;
  if (eq.aura === "neon-aura") {
    el("ellipse", { cx: 0, cy, rx: 30, ry: -headY / 2 + 22, fill: "none", stroke: "#4ef0a0", "stroke-width": 3, opacity: 0.7 }, g);
    el("ellipse", { cx: 0, cy, rx: 26, ry: -headY / 2 + 18, fill: "rgba(78,240,160,.22)" }, g);
  }
  if (eq.aura === "star-aura") {
    el("ellipse", { cx: 0, cy, rx: 30, ry: -headY / 2 + 22, fill: "rgba(255,211,107,.22)", stroke: "#ffd36b", "stroke-width": 1.5, opacity: 0.9 }, g);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.cos(a) * 30;
      const y = cy + Math.sin(a) * (-headY / 2 + 20);
      el("path", { class: "cos-star", d: `M ${x} ${y - 7} L ${x + 2} ${y - 2} L ${x + 7} ${y} L ${x + 2} ${y + 2} L ${x} ${y + 7} L ${x - 2} ${y + 2} L ${x - 7} ${y} L ${x - 2} ${y - 2} Z`, fill: "#ffd36b", stroke: INK, "stroke-width": 1, style: `animation-delay:${i * 0.2}s` }, g);
    }
  }
}

/** Costas: desenhado antes do corpo, então fica atrás dele. */
export function drawBack(g: Element, eq: Equipped, headY: number, color: string): void {
  const y = headY + 14;
  if (eq.back === "cape") el("path", { d: `M -12 ${y} L -18 -2 L 18 -2 L 12 ${y} Z`, fill: "#ff6b6b", ...stroke }, g);
  if (eq.back === "bat-wings") {
    for (const s of [-1, 1]) {
      el("path", { class: "cos-wing", d: `M ${s * 8} ${y + 4} q ${s * 18} -16 ${s * 28} -4 q ${s * -6} 2 ${s * -6} 8 q ${s * -6} -2 ${s * -8} 4 q ${s * -6} -4 ${s * -14} 0 Z`, fill: "#3a2b6b", ...stroke }, g);
    }
  }
  if (eq.back === "angel-wings") {
    for (const s of [-1, 1]) {
      el("path", { class: "cos-wing", d: `M ${s * 8} ${y + 6} q ${s * 10} -26 ${s * 30} -18 q ${s * -2} 10 ${s * -10} 14 q ${s * 4} 4 ${s * -4} 8 q ${s * -8} 0 ${s * -16} -4 Z`, fill: "#f1f2ff", ...stroke, stroke: "#6bc7ff" }, g);
    }
  }
  void color;
}

/** Cabeça: no lugar do acessório grátis. Devolve true se desenhou algo. */
export function drawHead(g: Element, eq: Equipped, headY: number): boolean {
  const t = headY - 14;
  switch (eq.head) {
    case "party-hat":
      el("path", { d: `M -8 ${t + 4} L 0 ${t - 16} L 8 ${t + 4} Z`, fill: "#ff9bd2", ...stroke }, g);
      el("circle", { cx: 0, cy: t - 17, r: 3, fill: "#ffd36b", ...stroke, "stroke-width": 1.5 }, g);
      return true;
    case "horns":
      for (const s of [-1, 1]) el("path", { d: `M ${s * 7} ${t + 4} q ${s * 2} -10 ${s * 8} -12 q ${s * -2} 6 ${s * -1} 12 Z`, fill: "#ff7a6b", ...stroke }, g);
      return true;
    case "crown":
      el("path", { d: `M -11 ${t + 4} L -11 ${t - 6} L -5 ${t} L 0 ${t - 9} L 5 ${t} L 11 ${t - 6} L 11 ${t + 4} Z`, fill: "#ffd36b", ...stroke }, g);
      el("circle", { cx: 0, cy: t - 1, r: 2, fill: "#ff6b6b" }, g);
      return true;
    case "halo":
      el("ellipse", { class: "cos-halo", cx: 0, cy: t - 8, rx: 12, ry: 3.5, fill: "none", stroke: "#ffd36b", "stroke-width": 3 }, g);
      return true;
    default:
      return false;
  }
}

/** Pet: ao lado do dono, à direita, no chão. */
export function drawPet(root: Element, eq: Equipped): void {
  if (!eq.pet) return;
  const g = el("g", { class: "cos-pet", transform: "translate(32 0) scale(1.35)" }, root);
  if (eq.pet === "pet-frog") {
    el("ellipse", { cx: 0, cy: -6, rx: 8, ry: 6, fill: "#4ef0a0", ...stroke }, g);
    for (const sx of [-4, 4]) {
      el("circle", { cx: sx, cy: -12, r: 3, fill: "#4ef0a0", ...stroke, "stroke-width": 1.8 }, g);
      el("circle", { cx: sx, cy: -12, r: 1.2, fill: INK }, g);
    }
  }
  if (eq.pet === "pet-ufo") {
    const f = el("g", { class: "cos-float" }, g);
    el("ellipse", { cx: 0, cy: -22, rx: 5, ry: 4, fill: "#6bc7ff", ...stroke, "stroke-width": 1.8 }, f);
    el("ellipse", { cx: 0, cy: -18, rx: 11, ry: 4, fill: "#c9a7ff", ...stroke }, f);
    for (const x of [-6, 0, 6]) el("circle", { cx: x, cy: -18, r: 1.3, fill: "#ffd36b" }, f);
  }
}
