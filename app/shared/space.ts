// Espaço 2D da pista (abaixo do telão). O cliente envia apenas o destino; o servidor
// valida e repassa. Posições são "perdíveis": a última sempre vence.

export interface RoomBounds {
  width: number;
  height: number;
  /** Retângulos onde ninguém pode ficar (móveis, paredes). */
  blocked: { x: number; y: number; w: number; h: number }[];
}

/**
 * Até aqui, a arte de fundo mostra o palco, a mesa do DJ, as caixas de som e os camarotes
 * (web/scene-art.ts). Com o raio do boneco, ninguém pisa acima de FLOOR_TOP + AVATAR_RADIUS.
 */
export const FLOOR_TOP = 150;

export const DEFAULT_BOUNDS: RoomBounds = {
  width: 960,
  height: 440,
  blocked: [
    { x: 0, y: 0, w: 960, h: FLOOR_TOP }, // fundo da pista: palco, cabine de DJ e caixas de som
  ],
};

export const AVATAR_RADIUS = 18;
/** Folga embaixo para o nome (desenhado abaixo dos pés) não ser cortado pela borda da pista. */
export const BOTTOM_MARGIN = 44;

export function clampDestination(
  x: number,
  y: number,
  bounds: RoomBounds = DEFAULT_BOUNDS,
): { x: number; y: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const r = AVATAR_RADIUS;
  const clampX = (v: number) => Math.min(Math.max(v, r), bounds.width - r);
  const clampY = (v: number) => Math.min(Math.max(v, r), bounds.height - BOTTOM_MARGIN);
  let cx = clampX(x);
  let cy = clampY(y);
  // Clique em cima de um móvel: vai até a borda livre mais próxima dele (com folga do raio).
  for (const b of bounds.blocked) {
    const x0 = b.x - r, x1 = b.x + b.w + r, y0 = b.y - r, y1 = b.y + b.h + r;
    if (cx <= x0 || cx >= x1 || cy <= y0 || cy >= y1) continue;
    const options = [
      { x: x0, y: cy, d: cx - x0 },
      { x: x1, y: cy, d: x1 - cx },
      { x: cx, y: y0, d: cy - y0 },
      { x: cx, y: y1, d: y1 - cy },
    ].filter((o) => o.x >= r && o.x <= bounds.width - r && o.y >= r && o.y <= bounds.height - BOTTOM_MARGIN);
    options.sort((a, b2) => a.d - b2.d);
    const best = options[0];
    if (!best) return null;
    cx = best.x;
    cy = best.y;
  }
  for (const b of bounds.blocked) {
    if (cx > b.x - r && cx < b.x + b.w + r && cy > b.y - r && cy < b.y + b.h + r) return null;
  }
  return { x: Math.round(cx), y: Math.round(cy) };
}

/**
 * Afasta visualmente quem está no mesmo lugar, para ninguém ficar "dentro" de outro.
 * Só desenho: a posição oficial continua a do servidor. Determinístico (ordem dos ids).
 */
export function separate(
  points: { id: string; x: number; y: number }[],
  minDist = AVATAR_RADIUS * 3.3,
  iterations = 4,
): Map<string, { x: number; y: number }> {
  const ps = points.map((p) => ({ ...p })).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i]!, b = ps[j]!;
        // Profundidade conta menos que largura: a pista é vista de cima, em perspectiva.
        let dx = b.x - a.x;
        let dy = (b.y - a.y) * 1.6;
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 0.01) {
          dx = 1; // mesmo ponto: abre para os lados, sempre na mesma direção
          dy = 0;
          d = 1;
        }
        const push = (minDist - d) / 2;
        const ux = dx / d, uy = dy / d / 1.6;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
      }
    }
  }
  return new Map(ps.map((p) => [p.id, { x: p.x, y: p.y }]));
}

/** Velocidade de caminhada em px/s, usada por todos os clientes para animar igual. */
export const WALK_SPEED = 160;

/** Posição interpolada de quem saiu de `from` em `t0` rumo a `to`. */
export function positionAt(
  from: { x: number; y: number },
  to: { x: number; y: number },
  t0: number,
  now: number,
): { x: number; y: number } {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist === 0) return { ...to };
  const travelled = (Math.max(0, now - t0) / 1000) * WALK_SPEED;
  if (travelled >= dist) return { ...to };
  const k = travelled / dist;
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}
