// Bichos do vhub em pixel art (ADR 0021), no mesmo estilo do cenário e dos móveis isométricos.
// Cada bicho é desenhado em visão diagonal (três quartos) olhando para a direita, em duas versões:
// de frente (andando para baixo na tela) e de costas (andando para cima). Para a esquerda, quem chama
// espelha o desenho. Arte original do vhub, desenhada por código; licença do código (AGPL-3.0-only).
// Camadas com classe leg-l/leg-r, ear, tail e arm são animadas pelo CSS quando o bicho anda.
import type { Accessory, Species } from "../shared/protocol.ts";
import type { Equipped } from "../shared/cosmetics.ts";
import { drawAura, drawBackItem, drawHeadItem, drawPet } from "./cosmetics-art.ts";
import { INK, Pix, PX, shade } from "./pixel.ts";

const NS = "http://www.w3.org/2000/svg";
export type View = "front" | "back";

/** Cabeça de cada espécie, em pixels da arte: centro e raios. Fones e chapéus se apoiam nela. */
export interface Head {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}
const H = (cy = -15, rx = 7, ry = 6, cx = 0.5): Head => ({ cx, cy, rx, ry });
export const HEADS: Record<Species, Head> = {
  octopus: H(-10, 8, 7.5),
  cat: H(),
  skull: H(-16, 7, 6.5),
  mushroom: H(-13, 6, 5),
  crow: H(-16, 6.5, 6),
  kid: H(),
  frog: H(-14, 8.5, 5.5),
  chicken: H(-16, 6, 5.5),
  panda: H(-15, 7.5, 6.5),
  bear: H(-15, 7.5, 6.5),
  shark: H(-15, 7, 7),
  bunny: H(-15, 6.5, 6),
  fox: H(-15, 7.5, 6),
  penguin: H(-17, 6, 5.5),
};

/** Altura do centro da cabeça, em unidades da cena (os pés ficam em y = 0). */
export const HEAD_Y = Object.fromEntries(Object.entries(HEADS).map(([s, h]) => [s, h.cy * PX])) as Record<Species, number>;

/** Recorte quadrado centrado na cabeça e nos fones (exclui pernas e sombra no chão). */
export function headViewBox(species: Species): string {
  const hy = HEAD_Y[species] ?? HEAD_Y.kid;
  return `-24 ${(hy - 28).toFixed(1)} 50 50`;
}

/** As camadas de um bicho, de trás para a frente. */
class Sprite {
  /** Rabo: atrás do corpo quando o bicho vem para a frente, na frente quando vai embora. */
  tail = new Pix();
  legL = new Pix();
  legR = new Pix();
  body = new Pix();
  over = new Pix(); // por cima do corpo: barriga, cachecol
  arm = new Pix();
  earL = new Pix(); // atrás da cabeça
  earR = new Pix();
  head = new Pix();
  readonly v: View;
  readonly h: Head;
  constructor(v: View, h: Head) {
    this.v = v;
    this.h = h;
  }
  get front(): boolean {
    return this.v === "front";
  }
}

/** Pernas curtas e corpo arredondado, a base da maioria dos bichos. */
function biped(s: Sprite, bodyC: string, legC = shade(bodyC, 0.5)): void {
  s.legL.rect(-4, -3, 2, 3, legC);
  s.legR.rect(1, -3, 2, 3, legC);
  s.body.oval(0, -6, 5, 4.3, bodyC);
}

function head(s: Sprite, c: string, o = {}): Pix {
  const { cx, cy, rx, ry } = s.h;
  return s.head.oval(cx, cy, rx, ry, c, o);
}

/** Olhos (de frente): dois traços de 1x2 virados para a direita, com brilho opcional. */
function eyes(s: Sprite, y = s.h.cy - 1, xs: [number, number] = [2, 5], c = INK): void {
  if (!s.front) return;
  for (const x of xs) s.head.dot(x, y, c).dot(x, y + 1, c);
}

function cheeks(s: Sprite, y = s.h.cy + 2, xs: [number, number] = [1, 6]): void {
  if (!s.front) return;
  for (const x of xs) s.head.dot(x, y, "#ff8fb1");
}

