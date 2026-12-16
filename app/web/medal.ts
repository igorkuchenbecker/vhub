// Medalha de curtidas recebidas (ADR 0015): selo com o maior marco alcançado.
import { medalFor, medalLabel, nextMedal } from "../shared/medals.ts";

/** Selo "🏅 100". Use só quando medalFor(likes) > 0. */
export function medalBadge(likes: number): HTMLElement {
  const m = medalFor(likes);
  const el = document.createElement("span");
  // Cor por faixa: bronze até 50, prata até 500, ouro até 5 mil, diamante acima.
  const tier = m >= 10_000 ? "diamond" : m >= 1_000 ? "gold" : m >= 100 ? "silver" : "bronze";
  el.className = `medal medal-${tier}`;
  el.textContent = `🏅 ${medalLabel(m)}`;
  el.title = `Medalha de ${medalLabel(m)} curtidas. Tem ${likes}; a próxima é ${medalLabel(nextMedal(likes))}.`;
  el.setAttribute("aria-label", el.title);
  return el;
}
