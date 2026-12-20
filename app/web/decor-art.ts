// Paredes e pisos (ADR 0025): papéis de parede, pisos e itens de parede (janela, quadros, letreiro), em
// pixel art desenhada por código, original do vhub. Tudo que fica na parede é desenhado "de frente", num
// plano local (u: pixels ao longo da parede, 64 por ladrilho, da esquerda para a direita na tela;
// v: pixels para cima, negativos), e um transform leva esse plano para a parede inclinada (wallPlane).
import type { FurniKind, Rot } from "../shared/furniture.ts";
import { corner, el } from "./scene-art.ts";

type Attrs = Record<string, string | number>;

/** Largura de um ladrilho no plano da parede. */
export const WALL_TILE = 64;

/**
 * Grupo com o plano de uma parede. Parede da direita (rot 0): de x = start até start + len, ao longo de y = 0.
 * Parede da esquerda (rot 1): de y = start + len até y = start (lido da esquerda para a direita na tela).
 */
export function wallPlane(parent: Element, rot: Rot, start: number, len: number, attrs: Attrs = {}): SVGGElement {
  const [ox, oy] = rot === 0 ? corner(start, 0) : corner(0, start + len);
  const b = rot === 0 ? 0.25 : -0.25;
  return el("g", { transform: `matrix(0.5 ${b} 0 1 ${ox} ${oy})`, ...attrs }, parent);
}

// ---------- Papéis de parede ----------

type Wallpaper = (g: SVGGElement, len: number, height: number, rot: Rot) => void;

const stripes: Wallpaper = (g, len, height, rot) => {
  el("rect", { x: 0, y: -height, width: len * WALL_TILE, height, fill: rot === 0 ? "#3a1f6e" : "#301a5e" }, g);
  for (let u = 0; u < len * WALL_TILE; u += 32) {
    el("rect", { x: u + 4, y: -height, width: 10, height, fill: rot === 0 ? "#5b2a8f" : "#4d2479" }, g);
    el("rect", { x: u + 22, y: -height, width: 3, height, fill: "#ff4fd8", opacity: 0.55 }, g);
  }
};

const stars: Wallpaper = (g, len, height, rot) => {
  el("rect", { x: 0, y: -height, width: len * WALL_TILE, height, fill: rot === 0 ? "#141a4a" : "#10153d" }, g);
  // Posições fixas (pseudoaleatórias), iguais em todo carregamento.
  for (let i = 0; i < len * 9; i++) {
    const u = (i * 53) % (len * WALL_TILE);
    const v = -20 - ((i * 97) % (height - 40));
    const big = i % 6 === 0;
    el("rect", { x: u, y: v, width: big ? 6 : 3, height: big ? 6 : 3, fill: i % 4 === 0 ? "#ffd36b" : "#cfd8ff", class: i % 7 === 0 ? "twinkle" : "" }, g);
    if (big) {
      el("rect", { x: u - 3, y: v + 2, width: 12, height: 2, fill: "#ffd36b", opacity: 0.6 }, g);
      el("rect", { x: u + 2, y: v - 3, width: 2, height: 12, fill: "#ffd36b", opacity: 0.6 }, g);
    }
  }
  // Lua só na parede da direita.
  if (rot === 0) {
    el("rect", { x: len * WALL_TILE - 110, y: -height + 50, width: 28, height: 28, fill: "#fff3c4" }, g);
    el("rect", { x: len * WALL_TILE - 100, y: -height + 50, width: 20, height: 20, fill: rot === 0 ? "#141a4a" : "#10153d" }, g);
  }
};

const bricks: Wallpaper = (g, len, height, rot) => {
  el("rect", { x: 0, y: -height, width: len * WALL_TILE, height, fill: "#2a1630" }, g);
  const colors = rot === 0 ? ["#7a3046", "#86384f", "#6d2a3e"] : ["#68283b", "#733044", "#5c2234"];
  let row = 0;
  for (let v = -14; v > -height; v -= 14, row++) {
    for (let u = row % 2 ? -16 : 0; u < len * WALL_TILE; u += 32) {
      el("rect", { x: Math.max(u, 0) + 1, y: v + 1, width: Math.min(30, u + 30 - Math.max(u, 0)), height: 12, fill: colors[(row + u / 32) % 3 | 0]! }, g);
    }
  }
};