const draw: Record<Species, (s: Sprite, c: string) => void> = {
  octopus(s, c) {
    // Seis tentáculos alternando, que viram as "pernas" do passo.
    for (let i = 0; i < 6; i++) {
      const x = -6 + i * 2.4;
      (i % 2 ? s.legR : s.legL).rect(Math.round(x), -5, 2, 5, shade(c, 0.85));
    }
    head(s, c);
    eyes(s, -11, [2, 5]);
    cheeks(s, -8, [1, 7]);
  },
  cat(s, c) {
    biped(s, shade(c, 0.8));
    s.tail.line(-4, -4, -8, -7, c, 2).line(-8, -7, -8, -12, c, 2);
    s.earL.poly([[-6, -18], [-5.5, -24], [-1.5, -20]], c);
    s.earR.poly([[3, -20.5], [6.5, -24], [7.5, -17.5]], c);
    if (s.front) s.earR.dot(6, -21, "#ff9bd2");
    head(s, c);
    eyes(s);
    if (s.front) s.head.dot(4, -13, "#ff6b9a");
    cheeks(s);
  },
  skull(s, c) {
    s.legL.rect(-4, -3, 2, 3, "#e9ecff");
    s.legR.rect(1, -3, 2, 3, "#e9ecff");
    s.body.oval(0, -6, 5, 4.3, shade(c, 0.55));
    for (const y of [-8, -6]) s.over.rect(-2, y, 5, 1, "#e9ecff", true);
    head(s, "#f2f0e6");
    if (s.front) {
      s.head.rect(1, -18, 2, 2, INK, true).rect(4, -18, 2, 2, INK, true);
      s.head.dot(4, -15, INK);
      for (const x of [1, 3, 5]) s.head.dot(x, -12, INK);
    } else s.head.dot(-2, -19, "#cfcabb").dot(-1, -18, "#cfcabb");
  },
  mushroom(s, c) {
    biped(s, "#f2d7c2");
    head(s, "#f7e3d3");
    // Chapéu: metade de cima de uma elipse larga, com bolinhas.
    s.head.oval(0.5, -17, 9.5, 6, c, { maxY: -16 });
    for (const [x, y] of [[-5, -18], [0, -21], [5, -18]] as const) s.head.rect(x, y, 2, 2, "#f7e3d3", true);
    eyes(s, -14, [2, 4]);
    cheeks(s, -12, [1, 5]);
  },
  crow(s, c) {
    biped(s, "#2b2650", "#ffb020");
    s.arm.oval(-3, -6, 2, 3.5, "#3a3470");
    head(s, "#2b2650");
    s.head.rect(-4, -22, 9, 1, c, true); // topete na cor da pessoa
    if (s.front) {
      s.head.poly([[6, -18], [11, -16], [6, -14]], "#ffd36b");
      s.head.dot(3, -18, "#e9ecff").dot(3, -17, INK);
    } else s.head.poly([[6.5, -18], [9, -16.5], [6.5, -15]], "#ffd36b");
  },
  kid(s, c) {
    biped(s, c, "#2b2650");
    head(s, "#f7d2b5");
    const hair = shade(c, 0.45);
    if (s.front) {
      s.head.oval(0, -18, 7.5, 4, hair, { maxY: -18, dark: false });
      s.head.rect(-6, -18, 3, 4, hair, true);
    } else s.head.oval(0.5, -16, 7.5, 5.5, hair, { maxY: -12, dark: false });
    eyes(s, -15, [2, 5]);
    cheeks(s, -12, [1, 6]);
  },
  frog(s, c) {
    biped(s, shade(c, 0.85), shade(c, 0.55));
    if (s.front) s.over.oval(1, -6, 2.5, 2.5, "#f4ffe0", { dark: false, light: false }, true);
    for (const x of [-2.5, 4]) s.earL.oval(x, -19, 2.8, 2.8, c);
    head(s, c);
    if (s.front) {
      for (const x of [-3, 4]) s.head.dot(x, -20, "#fff").dot(x + 1, -20, "#fff").dot(x + 1, -19, INK).dot(x, -19, "#fff");
      s.head.rect(1, -12, 6, 1, INK, true);
      cheeks(s, -13, [0, 7]);
    }
  },
  chicken(s, c) {
    s.legL.rect(-3, -3, 1, 3, "#ffa53b").rect(-4, -1, 2, 1, "#ffa53b");
    s.legR.rect(2, -3, 1, 3, "#ffa53b").rect(2, -1, 2, 1, "#ffa53b");
    s.tail.poly([[-4, -6], [-9, -12], [-8, -7], [-10, -9], [-6, -3]], "#fbf7ee");
    s.body.oval(0, -6, 5.5, 4.5, "#fbf7ee");
    s.earL.poly([[-2, -21], [-1, -24], [1, -22], [2, -25], [4, -21]], "#ff4f6d");
    head(s, "#fbf7ee");
    s.over.rect(-5, -11, 11, 2, c).rect(-6, -10, 2, 4, c);
    if (s.front) {
      s.head.poly([[6, -17], [10, -15.5], [6, -14]], "#ffb020");
      s.head.dot(6, -13, "#ff4f6d").dot(6, -12, "#ff4f6d");
      eyes(s, -18, [2, 4]);
    } else s.head.dot(7, -16, "#ffb020");
  },
  panda(s, c) {
    biped(s, c, INK);
    for (const x of [-5.5, 5]) s.earL.oval(x, -20, 2.3, 2.3, "#2a2440", { light: false });
    head(s, "#f7f5ef");
    if (s.front) {
      s.head.rect(1, -17, 2, 3, "#2a2440", true).rect(4, -17, 2, 3, "#2a2440", true);
      s.head.dot(2, -16, "#fff").dot(5, -16, "#fff");
      s.head.dot(4, -13, INK);
      cheeks(s, -12, [0, 7]);
    }
  },
  bear(s, c) {
    biped(s, shade(c, 0.8));
    for (const x of [-5.5, 5]) s.earL.oval(x, -20.5, 2.5, 2.5, c);
    if (s.front) s.earL.dot(5, -21, shade(c, 0.6));
    head(s, c);
    if (s.front) {
      s.head.oval(4, -12.5, 2.8, 2, "#f6e3cf", { dark: false, light: false }, true);
      s.head.dot(5, -13, INK).dot(6, -13, INK);
    }
    eyes(s, -17, [1, 5]);
  },
  shark(s, c) {
    s.legL.rect(-4, -3, 2, 3, shade(c, 0.6));
    s.legR.rect(1, -3, 2, 3, shade(c, 0.6));
    s.tail.poly([[-5, -5], [-10, -11], [-9, -4], [-11, -1], [-5, -2]], shade(c, 0.85));
    s.earL.poly([[-1, -21], [2, -27], [4.5, -20]], shade(c, 0.9)); // barbatana
    s.head.oval(0.5, -11.5, 7, 10.5, c);
    s.arm.poly([[-5, -10], [-9, -5], [-4, -6]], shade(c, 0.8));
    if (s.front) {
      s.head.oval(3, -7, 3.5, 4.5, "#eef6ff", { dark: false, light: false }, true);
      s.head.dot(3, -16, INK).dot(6, -16, INK);
      s.head.rect(2, -13, 5, 1, "#3b1030", true).dot(3, -12, "#fff").dot(5, -12, "#fff");
      cheeks(s, -14, [2, 7]);
    }
  },
  bunny(s, c) {
    biped(s, c);
    s.earL.oval(-2.5, -24, 1.8, 5, c);
    s.earR.oval(2.5, -24.5, 1.8, 5, c);
    if (s.front) s.earR.rect(2, -27, 1, 5, "#ff9bd2", true);
    head(s, c);
    eyes(s, -16, [2, 5]);
    if (s.front) s.head.dot(5, -13, "#ff6b9a").dot(5, -12, "#fff");
    cheeks(s, -13, [1, 6]);
  },
  fox(s, c) {
    s.tail.oval(-7, -7, 3, 5.5, c, { dark: false }).oval(-8, -11, 2, 2, "#fff4e6", { dark: false, light: false }, true);
    biped(s, c, shade(c, 0.45));
    s.earL.poly([[-6, -18], [-5, -25], [-1, -20]], c);
    s.earR.poly([[3, -20], [7, -25], [8, -17]], c);
    if (s.front) s.earR.dot(6, -21, shade(c, 0.5));
    head(s, c);
    if (s.front) {
      s.head.poly([[1, -13], [8.5, -15], [7, -10], [2, -10]], "#fff4e6", true);
      s.head.dot(7, -14, INK);
      eyes(s, -17, [2, 5]);
    } else s.head.dot(7, -13, "#fff4e6");
  },
  penguin(s, c) {
    s.legL.rect(-4, -2, 3, 2, "#ffa53b");
    s.legR.rect(1, -2, 3, 2, "#ffa53b");
    s.body.oval(0, -7, 6, 6, "#2b2650");
    if (s.front) s.over.oval(1.5, -6, 3.5, 4.5, "#f4f6ff", { dark: false, light: false }, true);
    s.arm.oval(-5, -7, 1.6, 3.5, "#3a3470");
    head(s, "#2b2650");
    if (s.front) {
      s.head.oval(3.5, -17, 3, 2.5, "#f4f6ff", { dark: false, light: false }, true);
      s.head.dot(3, -18, INK).dot(5, -18, INK);
      s.head.poly([[6, -17], [9, -16], [6, -15]], "#ffa53b");
    }
    s.over.rect(-5, -13, 11, 2, c).rect(-6, -12, 2, 4, c);
  },
};

