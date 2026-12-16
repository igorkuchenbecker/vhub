// Limite de frequência por janela deslizante. Uma instância por pessoa e por tipo de ação.

export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private hits: number[] = [];

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /** Registra a tentativa e diz se ela cabe no limite. */
  allow(now: number): boolean {
    const since = now - this.windowMs;
    while (this.hits.length > 0 && this.hits[0]! <= since) this.hits.shift();
    if (this.hits.length >= this.limit) return false;
    this.hits.push(now);
    return true;
  }
}

export const LIMITS = {
  chat: [5, 5_000],
  react: [10, 10_000],
  move: [10, 1_000],
  profile: [6, 15_000], // a loja troca vários itens seguidos (ADR 0012)
  other: [20, 5_000],
} as const satisfies Record<string, readonly [number, number]>;

export type LimitKind = keyof typeof LIMITS;

export function makeLimiters(): Record<LimitKind, RateLimiter> {
  return {
    chat: new RateLimiter(...LIMITS.chat),
    react: new RateLimiter(...LIMITS.react),
    move: new RateLimiter(...LIMITS.move),
    profile: new RateLimiter(...LIMITS.profile),
    other: new RateLimiter(...LIMITS.other),
  };
}
