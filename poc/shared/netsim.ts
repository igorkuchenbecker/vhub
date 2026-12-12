// Simulador de rede ruim, aplicado por conexão no servidor.
// Atrasa cada mensagem em delay + jitter aleatório, mas preserva a ordem,
// como o TCP real (WebSocket nunca entrega fora de ordem).

export interface NetSimConfig {
  /** Atraso fixo de ida (ms), aplicado em cada sentido. */
  delay: number;
  /** Variação máxima adicional (ms), uniforme em [0, jitter]. */
  jitter: number;
}

export class OrderedDelayQueue {
  private lastDue = 0;
  private readonly cfg: NetSimConfig;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly schedule: (fn: () => void, ms: number) => void;

  constructor(
    cfg: NetSimConfig,
    now: () => number = Date.now,
    random: () => number = Math.random,
    schedule: (fn: () => void, ms: number) => void = (fn, ms) => {
      setTimeout(fn, ms);
    },
  ) {
    this.cfg = cfg;
    this.now = now;
    this.random = random;
    this.schedule = schedule;
  }

  /** Calcula quando a próxima mensagem sai. Nunca antes da anterior. */
  nextDue(): number {
    const want = this.now() + this.cfg.delay + this.random() * this.cfg.jitter;
    this.lastDue = Math.max(this.lastDue, want);
    return this.lastDue;
  }

  push(fn: () => void): void {
    if (this.cfg.delay <= 0 && this.cfg.jitter <= 0) {
      fn();
      return;
    }
    const due = this.nextDue();
    this.schedule(fn, Math.max(0, due - this.now()));
  }
}

export function parseNetSim(params: URLSearchParams): NetSimConfig {
  const num = (k: string) => {
    const v = Number(params.get(k) ?? 0);
    return Number.isFinite(v) && v >= 0 ? Math.min(v, 5000) : 0;
  };
  return { delay: num("delay"), jitter: num("jitter") };
}
