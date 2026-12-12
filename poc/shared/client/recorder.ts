// Registra amostras de sincronização e exporta CSV. Também expõe as amostras
// em window.__vhub para os scripts de medição automatizada.

export interface SyncSample {
  /** Relógio do servidor estimado (ms). */
  serverNow: number;
  trackId: string;
  expected: number;
  actual: number;
  drift: number;
  action: string;
  rate: number;
}

export class Recorder {
  samples: SyncSample[] = [];
  events: { serverNow: number; event: string }[] = [];

  constructor() {
    (window as unknown as { __vhub: Recorder }).__vhub = this;
  }

  add(s: SyncSample): void {
    this.samples.push(s);
    if (this.samples.length > 50_000) this.samples.shift();
  }

  mark(serverNow: number, event: string): void {
    this.events.push({ serverNow, event });
  }

  csv(): string {
    const head = "serverNow,trackId,expected,actual,drift,action,rate";
    const rows = this.samples.map((s) =>
      [s.serverNow.toFixed(1), s.trackId, s.expected.toFixed(1), s.actual.toFixed(1), s.drift.toFixed(1), s.action, s.rate.toFixed(3)].join(","),
    );
    return [head, ...rows].join("\n");
  }

  download(name: string): void {
    const blob = new Blob([this.csv()], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
  }
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i]!;
}
