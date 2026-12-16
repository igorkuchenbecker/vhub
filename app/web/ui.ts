// Pequenos utilitários de interface compartilhados.
import type { Equipped } from "../shared/cosmetics.ts";
import type { Accessory, ProfileColor, RejectReason, Species } from "../shared/protocol.ts";
import { createCharacter, headViewBox } from "./characters.ts";

export const NS = "http://www.w3.org/2000/svg";

export const SPECIES_PT: Record<Species, string> = {
  octopus: "polvo",
  cat: "gato",
  skull: "caveira",
  mushroom: "cogumelo",
  crow: "corvo",
  kid: "pessoa",
  frog: "sapo",
  chicken: "galinha",
  panda: "panda",
  bear: "urso",
  shark: "tubarão",
  bunny: "coelho",
  fox: "raposa",
  penguin: "pinguim",
};

export const ACCESSORY_PT: Record<Accessory, string> = {
  none: "Nenhum",
  beanie: "Gorro",
  cap: "Boné",
  goggles: "Óculos",
};

export const COLOR_PT: Record<ProfileColor, string> = {
  "#c9a7ff": "lilás",
  "#ff7a6b": "coral",
  "#4ef0a0": "verde neon",
  "#ffd36b": "dourado",
  "#6bc7ff": "azul",
  "#ff9bd2": "rosa",
  "#ff9f43": "laranja",
  "#f1f2ff": "gelo",
};

export const REJECT_PT: Record<RejectReason, string> = {
  duplicate: "",
  stale: "Outra pessoa mudou a sala ao mesmo tempo. Tente de novo.",
  invalid: "Não deu para fazer isso agora.",
  forbidden: "Só a moderação pode fazer isso.",
  "rate-limited": "Calma! Muitas ações seguidas; espere um pouco.",
  muted: "Você foi silenciado nesta sala.",
  "wrong-room-kind": "Isso não existe neste tipo de sala.",
  unavailable: "Isso está desligado neste servidor.",
};

export function miniSvg(species: Species, color: string, acc: Accessory = "none", size = 64, eq: Equipped = {}): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  // Cabe orelha de coelho e barbatana de tubarão; com cosméticos, abre espaço para asas, auréola e pet.
  svg.setAttribute("viewBox", Object.keys(eq).length ? "-44 -94 98 100" : "-34 -78 68 84");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.append(createCharacter(species, color, acc, eq));
  return svg;
}

/** Ícone do perfil: recorte da cabeça gerado a partir do mesmo personagem, sem imagem separada. */
export function avatarSvg(species: Species, color: string, acc: Accessory = "none", size = 32): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "avatar-head");
  svg.setAttribute("viewBox", headViewBox(species));
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.append(createCharacter(species, color, acc));
  return svg;
}

export function button(label: string, onClick: () => void, aria?: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  if (aria) b.setAttribute("aria-label", aria);
  b.onclick = onClick;
  return b;
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Mostra um erro definitivo no lugar da sala. */
export function fatal(text: string): void {
  for (const v of ["home", "gate", "app"]) document.getElementById(v)!.hidden = true;
  document.getElementById("fatal-text")!.textContent = text;
  document.getElementById("fatal")!.hidden = false;
}
