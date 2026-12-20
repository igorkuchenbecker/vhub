// Trocas (ADR 0019): janela onde cada lado marca o que oferece e confirma. O servidor confere tudo;
// mudar qualquer oferta desfaz as duas confirmações, para ninguém ser pego de surpresa.
import { COSMETIC_BY_ID, COSMETICS, SLOT_PT } from "../shared/cosmetics.ts";
import { MAX_TRADE_ITEMS, type ServerMessage, type TradeView } from "../shared/protocol.ts";
import type { RoomConnection } from "./connection.ts";
import { FURNI_BY_KIND, isFurniItem, type FurniKind } from "../shared/furniture.ts";
import { furniThumb } from "./furni-art.ts";
import { store } from "./store.ts";
import { miniSvg } from "./ui.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

const RESULT_PT = {
  done: "Troca feita! Cosméticos novos estão na Loja para equipar; móveis, na aba Móveis.",
  cancelled: "A troca foi cancelada.",
  left: "A outra pessoa saiu e a troca foi desfeita.",
  failed: "A troca não deu certo: algum item mudou de dono antes. Nada foi trocado.",
} as const;

export interface TradeWindow {
  /** Abre uma troca com essa pessoa. */
  start(memberId: string): void;
  /** Devolve true quando a mensagem era da troca (para não mostrar o aviso genérico de recusa). */
  onMessage(msg: ServerMessage): boolean;
}

export function mountTrade(conn: RoomConnection, say: (text: string) => void): TradeWindow {
  const dialog = $<HTMLDialogElement>("trade-modal");
  const status = $("trade-status");
  let trade: TradeView | null = null;
  let owned: string[] = [];
  const pending = new Set<string>();

  const act = (a: Parameters<RoomConnection["act"]>[0]) => pending.add(conn.act(a));
  const name = (id: string) => conn.members.get(id)?.name ?? "alguém";

  async function loadOwned(): Promise<void> {
    const key = store.account();
    if (!key) return;
    try {
      const res = await fetch("/api/shop/me", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(key) });
      if (res.ok) owned = ((await res.json()) as { owned: string[] }).owned;
    } catch {
      /* fica com a lista anterior */
    }
    render();
  }

  function itemRow(id: string, mine: boolean, offered: readonly string[], ownerId: string): HTMLLIElement {
    const it = COSMETIC_BY_ID.get(id);
    const furni = isFurniItem(id) ? FURNI_BY_KIND.get(id.split(":")[1] ?? "") : undefined;
    const li = document.createElement("li");
    li.className = "trade-item";
    const who = conn.members.get(ownerId); // o item no bicho de quem oferece
    if (it && who) li.append(miniSvg(who.species, who.color, who.accessory, 40, { [it.slot]: it.id }));
    if (furni) li.append(furniThumb(furni.kind as FurniKind, 40));
    const label = document.createElement("span");
    label.textContent = it ? `${it.name} · ${SLOT_PT[it.slot]}` : furni ? `${furni.name} · móvel` : "item";
    const name = it?.name ?? furni?.name ?? "item";
    if (mine) {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = offered.includes(id);
      box.disabled = !box.checked && offered.length >= MAX_TRADE_ITEMS;
      box.setAttribute("aria-label", `Oferecer ${name}`);
      box.onchange = () => {
        const next = box.checked ? [...offered, id] : offered.filter((x) => x !== id);
        act({ type: "trade-offer", items: next });
      };
      const lab = document.createElement("label");
      lab.append(box, label);
      li.append(lab);
    } else {
      li.append(label);
    }
    return li;
  }

  function render(): void {
    if (!trade) return;
    const meIsA = trade.a.memberId === conn.memberId;
    const mine = meIsA ? trade.a : trade.b;
    const theirs = meIsA ? trade.b : trade.a;
    $("trade-title").textContent = `Troca com ${name(theirs.memberId)}`;
    $("trade-their-title").textContent = `${name(theirs.memberId)} oferece`;
    // Cosméticos e móveis guardados (os que estão numa sala precisam ser recolhidos antes).
    const ordered = [
      ...COSMETICS.map((c) => c.id).filter((id) => owned.includes(id)),
      ...conn.inventory.filter((f) => f.roomId === null).map((f) => `f:${f.kind}:${f.id}`),
    ];
    const mineList = $("trade-mine");
    mineList.replaceChildren(...(ordered.length ? ordered.map((id) => itemRow(id, true, mine.items, mine.memberId)) : [empty("Você ainda não tem cosméticos nem móveis guardados. Compre na Loja.")]));
    $("trade-theirs").replaceChildren(...(theirs.items.length ? theirs.items.map((id) => itemRow(id, false, [], theirs.memberId)) : [empty("Nada ainda.")]));
    const ready = $<HTMLButtonElement>("trade-ready");
    ready.textContent = mine.ready ? "Desconfirmar" : "Confirmar troca";
    ready.setAttribute("aria-pressed", String(mine.ready));
    ready.disabled = !mine.items.length && !theirs.items.length;
    status.textContent = mine.ready && theirs.ready ? "Trocando…"
      : mine.ready ? `Você confirmou. Esperando ${name(theirs.memberId)}.`
      : theirs.ready ? `${name(theirs.memberId)} confirmou. Confira e confirme também.`
      : "Marque o que você oferece. Os dois precisam confirmar; mudar a oferta desfaz as confirmações.";
  }

  function empty(text: string): HTMLLIElement {
    const li = document.createElement("li");
    li.className = "muted small";
    li.textContent = text;
    return li;
  }

  $("trade-ready").onclick = () => {
    const mine = trade && (trade.a.memberId === conn.memberId ? trade.a : trade.b);
    if (mine) act({ type: "trade-ready", ready: !mine.ready });
  };
  $("trade-cancel").onclick = () => act({ type: "trade-cancel" });
  dialog.addEventListener("cancel", (ev) => {
    ev.preventDefault(); // Esc cancela a troca, não só esconde a janela
    act({ type: "trade-cancel" });
  });

  return {
    start(memberId) {
      if (!store.account()) {
        say("Trocas precisam do perfil salvo neste servidor. Recarregue a página para criar um.");
        return;
      }
      act({ type: "trade-open", with: memberId });
    },
    onMessage(msg) {
      if (msg.type === "rejected" && pending.has(msg.actionId)) {
        pending.delete(msg.actionId);
        const text = msg.reason === "unavailable" ? "Não deu para trocar: a outra pessoa precisa ter perfil salvo e não estar em outra troca."
          : msg.reason === "rate-limited" ? "Calma! Espere uns segundos."
          : msg.reason === "forbidden" ? "Esse item não é mais seu."
          : "Não deu para fazer isso na troca.";
        if (dialog.open) status.textContent = text;
        else say(text);
        return true;
      }
      if (msg.type !== "trade") return false;
      const was = trade;
      trade = msg.trade;
      if (!trade) {
        if (dialog.open) dialog.close();
        if (msg.result) say(RESULT_PT[msg.result]);
        return true;
      }
      if (!was) {
        if (trade.b.memberId === conn.memberId) say(`${name(trade.a.memberId)} quer trocar com você.`);
        void loadOwned();
        if (!dialog.open) dialog.showModal();
      }
      render();
      return true;
    },
  };
}