const waves: Wallpaper = (g, len, height, rot) => {
  // Pôr do sol em faixas (de cima para baixo) e ondas de pixel embaixo.
  const bands = ["#1b0f45", "#3a1466", "#6a1b7a", "#a3267a", "#e04a6e", "#ff8a5c", "#ffc46b"];
  const bh = height / bands.length;
  bands.forEach((c, i) => el("rect", { x: 0, y: -height + i * bh, width: len * WALL_TILE, height: bh + 1, fill: c }, g));
  for (let k = 0; k < 4; k++) {
    const v = -18 - k * 16;
    for (let u = 0; u < len * WALL_TILE; u += 16) {
      el("rect", { x: u + ((k * 8) % 16), y: v + (((u / 16) % 2) * 3), width: 10, height: 3, fill: rot === 0 ? "#3cf2ff" : "#2bc4d1", opacity: 0.35 + k * 0.1 }, g);
    }
  }
};

const WALLPAPERS: Partial<Record<FurniKind, Wallpaper>> = {
  "papel-listras": stripes,
  "papel-estrelas": stars,
  "papel-tijolo": bricks,
  "papel-ondas": waves,
};

/** Desenha o papel de parede `kind` num plano de parede de `len` ladrilhos e `height` pixels. */
export function drawWallpaper(plane: SVGGElement, kind: FurniKind, len: number, height: number, rot: Rot): boolean {
  const draw = WALLPAPERS[kind];
  if (!draw) return false;
  draw(plane, len, height, rot);
  return true;
}

// ---------- Pisos ----------

export interface FloorStyle {
  fill(x: number, y: number): string;
  /** Detalhe por cima do ladrilho (tábuas, folhinhas), no próprio losango. */
  detail?(g: SVGGElement, x: number, y: number, points: (inset: number) => string): void;
  stroke: string;
}

export const FLOORS: Partial<Record<FurniKind, FloorStyle>> = {
  "piso-madeira": {
    fill: (x, y) => ["#8a5a3a", "#7d5034", "#94633f"][(y * 2 + (x % 3)) % 3]!,
    stroke: "#5a3822",
    detail: (g, x, y, points) => {
      if ((x + y) % 2) el("polygon", { points: points(0.42), fill: "none", stroke: "#6b4429", "stroke-width": 1, opacity: 0.6 }, g);
    },
  },
  "piso-xadrez": {
    fill: (x, y) => ((x + y) % 2 ? "#d9d4f0" : "#25213f"),
    stroke: "#151229",
  },
  "piso-neon": {
    fill: (x, y) => ((x + y) % 2 ? "#24124a" : "#1d0e3d"),
    stroke: "#140a2c",
    detail: (g, x, y, points) => {
      if ((x * 5 + y * 3) % 4 === 0) el("polygon", { points: points(0.4), fill: ["#ff4fd8", "#3cf2ff"][(x + y) % 2]!, opacity: 0.55 }, g);
    },
  },
  "piso-grama": {
    fill: (x, y) => ["#3f9a4a", "#38894a", "#46a352"][(x * 7 + y * 3) % 3]!,
    stroke: "#2c6e36",
    detail: (g, x, y, points) => {
      if ((x * 3 + y) % 3 === 0) el("polygon", { points: points(0.44), fill: "#6fd16b", opacity: 0.7 }, g);
    },
  },
};

// ---------- Itens de parede ----------

const INK = "#120e2a";

function frame(g: SVGGElement, u0: number, v0: number, w: number, h: number, color = "#c9a24a"): void {
  el("rect", { x: u0 - 4, y: v0 - 4, width: w + 8, height: h + 8, fill: INK }, g);
  el("rect", { x: u0 - 3, y: v0 - 3, width: w + 6, height: h + 6, fill: color }, g);
}

