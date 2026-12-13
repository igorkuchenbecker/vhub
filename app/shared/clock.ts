// Estimativa da diferença entre o relógio do cliente e o do servidor.
// Mesmo princípio do NTP: para cada ping medimos t0 (envio, cliente),
// ts (servidor) e t1 (resposta, cliente). Supondo ida e volta simétricas,
// offset = ts - (t0 + t1) / 2. Amostras com menor RTT são as mais confiáveis.

export interface ClockSample {
  t0: number;
  ts: number;
  t1: number;
}

export interface ClockEstimate {
  /** Somar ao relógio local para obter o relógio do servidor (ms). */
  offset: number;
  /** RTT da amostra escolhida (ms). */
  rtt: number;
  samples: number;
}

export function sampleOffset(s: ClockSample): { offset: number; rtt: number } {
  const rtt = s.t1 - s.t0;
  return { offset: s.ts - (s.t0 + s.t1) / 2, rtt };
}

/**
 * Escolhe o offset das amostras com menor RTT. Usa a mediana do terço
 * mais rápido, para não depender de uma única amostra sortuda.
 */
export function estimateOffset(samples: readonly ClockSample[]): ClockEstimate | null {
  const valid = samples.filter((s) => s.t1 >= s.t0);
  if (valid.length === 0) return null;
  const measured = valid.map(sampleOffset).sort((a, b) => a.rtt - b.rtt);
  const best = measured.slice(0, Math.max(1, Math.ceil(measured.length / 3)));
  const offsets = best.map((m) => m.offset).sort((a, b) => a - b);
  const mid = Math.floor(offsets.length / 2);
  const offset =
    offsets.length % 2 === 1 ? offsets[mid]! : (offsets[mid - 1]! + offsets[mid]!) / 2;
  return { offset, rtt: best[0]!.rtt, samples: valid.length };
}
