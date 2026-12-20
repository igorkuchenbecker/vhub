// Decorar a sala (ADR 0016): painel "Móveis" com o inventário, prévia do móvel no ladrilho, girar,
// mover e guardar. Enquanto o painel está aberto, clicar na sala decora em vez de andar.
import {
  canHang, canPlace, coversOf, floorMap, FURNI_BY_KIND, FURNITURE, isCover, placeOf, WALL_START, wallSpot,
  type FurniKind, type PlacedFurni, type Rot,
} from "../shared/furniture.ts";
import type { ServerMessage } from "../shared/protocol.ts";
import { GRID, hasWalls, isShape, ORIGIN, ROOM_SHAPES, SHAPE_PT, TILE_W, type Tile } from "../shared/iso.ts";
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
  const scene = $<SVGSVGElement>("scene");
  const covers = $("furni-covers");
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
    $("furni-rotate").hidden = placeOf(f.kind) !== "floor"; // item de parede: a parede escolhe o lado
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
    renderCovers();
    renderShape();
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

  /** Papel de parede e piso em uso: não têm um nó para clicar, então aparecem aqui com "Guardar" (ADR 0025). */
  function renderCovers(): void {
    const c = coversOf(conn.furni);
    const rows = (["wallpaper", "flooring"] as const).flatMap((k) => {
      const f = c[k];
      if (!f) return [];
      const li = document.createElement("li");
      const name = document.createElement("span");
      const def = FURNI_BY_KIND.get(f.kind);
      name.textContent = `${k === "wallpaper" ? "Parede" : "Piso"}: ${def?.name ?? f.kind}${f.owner === me()?.tag ? "" : ` (de ${f.ownerName})`}`;
      li.append(name);
      if (canEdit(f)) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = "Guardar";
        b.onclick = () => {
          const id = conn.act({ type: "pickup-furni", furniId: f.id });
          pending = { id, text: "Não deu para guardar agora." };
        };
        li.append(b);
      }
      return [li];
    });
    covers.replaceChildren(...rows);
  }

  /** Papel de parede ou piso: aplica na hora, sem lugar para escolher. */
  function applyCover(kind: FurniKind, itemId: string): void {
    if (!conn.isMod()) {
      say("Papel de parede e piso mudam a sala toda: só o dono da sala (ou a moderação) troca. No seu quarto, você é o dono.");
      return;
    }
    const id = conn.act({ type: "place-furni", itemId, x: 0, y: 0, rot: 0 });
    pending = { id, text: "Não deu para trocar agora." };
    say(`${FURNI_BY_KIND.get(kind)?.name} aplicado. O que estava antes volta para o inventário.`);
  }

  /** Formato da sala (ADR 0026): só o dono troca, aqui no painel de decorar. */
  const shapeRow = $("shape-row");
  const shapeSel = $<HTMLSelectElement>("room-shape");
  shapeSel.replaceChildren(...ROOM_SHAPES.map((s) => new Option(SHAPE_PT[s], s)));
  shapeSel.onchange = () => {
    if (!isShape(shapeSel.value)) return;
    const id = conn.act({ type: "set-shape", shape: shapeSel.value });
    pending = { id, text: "Não deu para trocar o formato agora." };
    say("Formato trocado. Móveis que não couberem no formato novo voltam para o inventário de quem é dono.");
  };
  function renderShape(): void {
    shapeRow.hidden = conn.role !== "owner";
    if (document.activeElement !== shapeSel) shapeSel.value = conn.room?.shape ?? "quadrada";
  }

  function startPlacing(p: Placing): void {
    if ((placeOf(p.kind) === "wall" || placeOf(p.kind) === "wallpaper") && !hasWalls(conn.room?.shape)) {
      say("O terraço não tem paredes: aqui não dá para pendurar nada nem pôr papel de parede.");
      return;
    }
    if (isCover(p.kind)) {
      if (p.itemId) applyCover(p.kind, p.itemId);
      return;
    }
    placing = p;
    select(null);
    say(placeOf(p.kind) === "wall"
      ? `${FURNI_BY_KIND.get(p.kind)?.name}: aponte para uma das paredes do fundo e clique. Esc cancela.`
      : `${FURNI_BY_KIND.get(p.kind)?.name}: clique no chão para pôr. R gira, Esc cancela.`);
    drawGhost();
    render();
  }

  function fits(p: Placing, at: Tile): boolean {
    const shape = conn.room?.shape;
    if (placeOf(p.kind) === "wall") return canHang(conn.furni, p.kind, at.x, at.y, p.rot, p.furniId, shape);
    return canPlace(floorMap(conn.furni, p.furniId, shape), p.kind, at.x, at.y, p.rot);
  }

  /**
   * Item de parede: a parede é a do lado da tela em que o ponteiro está (esquerda ou direita da quina de
   * trás) e a posição é a coluna (ou linha) embaixo dele. Vale em cima da parede ou do chão perto dela.
   */
  function wallAt(ev: PointerEvent | MouseEvent, kind: FurniKind): { at: Tile; rot: Rot } | null {
    const ctm = scene.getScreenCTM();
    if (!ctm) return null;
    const pt = scene.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const p = pt.matrixTransform(ctm.inverse());
    const rot: Rot = p.x >= ORIGIN.x ? 0 : 1;
    const w = FURNI_BY_KIND.get(kind)?.w ?? 1;
    const len = rot === 0 ? GRID.cols : GRID.rows;
    const raw = Math.floor(Math.abs(p.x - ORIGIN.x) / (TILE_W / 2) - (w - 1) / 2);
    // Na parede da esquerda, a posição cresce para a esquerda da tela (y maior = mais à frente).
    const pos = Math.min(Math.max(raw, WALL_START), len - w);
    const s = wallSpot({ rot, pos });
    return { at: { x: s.x, y: s.y }, rot };
  }

  scene.addEventListener("pointermove", (ev) => {
    if (!open || !placing || placeOf(placing.kind) !== "wall" || ev.pointerType === "touch") return;
    const w = wallAt(ev, placing.kind);
    if (!w) return;
    if (placing.at && placing.at.x === w.at.x && placing.at.y === w.at.y && placing.rot === w.rot) return;
    placing.at = w.at;
    placing.rot = w.rot;
    drawGhost();
  });
  // No toque não há ponteiro passando: o próprio toque escolhe o lugar (antes do clique da sala).
  scene.addEventListener("pointerdown", (ev) => {
    if (!open || !placing || placeOf(placing.kind) !== "wall") return;
    const w = wallAt(ev, placing.kind);
    if (w) {
      placing.at = w.at;
      placing.rot = w.rot;
    }
  });

  function drawGhost(): void {
    ghost.replaceChildren();
    if (!placing?.at) return;
    ghost.append(drawFurni({ kind: placing.kind, x: placing.at.x, y: placing.at.y, rot: placing.rot }, { ghost: fits(placing, placing.at) ? "ok" : "bad" }));
  }

  function rotate(): void {
    if (placing && placeOf(placing.kind) === "wall") return; // a parede é escolhida pelo ponteiro
    if (placing) {
      placing.rot = placing.rot === 0 ? 1 : 0;
      drawGhost();
      return;
    }
    const f = selected ? conn.furni.find((x) => x.id === selected) : undefined;
    if (!f || placeOf(f.kind) !== "floor") return;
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
        const onWall = placeOf(placing.kind) === "wall";
        if (onWall) tile = placing.at;
        if (!tile) return;
        if (!fits(placing, tile)) {
          say(onWall
            ? "Não cabe aí: precisa de parede livre, longe do telão (depois do palco do DJ)."
            : "Não cabe aí: precisa de chão livre, fora do palco do DJ.");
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
      if (!placing || placeOf(placing.kind) === "wall") return;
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
      if (msg.type === "inventory" || msg.type === "welcome" || msg.type === "member" || msg.type === "room") render();
    },
  };
}