const WALL_ITEMS: Partial<Record<FurniKind, (g: SVGGElement) => void>> = {
  janela(g) {
    frame(g, 10, -150, 44, 70, "#8f87d8");
    el("rect", { x: 10, y: -150, width: 44, height: 70, fill: "#120f3a" }, g);
    el("rect", { x: 10, y: -150, width: 44, height: 24, fill: "#24185a" }, g);
    el("rect", { x: 40, y: -144, width: 6, height: 6, fill: "#fff3c4" }, g); // lua
    // Prédios com janelinhas acesas.
    for (const [u, h, w] of [[10, 34, 12], [22, 46, 10], [32, 28, 9], [41, 40, 13]] as const) {
      el("rect", { x: u, y: -80 - h, width: w, height: h, fill: "#2a2368" }, g);
      for (let wy = -80 - h + 4; wy < -84; wy += 7) for (let wx = u + 2; wx < u + w - 2; wx += 4) {
        if ((wx * 3 + wy) % 5 === 0) el("rect", { x: wx, y: wy, width: 2, height: 3, fill: "#ffd36b" }, g);
      }
    }
    el("rect", { x: 31, y: -150, width: 2, height: 70, fill: "#8f87d8" }, g);
    el("rect", { x: 10, y: -116, width: 44, height: 2, fill: "#8f87d8" }, g);
    el("rect", { x: 6, y: -78, width: 52, height: 5, fill: "#5a4fc4" }, g); // peitoril
  },
  "quadro-vinil"(g) {
    frame(g, 12, -140, 40, 40);
    el("rect", { x: 12, y: -140, width: 40, height: 40, fill: "#1b1648" }, g);
    el("circle", { cx: 32, cy: -120, r: 16, fill: "#0b0920" }, g);
    el("circle", { cx: 32, cy: -120, r: 11, fill: "none", stroke: "#2b2a5e", "stroke-width": 1 }, g);
    el("circle", { cx: 32, cy: -120, r: 5, fill: "#ff4fd8" }, g);
    el("circle", { cx: 32, cy: -120, r: 1.5, fill: "#ffd36b" }, g);
  },
  "quadro-onda"(g) {
    frame(g, 8, -138, 48, 34, "#3cf2ff");
    const bands = ["#3a1466", "#a3267a", "#ff8a5c", "#ffc46b"];
    bands.forEach((c, i) => el("rect", { x: 8, y: -138 + i * 6, width: 48, height: 6, fill: c }, g));
    el("rect", { x: 24, y: -124, width: 16, height: 8, fill: "#ffe08a" }, g); // sol
    el("rect", { x: 8, y: -114, width: 48, height: 10, fill: "#1b0f45" }, g);
    for (let u = 8; u < 56; u += 8) el("rect", { x: u, y: -110, width: 5, height: 2, fill: "#3cf2ff" }, g);
  },
  letreiro(g) {
    el("rect", { x: 10, y: -150, width: 108, height: 44, rx: 4, fill: "#0b0920", stroke: "#2b2a5e", "stroke-width": 2 }, g);
    const sign = el("g", { class: "neon-sign", filter: "url(#f-glow)" }, g);
    // Nota musical de pixels.
    for (const [u, v, w, h] of [[22, -140, 4, 22], [26, -140, 10, 4], [36, -140, 4, 18], [16, -122, 10, 6], [30, -126, 10, 6]] as const) {
      el("rect", { x: u, y: v, width: w, height: h, fill: "#ff4fd8" }, sign);
    }
    const t = el("text", { x: 82, y: -119, "text-anchor": "middle", class: "neon-text", fill: "#3cf2ff" }, sign);
    t.textContent = "VHUB";
  },
};

/** Caixa em que os itens são desenhados (antes da escala), no plano da parede. */
const DRAW_BOX = { top: -156, bottom: -74 };
/** Na sala, os itens ficam um pouco maiores e mais baixos, para aparecer embaixo do telão. */
const ITEM_SCALE = 1.25;
const ITEM_CENTER_V = -98;

/**
 * Desenha o item de parede no plano da parede (já transformado). `ghost`: com a moldura verde/vermelha da
 * prévia. `inScene` false desenha no tamanho original (miniatura da loja).
 */
export function drawWallItem(plane: SVGGElement, kind: FurniKind, opts: { width?: number; ghost?: boolean; inScene?: boolean } = {}): void {
  const width = opts.width ?? WALL_TILE;
  const k = opts.inScene === false ? 1 : Math.min(ITEM_SCALE, (width - 4) / (width - 16));
  const cv = (DRAW_BOX.top + DRAW_BOX.bottom) / 2;
  const g = opts.inScene === false
    ? plane
    : el("g", { transform: `translate(${((1 - k) * width) / 2} ${ITEM_CENTER_V - k * cv}) scale(${k})` }, plane);
  if (opts.ghost) el("rect", { x: 2, y: DRAW_BOX.top, width: width - 4, height: DRAW_BOX.bottom - DRAW_BOX.top, class: "ghost-tile" }, g);
  WALL_ITEMS[kind]?.(g);
}

/** Altura útil de um item de parede no plano, no tamanho original (para a miniatura). */
export const WALL_ITEM_BOX = DRAW_BOX;
