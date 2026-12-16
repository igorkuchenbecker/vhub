// XP e níveis (ADR 0010). Nesta versão o XP vale só pela sessão: fica na vaga da pessoa na sala e
// some quando ela sai. O XP vem do tempo na sala com atividade, nunca do tempo vendo o vídeo, e de
// coisas que outras pessoas fazem por você (woot no seu set, pedido seu que toca).

export type XpReason = "time" | "woot" | "request";

export const XP_RULES = {
  /** A cada quantos ms de sala a pessoa pode ganhar XP de tempo. */
  timeStepMs: 5 * 60_000,
  /** Conta como "na sala" quem falou, reagiu, votou, pediu ou andou dentro desta janela. */
  activeWindowMs: 10 * 60_000,
  timeAmount: 2,
  timeDailyCap: 120,
  /** Sala com menos gente que isso não dá XP de tempo. */
  minPeople: 2,
  /** Por woot de outra pessoa na faixa que você tocou como DJ. */
  wootAmount: 5,
  /** Quando um pedido seu chega a tocar. */
  requestAmount: 10,
  requestPerHour: 3,
  /** Teto de tudo somado, por dia. */
  dailyCap: 300,
} as const;

/** XP para subir do nível `level` para o seguinte: 50 × nível^1,5, arredondado. */
export function xpToNext(level: number): number {
  return Math.round(50 * level ** 1.5);
}

/** Nível a partir do XP total, com o quanto já andou dentro do nível e quanto falta. */
export function levelInfo(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= xpToNext(level)) {
    rest -= xpToNext(level);
    level++;
  }
  return { level, into: rest, need: xpToNext(level) };
}

/** Dia de calendário em Brasília (UTC−3, sem horário de verão), para os tetos diários. */
export function xpDay(now: number): number {
  return Math.floor((now - 3 * 3_600_000) / 86_400_000);
}
