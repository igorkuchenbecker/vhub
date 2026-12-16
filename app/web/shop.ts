// Loja de cosméticos (ADR 0012): pontos do vhub, preço fixo, provador e equipar. Precisa do perfil
// salvo (ADR 0011): compras e saldo ficam no servidor, nunca no navegador.
import { COSMETICS, SLOT_PT, SLOTS, type CosmeticItem, type Equipped } from "../shared/cosmetics.ts";
import type { Member, ServerMessage } from "../shared/protocol.ts";
import { levelInfo } from "../shared/xp.ts";
import type { RoomConnection } from "./connection.ts";
import { toProfile } from "./profile-panel.ts";
import { store } from "./store.ts";
import { miniSvg, REJECT_PT } from "./ui.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

interface Wallet {
  xp: number;
  points: number;
  owned: string[];
}

export interface Shop {
  onMessage(msg: ServerMessage): void;
}

export function mountShop(conn: RoomConnection): Shop {
  const dialog = $<HTMLDialogElement>("shop-modal");
  const list = $("shop-list");
  const status = $("shop-status");
  const summary = $("shop-summary");
  let wallet: Wallet | null = null;
  let busy = false;
  /** Ação de equipar esperando resposta: o servidor pode recusar (limite de frequência, posse). */
  let pendingEquip: { id: string; text: string } | null = null;

  async function call(path: string, extra: Record<string, unknown> = {}): Promise<{ ok: boolean; body: (Wallet & { error?: string }) | null }> {
    const key = store.account();
    if (!key) return { ok: false, body: null };
    try {
      const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...key, ...extra }) });
      return { ok: res.ok, body: (await res.json()) as Wallet & { error?: string } };
    } catch {
      return { ok: false, body: null };
    }
  }

  function card(it: CosmeticItem, me: Member): HTMLElement {
    const li = document.createElement("li");
    li.className = `shop-item r-${it.rarity}`;
    const owned = wallet?.owned.includes(it.id) ?? false;
    const equipped = me.equipped?.[it.slot] === it.id;
    // Provador: o seu bicho com o item.
    li.append(miniSvg(me.species, me.color, me.accessory, 84, { ...(me.equipped ?? {}), [it.slot]: it.id }));
    const name = document.createElement("strong");
    name.textContent = it.name;
    const meta = document.createElement("span");
    meta.className = "muted small";
    meta.textContent = `${it.rarity} · ${it.price} pts · nível ${it.minLevel}+`;
    const btn = document.createElement("button");
    btn.type = "button";
    const level = levelInfo(wallet?.xp ?? 0).level;
    if (owned) {
      btn.textContent = equipped ? "Tirar" : "Equipar";
      btn.className = equipped ? "ghost" : "primary";
      btn.onclick = () => equip(it, !equipped);
    } else {
      const lack = level < it.minLevel ? `Nível ${it.minLevel}` : (wallet?.points ?? 0) < it.price ? `Faltam ${it.price - (wallet?.points ?? 0)} pts` : "";
      btn.textContent = lack || `Comprar · ${it.price}`;
      btn.disabled = Boolean(lack) || busy;
      btn.className = lack ? "ghost" : "primary";
      btn.onclick = () => void buy(it);
    }
    li.append(name, meta, btn);
    return li;
  }

  function render(): void {
    const me = conn.me();
    if (!me) return;
    if (!store.account()) {
      summary.textContent = "";
      list.replaceChildren();
      status.textContent = "A loja precisa do perfil salvo neste servidor. Recarregue a página para criar um.";
      return;
    }
    if (!wallet) return;
    const { level } = levelInfo(wallet.xp);
    summary.textContent = `${wallet.points} pontos · nível ${level}`;
    list.replaceChildren(
      ...SLOTS.map((slot) => {
        const sec = document.createElement("section");
        const h = document.createElement("h3");
        h.textContent = SLOT_PT[slot];
        const ul = document.createElement("ul");
        ul.className = "shop-grid plain";
        ul.append(...COSMETICS.filter((c) => c.slot === slot).map((c) => card(c, me)));
        sec.append(h, ul);
        return sec;
      }),
    );
  }

  async function refresh(): Promise<void> {
    const r = await call("/api/shop/me");
    if (r.ok && r.body) wallet = r.body;
    else if (store.account()) status.textContent = "Não deu para abrir a loja agora.";
    render();
  }

  async function buy(it: CosmeticItem): Promise<void> {
    busy = true;
    status.textContent = `Comprando ${it.name}…`;
    render();
    const r = await call("/api/shop/buy", { item: it.id });
    busy = false;
    if (r.body && "points" in r.body) wallet = { xp: r.body.xp, points: r.body.points, owned: r.body.owned };
    status.textContent = r.ok ? `${it.name} é seu! Toque em Equipar para usar.` : (r.body?.error ?? "Não deu para comprar agora.");
    render();
  }

  function equip(it: CosmeticItem, on: boolean): void {
    const me = conn.me();
    if (!me) return;
    const equipped: Equipped = { ...(me.equipped ?? {}) };
    if (on) equipped[it.slot] = it.id;
    else delete equipped[it.slot];
    const p = toProfile(me);
    delete p.equipped;
    const id = conn.act({ type: "update-profile", profile: Object.keys(equipped).length ? { ...p, equipped } : p });
    pendingEquip = { id, text: on ? `${it.name} equipado.` : `${it.name} guardado.` };
    status.textContent = "…";
  }

  $("shop-btn").onclick = () => {
    status.textContent = "";
    void refresh();
    if (!dialog.open) dialog.showModal();
  };
  $("shop-close").onclick = () => dialog.close();

  return {
    onMessage(msg) {
      if (!dialog.open) return;
      if (msg.type === "rejected" && pendingEquip?.id === msg.actionId) {
        pendingEquip = null;
        status.textContent = msg.reason === "rate-limited" ? "Calma! Espere uns segundos para trocar de novo." : (REJECT_PT[msg.reason] ?? "Não deu para equipar agora.");
      }
      if (msg.type === "member" && msg.member.id === conn.memberId) {
        if (pendingEquip) status.textContent = pendingEquip.text;
        pendingEquip = null;
        render();
      }
      if (msg.type === "xp" && wallet) {
        wallet = { ...wallet, xp: msg.total, points: wallet.points + msg.amount };
        render();
      }
    },
  };
}
