// Loja de cosméticos (ADR 0012): pontos do vhub, preço fixo, provador e equipar. Precisa do perfil
// salvo (ADR 0011): compras e saldo ficam no servidor, nunca no navegador.
import { COSMETICS, SLOT_PT, SLOTS, type CosmeticItem, type Equipped } from "../shared/cosmetics.ts";
import { FURNITURE, type FurniDef, type StoredFurni } from "../shared/furniture.ts";
import { furniThumb } from "./furni-art.ts";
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
  /** Móveis (ADR 0016): cada um com id próprio; pode ter vários do mesmo tipo. */
  furni: StoredFurni[];
}

export interface Shop {
  onMessage(msg: ServerMessage): void;
  open(): void;
}

export function mountShop(conn: RoomConnection, hooks: { onFurni?(): void } = {}): Shop {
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

  /** Móvel: compra quantos quiser; vai para o painel "Móveis" da sala. */
  function furniCard(it: FurniDef): HTMLElement {
    const li = document.createElement("li");
    li.className = "shop-item furni-item";
    li.append(furniThumb(it.kind, 84));
    const name = document.createElement("strong");
    name.textContent = it.name;
    const have = wallet?.furni.filter((f) => f.kind === it.kind).length ?? 0;
    const meta = document.createElement("span");
    meta.className = "muted small";
    const where = { floor: it.seat ? " · dá para sentar" : "", wall: " · vai na parede", wallpaper: " · cobre as paredes", flooring: " · cobre o chão" }[it.place];
    meta.textContent = `${it.price} pts · nível ${it.minLevel}+${where}${have ? ` · você tem ${have}` : ""}`;
    const btn = document.createElement("button");
    btn.type = "button";
    const level = levelInfo(wallet?.xp ?? 0).level;
    const lack = level < it.minLevel ? `Nível ${it.minLevel}` : (wallet?.points ?? 0) < it.price ? `Faltam ${it.price - (wallet?.points ?? 0)} pts` : "";
    btn.textContent = lack || `Comprar · ${it.price}`;
    btn.disabled = Boolean(lack) || busy;
    btn.className = lack ? "ghost" : "primary";
    btn.onclick = () => void buy(it);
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
    // Paredes e pisos (ADR 0025) numa seção própria, logo depois dos móveis de chão.
    const furniSection = (title: string, hint: string, items: readonly FurniDef[]) => {
      const sec = document.createElement("section");
      const h = document.createElement("h3");
      h.textContent = title;
      const p = document.createElement("p");
      p.className = "muted small";
      p.textContent = hint;
      const ul = document.createElement("ul");
      ul.className = "shop-grid plain";
      ul.append(...items.map(furniCard));
      sec.append(h, p, ul);
      return sec;
    };
    list.prepend(
      furniSection("Móveis para a sala", "Depois de comprar, abra a aba \"Móveis\" da sala e clique no chão para pôr.", FURNITURE.filter((f) => f.place === "floor")),
      furniSection(
        "Paredes e pisos",
        "Janelas, quadros e letreiro vão nas paredes do fundo (aba \"Móveis\", aponte para a parede). Papel de parede e piso cobrem a sala toda: só o dono da sala troca, então ficam melhores no seu quarto.",
        FURNITURE.filter((f) => f.place !== "floor"),
      ),
    );
  }

  function setWallet(w: Wallet): void {
    wallet = { xp: w.xp, points: w.points, owned: w.owned, furni: w.furni ?? [] };
    conn.inventory = wallet.furni;
  }

  async function refresh(): Promise<void> {
    const r = await call("/api/shop/me");
    if (r.ok && r.body) setWallet(r.body);
    else if (store.account()) status.textContent = "Não deu para abrir a loja agora.";
    render();
  }

  async function buy(it: CosmeticItem | FurniDef): Promise<void> {
    const furni = "kind" in it;
    busy = true;
    status.textContent = `Comprando ${it.name}…`;
    render();
    const r = await call("/api/shop/buy", { item: furni ? it.kind : it.id });
    busy = false;
    if (r.body && "points" in r.body) setWallet(r.body);
    const done = furni ? `${it.name} é seu! Feche a loja e abra "Móveis" para pôr na sala.` : `${it.name} é seu! Toque em Equipar para usar.`;
    status.textContent = r.ok ? done : (r.body?.error ?? "Não deu para comprar agora.");
    render();
    if (r.ok && furni) hooks.onFurni?.();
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

  const openShop = () => {
    status.textContent = "";
    void refresh();
    if (!dialog.open) dialog.showModal();
  };
  $("shop-btn").onclick = openShop;
  $("shop-close").onclick = () => dialog.close();

  return {
    open: openShop,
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