/** Fones de ouvido: a concha do lado que está para a tela e o arco por cima da cabeça. */
function headphones(g: Element, h: Head): void {
  const p = new Pix();
  const left = Math.floor(h.cx - h.rx) - 1;
  const cy = Math.round(h.cy);
  for (let a = 190; a <= 330; a += 6) {
    const r = (a * Math.PI) / 180;
    p.set(Math.round(h.cx + (h.rx + 0.3) * Math.cos(r) - 0.5), Math.round(h.cy + (h.ry + 0.6) * Math.sin(r) - 0.5), "#4ef0a0");
  }
  p.rect(left, cy - 3, 3, 4, "#4ef0a0").dot(left + 1, cy - 2, "#d9fff0");
  p.render(g, "phones");
}

/** Acessórios grátis do perfil, no mesmo estilo. */
function accessory(g: Element, kind: Accessory, h: Head, color: string, v: View): void {
  if (kind === "none") return;
  const p = new Pix();
  const top = h.cy - h.ry;
  if (kind === "beanie") {
    p.oval(h.cx, top + 2.5, h.rx + 0.5, 4, shade(color, 0.5), { maxY: Math.round(top + 2) });
    p.rect(Math.round(h.cx) - 1, Math.round(top) - 2, 2, 2, "#f1f2ff");
  }
  if (kind === "cap") {
    p.oval(h.cx, top + 2.5, h.rx, 4, "#ff6b6b", { maxY: Math.round(top + 2) });
    p.rect(Math.round(h.cx), Math.round(top + 2), Math.round(h.rx) + 3, 1, "#d94a4a");
  }
  if (kind === "goggles") {
    const y = Math.round(h.cy - h.ry * 0.5);
    if (v === "front") {
      p.rect(Math.floor(h.cx - h.rx), y, 3, 1, "#2b2650");
      p.oval(h.cx + 1.5, y + 0.5, 1.7, 1.7, "#6bc7ff", { dark: false }).oval(h.cx + 5, y + 0.5, 1.7, 1.7, "#6bc7ff", { dark: false });
    } else p.rect(Math.floor(h.cx - h.rx), y, Math.round(h.rx * 2), 1, "#2b2650");
  }
  p.render(g, "acc");
}

