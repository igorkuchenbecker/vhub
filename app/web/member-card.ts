// Perfil de outra pessoa ao clicar no bicho dela (ADR 0016): bicho, nível, curtidas, placar da noite e cosméticos.
import { COSMETIC_BY_ID, SLOT_PT, SLOTS } from "../shared/cosmetics.ts";
import type { Member } from "../shared/protocol.ts";
import { levelInfo } from "../shared/xp.ts";
import type { RoomConnection } from "./connection.ts";
import { medalFor } from "../shared/medals.ts";
import { medalBadge } from "./medal.ts";
import { miniSvg, SPECIES_PT } from "./ui.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const ROLE_PT = { owner: "dono da sala", mod: "moderador", member: "" } as const;
const POSE_PT = { dance: "dançando", sit: "sentado" } as const;

export interface MemberCard {
  open(memberId: string): void;
  /** Redesenha se o perfil aberto mudou (ou fecha se a pessoa saiu). */
  refresh(): void;
}

export function mountMemberCard(conn: RoomConnection, onTrade?: (memberId: string) => void): MemberCard {
  const dialog = $<HTMLDialogElement>("member-modal");
  let shown: string | null = null;
  $("member-close").onclick = () => dialog.close();
  dialog.addEventListener("close", () => (shown = null));
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) dialog.close(); // clique no fundo fecha
  });

  function row(label: string, value: string): HTMLElement {
    const div = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    div.append(dt, dd);
    return div;
  }

  function render(m: Member): void {
    $("member-title").textContent = m.name; // sempre texto, nunca HTML
    $("member-char").replaceChildren(miniSvg(m.species, m.color, m.accessory, 120, m.equipped ?? {}));
    const tags = [SPECIES_PT[m.species], ROLE_PT[m.role], m.pose ? POSE_PT[m.pose] : "", m.status === "away" ? "ausente" : ""].filter(Boolean);
    $("member-tags").textContent = tags.join(" · ");
    const { level, into, need } = levelInfo(m.xp);
    const stats = $("member-stats");
    stats.replaceChildren(
      row("Nível", `${level} (${into}/${need} XP)`),
      row("Curtidas recebidas", String(m.likes ?? 0)),
      row("XP nesta sala", String(m.roomXp ?? 0)),
      row("Curtidas como DJ aqui", String(m.woots ?? 0)),
    );
    const medal = $("member-medal");
    medal.replaceChildren(...(medalFor(m.likes ?? 0) > 0 ? [medalBadge(m.likes ?? 0)] : []));
    const items = SLOTS.flatMap((slot) => {
      const id = m.equipped?.[slot];
      const it = id ? COSMETIC_BY_ID.get(id) : undefined;
      return it ? [`${SLOT_PT[slot]}: ${it.name}`] : [];
    });
    const actions = $("member-actions");
    actions.replaceChildren();
    if (onTrade) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "primary";
      b.textContent = "Propor troca";
      b.onclick = () => {
        dialog.close();
        onTrade(m.id);
      };
      actions.append(b);
    }
    const list = $("member-items");
    list.replaceChildren(
      ...(items.length ? items : ["Nenhum cosmético equipado"]).map((t) => {
        const li = document.createElement("li");
        li.textContent = t;
        return li;
      }),
    );
  }

  return {
    open(memberId) {
      const m = conn.members.get(memberId);
      if (!m) return;
      shown = memberId;
      render(m);
      if (!dialog.open) dialog.showModal();
    },
    refresh() {
      if (!shown || !dialog.open) return;
      const m = conn.members.get(shown);
      if (m) render(m);
      else dialog.close();
    },
  };
}
