// Espaço 2D da pista (abaixo do telão). O cliente envia apenas o destino; o servidor
// valida e repassa. Posições são "perdíveis": a última sempre vence.

export interface RoomBounds {
  width: number;
  height: number;
  /** Retângulos onde ninguém pode ficar (móveis, paredes). */
  blocked: { x: number; y: number; w: number; h: number }[];
}

export const DEFAULT_BOUNDS: RoomBounds = {
  width: 960,
  height: 440,
  blocked: [
    { x: 380, y: 0, w: 200, h: 90 }, // cabine de DJ
    { x: 40, y: 340, w: 220, h: 90 }, // sofá
  ],
};

export const AVATAR_RADIUS = 18;

export function clampDestination(
  x: number,
  y: number,
  bounds: RoomBounds = DEFAULT_BOUNDS,
): { x: number; y: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const cx = Math.min(Math.max(x, AVATAR_RADIUS), bounds.width - AVATAR_RADIUS);
  const cy = Math.min(Math.max(y, AVATAR_RADIUS), bounds.height - AVATAR_RADIUS);
  for (const b of bounds.blocked) {
    if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) return null;
  }
  return { x: Math.round(cx), y: Math.round(cy) };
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
