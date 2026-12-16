// Ranking (ADR 0013): semana (XP desde segunda 0h de Brasília), DJ da semana (XP de woots) e de
// todos os tempos. Só perfis salvos com nome; quem quiser fica de fora. Sem prêmio por posição.
import type { Profile } from "../shared/protocol.ts";
import { medalFor } from "../shared/medals.ts";
import { medalBadge } from "./medal.ts";
import { store } from "./store.ts";
import { miniSvg } from "./ui.ts";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

type Period = "week" | "dj" | "likes" | "all";

interface Ranking {
  period: Period;
  since: number | null;
  top: (Profile & { score: number; likes: number; me: boolean })[];
  mine: { rank: number; score: number } | null;
  hidden: boolean;
}

const PERIOD_PT: Record<Period, { tab: string; unit: string; empty: string }> = {
  week: { tab: "Semana", unit: "XP", empty: "Ninguém ganhou XP nesta semana ainda." },
  dj: { tab: "DJ da semana", unit: "curtidas", empty: "Nenhuma faixa ganhou curtida nesta semana ainda." },
  likes: { tab: "Curtidas", unit: "curtidas", empty: "Ninguém recebeu curtidas ainda." },
  all: { tab: "Todos os tempos", unit: "XP", empty: "Ninguém no ranking ainda." },
};

export function mountRanking(): void {
  const dialog = $<HTMLDialogElement>("rank-modal");
  const list = $("rank-list");
  const note = $("rank-note");
  const status = $("rank-status");
  const hide = $<HTMLInputElement>("rank-hide");
  let period: Period = "week";
  let data: Ranking | null = null;

  async function load(extra: Record<string, unknown> = {}): Promise<void> {
    const key = store.account();
    if (!key) {
      list.replaceChildren();
      note.textContent = "";
      status.textContent = "O ranking precisa do perfil salvo neste servidor. Recarregue a página para criar um.";
      return;
    }
    status.textContent = "Carregando…";
    try {
      const res = await fetch("/api/ranking", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...key, period, ...extra }) });
      if (!res.ok) throw new Error(String(res.status));
      data = (await res.json()) as Ranking;
      status.textContent = "";
    } catch {
      status.textContent = "Não deu para abrir o ranking agora.";
    }
    render();
  }

  function render(): void {
    for (const p of Object.keys(PERIOD_PT) as Period[]) $(`rank-tab-${p}`).setAttribute("aria-selected", String(p === period));
    if (!data || data.period !== period) return;
    hide.checked = data.hidden;
    const unit = PERIOD_PT[period].unit;
    if (data.top.length === 0) {
      const li = document.createElement("li");
      li.className = "muted";
      li.textContent = PERIOD_PT[period].empty;
      list.replaceChildren(li);
    } else {
      list.replaceChildren(
        ...data.top.map((e, i) => {
          const li = document.createElement("li");
          li.className = `rank-row${e.me ? " me" : ""}${i < 3 ? ` top${i + 1}` : ""}`;
          const pos = document.createElement("b");
          pos.className = "rank-pos";
          pos.textContent = String(i + 1);
          const name = document.createElement("span");
          name.className = "rank-name";
          name.textContent = e.name + (e.me ? " (você)" : "");
          if (medalFor(e.likes)) name.append(" ", medalBadge(e.likes));
          const score = document.createElement("span");
          score.className = "rank-score";
          score.textContent = `${e.score} ${unit}`;
          li.append(pos, miniSvg(e.species, e.color, e.accessory, 36, e.equipped ?? {}), name, score);
          return li;
        }),
      );
    }
    const since = data.since ? `Desde segunda, ${new Date(data.since).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, 0h de Brasília. ` : "";
    const mine = data.hidden ? "Você está fora do ranking." : data.mine ? `Você está em ${data.mine.rank}º, com ${data.mine.score} ${unit}.` : "Você ainda não pontuou aqui.";
    note.textContent = since + mine;
  }

  for (const p of Object.keys(PERIOD_PT) as Period[]) {
    $(`rank-tab-${p}`).onclick = () => {
      period = p;
      render();
      void load();
    };
  }
  hide.onchange = () => void load({ hidden: hide.checked });
  $("rank-btn").onclick = () => {
    if (!dialog.open) dialog.showModal();
    void load();
  };
  $("rank-close").onclick = () => dialog.close();
}
