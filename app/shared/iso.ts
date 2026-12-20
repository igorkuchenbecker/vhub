// Sala isométrica (ADR 0016): o chão é uma grade de ladrilhos vista na diagonal. O servidor e todos os
// clientes usam as mesmas coordenadas de ladrilho (x = coluna, y = linha) e o mesmo caminho, então
// todo mundo vê a mesma caminhada. A tela só converte ladrilho <-> pixel (toScreen / fromScreen).

/** Tamanho da grade, em ladrilhos. */
export const GRID = { cols: 12, rows: 12 } as const;

/** Ladrilho na tela: losango de TILE_W × TILE_H pixels (proporção 2:1 da arte isométrica). */
export const TILE_W = 64;
export const TILE_H = 32;
/** Canto de trás do ladrilho (0, 0), em coordenadas da cena (viewBox do index.html). */
export const ORIGIN = { x: 480, y: 40 } as const;

/** Cabine do DJ: um palco no canto de trás, embaixo do telão. Ninguém anda nem põe móvel ali. */
export const BOOTH = { x: 0, y: 0, w: 3, h: 3 } as const;

/** Velocidade de caminhada, em ladrilhos por segundo (diagonal conta √2). */
export const WALK_SPEED = 3;

export interface Tile {
  x: number;
  y: number;
}

/** Centro do ladrilho (x, y) na cena. Aceita frações (para quem está no meio de um passo). */
export function toScreen(x: number, y: number): { x: number; y: number } {
  return { x: ORIGIN.x + ((x - y) * TILE_W) / 2, y: ORIGIN.y + ((x + y + 1) * TILE_H) / 2 };
}

/** Ponto da cena -> ladrilho (frações). Arredonde para saber em qual ladrilho a pessoa clicou. */
export function fromScreen(sx: number, sy: number): { x: number; y: number } {
  const a = (sx - ORIGIN.x) / (TILE_W / 2); // x - y
  const b = (sy - ORIGIN.y) / (TILE_H / 2) - 1; // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export function inGrid(x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < GRID.cols && y < GRID.rows;
}

export function inBooth(x: number, y: number): boolean {
  return x >= BOOTH.x && y >= BOOTH.y && x < BOOTH.x + BOOTH.w && y < BOOTH.y + BOOTH.h;
}

/** Ladrilho mais perto de um ponto qualquer, dentro da grade (pode cair na cabine). */
export function nearestTile(x: number, y: number): Tile {
  const clamp = (v: number, max: number) => Math.min(Math.max(Math.round(v), 0), max - 1);
  return { x: clamp(x, GRID.cols), y: clamp(y, GRID.rows) };
}

const key = (x: number, y: number) => y * GRID.cols + x;
const STEPS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * Caminho de `from` até `to` pelos ladrilhos livres, em 8 direções, sem cortar quina de móvel.
 * Se `to` estiver ocupado ou fechado, vai até o ladrilho livre alcançável mais perto dele (`fits`
 * diz se dá para parar ali; passar por cima pode). Devolve os ladrilhos depois de `from`, terminando
 * no destino; lista vazia = já está lá. null = não há para onde ir.
 */
export function findPath(
  from: Tile,
  to: Tile,
  walkable: (x: number, y: number) => boolean,
  fits: (x: number, y: number) => boolean = walkable,
): Tile[] | null {
  const n = GRID.cols * GRID.rows;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const start = nearestTile(from.x, from.y);
  dist[key(start.x, start.y)] = 0;
  // Dijkstra simples: a grade tem 144 ladrilhos, não precisa de fila de prioridade.
  for (;;) {
    let best = -1;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i]! < Infinity && (best < 0 || dist[i]! < dist[best]!)) best = i;
    if (best < 0) break;
    done[best] = 1;
    const bx = best % GRID.cols, by = Math.floor(best / GRID.cols);
    for (const [dx, dy] of STEPS) {
      const nx = bx + dx, ny = by + dy;
      if (!inGrid(nx, ny) || !walkable(nx, ny)) continue;
      if (dx && dy && (!walkable(bx + dx, by) || !walkable(bx, by + dy))) continue; // sem cortar quina
      const d = dist[best]! + (dx && dy ? Math.SQRT2 : 1);
      const k = key(nx, ny);
      if (d < dist[k]! - 1e-9) {
        dist[k] = d;
        prev[k] = best;
      }
    }
  }
  // Destino: o pedido, se der para parar lá; senão o alcançável mais perto dele (empate: o mais perto de quem anda).
  const goal = nearestTile(to.x, to.y);
  let target = -1;
  let bestScore = Infinity;
  for (let i = 0; i < n; i++) {
    if (dist[i] === Infinity) continue;
    const x = i % GRID.cols, y = Math.floor(i / GRID.cols);
    if (!fits(x, y) && i !== key(start.x, start.y)) continue; // ficar onde está sempre é uma saída
    const score = Math.hypot(x - goal.x, y - goal.y) * 1000 + dist[i]!;
    if (score < bestScore) {
      bestScore = score;
      target = i;
    }
  }
  if (target < 0) return null;
  const path: Tile[] = [];
  for (let i = target; i !== key(start.x, start.y); i = prev[i]!) {
    if (i < 0) return null;
    path.push({ x: i % GRID.cols, y: Math.floor(i / GRID.cols) });
  }
  path.reverse();
  return path;
}

