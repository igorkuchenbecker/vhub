// Pixel art desenhada por código (ADR 0021): uma grade de "pixels grandes" que vira poucos <path> no SVG,
// um por cor. Cada camada recebe contorno escuro automático, como num sprite feito à mão.
// Coordenadas em pixels da arte: x para a direita, y para baixo; os pés ficam na linha y = 0
// (a última fileira desenhada é y = -1). Arte original do vhub, licença do código (AGPL-3.0-only).

/** Tamanho de um pixel da arte em unidades da cena. */
export const PX = 2.5;
/** Tinta do contorno, a mesma dos móveis e do cenário. */
export const INK = "#16122b";

const NS = "http://www.w3.org/2000/svg";
const key = (x: number, y: number) => `${x},${y}`;

/** Clareia (k > 1) ou escurece (k < 1) uma cor #rrggbb e devolve outra #rrggbb. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = (s: number) => {
    const v = (n >> s) & 255;
    const out = k <= 1 ? v * k : v + (255 - v) * (k - 1);
    return Math.max(0, Math.min(255, Math.round(out))).toString(16).padStart(2, "0");
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

export interface OvalOpts {
  /** Cor das fileiras de baixo (sombra). Padrão: a cor escurecida. */
  dark?: string | false;
  /** Cor do canto de cima à esquerda (brilho). Padrão: a cor clareada. */
  light?: string | false;
  /** Não desenha fileiras abaixo de y (corta a forma, ex.: chapéu do cogumelo). */
  maxY?: number;
  /** Não desenha fileiras acima de y. */
  minY?: number;
}

/** Uma camada de pixels. `fill` recebe contorno; `dot` (detalhe) fica por cima e não conta para o contorno. */
export class Pix {
  readonly fill = new Map<string, string>();
  readonly detail = new Map<string, string>();

  set(x: number, y: number, c: string): this {
    this.fill.set(key(x, y), c);
    return this;
  }
  dot(x: number, y: number, c: string): this {
    this.detail.set(key(x, y), c);
    return this;
  }
  rect(x: number, y: number, w: number, h: number, c: string, asDetail = false): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) asDetail ? this.dot(x + i, y + j, c) : this.set(x + i, y + j, c);
    return this;
  }

  /** Elipse com centro (cx, cy) e raios em pixels; sombra embaixo e brilho em cima à esquerda. */
  oval(cx: number, cy: number, rx: number, ry: number, c: string, o: OvalOpts = {}, asDetail = false): this {
    const dark = o.dark === undefined ? shade(c, 0.78) : o.dark;
    const light = o.light === undefined ? shade(c, 1.35) : o.light;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      if (o.maxY !== undefined && y > o.maxY) continue;
      if (o.minY !== undefined && y < o.minY) continue;
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        let col = c;
        if (dark && ny > 0.45 && d > 0.25) col = dark;
        else if (light && nx < -0.15 && ny < -0.3 && d > 0.2 && d < 0.75) col = light;
        asDetail ? this.dot(x, y, col) : this.set(x, y, col);
      }
    }
    return this;
  }

  /** Polígono pelos vértices (em pixels); pinta os pixels cujo centro cai dentro. */
  poly(points: [number, number][], c: string, asDetail = false): this {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
        if (inside(x + 0.5, y + 0.5, points)) asDetail ? this.dot(x, y, c) : this.set(x, y, c);
      }
    }
    return this;
  }

  /** Traço grosso de (x0, y0) até (x1, y1), carimbando quadrados de lado w. */
  line(x0: number, y0: number, x1: number, y1: number, c: string, w = 2, asDetail = false): this {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n - w / 2);
      const y = Math.round(y0 + ((y1 - y0) * i) / n - w / 2);
      this.rect(x, y, w, w, c, asDetail);
    }
    return this;
  }

  /** Todos os pixels da camada, com o contorno (se pedido) e os detalhes por cima. */
  cells(outline = true): Map<string, string> {
    const out = new Map<string, string>();
    if (outline) {
      for (const k of this.fill.keys()) {
        const [x, y] = k.split(",").map(Number) as [number, number];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const n = key(x + dx, y + dy);
          if (!this.fill.has(n)) out.set(n, INK);
        }
      }
    }
    for (const [k, c] of this.fill) out.set(k, c);
    for (const [k, c] of this.detail) out.set(k, c);
    return out;
  }

  /** Desenha a camada num <g>: um <path> por cor, com as fileiras de pixels emendadas. */
  render(parent: Element, cls = "", outline = true): SVGGElement {
    const g = document.createElementNS(NS, "g") as SVGGElement;
    if (cls) g.setAttribute("class", cls);
    for (const [color, d] of toPaths(this.cells(outline))) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("fill", color);
      g.append(p);
    }
    parent.append(g);
    return g;
  }
}

function inside(x: number, y: number, pts: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Junta pixels vizinhos da mesma cor numa mesma fileira e devolve o "d" de um <path> por cor. */
export function toPaths(cells: Map<string, string>): Map<string, string> {
  const rows = new Map<number, Map<number, string>>();
  for (const [k, c] of cells) {
    const [x, y] = k.split(",").map(Number) as [number, number];
    if (!rows.has(y)) rows.set(y, new Map());
    rows.get(y)!.set(x, c);
  }
  const byColor = new Map<string, string[]>();
  const f = (n: number) => +(n * PX).toFixed(2);
  for (const [y, row] of rows) {
    const xs = [...row.keys()].sort((a, b) => a - b);
    let i = 0;
    while (i < xs.length) {
      const x0 = xs[i]!;
      const c = row.get(x0)!;
      let x1 = x0;
      while (i + 1 < xs.length && xs[i + 1] === x1 + 1 && row.get(xs[i + 1]!) === c) x1 = xs[++i]!;
      i++;
      if (!byColor.has(c)) byColor.set(c, []);
      byColor.get(c)!.push(`M${f(x0)} ${f(y)}h${f(x1 - x0 + 1)}v${PX}h${f(-(x1 - x0 + 1))}z`);
    }
  }
  return new Map([...byColor].map(([c, parts]) => [c, parts.join("")]));
}
