// Decide como o player local deve corrigir a diferença entre a posição real
// e a posição esperada. Pequenos desvios: ajuste de velocidade (inaudível).
// Grandes desvios: salto (audível, mas raro).

export interface SyncPolicy {
  /** Abaixo disso (ms) não mexe em nada. */
  deadband: number;
  /** Acima disso (ms) salta direto para a posição esperada. */
  seekThreshold: number;
  /** Sem controle de velocidade (ex.: YouTube), só salta acima disso (ms), para não saltar o tempo todo. */
  noRateSeekThreshold: number;
  /** Máxima variação de velocidade, ex.: 0.05 = de 0.95x a 1.05x. */
  maxRateDelta: number;
  /** Tempo (ms) em que o ajuste de velocidade tenta zerar o desvio. */
  convergeWindow: number;
}

export const DEFAULT_POLICY: SyncPolicy = {
  deadband: 15,
  seekThreshold: 200,
  noRateSeekThreshold: 200,
  maxRateDelta: 0.05,
  convergeWindow: 2000,
};

export type Correction =
  | { kind: "none"; rate: 1 }
  | { kind: "rate"; rate: number }
  | { kind: "seek"; to: number; rate: 1 };

/** drift = real - esperado (ms). Positivo: cliente adiantado. */
export function decideCorrection(
  actual: number,
  expected: number,
  policy: SyncPolicy = DEFAULT_POLICY,
  canChangeRate = true,
): Correction {
  const drift = actual - expected;
  const abs = Math.abs(drift);
  if (abs <= policy.deadband) return { kind: "none", rate: 1 };
  if (!canChangeRate) {
    return abs < policy.noRateSeekThreshold ? { kind: "none", rate: 1 } : { kind: "seek", to: expected, rate: 1 };
  }
  if (abs >= policy.seekThreshold) return { kind: "seek", to: expected, rate: 1 };
  const delta = Math.min(policy.maxRateDelta, abs / policy.convergeWindow);
  return { kind: "rate", rate: drift > 0 ? 1 - delta : 1 + delta };
}