/** Comprimento do caminho que começa em `from` (pode ser fracionário) e passa pelos ladrilhos. */
function legs(from: Tile, path: readonly Tile[]): { a: Tile; b: Tile; len: number }[] {
  const out: { a: Tile; b: Tile; len: number }[] = [];
  let a = from;
  for (const b of path) {
    out.push({ a, b, len: Math.hypot(b.x - a.x, b.y - a.y) });
    a = b;
  }
  return out;
}

/**
 * Onde está quem saiu de `from` em `t0` seguindo `path`, e para que lado anda (dx, dy do trecho
 * atual; zero quando parou). Sem caminho, vai em linha reta até `to`.
 */
export function walkAt(
  from: Tile,
  path: readonly Tile[] | undefined,
  to: Tile,
  t0: number,
  now: number,
): { x: number; y: number; dx: number; dy: number } {
  const route = path && path.length ? path : [to];
  let left = (Math.max(0, now - t0) / 1000) * WALK_SPEED;
  for (const leg of legs(from, route)) {
    if (leg.len === 0) continue;
    if (left < leg.len) {
      const k = left / leg.len;
      return { x: leg.a.x + (leg.b.x - leg.a.x) * k, y: leg.a.y + (leg.b.y - leg.a.y) * k, dx: leg.b.x - leg.a.x, dy: leg.b.y - leg.a.y };
    }
    left -= leg.len;
  }
  const end = route[route.length - 1]!;
  return { x: end.x, y: end.y, dx: 0, dy: 0 };
}

/** Tempo total (ms) da caminhada. */
export function walkDuration(from: Tile, path: readonly Tile[] | undefined, to: Tile): number {
  const route = path && path.length ? path : [to];
  return (legs(from, route).reduce((s, l) => s + l.len, 0) / WALK_SPEED) * 1000;
}

/**
 * Afasta um pouco, só no desenho, quem está no mesmo ladrilho (a posição oficial é a do servidor).
 * Determinístico pela ordem dos ids, igual em todos os clientes. Unidades: ladrilhos.
 */
export function separate(points: { id: string; x: number; y: number }[], minDist = 0.42, iterations = 3): Map<string, Tile> {
  const ps = points.map((p) => ({ ...p })).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i]!, b = ps[j]!;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        // Mesmo ponto: abre para os lados da tela (x sobe, y desce), sempre do mesmo jeito.
        const [ux, uy] = d < 0.001 ? [Math.SQRT1_2, -Math.SQRT1_2] : [dx / d, dy / d];
        const push = (minDist - d) / 2;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
      }
    }
  }
  return new Map(ps.map((p) => [p.id, { x: p.x, y: p.y }]));
}

// ---------- Formatos de sala (ADR 0026) ----------

/** Formatos que o dono escolhe ao criar o quarto (e pode trocar depois). */
export const ROOM_SHAPES = ["quadrada", "l", "palco", "terraco"] as const;
export type RoomShape = (typeof ROOM_SHAPES)[number];
export const SHAPE_PT: Record<RoomShape, string> = { quadrada: "Quadrada", l: "Em L", palco: "Com palco elevado", terraco: "Terraço" };

/** Canto da frente à direita que a sala em L não tem. */
export const L_CUT = { x: 7, y: 6 } as const;
/** Palco elevado: encostado na parede da direita, longe da cabine; dá para subir e dançar, não para pôr móveis. */
export const STAGE = { x: 7, y: 0, w: 4, h: 3, lift: 20 } as const;

export const isShape = (v: unknown): v is RoomShape => (ROOM_SHAPES as readonly unknown[]).includes(v);

/** O ladrilho existe neste formato? (Sem formato = quadrada.) */
export function inShape(shape: RoomShape | undefined, x: number, y: number): boolean {
  if (!inGrid(x, y)) return false;
  if (shape === "l" && x >= L_CUT.x && y >= L_CUT.y) return false;
  return true;
}

export function onStage(shape: RoomShape | undefined, x: number, y: number): boolean {
  return shape === "palco" && x >= STAGE.x && y >= STAGE.y && x < STAGE.x + STAGE.w && y < STAGE.y + STAGE.h;
}

/** Quantos pixels o ladrilho fica acima do chão (o palco elevado sobe; o resto, zero). */
export function tileLift(shape: RoomShape | undefined, x: number, y: number): number {
  return onStage(shape, Math.round(x), Math.round(y)) ? STAGE.lift : 0;
}

/** O terraço não tem paredes, só um parapeito baixo: nada pendurado, sem papel de parede. */
export function hasWalls(shape: RoomShape | undefined): boolean {
  return shape !== "terraco";
}