function drawView(parent: Element, species: Species, color: string, acc: Accessory, eq: Equipped, v: View): void {
  const h = HEADS[species] ?? HEADS.kid;
  const g = document.createElementNS(NS, "g");
  g.setAttribute("class", `v-${v}`);
  parent.append(g);
  const s = new Sprite(v, h);
  (draw[species] ?? draw.kid)(s, color);
  if (s.front) s.tail.render(g, "tail");
  if (eq.back && s.front) drawBackItem(g, eq, h, v);
  s.legL.render(g, "leg leg-l");
  s.legR.render(g, "leg leg-r");
  s.body.render(g, "body");
  if (!s.front) s.tail.render(g, "tail");
  s.over.render(g);
  if (eq.back && !s.front) drawBackItem(g, eq, h, v);
  s.arm.render(g, "arm");
  s.earL.render(g, "ear ear-l");
  s.earR.render(g, "ear ear-r");
  s.head.render(g, "head");
  headphones(g, h);
  if (!drawHeadItem(g, eq, h, v)) accessory(g, acc, h, color, v);
}

/** Sombra no chão em degraus de pixel, embaixo dos pés. */
function shadow(root: Element): void {
  const s = new Pix();
  s.oval(0, 0, 8.5, 2.2, "rgba(5,3,20,.3)", { dark: false, light: false });
  s.oval(0, 0, 5.5, 1.4, "rgba(5,3,20,.45)", { dark: false, light: false }, true);
  s.render(root, "shadow", false);
}

/** Monta um bicho. Os pés ficam em (0, 0); começa de frente. Troque com setView. */
export function createCharacter(species: Species, color: string, acc: Accessory, eq: Equipped = {}): SVGGElement {
  const root = document.createElementNS(NS, "g") as SVGGElement;
  root.setAttribute("class", "char px");
  root.setAttribute("data-view", "front");
  shadow(root);
  const h = HEADS[species] ?? HEADS.kid;
  if (eq.aura) drawAura(root, eq, h);
  drawPet(root, eq);
  const bob = document.createElementNS(NS, "g");
  bob.setAttribute("class", "bob");
  root.append(bob);
  drawView(bob, species, color, acc, eq, "front");
  drawView(bob, species, color, acc, eq, "back");
  return root;
}

/** Mostra o bicho de frente (andando para baixo na tela) ou de costas (andando para cima). */
export function setView(char: Element, view: View): void {
  if (char.getAttribute("data-view") !== view) char.setAttribute("data-view", view);
}
