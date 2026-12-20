// Trocas entre pessoas (ADR 0019). Cada sala tem um balcão: duas pessoas com perfil salvo abrem uma
// troca, cada uma oferece itens que tem e confirma. Mudar qualquer oferta desfaz as duas confirmações;
// com as duas confirmadas, o banco troca os donos numa transação só. Sem pontos nem dinheiro na troca.
import { COSMETIC_BY_ID } from "../shared/cosmetics.ts";
import { furniId, isFurniItem } from "../shared/furniture.ts";

export { isFurniItem };
import { MAX_TRADE_ITEMS, type Action, type RejectReason, type TradeResult, type TradeView } from "../shared/protocol.ts";
import { newSecret, type Out } from "./room.ts";

export interface TradeDeps {
  /** Perfil salvo que está nesta vaga agora, ou null. */
  profileOf(memberId: string): string | null;
  isConnected(memberId: string): boolean;
  owned(profileId: string): ReadonlySet<string>;
  /** Móveis guardados (fora de qualquer sala) do perfil, id → tipo (ADR 0020). */
  storedFurni(profileId: string): ReadonlyMap<string, string>;
  /** Troca os donos no banco; false se algum item já não era de quem ofereceu. */
  commit(profileA: string, itemsA: readonly string[], profileB: string, itemsB: readonly string[]): boolean;
}

export interface TradeDone {
  a: string;
  itemsA: string[];
  b: string;
  itemsB: string[];
}

export type TradeAction = Extract<Action, { type: "trade-open" | "trade-offer" | "trade-ready" | "trade-cancel" }>;

export function isTradeAction(a: { type?: unknown } | null | undefined): a is TradeAction {
  return typeof a?.type === "string" && a.type.startsWith("trade-");
}

export class TradeDesk {
  private byMember = new Map<string, TradeView>();
  private readonly deps: TradeDeps;

  constructor(deps: TradeDeps) {
    this.deps = deps;
  }

  get(memberId: string): TradeView | null {
    return this.byMember.get(memberId) ?? null;
  }

  act(memberId: string, action: TradeAction): { out: Out[]; done?: TradeDone } | { reject: RejectReason } {
    const t = this.byMember.get(memberId);
    switch (action.type) {
      case "trade-open": {
        const other = action.with;
        if (typeof other !== "string" || other === memberId || !this.deps.isConnected(other)) return { reject: "invalid" };
        if (!this.deps.profileOf(memberId) || !this.deps.profileOf(other)) return { reject: "unavailable" };
        if (t || this.byMember.has(other)) return { reject: "unavailable" };
        const trade: TradeView = { id: newSecret(6), a: { memberId, items: [], ready: false }, b: { memberId: other, items: [], ready: false } };
        this.byMember.set(memberId, trade);
        this.byMember.set(other, trade);
        return { out: this.show(trade) };
      }
      case "trade-offer": {
        if (!t) return { reject: "invalid" };
        const items = action.items;
        if (!Array.isArray(items) || items.length > MAX_TRADE_ITEMS || new Set(items).size !== items.length) return { reject: "invalid" };
        const pid = this.deps.profileOf(memberId);
        if (!pid) return { reject: "unavailable" };
        const owned = this.deps.owned(pid);
        const furni = this.deps.storedFurni(pid);
        const mine = (i: unknown) =>
          typeof i === "string" && (isFurniItem(i) ? furni.get(furniId(i)) === i.split(":")[1] : COSMETIC_BY_ID.has(i) && owned.has(i));
        if (!items.every(mine)) return { reject: "forbidden" };
        side(t, memberId).items = [...items];
        t.a.ready = t.b.ready = false;
        return { out: this.show(t) };
      }
      case "trade-ready": {
        if (!t || typeof action.ready !== "boolean") return { reject: "invalid" };
        if (action.ready && !t.a.items.length && !t.b.items.length) return { reject: "invalid" };
        side(t, memberId).ready = action.ready;
        if (!t.a.ready || !t.b.ready) return { out: this.show(t) };
        const pa = this.deps.profileOf(t.a.memberId);
        const pb = this.deps.profileOf(t.b.memberId);
        const ok = Boolean(pa && pb && this.deps.commit(pa, t.a.items, pb, t.b.items));
        this.end(t);
        const out = this.closed(t, ok ? "done" : "failed");
        return ok ? { out, done: { a: t.a.memberId, itemsA: t.a.items, b: t.b.memberId, itemsB: t.b.items } } : { out };
      }
      case "trade-cancel": {
        if (!t) return { out: [] };
        this.end(t);
        return { out: this.closed(t, "cancelled") };
      }
      default:
        return { reject: "invalid" };
    }
  }

  /** Quem saiu da sala (ou caiu) desfaz a troca em que estava. */
  leave(memberId: string): Out[] {
    const t = this.byMember.get(memberId);
    if (!t) return [];
    this.end(t);
    const other = t.a.memberId === memberId ? t.b.memberId : t.a.memberId;
    return [{ to: other, msg: { type: "trade", trade: null, result: "left" } }];
  }

  private end(t: TradeView): void {
    this.byMember.delete(t.a.memberId);
    this.byMember.delete(t.b.memberId);
  }

  private show(t: TradeView): Out[] {
    return [t.a.memberId, t.b.memberId].map((to) => ({ to, msg: { type: "trade", trade: structuredClone(t) } }));
  }

  private closed(t: TradeView, result: TradeResult): Out[] {
    return [t.a.memberId, t.b.memberId].map((to) => ({ to, msg: { type: "trade", trade: null, result } }));
  }
}

function side(t: TradeView, memberId: string) {
  return t.a.memberId === memberId ? t.a : t.b;
}
