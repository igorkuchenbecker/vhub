// Medalhas de curtidas recebidas (ADR 0015): marcos fixos 10, 50, 100, 500, 1.000, 5.000...
// Curtida = woot de outra pessoa numa faixa sua (como DJ ou num pedido seu que tocou).

/** Marcos em ordem: 1 e 5 vezes cada potência de 10, a partir de 10. */
export const MEDALS: readonly number[] = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 1 : 5) * 10 ** (1 + Math.floor(i / 2)));

/** A maior medalha alcançada com `likes` curtidas, ou 0 se ainda não tem nenhuma. */
export function medalFor(likes: number): number {
  let m = 0;
  for (const v of MEDALS) if (likes >= v) m = v;
  return m;
}

/** O próximo marco depois de `likes`. */
export function nextMedal(likes: number): number {
  return MEDALS.find((v) => v > likes) ?? MEDALS[MEDALS.length - 1]!;
}

/** "10", "500", "1 mil", "5 mil", "10 mil", "1 mi"... */
export function medalLabel(v: number): string {
  if (v >= 1e9) return `${v / 1e9} bi`;
  if (v >= 1e6) return `${v / 1e6} mi`;
  if (v >= 1e3) return `${v / 1e3} mil`;
  return String(v);
}
