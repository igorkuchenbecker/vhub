// Contas de XP de uma pessoa na sala (ADR 0010). Puro: o `now` vem de fora.
// Só o servidor dá XP; o cliente nunca informa quanto ganhou.
import { XP_RULES, xpDay, type XpReason } from "../shared/xp.ts";

/** O que fica guardado no perfil que dura (ADR 0011): total e tetos do dia, para valerem entre visitas. */
export interface XpSnapshot {
  total: number;
  day: number;
  today: number;
  timeToday: number;
}

export class SeatXp {
  total = 0;
  private lastActive: number;
  private nextTimeAt: number;
  private day: number;
  private today = 0;
  private timeToday = 0;
  private requestTimes: number[] = [];
  private readonly scale: number;

  /** `scale` < 1 encurta os tempos (5 min viram 10 s com 1/30) para testar sem esperar. */
  constructor(now: number, scale = 1) {
    this.scale = scale;
    this.lastActive = now;
    this.nextTimeAt = now + XP_RULES.timeStepMs * scale;
    this.day = xpDay(now);
  }

  snapshot(): XpSnapshot {
    return { total: this.total, day: this.day, today: this.today, timeToday: this.timeToday };
  }

  /** Continua de onde o perfil salvo parou. Um dia diferente do de hoje zera os tetos no próximo ganho. */
  restore(s: XpSnapshot): void {
    this.total = Math.max(0, Math.floor(s.total));
    this.day = s.day;
    this.today = Math.max(0, s.today);
    this.timeToday = Math.max(0, s.timeToday);
  }

  /** A pessoa fez algo na sala (falou, reagiu, votou, pediu, andou). */
  touch(now: number): void {
    this.lastActive = now;
  }

  /**
   * Chamado no tick da sala. A cada passo de tempo, dá XP se a pessoa esteve ativa na janela e
   * havia gente suficiente. Devolve quanto deu (0 se nada).
   */
  tickTime(now: number, eligible: boolean): number {
    if (now < this.nextTimeAt) return 0;
    this.nextTimeAt = now + XP_RULES.timeStepMs * this.scale;
    const active = now - this.lastActive <= XP_RULES.activeWindowMs * this.scale;
    if (!eligible || !active) return 0;
    this.rollDay(now);
    const room = Math.max(0, XP_RULES.timeDailyCap - this.timeToday);
    const amount = this.add(Math.min(XP_RULES.timeAmount, room), now);
    this.timeToday += amount;
    return amount;
  }

  /** Um pedido desta pessoa começou a tocar. Limite de `requestPerHour` por hora. */
  requestPlayed(now: number): number {
    const hour = 3_600_000 * this.scale;
    this.requestTimes = this.requestTimes.filter((t) => now - t < hour);
    if (this.requestTimes.length >= XP_RULES.requestPerHour) return 0;
    this.requestTimes.push(now);
    return this.add(XP_RULES.requestAmount, now);
  }

  /** Woots de outras pessoas na faixa que esta pessoa tocou como DJ. */
  wooted(count: number, now: number): number {
    return this.add(count * XP_RULES.wootAmount, now);
  }

  private add(amount: number, now: number): number {
    this.rollDay(now);
    const granted = Math.max(0, Math.min(amount, XP_RULES.dailyCap - this.today));
    this.today += granted;
    this.total += granted;
    return granted;
  }

  private rollDay(now: number): void {
    const d = xpDay(now);
    if (d !== this.day) {
      this.day = d;
      this.today = 0;
      this.timeToday = 0;
    }
  }
}

export type { XpReason };
