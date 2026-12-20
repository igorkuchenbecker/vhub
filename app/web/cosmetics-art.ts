// Arte dos cosméticos da loja (ADR 0012) em pixel art (ADR 0021), no mesmo estilo dos bichos: grade de
// pixels com contorno escuro, vista na diagonal. Itens de costas ficam atrás do corpo quando o bicho vem
// para a frente e por cima dele quando vai embora. Original do vhub; licença do código (AGPL-3.0-only).
import type { Equipped } from "../shared/cosmetics.ts";
import type { Head, View } from "./characters.ts";
import { Pix } from "./pixel.ts";

const NS = "http://www.w3.org/2000/svg";

/** Aura: atrás de tudo, um anel de pixels em volta do bicho. */
export function drawAura(root: Element, eq: Equipped, h: Head): void {
  const g = document.createElementNS(NS, "g");
  g.setAttribute("class", "cos-aura");
  root.append(g);
  const cy = (h.cy - h.ry) / 2;
  const rx = 11;
  const ry = -cy + 2;
  const ring = new Pix();
  const color = eq.aura === "star-aura" ? "#ffd36b" : "#4ef0a0";
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = -rx - 1; x <= rx + 1; x++) {
      const d = ((x + 0.5) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
      if (d <= 1 && d > 0.78) ring.dot(x, y, color);
      else if (d <= 0.78) ring.dot(x, y, eq.aura === "star-aura" ? "rgba(255,211,107,.16)" : "rgba(78,240,160,.16)");
    }
  }
  ring.render(g, "", false).setAttribute("opacity", "0.85");
  if (eq.aura === "star-aura") {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.round(Math.cos(a) * rx);
      const y = Math.round(cy + Math.sin(a) * ry);
      const star = new Pix().set(x, y, "#ffd36b").set(x - 1, y, "#ffd36b").set(x + 1, y, "#ffd36b").set(x, y - 1, "#ffd36b").set(x, y + 1, "#ffd36b").dot(x, y, "#fff6d0");
      star.render(g, "cos-star").setAttribute("style", `animation-delay:${i * 0.2}s`);
    }
  }
}

/** Costas: capa e asas. O chamador escolhe a camada pela visão (atrás ou por cima do corpo). */
export function drawBackItem(g: Element, eq: Equipped, h: Head, v: View): void {
  const p = new Pix();
  const sh = Math.round(h.cy + h.ry) - 1; // altura dos ombros
  if (eq.back === "cape") {
    p.poly([[-5, sh], [5, sh], [7, 0], [-7, 0]], "#ff6b6b");
    if (v === "back") for (const x of [-3, 0, 3]) p.rect(x, sh + 3, 1, -sh - 4, "#d94a4a", true);
    p.render(g, "cos-cape");
    return;
  }
  if (eq.back !== "bat-wings" && eq.back !== "angel-wings") return;
  const bat = eq.back === "bat-wings";
  const fill = bat ? "#3a2b6b" : "#f1f2ff";
  const vein = bat ? "#5a46a0" : "#b8ecff";
  for (const s of [-1, 1]) {
    const w = new Pix();
    const pts: [number, number][] = bat
      ? [[s * 3, sh + 1], [s * 13, sh - 5], [s * 12, sh + 2], [s * 10, sh + 1], [s * 9, sh + 4], [s * 6, sh + 3], [s * 3, sh + 6]]
      : [[s * 3, sh + 2], [s * 6, sh - 6], [s * 11, sh - 9], [s * 14, sh - 6], [s * 13, sh - 2], [s * 11, sh + 1], [s * 8, sh + 4], [s * 4, sh + 6]];
    w.poly(pts, fill);
    if (bat) w.line(s * 4, sh + 2, s * 11, sh - 3, vein, 1, true);
    else for (const dy of [-4, -1, 2]) w.line(s * 5, sh + dy + 2, s * 12, sh + dy - 2, vein, 1, true);
    w.render(g, "cos-wing");
  }
}

/** Cabeça: no lugar do acessório grátis. Devolve true se desenhou algo. */
export function drawHeadItem(g: Element, eq: Equipped, h: Head, v: View): boolean {
  const p = new Pix();
  const top = Math.round(h.cy - h.ry);
  const cx = Math.round(h.cx);
  switch (eq.head) {
    case "party-hat":
      p.poly([[cx - 3.5, top + 1], [cx + 0.5, top - 8], [cx + 4, top + 1]], "#ff9bd2");
      p.rect(cx - 2, top - 3, 4, 1, "#4ef0a0", true);
      p.rect(cx - 1, top - 10, 2, 2, "#ffd36b");
      break;
    case "horns":
      p.poly([[cx - 5, top + 2], [cx - 6, top - 4], [cx - 2, top + 1]], "#ff7a6b");
      p.poly([[cx + 3, top + 1], [cx + 6, top - 4], [cx + 6, top + 2]], "#ff7a6b");
      break;
    case "crown":
      p.rect(cx - 5, top - 2, 11, 3, "#ffd36b");
      for (const x of [cx - 5, cx, cx + 5]) p.rect(x, top - 4, 1, 2, "#ffd36b");
      if (v === "front") p.dot(cx + 2, top - 1, "#ff6b6b");
      else p.dot(cx - 2, top - 1, "#6bc7ff");
      break;
    case "halo": {
      const y = top - 4;
      for (let x = -6; x <= 6; x++) {
        const d = (x / 6.5) ** 2;
        if (d > 0.55) p.set(cx + x, y, "#ffd36b").set(cx + x, y + 1, "#ffd36b");
        else p.set(cx + x, y - 1, "#ffd36b").set(cx + x, y + 2, "#ffd36b");
      }
      p.render(g, "cos-halo", false);
      return true;
    }
    default:
      return false;
  }
  p.render(g, "cos-head");
  return true;
}

/** Pet: ao lado do dono, à direita, no chão. */
export function drawPet(root: Element, eq: Equipped): void {
  if (!eq.pet) return;
  const g = document.createElementNS(NS, "g");
  g.setAttribute("class", "cos-pet");
  g.setAttribute("transform", "translate(32 0)");
  root.append(g);
  const sh = new Pix().oval(0, 0, 4, 1.2, "rgba(5,3,20,.32)", { dark: false, light: false });
  sh.render(g, "shadow", false);
  if (eq.pet === "pet-frog") {
    const p = new Pix();
    p.oval(-2, -7, 1.8, 1.8, "#4ef0a0").oval(2, -7, 1.8, 1.8, "#4ef0a0");
    p.oval(0, -3, 4.5, 3, "#4ef0a0");
    p.dot(-2, -8, "#fff").dot(2, -8, "#fff").dot(-2, -7, "#16122b").dot(2, -7, "#16122b");
    p.render(g);
  }
  if (eq.pet === "pet-ufo") {
    const f = document.createElementNS(NS, "g");
    f.setAttribute("class", "cos-float");
    g.append(f);
    const p = new Pix();
    p.oval(0, -11, 2.5, 2.2, "#6bc7ff", { dark: false });
    p.oval(0, -9, 5.5, 1.8, "#c9a7ff");
    for (const x of [-3, 0, 3]) p.dot(x, -9, "#ffd36b");
    p.render(f);
  }
}
