// Decorar a sala (ADR 0016): painel "Móveis" com o inventário, prévia do móvel no ladrilho, girar,
// mover e guardar. Enquanto o painel está aberto, clicar na sala decora em vez de andar.
import { canPlace, floorMap, FURNI_BY_KIND, FURNITURE, type FurniKind, type PlacedFurni, type Rot } from "../shared/furniture.ts";
import type { ServerMessage } from "../shared/protocol.ts";
import type { Tile } from "../shared/iso.ts";
import type { RoomConnection } from "./connection.ts";
import { drawFurni, furniThumb } from "./furni-art.ts";
import { store } from "./store.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

interface Placing {
  kind: FurniKind;
  /** Item do inventário (colocar) ou móvel da sala (mover). */
  itemId?: string;
  furniId?: string;
  rot: Rot;
  at: Tile | null;
}

export interface FurniEditor {
  /** Modo de decorar ligado: cliques na sala são do editor. */
  active(): boolean;
  /** A aba Móveis abriu ou fechou. */
  setOpen(on: boolean): void;
  onSceneClick(tile: Tile | null, furniId: string | null): void;
  onHover(tile: Tile | null): void;
  onMessage(msg: ServerMessage): void;
}

export function mountFurniEditor(conn: RoomConnection, opts: { openShop(): void; showTab(on: boolean): void }): FurniEditor {
  const btn = $<HTMLButtonElement>("furni-btn");
  const hint = $("furni-hint");
  const inv = $("furni-inv");
  const actions = $("furni-actions");
  const ghost = $<SVGGElement>("ghost");
  let open = false;
  let placing: Placing | null = null;
  let selected: string | null = null;
  /** Ação esperando resposta, para explicar uma recusa. */
  let pending: { id: string; text: string } | null = null;

  const me = () => conn.me();
  const canEdit = (f: PlacedFurni) => Boolean(me() && (f.owner === me()!.tag || conn.isMod()));
  const say = (text: string) => (hint.textContent = text);

  function setOpen(on: boolean): void {
    if (on === open) return;
    open = on;
    btn.setAttribute("aria-pressed", String(on));
    $("app").classList.toggle("decorating", on);
    if (!on) {
      placing = null;
      select(null);
      drawGhost();
    }
    render();
  }

  function select(id: string | null): void {
    document.querySelector(".furni.selected")?.classList.remove("selected");
    selected = id;
    if (id) document.querySelector(`[data-furni="${CSS.escape(id)}"]`)?.classList.add("selected");
    renderActions();
  }

  function renderActions(): void {
    const f = selected ? conn.furni.find((x) => x.id === selected) : undefined;
    actions.hidden = !f;
    if (!f) return;
    const def = FURNI_BY_KIND.get(f.kind);
    $("furni-sel-name").textContent = f.owner === me()?.tag ? (def?.name ?? f.kind) : `${def?.name ?? f.kind} de ${f.ownerName}`;
  }

  function render(): void {
    if (!open) return;
    if (!store.account() || !me()?.tag) {
      inv.replaceChildren();
      say("Os móveis ficam no seu perfil salvo neste servidor. Recarregue a página para criar um.");
      return;
    }
    if (conn.room?.home && conn.role !== "owner") {
      // Quarto de outra pessoa (ADR 0020): só o dono decora; dá para sentar nos móveis dele.
      inv.replaceChildren();
      say("Este é o quarto de outra pessoa: só o dono coloca móveis aqui. Abra o seu em Meu quarto, na página inicial.");
      return;
    }
    const stored = conn.inventory.filter((f) => f.roomId === null);
    const elsewhere = conn.inventory.filter((f) => f.roomId !== null && !conn.furni.some((p) => p.id === f.id)).length;
    if (!placing && !selected) {
      say(stored.length
        ? "Escolha um móvel e clique no chão. Clique num móvel seu para girar, mover ou guardar."
        : "Nenhum móvel guardado. Compre na loja e volte aqui para pôr no chão.");
    }
    const byKind = new Map<FurniKind, string[]>();
    for (const f of stored) byKind.set(f.kind, [...(byKind.get(f.kind) ?? []), f.id]);
    inv.replaceChildren(
      ...FURNITURE.filter((d) => byKind.has(d.kind)).map((d) => {
        const ids = byKind.get(d.kind)!;
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.className = placing?.kind === d.kind && placing.itemId ? "furni-pick on" : "furni-pick";
        b.setAttribute("aria-label", `Colocar ${d.name} (${ids.length} guardado${ids.length > 1 ? "s" : ""})`);
        const name = document.createElement("span");
        name.textContent = ids.length > 1 ? `${d.name} ×${ids.length}` : d.name;
        b.append(furniThumb(d.kind, 40), name);
        b.onclick = () => startPlacing({ kind: d.kind, itemId: ids[0]!, rot: 0, at: null });
        li.append(b);
        return li;
      }),
    );
    if (elsewhere) {
      const li = document.createElement("li");
      li.className = "muted small";
      li.textContent = `${elsewhere} móve${elsewhere > 1 ? "is" : "l"} em outra sala (volta${elsewhere > 1 ? "m" : ""} quando a sala acabar ou você guardar).`;
      inv.append(li);
    }
  }

  function startPlacing(p: Placing): void {
    placing = p;
    select(null);
    say(`${FURNI_BY_KIND.get(p.kind)?.name}: clique no chão para pôr. R gira, Esc cancela.`);
    drawGhost();
    render();
  }

  function fits(p: Placing, at: Tile): boolean {
    return canPlace(floorMap(conn.furni, p.furniId), p.kind, at.x, at.y, p.rot);
  }

  function drawGhost(): void {
    ghost.replaceChildren();
    if (!placing?.at) return;
    ghost.append(drawFurni({ kind: placing.kind, x: placing.at.x, y: placing.at.y, rot: placing.rot }, { ghost: fits(placing, placing.at) ? "ok" : "bad" }));
  }

  function rotate(): void {
    if (placing) {
      placing.rot = placing.rot === 0 ? 1 : 0;
      drawGhost();
      return;
    }
    const f = selected ? conn.furni.find((x) => x.id === selected) : undefined;
    if (!f) return;
    const id = conn.act({ type: "move-furni", furniId: f.id, x: f.x, y: f.y, rot: f.rot === 0 ? 1 : 0 });
    pending = { id, text: "Girado assim ele não cabe aqui." };
  }

  btn.onclick = () => opts.showTab(!open);
  $("furni-close").onclick = () => opts.showTab(false);
  $("furni-shop").onclick = () => opts.openShop();
  $("furni-rotate").onclick = rotate;
  $("furni-move").onclick = () => {
    const f = selected ? conn.furni.find((x) => x.id === selected) : undefined;
    if (f) startPlacing({ kind: f.kind, furniId: f.id, rot: f.rot, at: null });
  };
  $("furni-pickup").onclick = () => {
    const f = selected ? conn.furni.find((x) => x.id === selected) : undefined;
    if (!f) return;
    const id = conn.act({ type: "pickup-furni", furniId: f.id });
    pending = { id, text: "Não deu para guardar agora." };
    select(null);
  };
  document.addEventListener("keydown", (ev) => {
    if (!open || (ev.target as HTMLElement | null)?.closest("input, textarea, select")) return;
    if (ev.key === "Escape") {
      if (placing) {
        placing = null;
        drawGhost();
        render();
      } else if (selected) select(null);
      else opts.showTab(false);
    } else if (ev.key === "r" || ev.key === "R") rotate();
  });

  return {
    active: () => open,
    setOpen,
    onSceneClick(tile, furniId) {
      if (placing) {
        if (!tile) return;
        if (!fits(placing, tile)) {
          say("Não cabe aí: precisa de chão livre, fora do palco do DJ.");
          return;
        }
        const p = placing;
        const id = p.furniId
          ? conn.act({ type: "move-furni", furniId: p.furniId, x: tile.x, y: tile.y, rot: p.rot })
          : conn.act({ type: "place-furni", itemId: p.itemId!, x: tile.x, y: tile.y, rot: p.rot });
        pending = { id, text: "Não deu para pôr aí. Tente outro lugar." };
        placing = null;
        drawGhost();
        render();
        return;
      }
      const f = furniId ? conn.furni.find((x) => x.id === furniId) : undefined;
      if (f && canEdit(f)) select(f.id);
      else {
        select(null);
        if (f) say(`Esse móvel é de ${f.ownerName}. Só quem é dono (ou a moderação) mexe nele.`);
      }
    },
    onHover(tile) {
      if (!placing) return;
      const same = placing.at && tile && placing.at.x === tile.x && placing.at.y === tile.y;
      if (same || (!placing.at && !tile)) return;
      placing.at = tile;
      drawGhost();
    },
    onMessage(msg) {
      if (msg.type === "rejected" && pending?.id === msg.actionId) {
        say(msg.reason === "rate-limited" ? "Calma! Espere uns segundos." : pending.text);
        pending = null;
      }
      if (msg.type === "furni") {
        pending = null;
        if (selected && !conn.furni.some((f) => f.id === selected)) select(null);
        else if (selected) select(selected); // o nó foi redesenhado
        drawGhost();
        render();
      }
      if (msg.type === "inventory" || msg.type === "welcome" || msg.type === "member") render();
    },
  };
}
